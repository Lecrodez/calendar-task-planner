package handler

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/mail"
	"strings"
	"time"
	"unicode/utf8"

	"calendar-task-planner/internal/auth"
	model "calendar-task-planner/internal/models"
	"calendar-task-planner/internal/repository"
)

type userStore interface {
	CreateUser(ctx context.Context, email, username, passwordHash string) (model.User, error)
	FindUserCredentials(ctx context.Context, email string) (model.User, string, error)
	CreateSession(ctx context.Context, userID int64, refreshTokenHash string, expiresAt time.Time) (model.AuthSession, error)
	RotateRefreshToken(ctx context.Context, oldHash, newHash string) (model.User, time.Time, error)
}

type authHandler struct {
	users  userStore
	tokens *auth.Tokens
}

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type registerRequest struct {
	loginRequest
	Username string `json:"username"`
}

func (h authHandler) register(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var input registerRequest
	if !decodeJSONRequest(w, r, &input, 8<<10) {
		return
	}

	email, ok := normalizedEmail(input.Email)
	username := strings.TrimSpace(input.Username)
	if !ok || username == "" || utf8.RuneCountInString(username) > 100 {
		http.Error(w, "valid email and username are required", http.StatusBadRequest)
		return
	}
	if !auth.ValidNewPassword(input.Password) {
		http.Error(w, "password must be at least 5 characters and at most 1024 bytes", http.StatusBadRequest)
		return
	}

	user, err := h.users.CreateUser(r.Context(), email, username, auth.HashPassword(input.Password))
	if errors.Is(err, repository.ErrEmailTaken) {
		http.Error(w, "email already in use", http.StatusConflict)
		return
	}
	if err != nil {
		writeAuthError(w, "register user", err)
		return
	}
	h.writeToken(w, http.StatusCreated, user)
}

func (h authHandler) login(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var input loginRequest
	if !decodeJSONRequest(w, r, &input, 8<<10) {
		return
	}

	email, ok := normalizedEmail(input.Email)
	if !ok || input.Password == "" || len(input.Password) > auth.MaxPasswordBytes {
		http.Error(w, "invalid email or password", http.StatusUnauthorized)
		return
	}
	user, hash, err := h.users.FindUserCredentials(r.Context(), email)
	if err != nil && !errors.Is(err, repository.ErrUserNotFound) {
		writeAuthError(w, "read user credentials", err)
		return
	}
	if !auth.VerifyPassword(input.Password, hash) || err != nil {
		http.Error(w, "invalid email or password", http.StatusUnauthorized)
		return
	}
	refreshToken := h.tokens.NewRefreshToken()
	expiresAt := time.Now().Add(h.tokens.RefreshTokenTTL())
	_, err = h.users.CreateSession(r.Context(), user.ID, h.tokens.HashRefreshToken(refreshToken), expiresAt)
	if err != nil {
		writeAuthError(w, "create session", err)
		return
	}
	setRefreshCookie(w, refreshToken, expiresAt)
	h.writeToken(w, http.StatusOK, user)
}

func (h authHandler) refresh(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	cookie, err := r.Cookie("refresh_token")
	if err != nil || cookie.Value == "" {
		http.Error(w, "refresh token required", http.StatusUnauthorized)
		return
	}

	oldHash := h.tokens.HashRefreshToken(cookie.Value)
	refreshToken := h.tokens.NewRefreshToken()
	newHash := h.tokens.HashRefreshToken(refreshToken)
	user, expiresAt, err := h.users.RotateRefreshToken(r.Context(), oldHash, newHash)
	if errors.Is(err, repository.ErrSessionNotFound) {
		http.Error(w, "refresh token invalid or expired", http.StatusUnauthorized)
		return
	}
	if err != nil {
		writeAuthError(w, "rotate refresh token", err)
		return
	}

	setRefreshCookie(w, refreshToken, expiresAt)
	h.writeToken(w, http.StatusOK, user)
}

func setRefreshCookie(w http.ResponseWriter, token string, expiresAt time.Time) {
	http.SetCookie(w, &http.Cookie{
		Name:     "refresh_token",
		Value:    token,
		Expires:  expiresAt,
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteStrictMode,
	})
}

func (h authHandler) writeToken(w http.ResponseWriter, status int, user model.User) {
	token, err := h.tokens.Issue(user.ID)
	if err != nil {
		writeAuthError(w, "issue token", err)
		return
	}
	response := struct {
		User        model.User `json:"user"`
		AccessToken string     `json:"access_token"`
		TokenType   string     `json:"token_type"`
		ExpiresIn   int64      `json:"expires_in"`
	}{User: user, AccessToken: token, TokenType: "Bearer", ExpiresIn: int64(h.tokens.AccessTokenTTL() / time.Second)}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(response); err != nil {
		log.Printf("encode authentication response: %v", err)
	}
}

func requireToken(tokens *auth.Tokens, next func(http.ResponseWriter, *http.Request, int64)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		raw := r.Header.Get("Authorization")
		if len(raw) <= 2048 {
			parts := strings.Fields(raw)
			if len(parts) == 2 && strings.EqualFold(parts[0], "Bearer") {
				if ownerID, err := tokens.Verify(parts[1]); err == nil {
					next(w, r, ownerID)
					return
				}
			}
		}
		w.Header().Set("WWW-Authenticate", "Bearer")
		http.Error(w, "authentication required", http.StatusUnauthorized)
	}
}

func decodeJSONRequest(w http.ResponseWriter, r *http.Request, out any, maxBytes int64) bool {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBytes))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(out); err != nil {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return false
	}
	if err := decoder.Decode(new(json.RawMessage)); !errors.Is(err, io.EOF) {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return false
	}
	return true
}

func normalizedEmail(value string) (string, bool) {
	email := strings.ToLower(strings.TrimSpace(value))
	if len(email) > 254 {
		return "", false
	}
	address, err := mail.ParseAddress(email)
	return email, err == nil && address.Address == email
}

func writeAuthError(w http.ResponseWriter, action string, err error) {
	log.Printf("%s: %v", action, err)
	http.Error(w, "internal server error", http.StatusInternalServerError)
}
