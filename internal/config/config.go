package config

import (
	"encoding/base64"
	"errors"
	"os"
)

type Config struct {
	DatabaseURL string
	HTTPAddr    string
	JWTSecret   []byte
}

var (
	ErrMissingDatabaseURL = errors.New("missing DATABASE_URL environment variable")
	ErrMissingJWTSecret   = errors.New("missing JWT_SECRET environment variable")
)

func Load() (*Config, error) {
	addr := os.Getenv("HTTP_ADDR")

	if addr == "" {
		addr = "localhost:8080"
	}
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		return nil, ErrMissingDatabaseURL
	}

	jwtSecret := os.Getenv("JWT_SECRET")
	if jwtSecret == "" {
		return nil, ErrMissingJWTSecret
	}

	jwtSecretBytes, err := base64.StdEncoding.DecodeString(jwtSecret)
	if err != nil {
		return nil, errors.New("invalid JWT_SECRET environment variable")
	}

	return &Config{
		DatabaseURL: dbURL,
		HTTPAddr:    addr,
		JWTSecret:   jwtSecretBytes,
	}, nil
}
