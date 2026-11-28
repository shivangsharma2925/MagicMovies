package models

import (
	"time"

	"github.com/golang-jwt/jwt/v5"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

type User struct {
	ID              primitive.ObjectID `bson:"_id,omitempty" json:"_id"`
	UserID          string             `bson:"user_id" json:"user_id"`
	FirstName       string             `bson:"first_name" json:"first_name" validate:"required,min=2,max=100"`
	LastName        string             `bson:"last_name" json:"last_name" validate:"required,min=2,max=100"`
	Email           string             `bson:"email" json:"email" validate:"required,email"`
	IsVerified      bool               `bson:"is_verified" json:"is_verified"`
	Role            string             `bson:"role" json:"role"`
	Password        string             `bson:"password" json:"password" validate:"required,min=6"`
	CreatedAt       time.Time          `bson:"created_at" json:"created_at"`
	UpdatedAt       time.Time          `bson:"updated_at" json:"updated_at"`
	FavouriteGenres []Genre            `bson:"favourite_genres" json:"favourite_genres" validate:"required,dive"`

	// Server-managed fields. json:"-" so they can never be set from a request body (e.g. at registration).
	AvatarID        string          `bson:"avatar_id,omitempty" json:"-"`
	LastLoginAt     *time.Time      `bson:"last_login_at,omitempty" json:"-"`
	PreviousLoginAt *time.Time      `bson:"previous_login_at,omitempty" json:"-"`
	Preferences     UserPreferences `bson:"preferences" json:"-"`
}

// UserPreferences are account-level settings that follow the user across devices.
// (Theme is per-device and lives in the browser.)
type UserPreferences struct {
	Language        string `bson:"language,omitempty" json:"language"`
	DefaultCategory string `bson:"default_category,omitempty" json:"default_category"`
}

type UserLogin struct {
	Email    string `json:"email" validate:"required,email"`
	Password string `json:"password" validate:"required,min=6"`
}

type UserResponse struct {
	UserId          string          `json:"user_id"`
	FirstName       string          `json:"first_name"`
	LastName        string          `json:"last_name"`
	Email           string          `json:"email"`
	Role            string          `json:"role"`
	FavouriteGenres []Genre         `json:"favourite_genres"`
	IsVerified      bool            `json:"is_verified"`
	AvatarID        string          `json:"avatar_id,omitempty"`
	CreatedAt       time.Time       `json:"created_at"`
	LastLoginAt     *time.Time      `json:"last_login_at,omitempty"`
	PreviousLoginAt *time.Time      `json:"previous_login_at,omitempty"`
	Preferences     UserPreferences `json:"preferences"`
}

// NewUserResponse is the one place that decides which user fields the API exposes.
func NewUserResponse(u User) UserResponse {
	genres := u.FavouriteGenres
	if genres == nil {
		genres = []Genre{}
	}
	return UserResponse{
		UserId:          u.UserID,
		FirstName:       u.FirstName,
		LastName:        u.LastName,
		Email:           u.Email,
		Role:            u.Role,
		FavouriteGenres: genres,
		IsVerified:      u.IsVerified,
		AvatarID:        u.AvatarID,
		CreatedAt:       u.CreatedAt,
		LastLoginAt:     u.LastLoginAt,
		PreviousLoginAt: u.PreviousLoginAt,
		Preferences:     u.Preferences,
	}
}

type SignedDetails struct {
	Email     string
	FirstName string
	LastName  string
	Role      string
	UserId    string
	SessionId string
	jwt.RegisteredClaims
}

type SignedRefreshDetails struct {
	UserId               string
	Nonce                string // random per token, so every rotated token is unique
	jwt.RegisteredClaims        // RegisteredClaims.ID ("jti") holds the session id
}

type VerifyEmailRequest struct {
	UserID string `json:"user_id" binding:"required"`
	OTP    string `json:"otp" binding:"required,len=6"`
}
