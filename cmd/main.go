package main

import (
	handler "calendar-task-planner/internal/handlers"
	"fmt"
	"log"
	"net/http"
)

func main() {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintln(w, "ok")
	})

	mux.HandleFunc("GET /tasks", handler.GetTasks)

	mux.HandleFunc("POST /tasks", handler.CreateTasks)

	mux.HandleFunc("DELETE /tasks/{id}", handler.DeleteTask)

	err := http.ListenAndServe("localhost:8080", mux)
	if err != nil {
		log.Fatal(err)
	}
}
