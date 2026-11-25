package model

import "time"

type Task struct {
	ID          int64      `json:"id"`
	Title       string     `json:"title"`
	Description string     `json:"description"`
	Category    Category   `json:"category"`
	StartAt     *time.Time `json:"start_at"`
	EndAt       *time.Time `json:"end_at"`
	Completed   bool       `json:"completed"`
}

type Category string

const CategoryImportantUrgent Category = "important_urgent"
const CategoryImportantNotUrgent Category = "important_not_urgent"
const CategoryNotImportantUrgent Category = "not_important_urgent"
const CategoryNotImportantNotUrgent Category = "not_important_not_urgent"
