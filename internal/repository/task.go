package repository

import (
	model "calendar-task-planner/internal/models"
	"errors"
	"sync"
	"time"
)

var ErrNoTitle = errors.New("title is required")
var ErrNoDurability = errors.New("start_at and end_at are required")
var ErrStartAfterEnd = errors.New("end_at must be after start_at")
var ErrTaskNotFound = errors.New("task not found")
var ErrCategoryNotFound = errors.New("category not found")
var ErrNotChooseCategory = errors.New("not choose category")

var taskRepository = make([]model.Task, 0)

var nextID int64 = 1

var mu sync.Mutex

func GetTasks() []model.Task {
	mu.Lock()

	defer mu.Unlock()

	cTask := make([]model.Task, len(taskRepository))

	copy(cTask, taskRepository)

	return cTask
}

func CreateTask(task model.Task) (model.Task, error) {
	if task.Title == "" {
		return model.Task{}, ErrNoTitle
	}

	if (task.StartAt == nil) != (task.EndAt == nil) {
		return model.Task{}, ErrNoDurability
	}

	start := task.StartAt

	if task.StartAt != nil && !task.EndAt.After(*start) {
		return model.Task{}, ErrStartAfterEnd
	}

	mu.Lock()
	defer mu.Unlock()
	task.ID = nextID

	nextID++

	taskRepository = append(taskRepository, task)

	return task, nil
}

func DeleteTask(id int64) error {

	mu.Lock()
	defer mu.Unlock()
	for i := range taskRepository {
		if taskRepository[i].ID == id {
			taskRepository = append(taskRepository[:i], taskRepository[i+1:]...)
			return nil
		}
	}
	return ErrTaskNotFound
}

func SetTaskCompleted(id int64, completed bool) (model.Task, error) {
	mu.Lock()

	defer mu.Unlock()

	for i := range taskRepository {
		if taskRepository[i].ID == id {
			taskRepository[i].Completed = completed
			return taskRepository[i], nil
		}
	}

	return model.Task{}, ErrTaskNotFound
}

func SetTaskCategory(id int64, category model.Category) (model.Task, error) {

	switch category {
	case model.CategoryImportantUrgent, model.CategoryImportantNotUrgent, model.CategoryNotImportantUrgent, model.CategoryNotImportantNotUrgent:
		mu.Lock()

		defer mu.Unlock()

		for i := range taskRepository {
			if taskRepository[i].ID == id {
				taskRepository[i].Category = category
				return taskRepository[i], nil
			}
		}

		return model.Task{}, ErrTaskNotFound
	default:
		return model.Task{}, ErrCategoryNotFound
	}

}

func ScheduleTask(id int64, startAt, endAt time.Time) (model.Task, error) {

	if startAt.IsZero() || endAt.IsZero() {
		return model.Task{}, ErrNoDurability
	}

	if !endAt.After(startAt) {
		return model.Task{}, ErrStartAfterEnd
	}

	mu.Lock()

	defer mu.Unlock()

	for i := range taskRepository {
		if taskRepository[i].ID == id {
			taskRepository[i].StartAt = &startAt
			taskRepository[i].EndAt = &endAt

			return taskRepository[i], nil
		}
	}

	return model.Task{}, ErrTaskNotFound
}

func UnscheduleTask(id int64) (model.Task, error) {

	mu.Lock()

	defer mu.Unlock()

	for i := range taskRepository {
		if taskRepository[i].ID == id {
			taskRepository[i].StartAt = nil
			taskRepository[i].EndAt = nil

			return taskRepository[i], nil
		}
	}

	return model.Task{}, ErrTaskNotFound
}
