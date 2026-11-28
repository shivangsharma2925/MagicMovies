package services

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/database"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/models"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/utilities"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

const (
	// A session can never live longer than this, no matter how often it is refreshed.
	SessionAbsoluteLifetime = 30 * 24 * time.Hour

	// Two tabs refreshing at the same moment both send the same old token. The one that loses
	// the race is told "already refreshed" (it gets no new tokens) instead of being treated as theft.
	RotationGracePeriod = 30 * time.Second
)

var (
	ErrSessionNotFound   = errors.New("session not found, revoked or expired")
	ErrTokenReuse        = errors.New("refresh token reuse detected")
	ErrConcurrentRefresh = errors.New("session was just refreshed by another request")
)

type SessionService struct {
	col *mongo.Collection
}

func NewSessionService(db *database.MongoDB) *SessionService {
	return &SessionService{col: db.Collection("sessions")}
}

// HashToken returns the SHA-256 hex digest of a token. Only hashes are stored, so a
// database leak does not hand out usable refresh tokens.
func HashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func hashesEqual(a, b string) bool {
	if a == "" || b == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

// NewSessionID returns a random (crypto/rand backed) UUIDv4.
func NewSessionID() string {
	return uuid.NewString()
}

func minTime(a, b time.Time) time.Time {
	if a.Before(b) {
		return a
	}
	return b
}

// Create stores a new session for a freshly issued refresh token.
func (s *SessionService) Create(ctx context.Context, sessionID, userID, refreshToken, ip, userAgent string) error {
	now := time.Now().UTC()
	absolute := now.Add(SessionAbsoluteLifetime)

	if len(userAgent) > 256 {
		userAgent = userAgent[:256]
	}

	_, err := s.col.InsertOne(ctx, models.Session{
		ID:                sessionID,
		UserID:            userID,
		TokenHash:         HashToken(refreshToken),
		RotatedAt:         now,
		CreatedAt:         now,
		LastUsedAt:        now,
		ExpiresAt:         minTime(now.Add(utilities.RefreshTokenTTL), absolute),
		AbsoluteExpiresAt: absolute,
		IP:                ip,
		UserAgent:         userAgent,
	})
	return err
}

// IsActive reports whether the session exists, belongs to userID and has not expired.
// Used by the auth middleware so revoking a session also kills its access tokens immediately.
func (s *SessionService) IsActive(ctx context.Context, sessionID, userID string) (bool, error) {
	if sessionID == "" || userID == "" {
		return false, nil
	}

	err := s.col.FindOne(ctx,
		bson.M{
			"_id":     sessionID,
			"user_id": userID,
			// TTL deletion runs about once a minute, so check expiry explicitly too
			"expires_at": bson.M{"$gt": time.Now().UTC()},
		},
		options.FindOne().SetProjection(bson.M{"_id": 1}),
	).Err()

	if errors.Is(err, mongo.ErrNoDocuments) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return true, nil
}

// Rotate swaps the session's current refresh token (oldToken) for newToken.
//
// It succeeds only if oldToken is the exact token currently stored for the session. Otherwise:
//   - ErrSessionNotFound:   session revoked (logout, password reset, account deletion) or expired
//   - ErrConcurrentRefresh: oldToken was replaced within the last RotationGracePeriod (parallel tabs)
//   - ErrTokenReuse:        an older, already-rotated token was presented. Someone holds a copy of
//     a token they should not have, so the whole session is revoked.
func (s *SessionService) Rotate(ctx context.Context, sessionID, userID, oldToken, newToken string) error {
	now := time.Now().UTC()
	oldHash := HashToken(oldToken)

	var sess models.Session
	err := s.col.FindOne(ctx, bson.M{"_id": sessionID, "user_id": userID}).Decode(&sess)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return ErrSessionNotFound
	}
	if err != nil {
		return err
	}

	if !now.Before(sess.ExpiresAt) || !now.Before(sess.AbsoluteExpiresAt) {
		_ = s.Revoke(ctx, sessionID, userID)
		return ErrSessionNotFound
	}

	if hashesEqual(sess.TokenHash, oldHash) {
		// Compare-and-swap: the filter on token_hash makes this atomic, so if two requests
		// race with the same token only one of them can win.
		res, err := s.col.UpdateOne(ctx,
			bson.M{"_id": sessionID, "user_id": userID, "token_hash": oldHash},
			bson.M{"$set": bson.M{
				"token_hash":      HashToken(newToken),
				"prev_token_hash": oldHash,
				"rotated_at":      now,
				"last_used_at":    now,
				"expires_at":      minTime(now.Add(utilities.RefreshTokenTTL), sess.AbsoluteExpiresAt),
			}},
		)
		if err != nil {
			return err
		}
		if res.MatchedCount == 1 {
			return nil
		}

		// Lost the race to a parallel request that rotated the same token a moment ago.
		return ErrConcurrentRefresh
	}

	if hashesEqual(sess.PrevTokenHash, oldHash) && now.Sub(sess.RotatedAt) <= RotationGracePeriod {
		return ErrConcurrentRefresh
	}

	// The token is valid (signature OK, not expired) but is not the current one: it was
	// already used. That only happens if the token was copied, so revoke the session.
	_ = s.Revoke(ctx, sessionID, userID)
	return ErrTokenReuse
}

// Revoke deletes a single session (logout on one device).
func (s *SessionService) Revoke(ctx context.Context, sessionID, userID string) error {
	_, err := s.col.DeleteOne(ctx, bson.M{"_id": sessionID, "user_id": userID})
	return err
}

// RevokeAllForUser deletes every session of a user (logout everywhere, password reset, account deletion).
func (s *SessionService) RevokeAllForUser(ctx context.Context, userID string) (int64, error) {
	res, err := s.col.DeleteMany(ctx, bson.M{"user_id": userID})
	if err != nil {
		return 0, err
	}
	return res.DeletedCount, nil
}

// SessionInfo is what the account page shows about a signed-in device. It never includes token hashes.
type SessionInfo struct {
	ID         string    `json:"id"`
	CreatedAt  time.Time `json:"created_at"`
	LastUsedAt time.Time `json:"last_used_at"`
	IP         string    `json:"ip"`
	UserAgent  string    `json:"user_agent"`
	Current    bool      `json:"current"`
}

// ListForUser returns the user's active sessions, most recently used first.
func (s *SessionService) ListForUser(ctx context.Context, userID, currentSessionID string) ([]SessionInfo, error) {
	cur, err := s.col.Find(ctx,
		bson.M{"user_id": userID, "expires_at": bson.M{"$gt": time.Now().UTC()}},
		options.Find().
			SetSort(bson.D{{Key: "last_used_at", Value: -1}}).
			SetLimit(50).
			SetProjection(bson.M{"token_hash": 0, "prev_token_hash": 0}),
	)
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)

	var sessions []models.Session
	if err := cur.All(ctx, &sessions); err != nil {
		return nil, err
	}

	out := make([]SessionInfo, 0, len(sessions))
	for _, sess := range sessions {
		out = append(out, SessionInfo{
			ID:         sess.ID,
			CreatedAt:  sess.CreatedAt,
			LastUsedAt: sess.LastUsedAt,
			IP:         sess.IP,
			UserAgent:  sess.UserAgent,
			Current:    sess.ID == currentSessionID,
		})
	}
	return out, nil
}

// RevokeAllExcept signs the user out everywhere except the given session (used after a password change).
func (s *SessionService) RevokeAllExcept(ctx context.Context, userID, keepSessionID string) (int64, error) {
	res, err := s.col.DeleteMany(ctx, bson.M{"user_id": userID, "_id": bson.M{"$ne": keepSessionID}})
	if err != nil {
		return 0, err
	}
	return res.DeletedCount, nil
}
