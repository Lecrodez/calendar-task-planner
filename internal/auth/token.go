package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"slices"
	"strconv"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const (
	tokenIssuer   = "calendar-task-planner"
	tokenAudience = "calendar-task-planner-api"
)

type Tokens struct {
	key        []byte
	parser     *jwt.Parser
	accessTTL  time.Duration
	refreshTTL time.Duration
}

func NewTokens(key []byte, accessTTL, refreshTTL time.Duration) (*Tokens, error) {
	if len(key) < 32 {
		return nil, errors.New("JWT signing key must contain at least 32 bytes")
	}
	if accessTTL < time.Second || refreshTTL < time.Second {
		return nil, errors.New("token lifetimes must be at least 1s")
	}
	return &Tokens{
		key:        slices.Clone(key),
		accessTTL:  accessTTL.Truncate(time.Second),
		refreshTTL: refreshTTL,
		parser: jwt.NewParser(
			jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
			jwt.WithStrictDecoding(),
			jwt.WithExpirationRequired(),
			jwt.WithIssuer(tokenIssuer),
			jwt.WithAudience(tokenAudience),
		),
	}, nil
}

func (t *Tokens) AccessTokenTTL() time.Duration  { return t.accessTTL }
func (t *Tokens) RefreshTokenTTL() time.Duration { return t.refreshTTL }

func (t *Tokens) Issue(userID int64) (string, error) {
	if userID <= 0 {
		return "", errors.New("invalid user ID")
	}
	now := time.Now()
	claims := jwt.RegisteredClaims{
		Issuer:    tokenIssuer,
		Audience:  jwt.ClaimStrings{tokenAudience},
		Subject:   strconv.FormatInt(userID, 10),
		IssuedAt:  jwt.NewNumericDate(now),
		ExpiresAt: jwt.NewNumericDate(now.Add(t.accessTTL)),
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(t.key)
}

func (t *Tokens) Verify(raw string) (int64, error) {
	var claims jwt.RegisteredClaims
	token, err := t.parser.ParseWithClaims(raw, &claims, func(_ *jwt.Token) (any, error) {
		return t.key, nil
	})
	if err != nil {
		return 0, err
	}
	id, err := strconv.ParseInt(claims.Subject, 10, 64)
	if !token.Valid || err != nil || id <= 0 {
		return 0, errors.New("invalid token subject")
	}
	return id, nil
}

func (t *Tokens) NewRefreshToken() string {
	randomBytes := make([]byte, 32)
	_, err := rand.Read(randomBytes)

	if err != nil {
		panic("failed to generate refresh token: " + err.Error())
	}

	return base64.RawURLEncoding.EncodeToString(randomBytes[:])
}

func (t *Tokens) HashRefreshToken(token string) string {
	hash := sha256.Sum256([]byte(token))
	return hex.EncodeToString(hash[:])
}
