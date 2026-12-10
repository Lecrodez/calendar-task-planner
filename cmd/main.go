package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"

	"calendar-task-planner/internal/auth"
	"calendar-task-planner/internal/config"
	handler "calendar-task-planner/internal/handlers"
	"calendar-task-planner/internal/repository"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
)

var version = "dev"

func main() {
	if err := godotenv.Load(); err != nil && !errors.Is(err, os.ErrNotExist) {
		log.Fatal("не удалось прочитать .env")
	}

	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("не удалось загрузить конфигурацию: %v", err)
	}

	tokens, err := auth.NewTokens(cfg.JWTSecret, cfg.AccessTokenTTL, cfg.RefreshTokenTTL)
	if err != nil {
		log.Fatalf("JWT_SECRET: %v", err)
	}

	pool, err := pgxpool.New(context.Background(), cfg.DatabaseURL)

	if err != nil {
		log.Fatal("не удалось создать пул PostgreSQL, проверь DATABASE_URL")
	}

	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	pingErr := pool.Ping(ctx)
	cancel()

	if pingErr != nil {
		log.Fatalf("не удалось подключиться к PostgreSQL: %v", pingErr)
	}

	log.Println("подключение к PostgreSQL проверено")

	store := repository.NewPostgresStore(pool)
	mux := handler.NewRouter(store, store, tokens)
	mux.HandleFunc("GET /version", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		fmt.Fprintln(w, version)
	})

	server := &http.Server{
		Addr:              cfg.HTTPAddr,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
	}

	log.Printf("Starting server on: %s", server.Addr)
	if err := server.ListenAndServe(); err != nil {
		log.Fatal(err)
	}
}
