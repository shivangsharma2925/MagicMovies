package middleware

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	dblogger "github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/logger"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/services"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/utilities"
)

func AuthMiddleware(logger *dblogger.DBLogger, sessions *services.SessionService) gin.HandlerFunc {
	return func(c *gin.Context) {
		token, err := utilities.GetAccessToken(c)
		if err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
			return
		}

		claims, err := utilities.ValidateToken(token)
		if err != nil {
			// Expired access tokens are normal (the client refreshes), so no alert here.
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "Invalid token"})
			return
		}

		// The token must belong to a session that still exists. This is what makes logout,
		// "log out everywhere", password reset and account deletion take effect immediately
		// instead of after the access token's 30 minutes run out.
		ctx, cancel := context.WithTimeout(c.Request.Context(), 3*time.Second)
		active, err := sessions.IsActive(ctx, claims.SessionId, claims.UserId)
		cancel()

		if err != nil {
			logger.Alerts("ERROR", "Session lookup failed", gin.H{
				"endpoint": "AuthMiddleware",
				"user_id":  claims.UserId,
				"error":    err.Error(),
			})
			// 503, not 401: a database hiccup must not make the client think it was logged out.
			c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{"error": "Please try again"})
			return
		}

		if !active {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "Session expired"})
			return
		}

		c.Set("userId", claims.UserId)
		c.Set("role", claims.Role)
		c.Set("sessionId", claims.SessionId)

		// Copy values out of the gin context before the goroutine: gin reuses *gin.Context
		// for other requests once this handler returns.
		ip := c.ClientIP()
		userId := claims.UserId
		go func() {
			logger.Log("ACCOUNT", "Request validated", gin.H{
				"endpoint": "AuthMiddleware",
				"Ip":       ip,
				"UseriD":   userId,
			})
		}()

		c.Next()
	}
}
