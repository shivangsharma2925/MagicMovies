package services

import (
	"context"
	"errors"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/database"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/models"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

const (
	ReviewMaxLength = 2000

	reviewCollectionName = "reviews"
	movieCollectionName  = "movies"
)

// RatingLabels maps the 1-5 community rating to the same names used by the editorial ranking.
var RatingLabels = map[int]string{
	5: "Excellent",
	4: "Good",
	3: "Okay",
	2: "Bad",
	1: "Terrible",
}

var (
	ErrInvalidRating  = errors.New("rating must be a whole number from 1 to 5")
	ErrReviewTooLong  = fmt.Errorf("review must be at most %d characters", ReviewMaxLength)
	ErrMovieNotFound  = errors.New("movie not found")
	ErrReviewNotFound = errors.New("review not found")

	// ErrRatingRefresh means the review change was saved but the movie's community rating
	// could not be recomputed. The rating self-corrects on the next review change.
	ErrRatingRefresh = errors.New("community rating refresh failed")
)

// RatingLabel returns the label for a whole-number rating.
func RatingLabel(rating int) string {
	return RatingLabels[rating]
}

// CommunityLabel returns the label for an average, rounding half up (4.4 -> Good, 4.5 -> Excellent).
func CommunityLabel(average float64) string {
	r := int(math.Floor(average + 0.5))
	if r < 1 {
		r = 1
	}
	if r > 5 {
		r = 5
	}
	return RatingLabels[r]
}

var excessBlankLines = regexp.MustCompile(`\n{3,}`)

// NormalizeReviewText trims the text, normalises line endings, removes control characters
// (keeping newlines and tabs), collapses runs of blank lines and enforces the length limit.
// Length is counted in characters (runes), so emojis count as one.
func NormalizeReviewText(text string) (string, error) {
	text = strings.ReplaceAll(text, "\r\n", "\n")
	text = strings.Map(func(r rune) rune {
		if r == '\n' || r == '\t' {
			return r
		}
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, text)
	text = excessBlankLines.ReplaceAllString(text, "\n\n")
	text = strings.TrimSpace(text)

	if utf8.RuneCountInString(text) > ReviewMaxLength {
		return "", ErrReviewTooLong
	}
	return text, nil
}

type ReviewService struct {
	db *database.MongoDB
}

func NewReviewService(db *database.MongoDB) *ReviewService {
	return &ReviewService{db: db}
}

func (s *ReviewService) reviews() *mongo.Collection { return s.db.Collection(reviewCollectionName) }
func (s *ReviewService) movies() *mongo.Collection  { return s.db.Collection(movieCollectionName) }

// Upsert creates the user's review of a movie, or replaces it if one already exists, then
// refreshes the movie's community rating.
func (s *ReviewService) Upsert(ctx context.Context, imdbID, userID, userName string, isAdmin bool, rating int, text string) (*models.Review, *models.CommunityRating, error) {
	if rating < 1 || rating > 5 {
		return nil, nil, ErrInvalidRating
	}

	text, err := NormalizeReviewText(text)
	if err != nil {
		return nil, nil, err
	}

	exists, err := s.movies().CountDocuments(ctx, bson.M{"imdb_id": imdbID}, options.Count().SetLimit(1))
	if err != nil {
		return nil, nil, err
	}
	if exists == 0 {
		return nil, nil, ErrMovieNotFound
	}

	now := time.Now().UTC()
	filter := bson.M{"imdb_id": imdbID, "user_id": userID}
	update := bson.M{
		"$set": bson.M{
			"rating":     rating,
			"text":       text,
			"user_name":  userName,
			"is_admin":   isAdmin,
			"updated_at": now,
		},
		"$setOnInsert": bson.M{"created_at": now},
	}
	opts := options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After)

	var review models.Review
	err = s.reviews().FindOneAndUpdate(ctx, filter, update, opts).Decode(&review)

	// Two simultaneous first-time submissions can both try to insert; the unique index
	// rejects one. Retrying turns it into an update of the review that won.
	if mongo.IsDuplicateKeyError(err) {
		err = s.reviews().FindOneAndUpdate(ctx, filter, update, opts).Decode(&review)
	}
	if err != nil {
		return nil, nil, err
	}

	community, err := s.RecomputeCommunityRating(ctx, imdbID)
	if err != nil {
		return &review, nil, err
	}
	return &review, community, nil
}

// Delete removes the user's review of a movie and refreshes the community rating.
func (s *ReviewService) Delete(ctx context.Context, imdbID, userID string) (*models.CommunityRating, error) {
	res, err := s.reviews().DeleteOne(ctx, bson.M{"imdb_id": imdbID, "user_id": userID})
	if err != nil {
		return nil, err
	}
	if res.DeletedCount == 0 {
		return nil, ErrReviewNotFound
	}

	community, err := s.RecomputeCommunityRating(ctx, imdbID)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrRatingRefresh, err)
	}
	return community, nil
}

// GetMine returns the user's review of a movie, or nil if they have not reviewed it.
func (s *ReviewService) GetMine(ctx context.Context, imdbID, userID string) (*models.Review, error) {
	var review models.Review
	err := s.reviews().FindOne(ctx, bson.M{"imdb_id": imdbID, "user_id": userID}).Decode(&review)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &review, nil
}

// ListParams controls which written reviews are returned for a movie.
type ListParams struct {
	Sort   string // "recent" (default), "highest", "lowest"
	Rating int    // 0 = all, 1..5 = only that rating
	Page   int    // 1-based
	Limit  int
}

// List returns one page of a movie's written reviews (ratings without text only count
// towards the average) and the total number that match.
func (s *ReviewService) List(ctx context.Context, imdbID string, p ListParams) ([]models.Review, int64, error) {
	filter := bson.M{"imdb_id": imdbID, "text": bson.M{"$ne": ""}}
	if p.Rating >= 1 && p.Rating <= 5 {
		filter["rating"] = p.Rating
	}

	sort := bson.D{{Key: "created_at", Value: -1}, {Key: "_id", Value: -1}}
	switch p.Sort {
	case "highest":
		sort = bson.D{{Key: "rating", Value: -1}, {Key: "created_at", Value: -1}, {Key: "_id", Value: -1}}
	case "lowest":
		sort = bson.D{{Key: "rating", Value: 1}, {Key: "created_at", Value: -1}, {Key: "_id", Value: -1}}
	}

	total, err := s.reviews().CountDocuments(ctx, filter)
	if err != nil {
		return nil, 0, err
	}

	cur, err := s.reviews().Find(ctx, filter, options.Find().
		SetSort(sort).
		SetSkip(int64((p.Page-1)*p.Limit)).
		SetLimit(int64(p.Limit)))
	if err != nil {
		return nil, 0, err
	}
	defer cur.Close(ctx)

	reviews := []models.Review{}
	if err := cur.All(ctx, &reviews); err != nil {
		return nil, 0, err
	}
	return reviews, total, nil
}

// RecomputeCommunityRating rebuilds the movie's community rating from the reviews collection
// and stores it on the movie. Recomputing (instead of incrementing counters) keeps the value
// self-correcting: any drift is fixed by the next review.
// Returns nil when the movie has no ratings.
func (s *ReviewService) RecomputeCommunityRating(ctx context.Context, imdbID string) (*models.CommunityRating, error) {
	pipeline := mongo.Pipeline{
		{{Key: "$match", Value: bson.M{"imdb_id": imdbID}}},
		{{Key: "$group", Value: bson.M{
			"_id":   "$rating",
			"count": bson.M{"$sum": 1},
			"with_text": bson.M{"$sum": bson.M{
				"$cond": bson.A{bson.M{"$gt": bson.A{bson.M{"$strLenCP": "$text"}, 0}}, 1, 0},
			}},
		}}},
	}

	cur, err := s.reviews().Aggregate(ctx, pipeline)
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)

	var groups []struct {
		Rating   int `bson:"_id"`
		Count    int `bson:"count"`
		WithText int `bson:"with_text"`
	}
	if err := cur.All(ctx, &groups); err != nil {
		return nil, err
	}

	distribution := map[string]int{"1": 0, "2": 0, "3": 0, "4": 0, "5": 0}
	count, sum, withText := 0, 0, 0
	for _, g := range groups {
		if g.Rating < 1 || g.Rating > 5 {
			continue
		}
		distribution[strconv.Itoa(g.Rating)] = g.Count
		count += g.Count
		sum += g.Rating * g.Count
		withText += g.WithText
	}

	if count == 0 {
		_, err := s.movies().UpdateOne(ctx, bson.M{"imdb_id": imdbID}, bson.M{"$unset": bson.M{"community_rating": ""}})
		return nil, err
	}

	average := math.Round(float64(sum)/float64(count)*10) / 10
	community := &models.CommunityRating{
		Average:      average,
		Count:        count,
		ReviewCount:  withText,
		Label:        CommunityLabel(average),
		Distribution: distribution,
		UpdatedAt:    time.Now().UTC(),
	}

	_, err = s.movies().UpdateOne(ctx, bson.M{"imdb_id": imdbID}, bson.M{"$set": bson.M{"community_rating": community}})
	if err != nil {
		return nil, err
	}
	return community, nil
}

// DeleteAllByUser removes every review written by a user (account deletion) and refreshes
// the community rating of each affected movie.
func (s *ReviewService) DeleteAllByUser(ctx context.Context, userID string) error {
	ids, err := s.reviews().Distinct(ctx, "imdb_id", bson.M{"user_id": userID})
	if err != nil {
		return err
	}

	if _, err := s.reviews().DeleteMany(ctx, bson.M{"user_id": userID}); err != nil {
		return err
	}

	var firstErr error
	for _, id := range ids {
		imdbID, ok := id.(string)
		if !ok {
			continue
		}
		if _, err := s.RecomputeCommunityRating(ctx, imdbID); err != nil && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}
