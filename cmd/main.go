package main

import (
	"log"
	"net/http"

	handler "calendar-task-planner/internal/handlers"
	"calendar-task-planner/internal/repository"
)

func main() {
	store := repository.NewMemoryStore()
	mux := handler.NewRouter(store)

	log.Println("Starting server on: http://127.0.0.1:8080")

	err := http.ListenAndServe("localhost:8080", mux)

	if err != nil {
		log.Fatal(err)
	}
}
