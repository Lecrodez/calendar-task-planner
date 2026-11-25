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

	model "calendar-task-planner/internal/models"
	"calendar-task-planner/internal/repository"
)

func TestDeleteTaskInvalidID(t *testing.T) {
	req := httptest.NewRequest(http.MethodDelete, "/tasks/0", nil)
	req.SetPathValue("id", "0")

	rec := httptest.NewRecorder()
	DeleteTask(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Errorf("получили статус %d, ожидали %d", rec.Code, http.StatusBadRequest)
	}
}

func TestDeleteTaskNonNumericID(t *testing.T) {
	req := httptest.NewRequest(http.MethodDelete, "/tasks/abc", nil)
	req.SetPathValue("id", "abc")

	rec := httptest.NewRecorder()
	DeleteTask(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Errorf("получили статус %d, ожидали %d", rec.Code, http.StatusBadRequest)
	}
}

func TestDoubleDelete(t *testing.T) {
	const title = "создать и удалить"
	body, err := json.Marshal(map[string]string{
		"title":    title,
		"start_at": "2026-11-12T18:00:00+05:00",
		"end_at":   "2026-11-12T19:00:00+05:00",
	})
	if err != nil {
		t.Fatalf("marshal task: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/tasks", bytes.NewReader(body))

	rec := httptest.NewRecorder()

	mux := http.NewServeMux()
	mux.HandleFunc("POST /tasks", CreateTasks)
	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("получили статус %d, ожидали %d", rec.Code, http.StatusCreated)
	}

	task := model.Task{}

	err = json.NewDecoder(rec.Body).Decode(&task)

	if err != nil {
		t.Fatalf("json decode task: %v", err)
	}

	if task.ID <= 0 {
		t.Fatalf("получили неположительный ID %d", task.ID)
	}
	t.Cleanup(func() { _ = repository.DeleteTask(task.ID) })
	if got := rec.Result().Header.Get("Content-Type"); got != "application/json" {
		t.Errorf("получили Content-Type %q, ожидали application/json", got)
	}
	if task.Title != title {
		t.Errorf("получили название %q, ожидали %q", task.Title, title)
	}

	mux.HandleFunc("GET /tasks", GetTasks)
	list := httptest.NewRecorder()
	mux.ServeHTTP(list, httptest.NewRequest(http.MethodGet, "/tasks", nil))
	if list.Code != http.StatusOK {
		t.Fatalf("GET /tasks: статус %d, ожидали 200", list.Code)
	}
	if got := list.Result().Header.Get("Content-Type"); got != "application/json" {
		t.Errorf("GET /tasks: Content-Type %q, ожидали application/json", got)
	}
	var tasks []model.Task
	if err := json.NewDecoder(list.Body).Decode(&tasks); err != nil {
		t.Fatalf("прочитать список задач: %v", err)
	}
	if len(tasks) != 1 || tasks[0].ID != task.ID || tasks[0].Title != task.Title {
		t.Fatalf("ожидали в списке созданную задачу %+v, получили %+v", task, tasks)
	}

	path := fmt.Sprintf("/tasks/%d", task.ID)
	deleteReq := httptest.NewRequest(http.MethodDelete, path, nil)

	rec = httptest.NewRecorder()

	mux.HandleFunc("DELETE /tasks/{id}", DeleteTask)
	mux.ServeHTTP(rec, deleteReq)

	if rec.Body.Len() != 0 {
		t.Fatalf("Body: %q", rec.Body.String())
	}

	if rec.Code != http.StatusNoContent {
		t.Fatalf("получили статус %d, ожидали %d", rec.Code, http.StatusNoContent)
	}

	rec = httptest.NewRecorder()

	deleteReq = httptest.NewRequest(http.MethodDelete, path, nil)
	mux.ServeHTTP(rec, deleteReq)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("получили статус %d, ожидали %d", rec.Code, http.StatusNotFound)
	}

	if got := strings.TrimSpace(rec.Body.String()); got != "task not found" {
		t.Errorf("получили тело %q, ожидали %q", got, "task not found")
	}
}

func TestGetTasksEmpty(t *testing.T) {
	rec := httptest.NewRecorder()
	GetTasks(rec, httptest.NewRequest(http.MethodGet, "/tasks", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("получили статус %d, ожидали 200", rec.Code)
	}
	if got := strings.TrimSpace(rec.Body.String()); got != "[]" {
		t.Errorf("получили %q, ожидали пустой JSON-массив", got)
	}
}

func TestCreateTasksBadRequest(t *testing.T) {
	const start = `"start_at":"2026-11-12T18:00:00+05:00"`
	const end = `"end_at":"2026-11-12T19:00:00+05:00"`
	tests := []struct {
		name string
		body string
		want string
	}{
		{"malformed JSON", `{`, "invalid JSON"},
		{"empty title", `{"title":"",` + start + `,` + end + `}`, "title is required"},
		{"missing start", `{"title":"Task",` + end + `}`, "start_at and end_at are required"},
		{"missing end", `{"title":"Task",` + start + `}`, "start_at and end_at are required"},
		{"end before start", `{"title":"Task",` + start + `,"end_at":"2026-11-12T17:00:00+05:00"}`, "end_at must be after start_at"},
		{"end equals start", `{"title":"Task",` + start + `,"end_at":"2026-11-12T18:00:00+05:00"}`, "end_at must be after start_at"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			before := len(repository.GetTasks())
			req := httptest.NewRequest(http.MethodPost, "/tasks", strings.NewReader(tt.body))
			rec := httptest.NewRecorder()
			CreateTasks(rec, req)
			if rec.Code != http.StatusBadRequest {
				t.Errorf("получили статус %d, ожидали 400", rec.Code)
			}
			if got := strings.TrimSpace(rec.Body.String()); got != tt.want {
				t.Errorf("получили сообщение %q, ожидали %q", got, tt.want)
			}
			if after := len(repository.GetTasks()); after != before {
				t.Errorf("после отклонённого запроса число задач изменилось с %d до %d", before, after)
			}
		})
	}
}

func TestCompleteTaskUpdatesBothValues(t *testing.T) {
	start := time.Date(2026, time.November, 12, 18, 0, 0, 0, time.UTC)
	end := start.Add(time.Hour)
	task, err := repository.CreateTask(model.Task{
		Title: "Проверить статус задачи", StartAt: &start, EndAt: &end,
	})
	if err != nil {
		t.Fatalf("создать задачу: %v", err)
	}
	t.Cleanup(func() { _ = repository.DeleteTask(task.ID) })

	mux := http.NewServeMux()
	mux.HandleFunc("PATCH /tasks/{id}", CompleteTask)
	path := fmt.Sprintf("/tasks/%d", task.ID)
	for _, completed := range []bool{true, false} {
		req := httptest.NewRequest(http.MethodPatch, path, strings.NewReader(fmt.Sprintf(`{"completed":%t}`, completed)))
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("completed=%t: статус %d, ожидали 200, тело %q", completed, rec.Code, rec.Body.String())
		}
		if got := rec.Result().Header.Get("Content-Type"); got != "application/json" {
			t.Errorf("Content-Type %q, ожидали application/json", got)
		}
		var updated struct {
			ID        int64 `json:"id"`
			Completed *bool `json:"completed"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &updated); err != nil {
			t.Fatalf("прочитать обновлённую задачу: %v", err)
		}
		if updated.ID != task.ID || updated.Completed == nil || *updated.Completed != completed {
			t.Errorf("ожидали задачу %d с completed=%t, получили JSON %q", task.ID, completed, rec.Body.String())
		}
	}
}

func TestCompleteTaskRejectsInvalidRequests(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("PATCH /tasks/{id}", CompleteTask)
	tests := []struct {
		name string
		path string
		body string
		want int
	}{
		{"invalid ID", "/tasks/0", `{"completed":true}`, http.StatusBadRequest},
		{"malformed JSON", "/tasks/1", `{`, http.StatusBadRequest},
		{"missing completed", "/tasks/1", `{}`, http.StatusBadRequest},
		{"null completed", "/tasks/1", `{"completed":null}`, http.StatusBadRequest},
		{"wrong completed type", "/tasks/1", `{"completed":"false"}`, http.StatusBadRequest},
		{"unknown task", "/tasks/9223372036854775807", `{"completed":true}`, http.StatusNotFound},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPatch, tt.path, strings.NewReader(tt.body))
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, req)
			if rec.Code != tt.want {
				t.Errorf("получили статус %d, ожидали %d, тело %q", rec.Code, tt.want, rec.Body.String())
			}
		})
	}
}
