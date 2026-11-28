package models

import "time"

// Session is one logged-in device/browser. Each refresh token belongs to exactly one session,
// and only the SHA-256 hash of the *current* refresh token is stored. Deleting the session
// document instantly invalidates both the refresh token and every access token tied to it.
type Session struct {
	ID                string    `bson:"_id"`                 // session id, also the refresh token's "jti" and the access token's "SessionId"
	UserID            string    `bson:"user_id"`             // owner
	TokenHash         string    `bson:"token_hash"`          // hash of the only refresh token currently allowed
	PrevTokenHash     string    `bson:"prev_token_hash"`     // hash of the token it replaced (used for the concurrent-refresh grace window)
	RotatedAt         time.Time `bson:"rotated_at"`          // when the token was last rotated
	CreatedAt         time.Time `bson:"created_at"`          // login time
	LastUsedAt        time.Time `bson:"last_used_at"`        // last successful refresh
	ExpiresAt         time.Time `bson:"expires_at"`          // sliding expiry (TTL index deletes the document after this)
	AbsoluteExpiresAt time.Time `bson:"absolute_expires_at"` // hard cap, the session can never be extended past this
	IP                string    `bson:"ip"`                  // IP at login (audit only)
	UserAgent         string    `bson:"user_agent"`          // browser at login (audit only)
}
