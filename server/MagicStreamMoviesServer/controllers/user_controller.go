package controllers

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strings"

	// "os"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/database"
	dblogger "github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/logger"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/models"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/services"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/utilities"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

// var adminPassword = os.Getenv("ADMIN_PASSWORD")

type UserController struct {
	db         *database.MongoDB
	dbLogger   *dblogger.DBLogger
	otpService *services.OTPService
	sessions   *services.SessionService
}

func NewUserController(db *database.MongoDB, dbLogger *dblogger.DBLogger, otpService *services.OTPService, sessions *services.SessionService) *UserController {
	return &UserController{
		db:         db,
		dbLogger:   dbLogger,
		otpService: otpService,
		sessions:   sessions,
	}
}

// recordLogin stores the sign-in time (and keeps the previous one so the user can spot
// sign-ins they don't recognise). Failure is logged but never blocks the login.
func (uc *UserController) recordLogin(user *models.User) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	now := time.Now().UTC()
	set := bson.M{"last_login_at": now}
	if user.LastLoginAt != nil {
		set["previous_login_at"] = *user.LastLoginAt
	}
	if _, err := uc.db.Collection("users").UpdateOne(ctx, bson.M{"user_id": user.UserID}, bson.M{"$set": set}); err != nil {
		uc.dbLogger.Alerts("ERROR", "Unable to record login time", gin.H{
			"endpoint": "recordLogin",
			"user_id":  user.UserID,
			"error":    err.Error(),
		})
		return
	}
	user.PreviousLoginAt = user.LastLoginAt
	user.LastLoginAt = &now
}

// startSession creates a new server-side session for the user and sets the auth cookies.
func (uc *UserController) startSession(c *gin.Context, user models.User) error {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	sessionID := services.NewSessionID()

	accessToken, refreshToken, err := utilities.GenerateAllTokens(user.Email, user.FirstName, user.LastName, user.Role, user.UserID, sessionID)
	if err != nil {
		return err
	}

	if err := uc.sessions.Create(ctx, sessionID, user.UserID, refreshToken, c.ClientIP(), c.Request.UserAgent()); err != nil {
		return err
	}

	setAuthCookies(c, accessToken, refreshToken)
	return nil
}

func (uc *UserController) RegisterUser(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	var user models.User

	if err := c.ShouldBindJSON(&user); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid Input"})
		return
	}

	if err := validate.Struct(user); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Validations failed", "details": err.Error()})
		return
	}

	hashedPassword, err := utilities.HashPassword(user.Password)
	if err != nil {
		uc.dbLogger.Alerts("ERROR", "Password hashing failed", gin.H{
			"endpoint": "/RegisterUser",
			"user_id":  user.UserID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Unable to Hash password"})
		return
	}

	usercollection := uc.db.Collection("users")

	count, err := usercollection.CountDocuments(ctx, bson.M{"email": user.Email})
	if err != nil {
		uc.dbLogger.Alerts("ERROR", "User existence check failed", gin.H{
			"endpoint": "/RegisterUser",
			"user_id":  user.UserID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Internal error"})
		return
	}

	if count > 0 {
		c.JSON(http.StatusConflict, gin.H{"error": "User already exists"})
		return
	}

	user.UserID = primitive.NewObjectID().Hex()
	user.Password = hashedPassword
	user.CreatedAt = time.Now()
	user.UpdatedAt = time.Now()
	user.IsVerified = false
	user.Role = "USER"
	if len(user.FirstName) > 0 {
		user.FirstName = strings.ToUpper(user.FirstName[:1]) + user.FirstName[1:]
	}
	if len(user.LastName) > 0 {
		user.LastName = strings.ToUpper(user.LastName[:1]) + user.LastName[1:]
	}

	_, err = usercollection.InsertOne(ctx, user)
	if err != nil {
		uc.dbLogger.Alerts("ERROR", "User insert failed", gin.H{
			"endpoint": "/RegisterUser",
			"user_id":  user.UserID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Account creation failed"})
		return
	}

	uc.dbLogger.Log("ACCOUNT", "User registered successfully", gin.H{
		"endpoint": "/RegisterUser",
		"user_id":  user.UserID,
	})

	sendEmail := true

	otp, err := uc.otpService.GenerateSecureOTP()
	if err != nil {
		uc.dbLogger.Alerts("ERROR", "OTP generation failed", gin.H{
			"endpoint":   "/RegisterUser",
			"user_email": user.Email,
			"error":      err.Error(),
		})
		sendEmail = false
	}

	if sendEmail {
		ctxOtp, cancelOTP := context.WithTimeout(c, 20*time.Second)
		defer cancelOTP()
		err = uc.otpService.SaveVerificationOTP(ctxOtp, user.UserID, otp)

		if err != nil {
			uc.dbLogger.Alerts("ERROR", "Error in saving OTP", gin.H{
				"endpoint":   "/RegisterUser",
				"user_email": user.Email,
				"error":      err.Error(),
			})
			sendEmail = false
		}

		if sendEmail {
			err = services.SendVerificationOTP(user.Email, otp)
			if err != nil {
				uc.dbLogger.Alerts("ERROR", "Error sending email", gin.H{
					"endpoint":   "/RegisterUser",
					"user_email": user.Email,
					"error":      err.Error(),
				})
				sendEmail = false
			} else {
				uc.otpService.SetResendCooldown(ctxOtp, user.UserID)
			}
		}
	}

	verificationMessage := "Account created successfully. Redirecting to Verify Email..."
	if !sendEmail {
		verificationMessage = "Account created successfully, but verification email could not be sent."
	}

	c.JSON(http.StatusCreated, gin.H{
		"message": verificationMessage,
		"user_id": user.UserID,
	})
}

func (uc *UserController) LoginUser(c *gin.Context) {
	var userLoginData models.UserLogin

	if err := c.ShouldBindJSON(&userLoginData); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid Request"})
		return
	}

	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	if err := validate.Struct(userLoginData); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Failed to Validate", "details": err.Error()})
		return
	}

	usercollection := uc.db.Collection("users")

	var user models.User

	err := usercollection.FindOne(ctx, bson.M{"email": userLoginData.Email}).Decode(&user)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid credentials"})
		return
	}

	err = utilities.ComparePassword(user.Password, userLoginData.Password)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid credentials"})
		return
	}

	if !user.IsVerified {

		c.JSON(http.StatusUnauthorized, gin.H{
			"error":   "Please verify your email first",
			"user_id": user.UserID,
		})

		return
	}

	uc.recordLogin(&user)

	if err := uc.startSession(c, user); err != nil {
		uc.dbLogger.Alerts("ERROR", "Session creation failed", gin.H{
			"endpoint": "/LoginUser",
			"user_id":  user.UserID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Internal error"})
		return
	}

	uc.dbLogger.Log("ACCOUNT", "User logged in successfully", gin.H{
		"endpoint": "/LoginUser",
		"user_id":  user.UserID,
	})

	c.JSON(http.StatusOK, models.NewUserResponse(user))
}

// LogoutHandler revokes the session held by this browser. The session is identified only
// from the signed cookies, never from the request body, so nobody can log out another user.
// It always clears the cookies and returns 200, even if the tokens are expired or missing.
func (uc *UserController) LogoutHandler(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	sessionID, userID := "", ""

	if rt, err := c.Cookie("refresh_token"); err == nil && rt != "" {
		if claims, err := utilities.ParseRefreshTokenForLogout(rt); err == nil {
			sessionID, userID = claims.ID, claims.UserId
		}
	}

	if sessionID == "" {
		if at, err := c.Cookie("access_token"); err == nil && at != "" {
			if claims, err := utilities.ParseAccessTokenForLogout(at); err == nil {
				sessionID, userID = claims.SessionId, claims.UserId
			}
		}
	}

	if sessionID != "" {
		if err := uc.sessions.Revoke(ctx, sessionID, userID); err != nil {
			uc.dbLogger.Alerts("ERROR", "Error revoking session on logout", gin.H{
				"endpoint": "/LogoutHandler",
				"user_id":  userID,
				"error":    err.Error(),
			})
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Error logging out"})
			return
		}

		uc.dbLogger.Log("ACCOUNT", "User logged out successfully", gin.H{
			"endpoint": "/LogoutHandler",
			"user_id":  userID,
		})
	}

	clearAuthCookies(c)
	c.JSON(http.StatusOK, gin.H{"message": "Logged out successfully"})
}

// LogoutAllHandler revokes every session of the logged-in user ("log out from all devices").
func (uc *UserController) LogoutAllHandler(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	userID, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	revoked, err := uc.sessions.RevokeAllForUser(ctx, userID)
	if err != nil {
		uc.dbLogger.Alerts("ERROR", "Error revoking all sessions", gin.H{
			"endpoint": "/LogoutAllHandler",
			"user_id":  userID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Error logging out"})
		return
	}

	uc.dbLogger.Log("ACCOUNT", "User logged out of all devices", gin.H{
		"endpoint": "/LogoutAllHandler",
		"user_id":  userID,
		"sessions": revoked,
	})

	clearAuthCookies(c)
	c.JSON(http.StatusOK, gin.H{"message": "Logged out of all devices"})
}

func (uc *UserController) DeleteAccount(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	var req struct {
		Password string `json:"password"`
	}

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Invalid request",
		})
		return
	}

	if strings.TrimSpace(req.Password) == "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Password is required",
		})
		return
	}

	userId, err := utilities.GetUserIdfromContext(c)
	if err != nil {
		uc.dbLogger.Alerts("ACCOUNT", "Unable to fetch userId from context", gin.H{
			"endpoint": "/DeleteAccount",
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Something went wrong!",
		})
		return
	}

	var user models.User

	usercollection := uc.db.Collection("users")

	err = usercollection.FindOne(ctx, bson.M{"user_id": userId}, options.FindOne().SetProjection(bson.M{"password": 1, "_id": 0})).Decode(&user)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			c.JSON(http.StatusForbidden, gin.H{
				"error": "Invalid credentials",
			})
			return
		}

		uc.dbLogger.Alerts("ACCOUNT", "Unable to fetch user for account deletion", gin.H{
			"endpoint": "/DeleteAccount",
			"user_id":  userId,
			"error":    err.Error(),
		},
		)

		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Something went wrong!",
		})
		return
	}

	err = utilities.ComparePassword(user.Password, req.Password)
	if err != nil {
		c.JSON(http.StatusForbidden, gin.H{"error": "Invalid credentials"})
		return
	}

	watchlistCollection := uc.db.Collection("watchlist")

	// Delete all watchlists owned by the user.
	_, err = watchlistCollection.DeleteMany(ctx, bson.M{"user_id": userId})
	if err != nil {
		uc.dbLogger.Alerts("ACCOUNT", "Unable to delete user watchlists", gin.H{
			"endpoint": "/DeleteAccount",
			"user_id":  userId,
			"error":    err.Error(),
		},
		)

		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Unable to delete account data",
		})
		return
	}

	// Delete the user's watch history.
	_, err = uc.db.Collection("watch_history").DeleteMany(ctx, bson.M{"user_id": userId})
	if err != nil {
		uc.dbLogger.Alerts("ACCOUNT", "Unable to delete user watch history", gin.H{
			"endpoint": "/DeleteAccount",
			"user_id":  userId,
			"error":    err.Error(),
		},
		)

		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Unable to delete account data",
		})
		return
	}

	// Delete the user's reviews and refresh the community rating of the movies they rated.
	if err = services.NewReviewService(uc.db).DeleteAllByUser(ctx, userId); err != nil {
		uc.dbLogger.Alerts("ACCOUNT", "Unable to delete user reviews", gin.H{
			"endpoint": "/DeleteAccount",
			"user_id":  userId,
			"error":    err.Error(),
		},
		)

		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Unable to delete account data",
		})
		return
	}

	// Delete the user's avatar image(s).
	if _, err = uc.db.Collection("avatars").DeleteMany(ctx, bson.M{"user_id": userId}); err != nil {
		uc.dbLogger.Alerts("ACCOUNT", "Unable to delete user avatar", gin.H{
			"endpoint": "/DeleteAccount",
			"user_id":  userId,
			"error":    err.Error(),
		})
	}

	// Delete the user record last.
	result, err := usercollection.DeleteOne(ctx, bson.M{"user_id": userId})
	if err != nil {
		uc.dbLogger.Alerts("ACCOUNT", "Unable to delete user account",
			gin.H{"endpoint": "/DeleteAccount",
				"user_id": userId,
				"error":   err.Error(),
			},
		)

		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Unable to delete account",
		})
		return
	}

	if result.DeletedCount == 0 {
		c.JSON(http.StatusNotFound, gin.H{
			"error": "User account not found",
		})
		return
	}

	// End every session of the deleted account and remove this browser's cookies.
	if _, err := uc.sessions.RevokeAllForUser(ctx, userId); err != nil {
		uc.dbLogger.Alerts("ERROR", "Session revocation failed after account deletion", gin.H{
			"endpoint": "/DeleteAccount",
			"user_id":  userId,
			"error":    err.Error(),
		})
	}

	clearAuthCookies(c)

	err = uc.otpService.DeleteVerificationOTP(ctx, userId)
	if err != nil {
		uc.dbLogger.Alerts("ERROR", "OTP Deletion failed", gin.H{
			"endpoint": "/DeleteAccount",
			"user_id":  userId,
			"error":    err.Error(),
		})
	}

	_ = uc.otpService.ClearAttempts(ctx, userId)
	if err != nil {
		uc.dbLogger.Alerts("ERROR", "failed in clearing attempts", gin.H{
			"endpoint": "/DeleteAccount",
			"user_id":  userId,
			"error":    err.Error(),
		})
	}

	uc.dbLogger.Log("ACCOUNT", "user deleted", gin.H{
		"endpoint": "/DeleteAccount",
		"user_id":  userId,
	},
	)

	c.JSON(http.StatusOK, gin.H{
		"message": "Account deleted successfully",
	})

}

func (uc *UserController) VerifyEmail(c *gin.Context) {

	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	var req models.VerifyEmailRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Invalid request",
		})
		return
	}

	otp, err := uc.otpService.GetVerificationOTP(ctx, req.UserID)

	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "OTP expired or not found",
		})
		return
	}

	if otp != req.OTP {

		attempts, _ := uc.otpService.IncrementAttempts(ctx, req.UserID)

		if attempts >= 5 {

			uc.otpService.DeleteVerificationOTP(ctx, req.UserID)

			uc.otpService.ClearAttempts(ctx, req.UserID)

			c.JSON(http.StatusBadRequest, gin.H{
				"error": "Too many failed attempts. Request a new OTP.",
			})
			return
		}

		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Invalid OTP",
		})

		return
	}

	filter := bson.M{
		"user_id": req.UserID,
	}

	update := bson.M{
		"$set": bson.M{
			"is_verified": true,
			"updated_at":  time.Now(),
		},
	}

	usercollection := uc.db.Collection("users")

	_, err = usercollection.UpdateOne(ctx, filter, update)

	if err != nil {

		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Failed to verify email",
		})

		return
	}

	uc.otpService.DeleteVerificationOTP(ctx, req.UserID)

	uc.otpService.ClearAttempts(ctx, req.UserID)

	var user models.User

	err = usercollection.FindOne(ctx, filter).Decode(&user)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Something went wrong, try again!"})
		return
	}

	uc.recordLogin(&user)

	if err := uc.startSession(c, user); err != nil {
		uc.dbLogger.Alerts("ERROR", "Session creation failed", gin.H{
			"endpoint": "/VerifyEmail",
			"user_id":  user.UserID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Internal error"})
		return
	}

	uc.dbLogger.Log("ACCOUNT", "User logged in successfully", gin.H{
		"endpoint": "/VerifyEmail",
		"user_id":  user.UserID,
	})

	c.JSON(http.StatusOK, gin.H{
		"message": "Email verified successfully",
		"user": models.NewUserResponse(user),
	})
}

func (uc *UserController) ResendVerification(c *gin.Context) {

	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	var req struct {
		UserId string `json:"user_id"`
	}

	if err := c.ShouldBindJSON(&req); err != nil {

		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Invalid request",
		})

		return
	}

	cooldown, err := uc.otpService.IsResendCooldownActive(ctx, req.UserId)

	if err == nil && cooldown {

		c.JSON(http.StatusTooManyRequests, gin.H{
			"error": "Please wait before requesting another OTP",
		})

		return
	}

	var user models.User

	usercollection := uc.db.Collection("users")

	err = usercollection.FindOne(ctx, bson.M{"user_id": req.UserId}, options.FindOne().SetProjection(bson.M{"_id": 0, "is_verified": 1, "email": 1})).Decode(&user)

	if err != nil {

		c.JSON(http.StatusNotFound, gin.H{
			"error": "User not found",
		})

		return
	}

	if user.IsVerified {

		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Email already verified",
		})

		return
	}

	// Delete old OTPs
	err = uc.otpService.DeleteVerificationOTP(ctx, req.UserId)
	if err != nil {
		uc.dbLogger.Alerts("ERROR", "OTP Deletion failed", gin.H{
			"endpoint":   "/ResendVerification",
			"user_email": user.Email,
			"error":      err.Error(),
		})
	}

	sendEmail := true

	otp, err := uc.otpService.GenerateSecureOTP()
	if err != nil {
		uc.dbLogger.Alerts("ERROR", "OTP generation failed", gin.H{
			"endpoint":   "/ResendVerification",
			"user_email": user.Email,
			"error":      err.Error(),
		})
		sendEmail = false
	}

	if sendEmail {
		err = uc.otpService.SaveVerificationOTP(ctx, req.UserId, otp)

		if err != nil {
			uc.dbLogger.Alerts("ERROR", "Error in saving OTP", gin.H{
				"endpoint":   "/ResendVerification",
				"user_email": user.Email,
				"error":      err.Error(),
			})
			sendEmail = false
		}

		if sendEmail {
			err = services.SendVerificationOTP(user.Email, otp)
			if err != nil {
				uc.dbLogger.Alerts("ERROR", "Error sending email", gin.H{
					"endpoint":   "/ResendVerification",
					"user_email": user.Email,
					"error":      err.Error(),
				})
				sendEmail = false
			}
			uc.otpService.SetResendCooldown(ctx, req.UserId)
		}
	}

	if !sendEmail {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Unable to send Verification code, try again.",
		})
	} else {
		c.JSON(http.StatusOK, gin.H{
			"message": "Verification code sent",
		})
	}
}

func (uc *UserController) ForgotPassword(c *gin.Context) {
	var req struct {
		EmailId string `json:"emailid"`
	}

	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Invalid request",
		})
		return
	}

	userCollection := uc.db.Collection("users")

	var user models.User

	err := userCollection.FindOne(ctx, bson.M{"email": req.EmailId}, options.FindOne().SetProjection(bson.M{
		"_id": 0, "user_id": 1,
	})).Decode(&user)

	if err != nil {
		c.JSON(http.StatusOK, gin.H{
			"message": "If Account with provided email exists, reset link sent",
		})

		uc.dbLogger.Alerts("ERROR", "Error in fetching document count from DB", gin.H{
			"error":      err.Error(),
			"endpoint":   "/ForgotPassword",
			"user-email": req.EmailId,
		})

		return
	}

	resetPasswordToken := uuid.NewString()

	err = uc.otpService.SaveResetPasswordToken(ctx, user.UserID, resetPasswordToken)

	if err != nil {
		uc.dbLogger.Alerts("ERROR", "Error in storing reset password key in redis", gin.H{
			"error":      err.Error(),
			"endpoint":   "/ForgotPassword",
			"user-email": req.EmailId,
		})
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Something went wrong",
		})
		return
	}

	// http://localhost:3000/reset-password?uniqueKey=abcdefg
	link := fmt.Sprintf("%s/reset-password?uniqueKey=%s", os.Getenv("FRONTEND_URL"), resetPasswordToken)

	err = services.SendPasswordResetOTP(req.EmailId, link)
	if err != nil {
		uc.dbLogger.Alerts("ERROR", "Error in sending password reset link", gin.H{
			"error":      err.Error(),
			"endpoint":   "/ForgotPassword",
			"user-email": req.EmailId,
		})
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Unable to send link",
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "If Account with provided email exists, reset link sent",
	})
}

func (uc *UserController) ResetPassword(c *gin.Context) {

	var req struct {
		Token           string `json:"token"`
		UpdatedPassword string `json:"password"`
	}

	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Invalid request",
		})
		return
	}

	// Same rule as registration (min=6); bcrypt cannot hash more than 72 bytes.
	if len(req.UpdatedPassword) < 6 || len(req.UpdatedPassword) > 10 {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Password must be between 6 and 10 characters",
		})
		return
	}

	userId, err := uc.otpService.GetResetPasswordToken(ctx, req.Token)
	if err != nil {
		// The reset token is never logged: anyone reading the logs could use it.
		uc.dbLogger.Alerts("ERROR", "Error in retrieving reset password token from redis", gin.H{
			"error":    err.Error(),
			"endpoint": "/ResetPassword",
		})
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "Invalid or expired token",
		})
		return
	}

	updatedHashedPassword, err := utilities.HashPassword(req.UpdatedPassword)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Something went wrong",
		})
		return
	}

	userCollection := uc.db.Collection("users")

	update := bson.M{
		"$set": bson.M{
			"updated_at": time.Now(),
			"password":   updatedHashedPassword,
		},
	}

	_, err = userCollection.UpdateOne(ctx, bson.M{"user_id": userId}, update)

	if err != nil {
		uc.dbLogger.Alerts("ERROR", "Error in updating the password", gin.H{
			"error":    err.Error(),
			"endpoint": "/ResetPassword",
			"user_id":  userId,
		})

		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to reset password"})
		return
	}

	// delete token after use
	if err = uc.otpService.DeleteResetPasswordToken(ctx, req.Token); err != nil {
		uc.dbLogger.Alerts("ERROR", "Error in deleting reset password token from redis", gin.H{
			"error":    err.Error(),
			"endpoint": "/ResetPassword",
			"user_id":  userId,
		})
	}

	// A password reset logs out the account from everywhere, so anyone who had a stolen
	// session (or knew the old password) loses access immediately.
	if _, err = uc.sessions.RevokeAllForUser(ctx, userId); err != nil {
		uc.dbLogger.Alerts("ERROR", "Session revocation failed after password reset", gin.H{
			"error":    err.Error(),
			"endpoint": "/ResetPassword",
			"user_id":  userId,
		})
	}

	c.JSON(http.StatusOK, gin.H{"message": "Password Reset successful"})

}

// RefreshTokenHandler exchanges a refresh token for a new access + refresh token pair.
// The presented token must be the one currently stored (as a hash) for its session; every
// successful refresh rotates it, so each refresh token works exactly once.
func (uc *UserController) RefreshTokenHandler(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c, 10*time.Second)
	defer cancel()

	refreshToken, err := c.Cookie("refresh_token")
	if err != nil || refreshToken == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unable to retrieve refresh token from cookie"})
		return
	}

	claims, err := utilities.ValidateRefreshToken(refreshToken)
	if err != nil {
		clearAuthCookies(c)
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid or expired refresh token"})
		return
	}

	// Load the user fresh from the database so role/name changes reach the new access token.
	var user models.User
	err = uc.db.Collection("users").FindOne(ctx, bson.M{"user_id": claims.UserId}).Decode(&user)
	if err != nil {
		if err == mongo.ErrNoDocuments {
			_ = uc.sessions.Revoke(ctx, claims.ID, claims.UserId)
			clearAuthCookies(c)
			c.JSON(http.StatusUnauthorized, gin.H{"error": "User not found"})
			return
		}
		uc.dbLogger.Alerts("ERROR", "User lookup failed during refresh", gin.H{
			"endpoint": "/RefreshTokenHandler",
			"user_id":  claims.UserId,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Error updating tokens"})
		return
	}

	newToken, newRefreshToken, err := utilities.GenerateAllTokens(user.Email, user.FirstName, user.LastName, user.Role, user.UserID, claims.ID)
	if err != nil {
		uc.dbLogger.Alerts("ERROR", "Token generation failed", gin.H{
			"endpoint": "/RefreshTokenHandler",
			"user_id":  user.UserID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Error updating tokens"})
		return
	}

	err = uc.sessions.Rotate(ctx, claims.ID, user.UserID, refreshToken, newRefreshToken)

	switch {
	case err == nil:
		setAuthCookies(c, newToken, newRefreshToken)
		c.JSON(http.StatusOK, gin.H{"message": "Tokens refreshed"})

	case errors.Is(err, services.ErrConcurrentRefresh):
		// Another tab refreshed this session a moment ago and the browser already has the new
		// cookies. Nothing new is issued here, so a copied token gains nothing from this path.
		c.JSON(http.StatusOK, gin.H{"message": "Tokens already refreshed"})

	case errors.Is(err, services.ErrTokenReuse):
		uc.dbLogger.Alerts("SECURITY", "Refresh token reuse detected, session revoked", gin.H{
			"endpoint":   "/RefreshTokenHandler",
			"user_id":    user.UserID,
			"session_id": claims.ID,
			"ip":         c.ClientIP(),
		})
		clearAuthCookies(c)
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Session revoked, please log in again"})

	case errors.Is(err, services.ErrSessionNotFound):
		clearAuthCookies(c)
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Session expired, please log in again"})

	default:
		uc.dbLogger.Alerts("ERROR", "Session rotation failed", gin.H{
			"endpoint": "/RefreshTokenHandler",
			"user_id":  user.UserID,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Error updating tokens"})
	}
}

func (uc *UserController) GetProfile(c *gin.Context) {
	userId, err := utilities.GetUserIdfromContext(c)

	ctx, cancel := context.WithTimeout(c, 5*time.Second)
	defer cancel()

	if err != nil {
		uc.dbLogger.Alerts("ERROR", "Token update failed", gin.H{
			"endpoint": "/GetProfile",
			"userId":   userId,
			"error":    err.Error(),
		})
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Internal error"})
		return
	}

	usercollection := uc.db.Collection("users")

	var user models.User

	err = usercollection.FindOne(ctx, bson.M{"user_id": userId}).Decode(&user)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Invalid credentials"})
		return
	}

	c.JSON(http.StatusOK, models.NewUserResponse(user))

}
