package handler

import (
	"encoding/json"
	"log"
	"net/http"
	"strconv"
	"time"

	model "calendar-task-planner/internal/models"
	"calendar-task-planner/internal/repository"
)

type taskHandler struct {
	store *repository.MemoryStore
}

type Complete struct {
	Completed *bool `json:"completed"`
}

type Category struct {
	Category model.Category `json:"category"`
}

type Durability struct {
	StartAt time.Time `json:"start_at"`
	EndAt   time.Time `json:"end_at"`
}

func (h taskHandler) GetTasks(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	tasks := h.store.GetTasks()

	err := json.NewEncoder(w).Encode(tasks)
	if err != nil {
		log.Printf("encode tasks: %v", err)
	}
}

func (h taskHandler) CreateTasks(w http.ResponseWriter, r *http.Request) {
	task := model.Task{}

	err := json.NewDecoder(r.Body).Decode(&task)
	if err != nil {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return
	}

	task, err = h.store.CreateTask(task)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)

	err = json.NewEncoder(w).Encode(task)
	if err != nil {
		log.Printf("encode tasks: %v", err)
	}
}

func (h taskHandler) DeleteTask(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)

	if err != nil || id <= 0 {
		http.Error(w, "id must be a positive integer", http.StatusBadRequest)
		return
	}

	err = h.store.DeleteTask(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func (h taskHandler) CompleteTask(w http.ResponseWriter, r *http.Request) {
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

	task, err := h.store.SetTaskCompleted(id, *completed.Completed)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)

	err = json.NewEncoder(w).Encode(task)
	if err != nil {
		log.Printf("encode tasks: %v", err)
	}

}

func (h taskHandler) SetTaskCategory(w http.ResponseWriter, r *http.Request) {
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

	task, err := h.store.SetTaskCategory(id, category.Category)

	if err == repository.ErrCategoryNotFound {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err == repository.ErrTaskNotFound {
		http.Error(w, err.Error(), http.StatusNotFound)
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

func (h taskHandler) SetScheduleTask(w http.ResponseWriter, r *http.Request) {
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

	task, err := h.store.ScheduleTask(id, dur.StartAt, dur.EndAt)

	if err == repository.ErrNoDurability {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err == repository.ErrStartAfterEnd {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if err == repository.ErrTaskNotFound {
		http.Error(w, err.Error(), http.StatusNotFound)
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

func (h taskHandler) UnscheduleTask(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)

	if err != nil || id <= 0 {
		http.Error(w, "id must be a positive integer", http.StatusBadRequest)
		return
	}

	task, err := h.store.UnscheduleTask(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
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
