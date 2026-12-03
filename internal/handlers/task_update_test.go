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
)

func TestUpdateTask(t *testing.T) {
	store := newTaskTestStore(t)
	start := time.Date(2026, 12, 3, 10, 0, 0, 0, time.UTC)
	end := start.Add(time.Hour)
	task, err := store.CreateTask(t.Context(), testOwnerID, model.Task{
		Title: "Исходное название", Description: "Исходное описание", Category: model.CategoryImportantUrgent,
		Completed: true, StartAt: &start, EndAt: &end,
	})
	if err != nil {
		t.Fatal(err)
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
		{"нет описания", taskPath(task.ID), `{"title":"Название"}`, ownerToken, http.StatusBadRequest},
		{"нет названия", taskPath(task.ID), `{"description":"Описание"}`, ownerToken, http.StatusBadRequest},
		{"пустое название", taskPath(task.ID), `{"title":"  ","description":""}`, ownerToken, http.StatusBadRequest},
		{"название больше 255 байт", taskPath(task.ID), `{"title":` + strconv.Quote(strings.Repeat("я", 128)) + `,"description":""}`, ownerToken, http.StatusBadRequest},
	} {
		t.Run(tc.name, func(t *testing.T) {
			patch(t, tc.path, tc.body, tc.token, tc.status)
		})
	}
	initial, err := store.GetTasks(t.Context(), testOwnerID)
	if err != nil || len(initial) != 1 || initial[0].Title != task.Title || initial[0].Description != task.Description {
		t.Fatalf("отклонённые запросы изменили задачу: %+v, %v", initial, err)
	}

	for _, tc := range []struct{ body, description string }{
		{valid, "Строка 1\nСтрока 2"},
		{`{"title":"Новое название","description":""}`, ""},
	} {
		rec := patch(t, taskPath(task.ID), tc.body, ownerToken, http.StatusOK)
		var updated model.Task
		if err := json.NewDecoder(rec.Body).Decode(&updated); err != nil {
			t.Fatal(err)
		}
		saved, err := store.GetTasks(t.Context(), testOwnerID)
		if err != nil || len(saved) != 1 {
			t.Fatalf("не удалось прочитать задачу: %+v, %v", saved, err)
		}
		for _, got := range []model.Task{updated, saved[0]} {
			if got.ID != task.ID || got.Title != "Новое название" || got.Description != tc.description ||
				got.Category != task.Category || !got.Completed || got.StartAt == nil || got.EndAt == nil ||
				!got.StartAt.Equal(start) || !got.EndAt.Equal(end) {
				t.Fatalf("неожиданное состояние задачи: %+v", got)
			}
		}
	}
}
