package handler

import (
	model "calendar-task-planner/internal/models"
	"calendar-task-planner/internal/repository"
	"encoding/json"
	"log"
	"net/http"
	"strconv"
	"time"
)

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

func GetTasks(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	tasks := repository.GetTasks()

	err := json.NewEncoder(w).Encode(tasks)
	if err != nil {
		log.Printf("encode tasks: %v", err)
	}
}

func CreateTasks(w http.ResponseWriter, r *http.Request) {
	task := model.Task{}

	err := json.NewDecoder(r.Body).Decode(&task)
	if err != nil {
		http.Error(w, "invalid JSON", http.StatusBadRequest)
		return
	}

	task, err = repository.CreateTask(task)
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

func DeleteTask(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)

	if err != nil || id <= 0 {
		http.Error(w, "id must be a positive integer", http.StatusBadRequest)
		return
	}

	err = repository.DeleteTask(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

func CompleteTask(w http.ResponseWriter, r *http.Request) {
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

	task, err := repository.SetTaskCompleted(id, *completed.Completed)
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

func SetTaskCategory(w http.ResponseWriter, r *http.Request) {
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

	task, err := repository.SetTaskCategory(id, category.Category)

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

func SetScheduleTask(w http.ResponseWriter, r *http.Request) {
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

	task, err := repository.ScheduleTask(id, dur.StartAt, dur.EndAt)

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

func UnscheduleTask(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)

	if err != nil || id <= 0 {
		http.Error(w, "id must be a positive integer", http.StatusBadRequest)
		return
	}

	task, err := repository.UnscheduleTask(id)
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
