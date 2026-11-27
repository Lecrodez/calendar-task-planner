package handler

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	model "calendar-task-planner/internal/models"
)

const validSchedule = `{"start_at":"2026-11-26T18:00:00+05:00","end_at":"2026-11-26T19:00:00+05:00"}`

func TestTaskScheduleLifecycle(t *testing.T) {
	mux := newTaskTestRouter(t, newTaskTestStore(t))

	request := func(method, path, body string, wantStatus int, out any) {
		t.Helper()
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(method, path, strings.NewReader(body)))
		if rec.Code != wantStatus {
			t.Fatalf("%s %s: получили статус %d, ожидали %d, тело %q", method, path, rec.Code, wantStatus, rec.Body.String())
		}
		if err := json.Unmarshal(rec.Body.Bytes(), out); err != nil {
			t.Fatalf("%s %s: прочитать JSON: %v", method, path, err)
		}
	}

	const title = "Подготовиться к собеседованию"
	var created model.Task
	request(http.MethodPost, "/tasks", `{"title":"`+title+`"}`, http.StatusCreated, &created)
	if created.ID <= 0 || created.StartAt != nil || created.EndAt != nil || created.Category != "" {
		t.Fatalf("ожидали задачу во входящих, получили %+v", created)
	}

	path := fmt.Sprintf("/tasks/%d", created.ID)
	var scheduled model.Task
	request(http.MethodPatch, path+"/schedule", validSchedule, http.StatusOK, &scheduled)
	wantStart := time.Date(2026, time.November, 26, 13, 0, 0, 0, time.UTC)
	wantEnd := wantStart.Add(time.Hour)
	if scheduled.ID != created.ID || scheduled.Category != "" ||
		scheduled.StartAt == nil || !scheduled.StartAt.Equal(wantStart) ||
		scheduled.EndAt == nil || !scheduled.EndAt.Equal(wantEnd) {
		t.Fatalf("ожидали задачу %d с датами и без категории, получили %+v", created.ID, scheduled)
	}

	var categorized model.Task
	request(http.MethodPatch, path+"/category", `{"category":"important_urgent"}`, http.StatusOK, &categorized)
	if categorized.Category != model.CategoryImportantUrgent ||
		categorized.StartAt == nil || !categorized.StartAt.Equal(wantStart) ||
		categorized.EndAt == nil || !categorized.EndAt.Equal(wantEnd) {
		t.Fatalf("ожидали назначенную категорию и прежние даты, получили %+v", categorized)
	}

	var unscheduled struct {
		ID       int64           `json:"id"`
		Category model.Category  `json:"category"`
		StartAt  json.RawMessage `json:"start_at"`
		EndAt    json.RawMessage `json:"end_at"`
	}
	request(http.MethodDelete, path+"/schedule", "", http.StatusOK, &unscheduled)
	if unscheduled.ID != created.ID || unscheduled.Category != model.CategoryImportantUrgent ||
		string(unscheduled.StartAt) != "null" || string(unscheduled.EndAt) != "null" {
		t.Fatalf("после снятия с календаря получили ID=%d, category=%q, start_at=%s, end_at=%s",
			unscheduled.ID, unscheduled.Category, unscheduled.StartAt, unscheduled.EndAt)
	}

	var tasks []model.Task
	request(http.MethodGet, "/tasks", "", http.StatusOK, &tasks)
	for _, task := range tasks {
		if task.ID == created.ID {
			if task.Title != title || task.Category != model.CategoryImportantUrgent || task.StartAt != nil || task.EndAt != nil {
				t.Errorf("в хранилище ожидали прежнюю задачу без дат, получили %+v", task)
			}
			return
		}
	}
	t.Fatalf("задача %d пропала из списка после снятия с календаря", created.ID)
}

func TestTaskScheduleRejectsInvalidRequests(t *testing.T) {
	store := newTaskTestStore(t)
	mux := newTaskTestRouter(t, store)

	task, err := store.CreateTask(t.Context(), testOwnerID, model.Task{Title: "Проверить даты"})
	if err != nil {
		t.Fatalf("создать задачу: %v", err)
	}
	path := fmt.Sprintf("/tasks/%d/schedule", task.ID)
	const missingPath = "/tasks/9223372036854775807/schedule"

	tests := []struct {
		name, method, path, body string
		wantStatus               int
	}{
		{"invalid schedule ID", http.MethodPatch, "/tasks/0/schedule", validSchedule, http.StatusBadRequest},
		{"malformed JSON", http.MethodPatch, path, `{`, http.StatusBadRequest},
		{"missing end", http.MethodPatch, path, `{"start_at":"2026-11-26T18:00:00+05:00"}`, http.StatusBadRequest},
		{"end before start", http.MethodPatch, path, `{"start_at":"2026-11-26T18:00:00+05:00","end_at":"2026-11-26T17:00:00+05:00"}`, http.StatusBadRequest},
		{"schedule missing task", http.MethodPatch, missingPath, validSchedule, http.StatusNotFound},
		{"invalid unschedule ID", http.MethodDelete, "/tasks/0/schedule", "", http.StatusBadRequest},
		{"unschedule missing task", http.MethodDelete, missingPath, "", http.StatusNotFound},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, httptest.NewRequest(tt.method, tt.path, strings.NewReader(tt.body)))
			if rec.Code != tt.wantStatus {
				t.Errorf("получили статус %d, ожидали %d, тело %q", rec.Code, tt.wantStatus, rec.Body.String())
			}
		})
	}
	tasks, err := store.GetTasks(t.Context(), testOwnerID)
	if err != nil {
		t.Fatalf("прочитать задачи: %v", err)
	}
	for _, stored := range tasks {
		if stored.ID == task.ID {
			if stored.StartAt != nil || stored.EndAt != nil {
				t.Errorf("отклонённые запросы изменили даты задачи: %+v", stored)
			}
			return
		}
	}
	t.Fatalf("задача %d пропала после отклонённых запросов", task.ID)
}
