package repository

import (
	"errors"
	"slices"
	"sync"
	"time"

	model "calendar-task-planner/internal/models"
)

var ErrNoTitle = errors.New("title is required")
var ErrNoDurability = errors.New("start_at and end_at are required")
var ErrStartAfterEnd = errors.New("end_at must be after start_at")
var ErrTaskNotFound = errors.New("task not found")
var ErrCategoryNotFound = errors.New("category not found")

type MemoryStore struct {
	mu     sync.Mutex
	tasks  []model.Task
	lastID int64
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{}
}

func (s *MemoryStore) GetTasks() []model.Task {
	s.mu.Lock()
	defer s.mu.Unlock()

	tasks := make([]model.Task, len(s.tasks))
	for i, task := range s.tasks {
		tasks[i] = cloneTask(task)
	}
	return tasks
}

func (s *MemoryStore) CreateTask(task model.Task) (model.Task, error) {
	if task.Title == "" {
		return model.Task{}, ErrNoTitle
	}
	if task.Category != "" && !validCategory(task.Category) {
		return model.Task{}, ErrCategoryNotFound
	}
	if (task.StartAt == nil) != (task.EndAt == nil) {
		return model.Task{}, ErrNoDurability
	}
	if task.StartAt != nil {
		if err := validateSchedule(*task.StartAt, *task.EndAt); err != nil {
			return model.Task{}, err
		}
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	s.lastID++
	task.ID = s.lastID
	s.tasks = append(s.tasks, cloneTask(task))
	return cloneTask(task), nil
}

func (s *MemoryStore) DeleteTask(id int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	for i := range s.tasks {
		if s.tasks[i].ID == id {
			s.tasks = slices.Delete(s.tasks, i, i+1)
			return nil
		}
	}
	return ErrTaskNotFound
}

func (s *MemoryStore) SetTaskCompleted(id int64, completed bool) (model.Task, error) {
	return s.updateTask(id, func(task *model.Task) {
		task.Completed = completed
	})
}

func (s *MemoryStore) SetTaskCategory(id int64, category model.Category) (model.Task, error) {
	if !validCategory(category) {
		return model.Task{}, ErrCategoryNotFound
	}

	return s.updateTask(id, func(task *model.Task) {
		task.Category = category
	})
}

func (s *MemoryStore) ScheduleTask(id int64, startAt, endAt time.Time) (model.Task, error) {
	if err := validateSchedule(startAt, endAt); err != nil {
		return model.Task{}, err
	}

	return s.updateTask(id, func(task *model.Task) {
		task.StartAt = &startAt
		task.EndAt = &endAt
	})
}

func (s *MemoryStore) UnscheduleTask(id int64) (model.Task, error) {
	return s.updateTask(id, func(task *model.Task) {
		task.StartAt = nil
		task.EndAt = nil
	})
}

func (s *MemoryStore) updateTask(id int64, update func(*model.Task)) (model.Task, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	for i := range s.tasks {
		if s.tasks[i].ID == id {
			update(&s.tasks[i])
			return cloneTask(s.tasks[i]), nil
		}
	}
	return model.Task{}, ErrTaskNotFound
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

func cloneTask(task model.Task) model.Task {
	if task.StartAt != nil {
		start := *task.StartAt
		task.StartAt = &start
	}
	if task.EndAt != nil {
		end := *task.EndAt
		task.EndAt = &end
	}
	return task
}
