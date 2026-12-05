package repository

import (
	"errors"
	"regexp"
	"strings"
	"time"

	model "calendar-task-planner/internal/models"
)

var ErrNoTitle = errors.New("title is required")
var ErrNoDurability = errors.New("start_at and end_at are required")
var ErrStartAfterEnd = errors.New("end_at must be after start_at")
var ErrTaskNotFound = errors.New("task not found")
var ErrCategoryNotFound = errors.New("category not found")
var ErrInvalidTaskText = errors.New("task text contains a null character")
var ErrInvalidCategoryColor = errors.New("category color must match #RRGGBB")

var categoryColorPattern = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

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

	if strings.ContainsRune(task.Title, '\x00') || strings.ContainsRune(task.Description, '\x00') {
		return ErrInvalidTaskText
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

func validateCategoryColors(colors map[string]*string) error {
	for category, color := range colors {
		if !validCategory(model.Category(category)) {
			return ErrCategoryNotFound
		}
		if color != nil && !categoryColorPattern.MatchString(*color) {
			return ErrInvalidCategoryColor
		}
	}
	return nil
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

	if (title != nil && strings.ContainsRune(*title, '\x00')) ||
		(description != nil && strings.ContainsRune(*description, '\x00')) {
		return ErrInvalidTaskText
	}

	return nil
}
