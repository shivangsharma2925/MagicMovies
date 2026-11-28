package database

import (
	"context"
	"log/slog"
	"time"
)

func InitDB(db *MongoDB, logger *slog.Logger) error {

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	// Call all index functions here
	if err := createTTLIndex(ctx, db); err != nil {
		logger.Error("TTL index creation failed", "error", err)
		return err
	}

	if err := createSessionIndexes(ctx, db); err != nil {
		logger.Error("Session index creation failed", "error", err)
		return err
	}

	if err := createWatchHistoryIndexes(ctx, db); err != nil {
		logger.Error("Watch history index creation failed", "error", err)
		return err
	}

	if err := createReviewIndexes(ctx, db); err != nil {
		logger.Error("Review index creation failed", "error", err)
		return err
	}

	if err := createAvatarIndexes(ctx, db); err != nil {
		logger.Error("Avatar index creation failed", "error", err)
		return err
	}

	logger.Info("Database initialization completed")
	return nil
}
