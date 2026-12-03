package repository

import (
	"errors"
	"strings"
	"time"

	model "calendar-task-planner/internal/models"
)

var ErrNoTitle = errors.New("title is required")
var ErrNoDurability = errors.New("start_at and end_at are required")
var ErrStartAfterEnd = errors.New("end_at must be after start_at")
var ErrTaskNotFound = errors.New("task not found")
var ErrCategoryNotFound = errors.New("category not found")

func validateTask(task model.Task) error {
	if strings.TrimSpace(task.Title) == "" {
		return ErrNoTitle
	}

	if task.Category != "" && !validCategory(task.Category) {
		return ErrCategoryNotFound
	}

	if (task.StartAt == nil) != (task.EndAt == nil) {
		return ErrNoDurability
	}

	if len(task.Title) > 180 {
		return ErrTitleTooLong
	}

	if len(task.Description) > 1000 {
		return ErrDescritionTooLong
	}

	if task.StartAt != nil {
		return validateSchedule(*task.StartAt, *task.EndAt)
	}

	return nil
}

func validCategory(category model.Category) bool {
	switch category {
	case model.CategoryImportantUrgent, model.CategoryImportantNotUrgent,
		model.CategoryNotImportantUrgent, model.CategoryNotImportantNotUrgent:
		return true
	default:
		return false
	}
}

func validateSchedule(startAt, endAt time.Time) error {
	if startAt.IsZero() || endAt.IsZero() {
		return ErrNoDurability
	}
	if !endAt.After(startAt) {
		return ErrStartAfterEnd
	}
	return nil
}

func validateUpdateTask(title, description *string) error {
	if title != nil && strings.TrimSpace(*title) == "" {
		return ErrTitleRequired
	}

	if title != nil && len(*title) > 180 {
		return ErrTitleTooLong
	}

	if description != nil && len(*description) > 1000 {
		return ErrDescritionTooLong
	}

	return nil
}
