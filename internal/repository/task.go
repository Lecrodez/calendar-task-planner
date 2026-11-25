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
