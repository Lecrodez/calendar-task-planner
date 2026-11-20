package repository

import (
	model "calendar-task-planner/internal/models"
	"errors"
	"sync"
)

var ErrNoTitle = errors.New("title is required")
var ErrNoDurability = errors.New("start_at and end_at are required")
var ErraStartAfterEnd = errors.New("end_at must be after start_at")
var ErrTaskNotFound = errors.New("task not found")

var TaskRepository = make([]model.Task, 0)

var nextID int64 = 1

var mu sync.Mutex

func GetTasks() []model.Task {
	return TaskRepository
}

func CreateTask(task model.Task) (model.Task, error) {
	if task.Title == "" {
		return model.Task{}, ErrNoTitle
	}

	if task.StartAt.IsZero() || task.EndAt.IsZero() {
		return model.Task{}, ErrNoDurability
	}

	if !task.EndAt.After(task.StartAt) {
		return model.Task{}, ErraStartAfterEnd
	}

	mu.Lock()
	defer mu.Unlock()
	task.ID = nextID

	nextID++

	TaskRepository = append(TaskRepository, task)

	return task, nil
}

func DeleteTask(id int64) error {
	for i := range TaskRepository {
		if TaskRepository[i].ID == id {
			TaskRepository = append(TaskRepository[:i], TaskRepository[i+1:]...)
			return nil
		}
	}
	return ErrTaskNotFound
}
