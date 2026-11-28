package controllers

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/jpeg"
	_ "image/png" // register PNG decoding for avatar uploads
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/database"
	dblogger "github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/logger"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/models"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/services"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/utilities"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

const (
	recentItemsLimit = 6

	avatarMaxUploadBytes = 2 << 20   // 2 MB request limit
	avatarMaxDimension   = 4096      // reject decompression bombs before decoding pixels
	avatarMaxStoredBytes = 300 << 10 // after re-encoding
	avatarJPEGQuality    = 85
)

// Languages the user can pick. The UI is English today; the preference is stored for
// when translations ship.
var supportedLanguages = map[string]bool{
	"en": true, "hi": true,
}

// Non-genre browsing categories that match the home page rows.
var rankingCategories = map[string]bool{"Excellent": true, "Good": true, "Okay": true, "newRelease": true}

type ProfileController struct {
	db       *database.MongoDB
	dbLogger *dblogger.DBLogger
	sessions *services.SessionService
}

func NewProfileController(db *database.MongoDB, dbLogger *dblogger.DBLogger, sessions *services.SessionService) *ProfileController {
	return &ProfileController{db: db, dbLogger: dbLogger, sessions: sessions}
}

func (pc *ProfileController) alert(endpoint, msg, userID string, err error) {
	pc.dbLogger.Alerts("ERROR", msg, gin.H{"endpoint": endpoint, "user_id": userID, "error": err.Error()})
}

func (pc *ProfileController) loadUser(ctx context.Context, userID string) (models.User, error) {
	var user models.User
	err := pc.db.Collection("users").FindOne(ctx, bson.M{"user_id": userID}).Decode(&user)
	return user, err
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

type recentWatchlistItem struct {
	ImdbID   string    `bson:"imdb_id" json:"imdb_id"`
	Title    string    `bson:"title" json:"title"`
	Poster   string    `bson:"poster" json:"poster"`
	Year     string    `bson:"year" json:"year"`
	Watched  bool      `bson:"watched" json:"watched"`
	AddedAt  time.Time `bson:"added_at" json:"added_at"`
	ListID   string    `bson:"list_id" json:"list_id"`
	ListName string    `bson:"list_name" json:"list_name"`
}

// GetOverview returns everything the profile dashboard needs in one request.
// GET /api/v1/profile/overview
func (pc *ProfileController) GetOverview(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	user, err := pc.loadUser(ctx, userID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "User not found"})
		return
	}

	watchedCount, err := pc.db.Collection(watchHistoryCollection).CountDocuments(ctx, bson.M{"user_id": userID})
	if err != nil {
		pc.alert("/GetOverview", "Error counting watched movies", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}

	reviewCount, err := pc.db.Collection("reviews").CountDocuments(ctx, bson.M{"user_id": userID})
	if err != nil {
		pc.alert("/GetOverview", "Error counting reviews", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}

	// Unique movies across all of the user's watchlists: the total, plus the most recently added.
	pipeline := mongo.Pipeline{
		{{Key: "$match", Value: bson.M{"user_id": userID}}},
		{{Key: "$unwind", Value: "$movies"}}, //unwind takes out collection from movies array and make them independent collection.
		{{Key: "$sort", Value: bson.D{{Key: "movies.added_at", Value: -1}}}},
		{{Key: "$group", Value: bson.M{
			"_id":       "$movies.imdb_id",
			"movie":     bson.M{"$first": "$movies"},
			"list_id":   bson.M{"$first": bson.M{"$toString": "$_id"}},
			"list_name": bson.M{"$first": "$name"},
		}}},
		{{Key: "$facet", Value: bson.M{ //splits the grouped results into two independent processing pipelines(total and recent).
			"total": bson.A{bson.M{"$count": "n"}},
			"recent": bson.A{
				bson.M{"$sort": bson.D{{Key: "movie.added_at", Value: -1}}}, //this is useful as group by doesn't guarantee order
				bson.M{"$limit": recentItemsLimit},
				bson.M{"$project": bson.M{
					"_id":       0,
					"imdb_id":   "$movie.imdb_id",
					"title":     "$movie.title",
					"poster":    "$movie.poster",
					"year":      "$movie.year",
					"watched":   "$movie.watched",
					"added_at":  "$movie.added_at",
					"list_id":   1,
					"list_name": 1,
				}},
			},
		}}},
	}

	cur, err := pc.db.Collection("watchlist").Aggregate(ctx, pipeline)
	if err != nil {
		pc.alert("/GetOverview", "Error aggregating watchlist", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}
	var facet []struct {
		Total []struct {
			N int64 `bson:"n"`
		} `bson:"total"`
		Recent []recentWatchlistItem `bson:"recent"`
	}
	if err := cur.All(ctx, &facet); err != nil {
		pc.alert("/GetOverview", "Error decoding watchlist aggregate", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}
	watchlistCount := int64(0)
	recentWatchlist := []recentWatchlistItem{}
	if len(facet) > 0 {
		if len(facet[0].Total) > 0 {
			watchlistCount = facet[0].Total[0].N
		}
		if facet[0].Recent != nil {
			recentWatchlist = facet[0].Recent
		}
	}

	hcur, err := pc.db.Collection(watchHistoryCollection).Find(ctx, bson.M{"user_id": userID},
		options.Find().SetSort(bson.D{{Key: "watched_at", Value: -1}}).SetLimit(recentItemsLimit))
	if err != nil {
		pc.alert("/GetOverview", "Error fetching recent watch history", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}
	recentWatched := []models.WatchHistory{}
	if err := hcur.All(ctx, &recentWatched); err != nil {
		pc.alert("/GetOverview", "Error decoding recent watch history", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"user": models.NewUserResponse(user),
		"stats": gin.H{
			"watched":   watchedCount,
			"watchlist": watchlistCount,
			"reviews":   reviewCount,
		},
		"recent_watched":   recentWatched,
		"recent_watchlist": recentWatchlist,
	})
}

// ---------------------------------------------------------------------------
// Personal information
// ---------------------------------------------------------------------------

// cleanName trims, collapses inner whitespace and rejects control characters.
func cleanName(s string) (string, bool) {
	s = strings.Join(strings.Fields(s), " ")
	n := utf8.RuneCountInString(s)
	if n < 2 || n > 100 {
		return "", false
	}
	for _, r := range s {
		if unicode.IsControl(r) {
			return "", false
		}
	}
	return s, true
}

// UpdateProfile changes the user's display name.
// PATCH /api/v1/profile   body: {"first_name": "...", "last_name": "..."}
func (pc *ProfileController) UpdateProfile(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	var req struct {
		FirstName string `json:"first_name"`
		LastName  string `json:"last_name"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request"})
		return
	}

	first, ok1 := cleanName(req.FirstName)
	last, ok2 := cleanName(req.LastName)
	if !ok1 || !ok2 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "First and last name must be 2 to 100 characters"})
		return
	}

	var user models.User
	err = pc.db.Collection("users").FindOneAndUpdate(ctx,
		bson.M{"user_id": userID},
		bson.M{"$set": bson.M{"first_name": first, "last_name": last, "updated_at": time.Now()}},
		options.FindOneAndUpdate().SetReturnDocument(options.After),
	).Decode(&user)
	if err != nil {
		pc.alert("/UpdateProfile", "Error updating name", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Unable to update your name"})
		return
	}

	// Reviews store a snapshot of the display name; keep them in sync.
	if _, err := pc.db.Collection("reviews").UpdateMany(ctx,
		bson.M{"user_id": userID},
		bson.M{"$set": bson.M{"user_name": publicName(first, last)}},
	); err != nil {
		pc.alert("/UpdateProfile", "Error updating review author names", userID, err)
	}

	c.JSON(http.StatusOK, models.NewUserResponse(user))
}

// ChangePassword verifies the current password, sets the new one and signs out every
// other device (this one stays signed in).
// POST /api/v1/profile/password   body: {"current_password": "...", "new_password": "..."}
func (pc *ProfileController) ChangePassword(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}
	sessionID := c.GetString("sessionId")

	var req struct {
		CurrentPassword string `json:"current_password"`
		NewPassword     string `json:"new_password"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request"})
		return
	}

	// Same rule as registration (min 6); bcrypt cannot hash more than 72 bytes.
	if len(req.NewPassword) < 6 || len(req.NewPassword) > 72 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "New password must be between 6 and 72 characters"})
		return
	}
	if req.NewPassword == req.CurrentPassword {
		c.JSON(http.StatusBadRequest, gin.H{"error": "New password must be different from the current one"})
		return
	}

	user, err := pc.loadUser(ctx, userID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "User not found"})
		return
	}
	if utilities.ComparePassword(user.Password, req.CurrentPassword) != nil {
		c.JSON(http.StatusForbidden, gin.H{"error": "Current password is incorrect"})
		return
	}

	hash, err := utilities.HashPassword(req.NewPassword)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong"})
		return
	}

	if _, err := pc.db.Collection("users").UpdateOne(ctx, bson.M{"user_id": userID},
		bson.M{"$set": bson.M{"password": hash, "updated_at": time.Now()}}); err != nil {
		pc.alert("/ChangePassword", "Error updating password", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Unable to change your password"})
		return
	}

	revoked, err := pc.sessions.RevokeAllExcept(ctx, userID, sessionID)
	if err != nil {
		pc.alert("/ChangePassword", "Error revoking other sessions after password change", userID, err)
	}

	pc.dbLogger.Log("ACCOUNT", "Password changed", gin.H{"endpoint": "/ChangePassword", "user_id": userID})

	c.JSON(http.StatusOK, gin.H{
		"message":                "Password changed",
		"other_sessions_revoked": revoked,
	})
}

// ---------------------------------------------------------------------------
// Avatar
// ---------------------------------------------------------------------------

type avatarDoc struct {
	ID          string    `bson:"_id"`
	UserID      string    `bson:"user_id"`
	Data        []byte    `bson:"data"`
	ContentType string    `bson:"content_type"`
	CreatedAt   time.Time `bson:"created_at"`
}

var errBadImage = errors.New("please upload a JPEG or PNG image")

// normaliseAvatar validates an uploaded image and re-encodes it as a JPEG. Re-encoding
// strips metadata (EXIF, including GPS location) and anything that is not pixel data.
func normaliseAvatar(raw []byte) ([]byte, error) {
	ct := http.DetectContentType(raw)
	if ct != "image/jpeg" && ct != "image/png" {
		return nil, errBadImage
	}

	cfg, _, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return nil, errBadImage
	}
	if cfg.Width < 32 || cfg.Height < 32 {
		return nil, errors.New("image is too small (minimum 32×32)")
	}
	if cfg.Width > avatarMaxDimension || cfg.Height > avatarMaxDimension {
		return nil, errors.New("image is too large (maximum 4096×4096)")
	}

	img, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, errBadImage
	}

	var out bytes.Buffer
	if err := jpeg.Encode(&out, img, &jpeg.Options{Quality: avatarJPEGQuality}); err != nil {
		return nil, err
	}
	if out.Len() > avatarMaxStoredBytes {
		return nil, errors.New("image is too large, please choose a smaller one")
	}
	return out.Bytes(), nil
}

// UploadAvatar replaces the user's profile picture. The client crops and resizes to a
// small square before uploading; the server still validates and re-encodes it.
// POST /api/v1/profile/avatar   multipart/form-data, field "avatar"
func (pc *ProfileController) UploadAvatar(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 15*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	//Limits the maximum number of bytes read from an HTTP request body. Body contains some other parameters so taking 64KB overhead
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, avatarMaxUploadBytes+(64<<10))

	// formfile retrieves an uploaded file when the Content-Type is multipart/form-data
	fh, err := c.FormFile("avatar")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Please choose an image under 2 MB"})
		return
	}
	if fh.Size > avatarMaxUploadBytes {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "Please choose an image under 2 MB"})
		return
	}
	f, err := fh.Open()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Unable to read the image"})
		return
	}

	// we are reading the bytes/binary of the file till the maximum allowed size + 1, +1 is done in order to distinguish b/w uploaded file size exactly equals maximum allowed size or more than maximum allowed size. 
	raw, err := io.ReadAll(io.LimitReader(f, avatarMaxUploadBytes+1))
	defer f.Close()
	if err != nil || len(raw) > avatarMaxUploadBytes {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Please choose an image under 2 MB"})
		return
	}

	data, err := normaliseAvatar(raw)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// A new random id per upload: the URL changes, so browsers can cache each image forever.
	avatarID := uuid.NewString()
	avatars := pc.db.Collection("avatars")
	if _, err := avatars.InsertOne(ctx, avatarDoc{
		ID: avatarID, UserID: userID, Data: data, ContentType: "image/jpeg", CreatedAt: time.Now().UTC(),
	}); err != nil {
		pc.alert("/UploadAvatar", "Error storing avatar", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Unable to save your picture"})
		return
	}

	if _, err := pc.db.Collection("users").UpdateOne(ctx, bson.M{"user_id": userID},
		bson.M{"$set": bson.M{"avatar_id": avatarID, "updated_at": time.Now()}}); err != nil {
		_, _ = avatars.DeleteOne(ctx, bson.M{"_id": avatarID})
		pc.alert("/UploadAvatar", "Error linking avatar", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Unable to save your picture"})
		return
	}

	// Remove any previous pictures.
	if _, err := avatars.DeleteMany(ctx, bson.M{"user_id": userID, "_id": bson.M{"$ne": avatarID}}); err != nil {
		pc.alert("/UploadAvatar", "Error removing old avatars", userID, err)
	}

	c.JSON(http.StatusOK, gin.H{"avatar_id": avatarID})
}

// DeleteAvatar removes the profile picture (the UI falls back to initials).
// DELETE /api/v1/profile/avatar
func (pc *ProfileController) DeleteAvatar(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	if _, err := pc.db.Collection("users").UpdateOne(ctx, bson.M{"user_id": userID},
		bson.M{"$unset": bson.M{"avatar_id": ""}, "$set": bson.M{"updated_at": time.Now()}}); err != nil {
		pc.alert("/DeleteAvatar", "Error unlinking avatar", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Unable to remove your picture"})
		return
	}
	if _, err := pc.db.Collection("avatars").DeleteMany(ctx, bson.M{"user_id": userID}); err != nil {
		pc.alert("/DeleteAvatar", "Error deleting avatar", userID, err)
	}

	c.JSON(http.StatusOK, gin.H{"message": "Picture removed"})
}

// GetAvatar serves a profile picture. Public, so it works in <img> tags without cookies.
// GET /api/v1/avatars/:avatar_id
func (pc *ProfileController) GetAvatar(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	id := c.Param("avatar_id")
	if _, err := uuid.Parse(id); err != nil {
		c.Status(http.StatusNotFound)
		return
	}

	var doc avatarDoc
	if err := pc.db.Collection("avatars").FindOne(ctx, bson.M{"_id": id}).Decode(&doc); err != nil {
		c.Status(http.StatusNotFound)
		return
	}

	c.Header("Cache-Control", "public, max-age=31536000, immutable")
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Content-Security-Policy", "default-src 'none'")
	c.Data(http.StatusOK, "image/jpeg", doc.Data)
}

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------

func (pc *ProfileController) allGenres(ctx context.Context) (map[int]models.Genre, error) {
	cur, err := pc.db.Collection("genres").Find(ctx, bson.M{})
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)
	var genres []models.Genre
	if err := cur.All(ctx, &genres); err != nil {
		return nil, err
	}
	byID := make(map[int]models.Genre, len(genres))
	for _, g := range genres {
		byID[g.GenreID] = g
	}
	return byID, nil
}

// UpdatePreferences saves language, default browsing category and favourite genres.
// Only the fields present in the body are changed.
// PATCH /api/v1/profile/preferences
func (pc *ProfileController) UpdatePreferences(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	var req struct {
		Language        *string         `json:"language"`
		DefaultCategory *string         `json:"default_category"`
		FavouriteGenres *[]models.Genre `json:"favourite_genres"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request"})
		return
	}

	set := bson.M{"updated_at": time.Now()}

	if req.Language != nil {
		if !supportedLanguages[*req.Language] {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Unsupported language"})
			return
		}
		set["preferences.language"] = *req.Language
	}

	var genres map[int]models.Genre
	needGenres := req.FavouriteGenres != nil ||
		(req.DefaultCategory != nil && *req.DefaultCategory != "" && !rankingCategories[*req.DefaultCategory])
	if needGenres {
		if genres, err = pc.allGenres(ctx); err != nil {
			pc.alert("/UpdatePreferences", "Error loading genres", userID, err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
			return
		}
	}

	if req.DefaultCategory != nil {
		cat := *req.DefaultCategory
		valid := cat == "" || rankingCategories[cat]
		if !valid {
			for _, g := range genres {
				if g.GenreName == cat {
					valid = true
					break
				}
			}
		}
		if !valid {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Unknown category"})
			return
		}
		set["preferences.default_category"] = cat
	}

	if req.FavouriteGenres != nil {
		if len(*req.FavouriteGenres) == 0 || len(*req.FavouriteGenres) > len(genres) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Pick correct number of genres"})
			return
		}
		seen := map[int]bool{}
		clean := make([]models.Genre, 0, len(*req.FavouriteGenres))
		for _, g := range *req.FavouriteGenres {
			canonical, ok := genres[g.GenreID] // trust the database, not the client's genre names
			if !ok {
				c.JSON(http.StatusBadRequest, gin.H{"error": "Unknown genre"})
				return
			}
			if !seen[g.GenreID] {
				seen[g.GenreID] = true
				clean = append(clean, canonical)
			}
		}
		set["favourite_genres"] = clean
	}

	var user models.User
	err = pc.db.Collection("users").FindOneAndUpdate(ctx, bson.M{"user_id": userID}, bson.M{"$set": set},
		options.FindOneAndUpdate().SetReturnDocument(options.After)).Decode(&user)
	if err != nil {
		pc.alert("/UpdatePreferences", "Error saving preferences", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Unable to save your preferences"})
		return
	}

	c.JSON(http.StatusOK, models.NewUserResponse(user))
}

// ---------------------------------------------------------------------------
// My reviews
// ---------------------------------------------------------------------------

// GetMyReviews lists the user's reviews (newest first) with the movie's title and poster.
// GET /api/v1/profile/reviews?page=1&limit=10
func (pc *ProfileController) GetMyReviews(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	page, err := strconv.Atoi(c.DefaultQuery("page", "1"))
	if err != nil || page < 1 {
		page = 1
	}
	if page > reviewsMaxPage {
		page = reviewsMaxPage
	}
	limit, err := strconv.Atoi(c.DefaultQuery("limit", "10"))
	if err != nil || limit < 1 {
		limit = 10
	}
	if limit > reviewsMaxLimit {
		limit = reviewsMaxLimit
	}

	reviewsCol := pc.db.Collection("reviews")
	total, err := reviewsCol.CountDocuments(ctx, bson.M{"user_id": userID})
	if err != nil {
		pc.alert("/GetMyReviews", "Error counting reviews", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}

	pipeline := mongo.Pipeline{
		{{Key: "$match", Value: bson.M{"user_id": userID}}},
		{{Key: "$sort", Value: bson.D{{Key: "updated_at", Value: -1}, {Key: "_id", Value: -1}}}},
		{{Key: "$skip", Value: int64((page - 1) * limit)}},
		{{Key: "$limit", Value: int64(limit)}},
		{{Key: "$lookup", Value: bson.M{
			"from":         "movies",
			"localField":   "imdb_id",
			"foreignField": "imdb_id",
			"as":           "movie",
			"pipeline": bson.A{bson.M{"$project": bson.M{
				"_id": 0, "title": 1, "poster_path": 1, "release_date": 1,
			}}},
		}}},
		{{Key: "$set", Value: bson.M{"movie": bson.M{"$first": "$movie"}}}},
	}

	cur, err := reviewsCol.Aggregate(ctx, pipeline)
	if err != nil {
		pc.alert("/GetMyReviews", "Error fetching reviews", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}

	var rows []struct {
		models.Review `bson:",inline"`
		Movie         *struct {
			Title       string `bson:"title" json:"title"`
			PosterPath  string `bson:"poster_path" json:"poster_path"`
			ReleaseDate string `bson:"release_date" json:"release_date"`
		} `bson:"movie"`
	}
	if err := cur.All(ctx, &rows); err != nil {
		pc.alert("/GetMyReviews", "Error decoding reviews", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}

	out := make([]gin.H, 0, len(rows))
	for i := range rows {
		dto := toReviewDTO(&rows[i].Review)
		out = append(out, gin.H{
			"id":         dto.ID,
			"imdb_id":    dto.ImdbID,
			"rating":     dto.Rating,
			"label":      dto.Label,
			"text":       dto.Text,
			"created_at": dto.CreatedAt,
			"updated_at": dto.UpdatedAt,
			"edited":     dto.Edited,
			"movie":      rows[i].Movie,
		})
	}

	c.JSON(http.StatusOK, gin.H{
		"reviews": out,
		"total":   total,
		"page":    page,
		"hasMore": int64(page*limit) < total,
	})
}

// ---------------------------------------------------------------------------
// Sessions (signed-in devices)
// ---------------------------------------------------------------------------

// GetSessions lists the devices the user is signed in on.
// GET /api/v1/profile/sessions
func (pc *ProfileController) GetSessions(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	sessions, err := pc.sessions.ListForUser(ctx, userID, c.GetString("sessionId"))
	if err != nil {
		pc.alert("/GetSessions", "Error listing sessions", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"sessions": sessions})
}

// RevokeSession signs out one device. Revoking the current session logs this browser out.
// DELETE /api/v1/profile/sessions/:session_id
func (pc *ProfileController) RevokeSession(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	id := c.Param("session_id")
	if err := pc.sessions.Revoke(ctx, id, userID); err != nil { // filter includes user_id: can't touch others' sessions
		pc.alert("/RevokeSession", "Error revoking session", userID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Unable to sign out that device"})
		return
	}

	current := id == c.GetString("sessionId")
	if current {
		clearAuthCookies(c)
	}
	c.JSON(http.StatusOK, gin.H{"message": "Signed out", "current": current})
}
