package handler

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	model "calendar-task-planner/internal/models"
	"calendar-task-planner/internal/repository"
	"calendar-task-planner/internal/testdatabase"
)

func TestUpdateTask(t *testing.T) {
	store := newTaskTestStore(t)
	start := time.Date(2026, 12, 3, 10, 0, 0, 0, time.UTC)
	end := start.Add(time.Hour)
	body, err := json.Marshal(model.Task{
		Title: "Исходное название", Description: "Исходное описание", Category: model.CategoryImportantUrgent,
		Completed: true, StartAt: &start, EndAt: &end,
	})
	if err != nil {
		t.Fatal(err)
	}
	created := sendTaskJSON(t, newTaskTestRouter(t, store), http.MethodPost, "/tasks", string(body))
	task := decodeTaskResponse(t, created, http.StatusCreated)
	if task.ID <= 0 || task.Title != "Исходное название" || task.Description != "Исходное описание" {
		t.Fatalf("POST вернул неожиданную задачу: %+v", task)
	}
	other, err := store.CreateUser(t.Context(), "other@example.test", "Other", "test-only")
	if err != nil {
		t.Fatal(err)
	}
	tokens := testTokens(t, 'u')
	issueToken := func(id int64) string {
		t.Helper()
		token, err := tokens.Issue(id)
		if err != nil {
			t.Fatal(err)
		}
		return token
	}
	ownerToken, otherToken := issueToken(testOwnerID), issueToken(other.ID)
	router := NewRouter(store, store, tokens)
	taskPath := func(id int64) string { return fmt.Sprintf("/tasks/%d/details", id) }
	patch := func(t *testing.T, path, body, token string, wantStatus int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(http.MethodPatch, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != wantStatus {
			t.Fatalf("PATCH %s: получили %d, ожидали %d: %s", path, rec.Code, wantStatus, rec.Body)
		}
		return rec
	}
	const valid = `{"title":"Новое название","description":"Строка 1\nСтрока 2"}`
	for _, tc := range []struct {
		name, path, body, token string
		status                  int
	}{
		{"без токена", taskPath(task.ID), valid, "", http.StatusUnauthorized},
		{"чужая задача", taskPath(task.ID), valid, otherToken, http.StatusNotFound},
		{"задачи нет", taskPath(task.ID + 1), valid, ownerToken, http.StatusNotFound},
		{"некорректный ID", taskPath(0), valid, ownerToken, http.StatusBadRequest},
		{"некорректный JSON", taskPath(task.ID), `{"title":`, ownerToken, http.StatusBadRequest},
		{"нет полей", taskPath(task.ID), `{}`, ownerToken, http.StatusBadRequest},
		{"пустое название", taskPath(task.ID), `{"title":"  ","description":""}`, ownerToken, http.StatusBadRequest},
		{"нулевой символ в названии", taskPath(task.ID), `{"title":"Новое\u0000название"}`, ownerToken, http.StatusBadRequest},
		{"нулевой символ в описании", taskPath(task.ID), `{"description":"Новое\u0000описание"}`, ownerToken, http.StatusBadRequest},
		{"название больше 180 байт", taskPath(task.ID), `{"title":` + strconv.Quote(strings.Repeat("я", 91)) + `}`, ownerToken, http.StatusBadRequest},
	} {
		t.Run(tc.name, func(t *testing.T) {
			patch(t, tc.path, tc.body, tc.token, tc.status)
		})
	}
	initial, err := store.GetTasks(t.Context(), testOwnerID)
	if err != nil || len(initial) != 1 || initial[0].Title != task.Title || initial[0].Description != task.Description {
		t.Fatalf("отклонённые запросы изменили задачу: %+v, %v", initial, err)
	}

	for _, tc := range []struct{ body, title, description string }{
		{`{"title":"Переименована"}`, "Переименована", task.Description},
		{`{"description":"Новое описание"}`, "Переименована", "Новое описание"},
		{valid, "Новое название", "Строка 1\nСтрока 2"},
		{`{"description":""}`, "Новое название", ""},
	} {
		rec := patch(t, taskPath(task.ID), tc.body, ownerToken, http.StatusOK)
		updated := decodeTaskResponse(t, rec, http.StatusOK)
		saved, err := store.GetTasks(t.Context(), testOwnerID)
		if err != nil || len(saved) != 1 {
			t.Fatalf("не удалось прочитать задачу: %+v, %v", saved, err)
		}
		for _, got := range []model.Task{updated, saved[0]} {
			if got.ID != task.ID || got.Title != tc.title || got.Description != tc.description ||
				got.Category != task.Category || !got.Completed || got.StartAt == nil || got.EndAt == nil ||
				!got.StartAt.Equal(start) || !got.EndAt.Equal(end) {
				t.Fatalf("неожиданное состояние задачи: %+v", got)
			}
		}
	}
}

func TestUpdateTaskKeepsLegacyDescription(t *testing.T) {
	pool := testdatabase.Open(t)
	store := repository.NewPostgresStore(pool)
	owner, err := store.CreateUser(t.Context(), "owner@example.test", "Owner", "test-only")
	if err != nil || owner.ID != testOwnerID {
		t.Fatalf("создать владельца задачи: id=%d, ошибка=%v", owner.ID, err)
	}

	// Эта задача была создана до ограничения размера описания.
	description := strings.Repeat("x", 40<<10)
	var id int64
	err = pool.QueryRow(t.Context(), `
		INSERT INTO tasks (owner_id, title, description)
		VALUES ($1, $2, $3)
		RETURNING id
	`, owner.ID, "Старое название", description).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}

	const title = "Новое название"
	router := newTaskTestRouter(t, store)
	rec := sendTaskJSON(t, router, http.MethodPatch, fmt.Sprintf("/tasks/%d/details", id), `{"title":"Новое название"}`)
	updated := decodeTaskResponse(t, rec, http.StatusOK)

	saved, err := store.GetTasks(t.Context(), owner.ID)
	if err != nil || len(saved) != 1 {
		t.Fatalf("прочитать задачу из базы: количество=%d, ошибка=%v", len(saved), err)
	}
	for _, got := range []model.Task{updated, saved[0]} {
		if got.ID != id || got.Title != title || got.Description != description {
			t.Fatalf("после переименования: id=%d, название=%q, длина описания=%d", got.ID, got.Title, len(got.Description))
		}
	}
}

func TestTaskDescriptionLimit(t *testing.T) {
	router := newTaskTestRouter(t, newTaskTestStore(t))
	atLimit := strconv.Quote(strings.Repeat("x", 1000))
	tooLong := strconv.Quote(strings.Repeat("x", 1001))
	rec := sendTaskJSON(t, router, http.MethodPost, "/tasks", `{"title":"Задача","description":`+atLimit+`}`)
	task := decodeTaskResponse(t, rec, http.StatusCreated)

	for _, tc := range []struct{ name, method, path, body string }{
		{"создание без даты", http.MethodPost, "/tasks", `{"title":"Задача","description":` + tooLong + `}`},
		{"создание с датой", http.MethodPost, "/tasks", `{"title":"Задача","description":` + tooLong +
			`,"start_at":"2026-12-03T10:00:00Z","end_at":"2026-12-03T11:00:00Z"}`},
		{"частичное обновление", http.MethodPatch, fmt.Sprintf("/tasks/%d/details", task.ID), `{"description":` + tooLong + `}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rec := sendTaskJSON(t, router, tc.method, tc.path, tc.body)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("получили %d, ожидали %d", rec.Code, http.StatusBadRequest)
			}
		})
	}
}

func sendTaskJSON(t *testing.T, router http.Handler, method, path, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	return rec
}

func decodeTaskResponse(t *testing.T, rec *httptest.ResponseRecorder, status int) model.Task {
	t.Helper()
	if rec.Code != status {
		t.Fatalf("получили %d, ожидали %d: %s", rec.Code, status, rec.Body)
	}
	var task model.Task
	if err := json.NewDecoder(rec.Body).Decode(&task); err != nil {
		t.Fatal(err)
	}
	return task
}
