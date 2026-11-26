package handler

import (
	"fmt"
	"net/http"

	"calendar-task-planner/internal/repository"
)

func NewRouter(store *repository.MemoryStore) *http.ServeMux {
	h := taskHandler{store: store}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintln(w, "ok")
	})
	mux.HandleFunc("GET /tasks", h.GetTasks)
	mux.HandleFunc("POST /tasks", h.CreateTasks)
	mux.HandleFunc("DELETE /tasks/{id}", h.DeleteTask)
	mux.HandleFunc("PATCH /tasks/{id}", h.CompleteTask)
	mux.HandleFunc("PATCH /tasks/{id}/category", h.SetTaskCategory)
	mux.HandleFunc("PATCH /tasks/{id}/schedule", h.SetScheduleTask)
	mux.HandleFunc("DELETE /tasks/{id}/schedule", h.UnscheduleTask)
	return mux
}
