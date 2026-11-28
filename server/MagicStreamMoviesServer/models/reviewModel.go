package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

// Review is one user's rating (and optional written review) of one movie.
// A unique index on (imdb_id, user_id) allows exactly one review per user per movie.
type Review struct {
	ID        primitive.ObjectID `bson:"_id,omitempty" json:"id"`
	ImdbID    string             `bson:"imdb_id"       json:"imdb_id"`
	UserID    string             `bson:"user_id"       json:"-"` // never exposed publicly
	UserName  string             `bson:"user_name"     json:"user_name"`
	IsAdmin   bool               `bson:"is_admin"      json:"is_admin"`
	Rating    int                `bson:"rating"        json:"rating"` // 1 (Terrible) .. 5 (Excellent)
	Text      string             `bson:"text"          json:"text"`   // optional, max 2,000 characters
	CreatedAt time.Time          `bson:"created_at"    json:"created_at"`
	UpdatedAt time.Time          `bson:"updated_at"    json:"updated_at"`
}

// CommunityRating is the aggregate of all user ratings, stored on the movie document
// so the movie page can show it without scanning reviews. It is recomputed from the
// reviews collection after every create, edit or delete.
type CommunityRating struct {
	Average      float64        `bson:"average"       json:"average"`      // rounded to 1 decimal, e.g. 4.4
	Count        int            `bson:"count"         json:"count"`        // number of ratings
	ReviewCount  int            `bson:"review_count"  json:"review_count"` // ratings that include written text
	Label        string         `bson:"label"         json:"label"`        // Excellent / Good / Okay / Bad / Terrible
	Distribution map[string]int `bson:"distribution"  json:"distribution"` // "1".."5" -> count
	UpdatedAt    time.Time      `bson:"updated_at"    json:"updated_at"`
}
