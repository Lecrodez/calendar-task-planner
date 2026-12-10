package handler

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"calendar-task-planner/internal/auth"
	model "calendar-task-planner/internal/models"
	"calendar-task-planner/internal/repository"
	"calendar-task-planner/internal/testdatabase"
)

func testTokens(t *testing.T, letter byte) *auth.Tokens {
	t.Helper()
	tokens, err := auth.NewTokens(bytes.Repeat([]byte{letter}, 32), 15*time.Minute, 168*time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	return tokens
}

func newTaskTestStore(t *testing.T) *repository.PostgresStore {
	t.Helper()
	store := repository.NewPostgresStore(testdatabase.Open(t))
	user, err := store.CreateUser(t.Context(), "owner@example.test", "Owner", "test-only")
	if err != nil || user.ID != testOwnerID {
		t.Fatalf("create task owner %d: %v", user.ID, err)
	}
	return store
}

func newTaskTestRouter(t *testing.T, store *repository.PostgresStore) http.Handler {
	t.Helper()
	tokens := testTokens(t, 'k')
	router := NewRouter(store, store, tokens)
	token, err := tokens.Issue(testOwnerID)
	if err != nil {
		t.Fatal(err)
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Header.Set("Authorization", "Bearer "+token)
		router.ServeHTTP(w, r)
	})
}

func TestRegistrationLoginAndTaskOwnership(t *testing.T) {
	const password = "example password for tests"
	store := repository.NewPostgresStore(testdatabase.Open(t))
	tokens := testTokens(t, 'k')
	router := NewRouter(store, store, tokens)
	send := func(method, path, body, token string, want int) *httptest.ResponseRecorder {
		t.Helper()
		rec := httptest.NewRecorder()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		router.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Fatalf("%s %s: статус %d, ожидали %d", method, path, rec.Code, want)
		}
		return rec
	}

	type tokenResponse struct {
		User        model.User `json:"user"`
		AccessToken string     `json:"access_token"`
	}
	readToken := func(rec *httptest.ResponseRecorder) tokenResponse {
		t.Helper()
		var response tokenResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &response); err != nil {
			t.Fatal(err)
		}
		id, err := tokens.Verify(response.AccessToken)
		if err != nil || id != response.User.ID || id <= 0 {
			t.Fatalf("токен не связан с пользователем %d: %v", response.User.ID, err)
		}
		if strings.Contains(rec.Body.String(), "password") || rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("ответ раскрыл пароль или не запретил кеширование токена")
		}
		return response
	}

	send("GET", "/health", "", "", http.StatusOK)
	send("GET", "/tasks", "", "", http.StatusUnauthorized)
	send("POST", "/users", `{"email":"alice@example.test","username":"Alice","password":"tiny"}`, "", http.StatusBadRequest)
	firstBody := fmt.Sprintf(`{"email":" Alice@EXAMPLE.TEST ","username":"Alice","password":%q}`, password)
	first := readToken(send("POST", "/users", firstBody, "", http.StatusCreated))
	_, hash, err := store.FindUserCredentials(t.Context(), first.User.Email)
	if err != nil || first.User.Email != "alice@example.test" || !strings.HasPrefix(hash, "$argon2id$") {
		t.Fatal("email не нормализован или пароль сохранён без Argon2id")
	}
	send("POST", "/users", firstBody, "", http.StatusConflict)
	secondBody := fmt.Sprintf(`{"email":"bob@example.test","username":"Bob","password":%q}`, password)
	second := readToken(send("POST", "/users", secondBody, "", http.StatusCreated))

	wrongPassword := `{"email":"alice@example.test","password":"wrong"}`
	missingUser := `{"email":"missing@example.test","password":"wrong"}`
	wrong := send("POST", "/auth/login", wrongPassword, "", http.StatusUnauthorized)
	missing := send("POST", "/auth/login", missingUser, "", http.StatusUnauthorized)
	if wrong.Body.String() != missing.Body.String() {
		t.Fatal("вход подсказывает, существует ли пользователь")
	}
	loginBody := fmt.Sprintf(`{"email":"ALICE@example.test","password":%q}`, password)
	session := readToken(send("POST", "/auth/login", loginBody, "", http.StatusOK))
	if session.User.ID != first.User.ID {
		t.Fatal("вход вернул другого пользователя")
	}

	taskWithOwner := fmt.Sprintf(`{"title":"Моя задача","owner_id":%d}`, second.User.ID)
	send("POST", "/tasks", taskWithOwner, session.AccessToken, http.StatusBadRequest)
	created := send("POST", "/tasks", `{"title":"Моя задача"}`, session.AccessToken, http.StatusCreated)
	var task model.Task
	if err := json.Unmarshal(created.Body.Bytes(), &task); err != nil || task.ID <= 0 {
		t.Fatalf("задача не создана: %v", err)
	}
	owned := send("GET", "/tasks", "", session.AccessToken, http.StatusOK)
	var tasks []model.Task
	if err := json.Unmarshal(owned.Body.Bytes(), &tasks); err != nil {
		t.Fatal(err)
	}
	if len(tasks) != 1 || tasks[0].ID != task.ID {
		t.Fatalf("ожидали только задачу %d у владельца, получили %+v", task.ID, tasks)
	}
	other := send("GET", "/tasks", "", second.AccessToken, http.StatusOK)
	if strings.TrimSpace(other.Body.String()) != "[]" {
		t.Fatal("другому пользователю видна чужая задача")
	}
	path := fmt.Sprintf("/tasks/%d", task.ID)
	send("PATCH", path, `{"completed":true}`, second.AccessToken, http.StatusNotFound)
	send("DELETE", path, "", second.AccessToken, http.StatusNotFound)
	badToken, err := testTokens(t, 'x').Issue(first.User.ID)
	if err != nil {
		t.Fatal(err)
	}
	send("DELETE", path, "", badToken, http.StatusUnauthorized)
	send("DELETE", path, "", session.AccessToken, http.StatusNoContent)
}

func TestRefreshRotatesTokenOnce(t *testing.T) {
	const password = "example password for tests"
	store := repository.NewPostgresStore(testdatabase.Open(t))
	user, err := store.CreateUser(t.Context(), "refresh@example.test", "Refresh", auth.HashPassword(password))
	if err != nil {
		t.Fatal(err)
	}
	tokens, err := auth.NewTokens(bytes.Repeat([]byte{'k'}, 32), 30*time.Second, 2*time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	router := NewRouter(store, store, tokens)

	login := httptest.NewRecorder()
	start := time.Now().Truncate(time.Second)
	body := fmt.Sprintf(`{"email":%q,"password":%q}`, user.Email, password)
	router.ServeHTTP(login, httptest.NewRequest(http.MethodPost, "/auth/login", strings.NewReader(body)))
	if login.Code != http.StatusOK {
		t.Fatalf("login returned %d, want 200", login.Code)
	}
	cookies := login.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != "refresh_token" || cookies[0].Value == "" {
		t.Fatal("login did not set a refresh cookie")
	}
	if expiry := cookies[0].Expires; expiry.Before(start.Add(2*time.Hour)) || expiry.After(time.Now().Truncate(time.Second).Add(2*time.Hour)) {
		t.Fatalf("cookie expiry %v does not match the configured refresh lifetime", expiry)
	}

	refresh := func(cookie *http.Cookie) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/auth/refresh", nil)
		req.AddCookie(cookie)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	responses := make(chan *httptest.ResponseRecorder, 2)
	for range 2 {
		go func() { responses <- refresh(cookies[0]) }()
	}
	success, rejected := <-responses, <-responses
	if success.Code != http.StatusOK {
		success, rejected = rejected, success
	}
	if success.Code != http.StatusOK || rejected.Code != http.StatusUnauthorized {
		t.Fatalf("concurrent refresh returned %d and %d, want 200 and 401", success.Code, rejected.Code)
	}

	rotated := success.Result().Cookies()
	if len(rotated) != 1 || rotated[0].Name != "refresh_token" || rotated[0].Value == "" || rotated[0].Value == cookies[0].Value {
		t.Fatal("refresh did not replace the cookie value")
	}
	if !rotated[0].Expires.Equal(cookies[0].Expires) {
		t.Fatal("refresh changed the session expiration")
	}
	for _, result := range []*httptest.ResponseRecorder{login, success} {
		var payload struct {
			AccessToken string `json:"access_token"`
			ExpiresIn   int64  `json:"expires_in"`
		}
		if err := json.Unmarshal(result.Body.Bytes(), &payload); err != nil {
			t.Fatal(err)
		}
		var claims jwt.RegisteredClaims
		if _, _, err := jwt.NewParser().ParseUnverified(payload.AccessToken, &claims); err != nil {
			t.Fatal(err)
		}
		if payload.ExpiresIn != 30 || claims.ExpiresAt == nil || claims.IssuedAt == nil ||
			claims.ExpiresAt.Sub(claims.IssuedAt.Time) != 30*time.Second {
			t.Fatal("JWT claims and expires_in do not match the configured access lifetime")
		}
	}
	var response struct {
		User        model.User `json:"user"`
		AccessToken string     `json:"access_token"`
	}
	if err := json.Unmarshal(success.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	userID, err := tokens.Verify(response.AccessToken)
	if err != nil || userID != user.ID || response.User != user {
		t.Fatalf("refresh did not return credentials for the session owner: %v", err)
	}
	if status := refresh(rotated[0]).Code; status != http.StatusOK {
		t.Fatalf("rotated cookie returned %d, want 200", status)
	}
}
