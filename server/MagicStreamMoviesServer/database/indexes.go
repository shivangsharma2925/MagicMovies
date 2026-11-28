package database

import (
	"context"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

func createTTLIndex(ctx context.Context, db *MongoDB) error {
	logsLollection := db.Collection("logs")
	AlertsCollection := db.Collection("alerts")
	moviesCollection := db.Collection("movies")
	jobsCollection := db.Collection("jobs")

	logsIndex := mongo.IndexModel{
		Keys: bson.M{"timestamp": 1},
		Options: options.Index().
			SetExpireAfterSeconds(3600).
			SetName("logs_ttl_index"),
	}

	alertsIndex := mongo.IndexModel{
		Keys: bson.M{"timestamp": 1},
		Options: options.Index().
			SetExpireAfterSeconds(129600).
			SetName("alerts_ttl_index"),
	}

	moviesIndex := mongo.IndexModel{
		Keys: bson.M{"imdb_id": 1},
		Options: options.Index().
			SetUnique(true).
			SetName("movies_unique_imdbID"),
	}

	// normalizedTitleIndex := mongo.IndexModel{
	// 	Keys: bson.M{
	// 		"title_normalized": 1,
	// 	},
	// 	Options: options.Index().
	// 		SetName("movies_normalized_title"),
	// }

	// searchTokensIndex := mongo.IndexModel{
	// 	Keys: bson.M{
	// 		"search_tokens": 1,
	// 	},
	// 	Options: options.Index().
	// 		SetName("movies_search_tokens"),
	// }

	jobsIndex := mongo.IndexModel{
		Keys: bson.M{"imdb_id": 1},
		Options: options.Index().
			SetUnique(true).
			SetName("jobs_unique_imdbID"),
	}

	_, err := AlertsCollection.Indexes().CreateOne(ctx, alertsIndex)
	_, err = logsLollection.Indexes().CreateOne(ctx, logsIndex)
	_, err = moviesCollection.Indexes().CreateMany(ctx, []mongo.IndexModel{moviesIndex})
	_, err = jobsCollection.Indexes().CreateOne(ctx, jobsIndex)

	return err
}

// sessions: the TTL index removes a session document as soon as it expires,
// and the user_id index makes "log out everywhere" a single indexed delete.
func createSessionIndexes(ctx context.Context, db *MongoDB) error {
	_, err := db.Collection("sessions").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys: bson.M{"expires_at": 1},
			Options: options.Index().
				SetExpireAfterSeconds(0).
				SetName("sessions_ttl_expires_at"),
		},
		{
			Keys:    bson.M{"user_id": 1},
			Options: options.Index().SetName("sessions_user_id"),
		},
	})
	return err
}

// watch_history: one entry per user per movie (unique), plus the index the history page
// uses to list a user's movies newest first.
func createWatchHistoryIndexes(ctx context.Context, db *MongoDB) error {
	_, err := db.Collection("watch_history").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "user_id", Value: 1}, {Key: "imdb_id", Value: 1}},
			Options: options.Index().SetUnique(true).SetName("watch_history_user_movie_unique"),
		},
		{
			Keys:    bson.D{{Key: "user_id", Value: 1}, {Key: "watched_at", Value: -1}, {Key: "_id", Value: -1}},
			Options: options.Index().SetName("watch_history_user_recent"),
		},
	})
	return err
}

// reviews: one review per user per movie (unique), the indexes behind the movie page's
// "recent" and "by rating" lists, and user_id for account deletion.
func createReviewIndexes(ctx context.Context, db *MongoDB) error {
	_, err := db.Collection("reviews").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "imdb_id", Value: 1}, {Key: "user_id", Value: 1}},
			Options: options.Index().SetUnique(true).SetName("reviews_movie_user_unique"),
		},
		{
			Keys:    bson.D{{Key: "imdb_id", Value: 1}, {Key: "created_at", Value: -1}, {Key: "_id", Value: -1}},
			Options: options.Index().SetName("reviews_movie_recent"),
		},
		{
			Keys:    bson.D{{Key: "imdb_id", Value: 1}, {Key: "rating", Value: -1}, {Key: "created_at", Value: -1}},
			Options: options.Index().SetName("reviews_movie_rating"),
		},
		{
			Keys:    bson.M{"user_id": 1},
			Options: options.Index().SetName("reviews_user_id"),
		},
	})
	return err
}

// avatars: looked up by user when replacing or deleting a profile picture.
func createAvatarIndexes(ctx context.Context, db *MongoDB) error {
	_, err := db.Collection("avatars").Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys:    bson.M{"user_id": 1},
		Options: options.Index().SetName("avatars_user_id"),
	})
	return err
}
