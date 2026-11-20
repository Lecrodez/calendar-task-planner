package handler

import (
	model "calendar-task-planner/internal/models"
	"calendar-task-planner/internal/repository"
	"encoding/json"
	"log"
	"net/http"
	"strconv"
)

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
