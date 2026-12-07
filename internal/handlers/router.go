package handler

import (
	"fmt"
	"net/http"

	"calendar-task-planner/internal/auth"
)

func NewRouter(store taskStore, users userStore, tokens *auth.Tokens) *http.ServeMux {
	h := taskHandler{store: store}
	accounts := authHandler{users: users, tokens: tokens}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintln(w, "ok")
	})
	mux.HandleFunc("POST /users", accounts.register)
	mux.HandleFunc("POST /auth/login", accounts.login)
	mux.HandleFunc("POST /auth/refresh", accounts.refresh)
	mux.HandleFunc("GET /tasks", requireToken(tokens, h.GetTasks))
	mux.HandleFunc("POST /tasks", requireToken(tokens, h.CreateTasks))
	mux.HandleFunc("DELETE /tasks/{id}", requireToken(tokens, h.DeleteTask))
	mux.HandleFunc("PATCH /tasks/{id}", requireToken(tokens, h.CompleteTask))
	mux.HandleFunc("PATCH /tasks/{id}/details", requireToken(tokens, h.UpdateTask))
	mux.HandleFunc("PATCH /tasks/{id}/category", requireToken(tokens, h.SetTaskCategory))
	mux.HandleFunc("PATCH /tasks/{id}/schedule", requireToken(tokens, h.SetScheduleTask))
	mux.HandleFunc("DELETE /tasks/{id}/schedule", requireToken(tokens, h.UnscheduleTask))

	mux.HandleFunc("GET /me/category-colors", requireToken(tokens, h.GetCategoryColors))
	mux.HandleFunc("PATCH /me/category-colors", requireToken(tokens, h.SetCategoryColors))
	return mux
}
