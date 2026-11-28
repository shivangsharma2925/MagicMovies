package controllers

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/database"
	dblogger "github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/logger"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/models"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/services"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/utilities"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo/options"
)

const (
	reviewsDefaultLimit = 10
	reviewsMaxLimit     = 20
	reviewsMaxPage      = 500
	reviewMaxBodyBytes  = 32 << 10 // 32 KB, plenty for 2,000 characters of text
)

type ReviewController struct {
	db       *database.MongoDB
	dbLogger *dblogger.DBLogger
	reviews  *services.ReviewService
}

func NewReviewController(db *database.MongoDB, dbLogger *dblogger.DBLogger, reviews *services.ReviewService) *ReviewController {
	return &ReviewController{db: db, dbLogger: dbLogger, reviews: reviews}
}

// reviewDTO is what the API returns for a review: the stored fields plus the rating's
// label and whether it was edited after being posted.
type reviewDTO struct {
	models.Review
	Label  string `json:"label"`
	Edited bool   `json:"edited"`
}

func toReviewDTO(r *models.Review) *reviewDTO {
	if r == nil {
		return nil
	}
	return &reviewDTO{
		Review: *r,
		Label:  services.RatingLabel(r.Rating),
		Edited: r.UpdatedAt.Sub(r.CreatedAt) > 5*time.Second,
	}
}

// publicName returns "First L." so reviews show a friendly name without the full surname.
func publicName(first, last string) string {
	first = strings.TrimSpace(first)
	last = strings.TrimSpace(last)
	if first == "" {
		return "Movie fan"
	}
	if last == "" {
		return first
	}
	initial, _ := utf8.DecodeRuneInString(last)
	return first + " " + strings.ToUpper(string(initial)) + "."
}

// GetMovieReviews lists a movie's written reviews. Public.
// GET /api/v1/movie/:imdb_id/reviews?sort=recent|highest|lowest&rating=0-5&page=1&limit=10
func (rc *ReviewController) GetMovieReviews(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	imdbID := c.Param("imdb_id")

	sort := c.DefaultQuery("sort", "recent")
	if sort != "recent" && sort != "highest" && sort != "lowest" {
		sort = "recent"
	}

	rating, err := strconv.Atoi(c.DefaultQuery("rating", "0"))
	if err != nil || rating < 0 || rating > 5 {
		rating = 0
	}

	page, err := strconv.Atoi(c.DefaultQuery("page", "1"))
	if err != nil || page < 1 {
		page = 1
	}
	if page > reviewsMaxPage {
		page = reviewsMaxPage
	}

	limit, err := strconv.Atoi(c.DefaultQuery("limit", strconv.Itoa(reviewsDefaultLimit)))
	if err != nil || limit < 1 {
		limit = reviewsDefaultLimit
	}
	if limit > reviewsMaxLimit {
		limit = reviewsMaxLimit
	}

	reviews, total, err := rc.reviews.List(ctx, imdbID, services.ListParams{
		Sort: sort, Rating: rating, Page: page, Limit: limit,
	})
	if err != nil {
		rc.dbLogger.Alerts("ERROR", "Error in fetching reviews", gin.H{
			"endpoint": "/GetMovieReviews",
			"movie_id": imdbID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}

	out := make([]*reviewDTO, 0, len(reviews))
	for i := range reviews {
		out = append(out, toReviewDTO(&reviews[i]))
	}

	c.JSON(http.StatusOK, gin.H{
		"reviews": out,
		"total":   total,
		"page":    page,
		"hasMore": int64(page*limit) < total,
	})
}

// GetMyReview returns the logged-in user's review of the movie, or null.
// GET /api/v1/movie/:imdb_id/reviews/me
func (rc *ReviewController) GetMyReview(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	imdbID := c.Param("imdb_id")

	review, err := rc.reviews.GetMine(ctx, imdbID, userID)
	if err != nil {
		rc.dbLogger.Alerts("ERROR", "Error in fetching user review", gin.H{
			"endpoint": "/GetMyReview",
			"movie_id": imdbID,
			"user_id":  userID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"review": toReviewDTO(review)})
}

// UpsertMyReview creates or updates the logged-in user's review of the movie.
// PUT /api/v1/movie/:imdb_id/reviews/me   body: {"rating": 1-5, "text": "optional"}
func (rc *ReviewController) UpsertMyReview(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}
	role, _ := utilities.GetRolefromContect(c)

	imdbID := c.Param("imdb_id")

	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, reviewMaxBodyBytes)

	var req struct {
		Rating *int   `json:"rating"`
		Text   string `json:"text"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid request"})
		return
	}
	if req.Rating == nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Please choose a rating"})
		return
	}

	// Snapshot the display name with the review so listing reviews never needs a user lookup.
	var user models.User
	err = rc.db.Collection("users").FindOne(ctx, bson.M{"user_id": userID},
		options.FindOne().SetProjection(bson.M{"_id": 0, "first_name": 1, "last_name": 1}),
	).Decode(&user)
	if err != nil {
		rc.dbLogger.Alerts("ERROR", "Error in fetching user for review", gin.H{
			"endpoint": "/UpsertMyReview",
			"user_id":  userID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}

	review, community, err := rc.reviews.Upsert(ctx, imdbID, userID, publicName(user.FirstName, user.LastName), role == "ADMIN", *req.Rating, req.Text)
	switch {
	case errors.Is(err, services.ErrInvalidRating), errors.Is(err, services.ErrReviewTooLong):
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	case errors.Is(err, services.ErrMovieNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": "Movie not found"})
		return
	case err != nil && review == nil:
		rc.dbLogger.Alerts("ERROR", "Error in saving review", gin.H{
			"endpoint": "/UpsertMyReview",
			"movie_id": imdbID,
			"user_id":  userID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Unable to save your review, try again!"})
		return
	case err != nil:
		// The review is saved; only the aggregate refresh failed. It self-corrects on the next review.
		rc.dbLogger.Alerts("ERROR", "Error in recomputing community rating", gin.H{
			"endpoint": "/UpsertMyReview",
			"movie_id": imdbID,
			"error":    err.Error(),
		})
	}

	rc.dbLogger.Log("REVIEW", "Review saved", gin.H{
		"endpoint": "/UpsertMyReview",
		"movie_id": imdbID,
		"user_id":  userID,
		"rating":   review.Rating,
	})

	c.JSON(http.StatusOK, gin.H{
		"review":           toReviewDTO(review),
		"community_rating": community,
	})
}

// DeleteMyReview deletes the logged-in user's review of the movie.
// DELETE /api/v1/movie/:imdb_id/reviews/me
func (rc *ReviewController) DeleteMyReview(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	imdbID := c.Param("imdb_id")

	community, err := rc.reviews.Delete(ctx, imdbID, userID)
	if errors.Is(err, services.ErrReviewNotFound) {
		c.JSON(http.StatusNotFound, gin.H{"error": "You have not reviewed this movie"})
		return
	}
	if errors.Is(err, services.ErrRatingRefresh) {
		// Deleted; only the aggregate refresh failed. It self-corrects on the next review change.
		rc.dbLogger.Alerts("ERROR", "Error in recomputing community rating", gin.H{
			"endpoint": "/DeleteMyReview",
			"movie_id": imdbID,
			"error":    err.Error(),
		})
		err = nil
	}
	if err != nil {
		rc.dbLogger.Alerts("ERROR", "Error in deleting review", gin.H{
			"endpoint": "/DeleteMyReview",
			"movie_id": imdbID,
			"user_id":  userID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Unable to delete your review, try again!"})
		return
	}

	rc.dbLogger.Log("REVIEW", "Review deleted", gin.H{
		"endpoint": "/DeleteMyReview",
		"movie_id": imdbID,
		"user_id":  userID,
	})

	c.JSON(http.StatusOK, gin.H{
		"message":          "Review deleted",
		"community_rating": community,
	})
}
