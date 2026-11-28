package utilities

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"os"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/models"
)

const (
	tokenIssuer = "MagicMovies"

	AccessTokenTTL  = 30 * time.Minute // 30 mins 
	RefreshTokenTTL = 24 * time.Hour // 1 day

	minSecretLength = 8
)

var ErrInvalidToken = errors.New("invalid or expired token")

// CheckJWTSecrets is called once at startup. Missing or identical secrets are fatal
// (an empty HMAC key would let anyone forge tokens); short secrets only produce a warning.
func CheckJWTSecrets() (warnings []string, err error) {
	access := os.Getenv("SECRET_KEY")
	refresh := os.Getenv("SECRET_REFRESH_KEY")

	if access == "" || refresh == "" {
		return nil, errors.New("SECRET_KEY and SECRET_REFRESH_KEY must both be set")
	}
	if access == refresh {
		return nil, errors.New("SECRET_KEY and SECRET_REFRESH_KEY must be different")
	}
	if len(access) < minSecretLength {
		warnings = append(warnings, "SECRET_KEY is shorter than 32 bytes, generate a longer random secret")
	}
	if len(refresh) < minSecretLength {
		warnings = append(warnings, "SECRET_REFRESH_KEY is shorter than 32 bytes, generate a longer random secret")
	}
	return warnings, nil
}

func randomNonce() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

// GenerateAllTokens creates an access token and a refresh token that are both bound to sessionID.
func GenerateAllTokens(email, firstname, lastname, role, userid, sessionID string) (string, string, error) {
	if userid == "" || sessionID == "" {
		return "", "", errors.New("user id and session id are required")
	}

	now := time.Now()

	claims := &models.SignedDetails{
		Email:     email,
		FirstName: firstname,
		LastName:  lastname,
		Role:      role,
		UserId:    userid,
		SessionId: sessionID,
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    tokenIssuer,
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(AccessTokenTTL)),
		},
	}

	signedToken, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).
		SignedString([]byte(os.Getenv("SECRET_KEY")))
	if err != nil {
		return "", "", err
	}

	// The nonce guarantees every refresh token is unique, even two issued in the same second,
	// so a rotated token can never hash to the same value as its replacement.
	nonce, err := randomNonce()
	if err != nil {
		return "", "", err
	}

	refreshClaims := &models.SignedRefreshDetails{
		UserId: userid,
		Nonce:  nonce,
		RegisteredClaims: jwt.RegisteredClaims{
			ID:        sessionID,
			Issuer:    tokenIssuer,
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(RefreshTokenTTL)),
		},
	}

	refreshSignedToken, err := jwt.NewWithClaims(jwt.SigningMethodHS256, refreshClaims).
		SignedString([]byte(os.Getenv("SECRET_REFRESH_KEY")))
	if err != nil {
		return "", "", err
	}

	return signedToken, refreshSignedToken, nil
}

func GetAccessToken(c *gin.Context) (string, error) {
	tokenString, err := c.Cookie("access_token")
	if err != nil {
		return "", err
	}

	if tokenString == "" {
		return "", errors.New("no token found")
	}

	return tokenString, nil
}

func parserOptions(allowExpired bool) []jwt.ParserOption {
	opts := []jwt.ParserOption{
		// Only HS256 is accepted: blocks "alg": "none" and algorithm-confusion attacks.
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
	}
	if allowExpired {
		// Signature is still verified; only exp/iat/iss checks are skipped.
		opts = append(opts, jwt.WithoutClaimsValidation())
	} else {
		opts = append(opts, jwt.WithIssuer(tokenIssuer), jwt.WithExpirationRequired())
	}
	return opts
}

func parseAccessToken(tokenString string, allowExpired bool) (*models.SignedDetails, error) {
	claims := &models.SignedDetails{}
	secret := []byte(os.Getenv("SECRET_KEY"))

	token, err := jwt.ParseWithClaims(tokenString, claims, func(*jwt.Token) (any, error) {
		return secret, nil
	}, parserOptions(allowExpired)...)

	if err != nil || !token.Valid || claims.UserId == "" || claims.SessionId == "" {
		return nil, ErrInvalidToken
	}
	return claims, nil
}

func parseRefreshToken(tokenString string, allowExpired bool) (*models.SignedRefreshDetails, error) {
	claims := &models.SignedRefreshDetails{}
	secret := []byte(os.Getenv("SECRET_REFRESH_KEY"))

	token, err := jwt.ParseWithClaims(tokenString, claims, func(*jwt.Token) (any, error) {
		return secret, nil
	}, parserOptions(allowExpired)...)

	if err != nil || !token.Valid || claims.UserId == "" || claims.ID == "" {
		return nil, ErrInvalidToken
	}
	return claims, nil
}

// ValidateToken validates an access token (signature, algorithm, issuer, expiry).
// The caller must still confirm the session is active.
func ValidateToken(tokenString string) (*models.SignedDetails, error) {
	return parseAccessToken(tokenString, false)
}

// ValidateRefreshToken validates a refresh token (signature, algorithm, issuer, expiry).
// The caller must still match it against the stored session hash.
func ValidateRefreshToken(tokenString string) (*models.SignedRefreshDetails, error) {
	return parseRefreshToken(tokenString, false)
}

// ParseAccessTokenForLogout / ParseRefreshTokenForLogout accept expired tokens (signature still
// verified) so a user can always log out and revoke their session.
func ParseAccessTokenForLogout(tokenString string) (*models.SignedDetails, error) {
	return parseAccessToken(tokenString, true)
}

func ParseRefreshTokenForLogout(tokenString string) (*models.SignedRefreshDetails, error) {
	return parseRefreshToken(tokenString, true)
}

func GetUserIdfromContext(c *gin.Context) (string, error) {
	userId, exists := c.Get("userId")
	if !exists {
		return "", errors.New("UserId does not exists in context")
	}

	id, ok := userId.(string)
	if !ok {
		return "", errors.New("Unable to fetch userId")
	}

	return id, nil
}

func GetRolefromContect(c *gin.Context) (string, error) {
	role, exists := c.Get("role")

	if !exists {
		return "", errors.New("Role not found in context")
	}

	roleString, ok := role.(string)

	if !ok {
		return "", errors.New("Unable to fetch role")
	}

	return roleString, nil
}
