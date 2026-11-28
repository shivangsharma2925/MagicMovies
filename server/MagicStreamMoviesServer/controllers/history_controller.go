package controllers

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/database"
	dblogger "github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/logger"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/models"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/utilities"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

const (
	watchHistoryCollection = "watch_history"
	historyDefaultLimit    = 20
	historyMaxLimit        = 50
)

// ---------------------------------------------------------------------------
// Helpers used by the watchlist controller when a movie is marked (un)watched
// ---------------------------------------------------------------------------

// recordWatched adds the movie to the user's watch history, or refreshes watched_at if it
// is already there. The movie details are copied from the watchlist entry that was just
// marked watched, so the history entry still displays correctly after the movie is
// removed from the watchlist or the watchlist is deleted.
func recordWatched(ctx context.Context, db *database.MongoDB, userID string, watchListID primitive.ObjectID, imdbID string) error {
	var wl models.WatchList
	err := db.Collection("watchlist").FindOne(ctx,
		bson.M{"_id": watchListID, "user_id": userID, "movies.imdb_id": imdbID},
		options.FindOne().SetProjection(bson.M{"movies.$": 1}), // only the matching movie
	).Decode(&wl)
	if err != nil {
		return fmt.Errorf("load watchlist movie: %w", err)
	}
	if len(wl.Movies) == 0 {
		return errors.New("movie not found in watchlist")
	}
	m := wl.Movies[0]
	now := time.Now().UTC()

	_, err = db.Collection(watchHistoryCollection).UpdateOne(ctx,
		bson.M{"user_id": userID, "imdb_id": imdbID},
		bson.M{
			"$set": bson.M{
				"title":      m.Title,
				"poster":     m.Poster,
				"youtube_id": m.YouTubeID,
				"year":       m.Year,
				"watched_at": now,
			},
			"$setOnInsert": bson.M{"first_watched_at": now},
		},
		options.Update().SetUpsert(true),
	)

	// Two simultaneous upserts for the same movie can race; the unique index rejects the
	// second insert. The entry exists either way, so that is not an error.
	if mongo.IsDuplicateKeyError(err) {
		return nil
	}
	return err
}

// removeWatchedIfUnwatchedEverywhere removes the movie from history when the user marks it
// unwatched, but only if it is no longer marked watched in any of the user's other
// watchlists. Un-marking is treated as "I marked this by mistake".
func removeWatchedIfUnwatchedEverywhere(ctx context.Context, db *database.MongoDB, userID, imdbID string) error {
	stillWatched, err := db.Collection("watchlist").CountDocuments(ctx,
		bson.M{
			"user_id": userID,
			"movies":  bson.M{"$elemMatch": bson.M{"imdb_id": imdbID, "watched": true}},
		},
		options.Count().SetLimit(1),
	)
	if err != nil {
		return fmt.Errorf("check other watchlists: %w", err)
	}
	if stillWatched > 0 {
		return nil
	}

	_, err = db.Collection(watchHistoryCollection).DeleteOne(ctx, bson.M{"user_id": userID, "imdb_id": imdbID})
	return err
}

// ---------------------------------------------------------------------------
// History endpoints
// ---------------------------------------------------------------------------

type HistoryController struct {
	db       *database.MongoDB
	dbLogger *dblogger.DBLogger
}

func NewHistoryController(db *database.MongoDB, dbLogger *dblogger.DBLogger) *HistoryController {
	return &HistoryController{db: db, dbLogger: dbLogger}
}

// Cursor format: "<watched_at unix millis>_<_id hex>". watched_at alone is not unique,
// so _id breaks ties and no entry is skipped or repeated between pages.
func encodeHistoryCursor(h models.WatchHistory) string {
	return fmt.Sprintf("%d_%s", h.WatchedAt.UnixMilli(), h.Id.Hex())
}

func decodeHistoryCursor(cursor string) (time.Time, primitive.ObjectID, error) {
	ms, idHex, ok := strings.Cut(cursor, "_")
	if !ok {
		return time.Time{}, primitive.NilObjectID, errors.New("bad cursor")
	}
	millis, err := strconv.ParseInt(ms, 10, 64)
	if err != nil {
		return time.Time{}, primitive.NilObjectID, err
	}
	id, err := primitive.ObjectIDFromHex(idHex)
	if err != nil {
		return time.Time{}, primitive.NilObjectID, err
	}
	return time.UnixMilli(millis).UTC(), id, nil
}

// GetHistory returns the logged-in user's watched movies, most recently watched first.
// GET /api/v1/history?limit=20&cursor=<nextCursor from the previous page>
func (hc *HistoryController) GetHistory(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	limit, err := strconv.Atoi(c.DefaultQuery("limit", strconv.Itoa(historyDefaultLimit)))
	if err != nil || limit < 1 {
		limit = historyDefaultLimit
	}
	if limit > historyMaxLimit {
		limit = historyMaxLimit
	}

	filter := bson.M{"user_id": userID}

	if cursor := c.Query("cursor"); cursor != "" {
		at, id, err := decodeHistoryCursor(cursor)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid cursor"})
			return
		}
		filter["$or"] = bson.A{
			bson.M{"watched_at": bson.M{"$lt": at}},
			bson.M{"watched_at": at, "_id": bson.M{"$lt": id}},
		}
	}

	// Fetch one extra row to know whether another page exists.
	cur, err := hc.db.Collection(watchHistoryCollection).Find(ctx, filter,
		options.Find().
			SetSort(bson.D{{Key: "watched_at", Value: -1}, {Key: "_id", Value: -1}}).
			SetLimit(int64(limit+1)),
	)
	if err != nil {
		hc.dbLogger.Alerts("ERROR", "Error in fetching watch history", gin.H{
			"endpoint": "/GetHistory",
			"user_id":  userID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}
	defer cur.Close(ctx)

	history := []models.WatchHistory{}
	if err := cur.All(ctx, &history); err != nil {
		hc.dbLogger.Alerts("ERROR", "Error in decoding watch history", gin.H{
			"endpoint": "/GetHistory",
			"user_id":  userID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}

	hasMore := len(history) > limit
	if hasMore {
		history = history[:limit]
	}

	nextCursor := ""
	if hasMore {
		nextCursor = encodeHistoryCursor(history[len(history)-1])
	}

	c.JSON(http.StatusOK, gin.H{
		"history":    history,
		"nextCursor": nextCursor,
		"hasMore":    hasMore,
	})
}

// RemoveFromHistory deletes one movie from the user's history. It only touches history;
// the movie's watched flag in any watchlist is left as it is.
// DELETE /api/v1/history/:imdb_id
func (hc *HistoryController) RemoveFromHistory(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	imdbID := c.Param("imdb_id")

	res, err := hc.db.Collection(watchHistoryCollection).DeleteOne(ctx, bson.M{"user_id": userID, "imdb_id": imdbID})
	if err != nil {
		hc.dbLogger.Alerts("ERROR", "Error in removing movie from watch history", gin.H{
			"endpoint": "/RemoveFromHistory",
			"user_id":  userID,
			"movie_id": imdbID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Something went wrong, try again!"})
		return
	}

	if res.DeletedCount == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Movie is not in your history"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Removed from history"})
}
