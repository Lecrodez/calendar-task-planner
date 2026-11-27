package main

import (
	"context"
	"encoding/base64"
	"errors"
	"log"
	"net/http"
	"os"
	"time"

	"calendar-task-planner/internal/auth"
	handler "calendar-task-planner/internal/handlers"
	"calendar-task-planner/internal/repository"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
)

func main() {
	if err := godotenv.Load(); err != nil && !errors.Is(err, os.ErrNotExist) {
		log.Fatal("не удалось прочитать .env")
	}

	key, err := base64.StdEncoding.DecodeString(os.Getenv("JWT_SECRET"))
	if err != nil {
		log.Fatal("JWT_SECRET должен быть в формате Base64")
	}
	tokens, err := auth.NewTokens(key)
	if err != nil {
		log.Fatalf("JWT_SECRET: %v", err)
	}

	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		log.Fatal("DATABASE_URL не задан")
	}

	pool, err := pgxpool.New(context.Background(), dsn)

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

	log.Println("Starting server on: http://127.0.0.1:8080")

	err = http.ListenAndServe("localhost:8080", mux)

	if err != nil {
		log.Fatal(err)
	}
}
