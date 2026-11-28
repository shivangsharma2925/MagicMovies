package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

// WatchHistory is one movie a user has watched. There is exactly one document per
// (user_id, imdb_id), enforced by a unique index, no matter how many watchlists the
// movie is marked watched in. It is independent of watchlists: removing the movie from
// a watchlist, or deleting the watchlist, keeps the history entry.
type WatchHistory struct {
	Id             primitive.ObjectID `bson:"_id,omitempty"    json:"id"`
	UserId         string             `bson:"user_id"          json:"-"`
	ImdbID         string             `bson:"imdb_id"          json:"imdb_id"`
	Title          string             `bson:"title"            json:"title"`
	Poster         string             `bson:"poster"           json:"poster"`
	YouTubeID      string             `bson:"youtube_id"       json:"youtube_id"`
	Year           string             `bson:"year"             json:"year"`
	FirstWatchedAt time.Time          `bson:"first_watched_at" json:"first_watched_at"`
	WatchedAt      time.Time          `bson:"watched_at"       json:"watched_at"` // most recent time it was marked watched
}
