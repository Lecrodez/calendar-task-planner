package handler

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
	"time"

	model "calendar-task-planner/internal/models"
	"calendar-task-planner/internal/repository"
)

type taskHandler struct {
	store taskStore
}

type taskStore interface {
	GetTasks(ctx context.Context, ownerID int64) ([]model.Task, error)
	CreateTask(ctx context.Context, ownerID int64, task model.Task) (model.Task, error)
	DeleteTask(ctx context.Context, ownerID, id int64) error
	SetTaskCompleted(ctx context.Context, ownerID, id int64, completed bool) (model.Task, error)
	SetTaskCategory(ctx context.Context, ownerID, id int64, category model.Category) (model.Task, error)
	ScheduleTask(ctx context.Context, ownerID, id int64, startAt, endAt time.Time) (model.Task, error)
	UnscheduleTask(ctx context.Context, ownerID, id int64) (model.Task, error)
	UpdateTask(ctx context.Context, ownerID, id int64, title, description *string) (model.Task, error)
	GetCategoryColors(ctx context.Context, ownerID int64) (map[string]string, error)
	SetCategoryColors(ctx context.Context, ownerID int64, categoryColors map[string]*string) error
}

type Complete struct {
	Completed *bool `json:"completed"`
}

type Category struct {
	Category *model.Category `json:"category"`
}

type Durability struct {
	StartAt time.Time `json:"start_at"`
	EndAt   time.Time `json:"end_at"`
}

func (h taskHandler) GetTasks(w http.ResponseWriter, r *http.Request, ownerID int64) {
	tasks, err := h.store.GetTasks(r.Context(), ownerID)
	if err != nil {
		writeTaskError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")

	if err := json.NewEncoder(w).Encode(tasks); err != nil {
		log.Printf("encode tasks: %v", err)
	}
}

func (h taskHandler) GetCategoryColors(w http.ResponseWriter, r *http.Request, ownerID int64) {
	categoryColors, err := h.store.GetCategoryColors(r.Context(), ownerID)
	if err != nil {
		writeTaskError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(categoryColors); err != nil {
		log.Printf("encode category colors: %v", err)
	}
}

func (h taskHandler) SetCategoryColors(w http.ResponseWriter, r *http.Request, ownerID int64) {
	var categoryColors map[string]*string
	if !decodeJSONRequest(w, r, &categoryColors, 32<<10) {
		return
	}
	if categoryColors == nil {
		http.Error(w, "category colors must be a JSON object", http.StatusBadRequest)
		return
	}
	if err := h.store.SetCategoryColors(r.Context(), ownerID, categoryColors); err != nil {
		writeTaskError(w, err)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h taskHandler) CreateTasks(w http.ResponseWriter, r *http.Request, ownerID int64) {
	input := model.Task{}

	if !decodeJSONRequest(w, r, &input, 32<<10) {
		return
	}

	task, err := h.store.CreateTask(r.Context(), ownerID, input)
	if err != nil {
		writeTaskError(w, err)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)

	err = json.NewEncoder(w).Encode(task)
	if err != nil {
		log.Printf("encode tasks: %v", err)
	}
}

func (h taskHandler) DeleteTask(w http.ResponseWriter, r *http.Request, ownerID int64) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)

	if err != nil || id <= 0 {
		http.Error(w, "id must be a positive integer", http.StatusBadRequest)
		return
	}

	err = h.store.DeleteTask(r.Context(), ownerID, id)
	if err != nil {
		writeTaskError(w, err)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h taskHandler) CompleteTask(w http.ResponseWriter, r *http.Request, ownerID int64) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)

	if err != nil || id <= 0 {
		http.Error(w, "id must be a positive integer", http.StatusBadRequest)
		return
	}

	var completed Complete

	err = json.NewDecoder(r.Body).Decode(&completed)

	if err != nil {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return
	}

	if completed.Completed == nil {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return
	}

	task, err := h.store.SetTaskCompleted(r.Context(), ownerID, id, *completed.Completed)
	if err != nil {
		writeTaskError(w, err)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)

	err = json.NewEncoder(w).Encode(task)
	if err != nil {
		log.Printf("encode tasks: %v", err)
	}

}

func (h taskHandler) SetTaskCategory(w http.ResponseWriter, r *http.Request, ownerID int64) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)

	if err != nil || id <= 0 {
		http.Error(w, "id must be a positive integer", http.StatusBadRequest)
		return
	}

	var category Category

	err = json.NewDecoder(r.Body).Decode(&category)

	if err != nil {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return
	}

	if category.Category == nil {
		http.Error(w, "category is required", http.StatusBadRequest)
		return
	}

	task, err := h.store.SetTaskCategory(r.Context(), ownerID, id, *category.Category)

	if err != nil {
		writeTaskError(w, err)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)

	err = json.NewEncoder(w).Encode(task)
	if err != nil {
		log.Printf("encode tasks: %v", err)
		return
	}
}

func (h taskHandler) SetScheduleTask(w http.ResponseWriter, r *http.Request, ownerID int64) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)

	if err != nil || id <= 0 {
		http.Error(w, "id must be a positive integer", http.StatusBadRequest)
		return
	}

	var dur Durability

	err = json.NewDecoder(r.Body).Decode(&dur)

	if err != nil {
		http.Error(w, "Invalid JSON", http.StatusBadRequest)
		return
	}

	task, err := h.store.ScheduleTask(r.Context(), ownerID, id, dur.StartAt, dur.EndAt)

	if err != nil {
		writeTaskError(w, err)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)

	err = json.NewEncoder(w).Encode(task)

	if err != nil {
		log.Printf("encode tasks: %v", err)
		return
	}
}

func (h taskHandler) UnscheduleTask(w http.ResponseWriter, r *http.Request, ownerID int64) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)

	if err != nil || id <= 0 {
		http.Error(w, "id must be a positive integer", http.StatusBadRequest)
		return
	}

	task, err := h.store.UnscheduleTask(r.Context(), ownerID, id)
	if err != nil {
		writeTaskError(w, err)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)

	err = json.NewEncoder(w).Encode(task)

	if err != nil {
		log.Printf("encode tasks: %v", err)
		return
	}

}

func (h taskHandler) UpdateTask(w http.ResponseWriter, r *http.Request, ownerID int64) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)

	if err != nil || id <= 0 {
		http.Error(w, "id must be a positive integer", http.StatusBadRequest)
		return
	}

	var input struct {
		Title       *string `json:"title"`
		Description *string `json:"description"`
	}
	if !decodeJSONRequest(w, r, &input, 32<<10) {
		return
	}
	if input.Title == nil && input.Description == nil {
		http.Error(w, "title or description is required", http.StatusBadRequest)
		return
	}

	task, err := h.store.UpdateTask(r.Context(), ownerID, id, input.Title, input.Description)
	if err != nil {
		writeTaskError(w, err)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)

	err = json.NewEncoder(w).Encode(task)

	if err != nil {
		log.Printf("encode tasks: %v", err)
		return
	}
}

func writeTaskError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, repository.ErrTaskNotFound):
		http.Error(w, err.Error(), http.StatusNotFound)
	case errors.Is(err, repository.ErrNoTitle), errors.Is(err, repository.ErrTitleRequired),
		errors.Is(err, repository.ErrTitleTooLong), errors.Is(err, repository.ErrCategoryNotFound),
		errors.Is(err, repository.ErrNoDurability), errors.Is(err, repository.ErrStartAfterEnd),
		errors.Is(err, repository.ErrInvalidTaskText), errors.Is(err, repository.ErrInvalidCategoryColor):
		http.Error(w, err.Error(), http.StatusBadRequest)
	case errors.Is(err, repository.ErrDescritionTooLong):
		http.Error(w, err.Error(), http.StatusBadRequest)
	default:
		log.Printf("task store: %v", err)
		http.Error(w, "internal server error", http.StatusInternalServerError)
	}
}
