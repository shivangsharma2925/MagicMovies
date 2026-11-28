package routes

import (
	"github.com/gin-gonic/gin"
	"github.com/hibiken/asynq"
	"github.com/redis/go-redis/v9"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/controllers"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/database"
	dblogger "github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/logger"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/middleware"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/services"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/websocket"
	"github.com/shivangsharma2925/MagicMovies/server/MagicStreamMoviesServer/workers"
)

func SetupRoutes(
	router *gin.Engine,
	db *database.MongoDB,
	dbLogger *dblogger.DBLogger,
	redisOpt asynq.RedisClientOpt,
	redisClient *redis.Client,
) {
	// Initialize services with dependencies
	OtpService := services.NewOTPService(redisClient)
	movieServices := services.NewMovieService(db, dbLogger)
	jobServices := services.NewJobService(db)
	sessionService := services.NewSessionService(db)

	// Initialize controllers with dependencies
	movieController := controllers.NewMovieController(db, dbLogger)
	userController := controllers.NewUserController(db, dbLogger, OtpService, sessionService)
	jobController := controllers.NewJobController(db, dbLogger)
	watchListController := controllers.NewWatchListController(db, dbLogger)
	historyController := controllers.NewHistoryController(db, dbLogger)
	profileController := controllers.NewProfileController(db, dbLogger, sessionService)
	reviewController := controllers.NewReviewController(db, dbLogger, services.NewReviewService(db))

	// Worker Server
	go workers.StartWorkerServer(movieServices, jobServices, redisOpt)

	// Initialize middleware with dependencies
	authMiddleware := middleware.AuthMiddleware(dbLogger, sessionService)
	ipLimiter := middleware.NewRateLimiter(2, 5)    // public APIs, rate = 2 tokens/sec, burst = 5 req at a same time
	userLimiter := middleware.NewRateLimiter(5, 10) // private APIs, rate = 5 tokens/sec, burst = 10 req at a same time

	// router.OPTIONS("/*path", func(c *gin.Context) {
	// 	c.AbortWithStatus(204)
	// })

	// Special request for Websocket connection
	router.GET("/ws", authMiddleware, websocket.HandleConnections)

	// API versioning
	api := router.Group("/api/v1")

	// Public routes
	api.POST("/register", ipLimiter.IPMiddleware(), userController.RegisterUser)
	api.POST("/login", ipLimiter.IPMiddleware(), userController.LoginUser)
	api.POST("/logout", ipLimiter.IPMiddleware(), userController.LogoutHandler)
	api.GET("/refresh", ipLimiter.IPMiddleware(), userController.RefreshTokenHandler)
	api.POST("/verify-email", ipLimiter.IPMiddleware(), userController.VerifyEmail)
	api.POST("/resend-verification", ipLimiter.IPMiddleware(), userController.ResendVerification)
	api.POST("/forgot-password", ipLimiter.IPMiddleware(), userController.ForgotPassword)
	api.POST("/reset-password", ipLimiter.IPMiddleware(), userController.ResetPassword)

	api.GET("/movies", ipLimiter.IPMiddleware(), movieController.GetMovies)
	api.GET("/genres", ipLimiter.IPMiddleware(), movieController.GetGenres)
	api.GET("/movies/suggestions", ipLimiter.IPMiddleware(), movieController.GetSuggestions)
	api.GET("/movies/heroMovies", ipLimiter.IPMiddleware(), movieController.GetHeroMovies)
	api.GET("/movie/:imdb_id", ipLimiter.IPMiddleware(), movieController.GetMovie)
	api.GET("/movie/:imdb_id/reviews", ipLimiter.IPMiddleware(), reviewController.GetMovieReviews)
	// Profile pictures are public so <img> tags work without cookies; ids are random UUIDs.
	api.GET("/avatars/:avatar_id", ipLimiter.IPMiddleware(), profileController.GetAvatar)
	api.GET("/category/:title", ipLimiter.IPMiddleware(), movieController.GetByCategory)

	// Used to know all the active connections with Redis
	// api.GET("/listservers", ipLimiter.IPMiddleware(), movieController.ListServers)

	// Used when some bulk updates on movie collection needs to be done
	// api.GET("/UpdateMovies", ipLimiter.IPMiddleware(), movieServices.UpdateMovies)

	// Protected routes
	protected := api.Group("/")
	protected.Use(authMiddleware)
	protected.Use(userLimiter.UserMiddleware())
	{
		protected.GET("/profile/me", userController.GetProfile)
		protected.POST("/logout-all", userController.LogoutAllHandler)
		protected.POST("/delete-account", userController.DeleteAccount)

		protected.POST("/addmovie", movieController.AddMovie)
		protected.POST("/addmovieai", movieController.AddMovieViaAI)
		protected.GET("/recommendedmovies", movieController.GetRecommendedMovies)
		protected.POST("/updatereview/:imdb_id", movieController.AdminReviewUpdate)

		protected.GET("/jobs", jobController.GetJobs)
		protected.POST("/jobs/retry/:imdb_id", jobController.RetryJob)
		protected.POST("/ai/imdb", jobController.AskAiImdb)

		protected.GET("/watchlists", watchListController.GetWatchLists)
		protected.POST("/watchlists", watchListController.NewWatchList)
		protected.DELETE("/watchlists/:watchlist_id", watchListController.DeleteWatchList)
		protected.POST("/watchlists/:watchlist_id", watchListController.RenameWatchLists)
		protected.POST("/watchlists/:watchlist_id/movies", watchListController.AddMovietoWatchList)
		protected.DELETE("/watchlists/:watchlist_id/movies/:movie_id", watchListController.DeleteMoviefromWatchList)
		protected.POST("/watchlists/:watchlist_id/movies/:movie_id/watched", watchListController.ToggleWatch)

		protected.GET("/movie/:imdb_id/reviews/me", reviewController.GetMyReview)
		protected.PUT("/movie/:imdb_id/reviews/me", reviewController.UpsertMyReview)
		protected.DELETE("/movie/:imdb_id/reviews/me", reviewController.DeleteMyReview)

		protected.GET("/profile/overview", profileController.GetOverview)
		protected.PATCH("/profile", profileController.UpdateProfile)
		protected.PATCH("/profile/preferences", profileController.UpdatePreferences)
		protected.POST("/profile/password", profileController.ChangePassword)
		protected.POST("/profile/avatar", profileController.UploadAvatar)
		protected.DELETE("/profile/avatar", profileController.DeleteAvatar)
		protected.GET("/profile/reviews", profileController.GetMyReviews)
		protected.GET("/profile/sessions", profileController.GetSessions)
		protected.DELETE("/profile/sessions/:session_id", profileController.RevokeSession)

		protected.GET("/history", historyController.GetHistory)
		protected.DELETE("/history/:imdb_id", historyController.RemoveFromHistory)

	}
}
