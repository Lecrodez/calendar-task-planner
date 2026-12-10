package config

import (
	"encoding/base64"
	"errors"
	"os"
	"time"
)

type Config struct {
	DatabaseURL     string
	HTTPAddr        string
	JWTSecret       []byte
	AccessTokenTTL  time.Duration
	RefreshTokenTTL time.Duration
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

	accessTokenTTL := os.Getenv("ACCESS_TOKEN_TTL")
	if accessTokenTTL == "" {
		accessTokenTTL = "15m"
	}
	accessTime, err := time.ParseDuration(accessTokenTTL)
	if err != nil {
		return nil, errors.New("invalid ACCESS_TOKEN_TTL environment variable")
	}
	if accessTime < time.Second {
		return nil, errors.New("ACCESS_TOKEN_TTL must be at least 1s")
	}
	refreshTokenTTL := os.Getenv("REFRESH_TOKEN_TTL")
	if refreshTokenTTL == "" {
		refreshTokenTTL = "168h"
	}
	refreshTime, err := time.ParseDuration(refreshTokenTTL)
	if err != nil {
		return nil, errors.New("invalid REFRESH_TOKEN_TTL environment variable")
	}
	if refreshTime < time.Second {
		return nil, errors.New("REFRESH_TOKEN_TTL must be at least 1s")
	}

	return &Config{
		DatabaseURL:     dbURL,
		HTTPAddr:        addr,
		JWTSecret:       jwtSecretBytes,
		AccessTokenTTL:  accessTime,
		RefreshTokenTTL: refreshTime,
	}, nil
}
