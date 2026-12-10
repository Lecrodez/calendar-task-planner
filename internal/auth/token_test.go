package auth

import (
	"bytes"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

func TestVerifyRejectsInvalidTokenClaims(t *testing.T) {
	key := bytes.Repeat([]byte{1}, 32)
	tokens, err := NewTokens(key, 15*time.Minute, 168*time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	good, err := tokens.Issue(42)
	if err != nil {
		t.Fatal(err)
	}
	if id, err := tokens.Verify(good); err != nil || id != 42 {
		t.Fatalf("получили ID %d и ошибку %v", id, err)
	}

	base := jwt.RegisteredClaims{
		Subject: "42", Issuer: tokenIssuer, Audience: jwt.ClaimStrings{tokenAudience},
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Minute)),
	}
	for _, tt := range []struct {
		name   string
		change func(*jwt.RegisteredClaims)
	}{
		{"expired", func(c *jwt.RegisteredClaims) { c.ExpiresAt = jwt.NewNumericDate(time.Now().Add(-time.Minute)) }},
		{"no expiration", func(c *jwt.RegisteredClaims) { c.ExpiresAt = nil }},
		{"wrong issuer", func(c *jwt.RegisteredClaims) { c.Issuer = "other" }},
		{"wrong audience", func(c *jwt.RegisteredClaims) { c.Audience = jwt.ClaimStrings{"other"} }},
		{"invalid user ID", func(c *jwt.RegisteredClaims) { c.Subject = "0" }},
	} {
		t.Run(tt.name, func(t *testing.T) {
			claims := base
			tt.change(&claims)
			token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(key)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := tokens.Verify(token); err == nil {
				t.Fatal("токен должен быть отклонён")
			}
		})
	}
}
