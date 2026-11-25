package repository

import (
	"testing"
	"time"

	model "calendar-task-planner/internal/models"
)

func validTask() model.Task {
	start := time.Date(2026, time.November, 12, 18, 0, 0, 0, time.UTC)
	end := start.Add(time.Hour)
	return model.Task{Title: "Test task", StartAt: &start, EndAt: &end}
}

func createTestTask(t *testing.T) model.Task {
	t.Helper()
	task, err := CreateTask(validTask())
	if err != nil {
		t.Fatalf("создать задачу: %v", err)
	}
	t.Cleanup(func() { _ = DeleteTask(task.ID) })
	return task
}

func TestCreateTaskConcurrent(t *testing.T) {
	const workers = 10
	type result struct {
		id  int64
		err error
	}
	start := make(chan struct{})
	results := make(chan result, workers)
	for range workers {
		go func() {
			<-start
			task, err := CreateTask(validTask())
			results <- result{id: task.ID, err: err}
		}()
	}
	close(start)

	ids := make(map[int64]bool, workers)
	for range workers {
		got := <-results
		if got.err != nil {
			t.Errorf("создать задачу: %v", got.err)
			continue
		}
		if got.id <= 0 || ids[got.id] {
			t.Errorf("получили неположительный или повторный ID %d", got.id)
		}
		ids[got.id] = true
		t.Cleanup(func() { _ = DeleteTask(got.id) })
	}

	stored := make(map[int64]int, workers)
	for _, task := range GetTasks() {
		stored[task.ID]++
	}
	for id := range ids {
		if stored[id] != 1 {
			t.Errorf("ожидали одну сохранённую задачу с ID %d, получили %d", id, stored[id])
		}
	}
}

func TestGetTasksReturnsIndependentSnapshot(t *testing.T) {
	first := createTestTask(t)
	second := createTestTask(t)
	snapshot := GetTasks()
	if len(snapshot) != 2 || snapshot[0].ID != first.ID || snapshot[1].ID != second.ID {
		t.Fatalf("ожидали снимок с ID %d и %d, получили %+v", first.ID, second.ID, snapshot)
	}

	if err := DeleteTask(first.ID); err != nil {
		t.Fatalf("удалить задачу: %v", err)
	}
	if snapshot[0].ID != first.ID || snapshot[1].ID != second.ID {
		t.Errorf("удаление изменило ранее полученный снимок: %+v", snapshot)
	}
	remaining := GetTasks()
	if len(remaining) != 1 || remaining[0].ID != second.ID {
		t.Errorf("ожидали только задачу %d, получили %+v", second.ID, remaining)
	}
}

func TestCreateTaskDoesNotReuseDeletedID(t *testing.T) {
	first := createTestTask(t)
	if err := DeleteTask(first.ID); err != nil {
		t.Fatalf("удалить задачу: %v", err)
	}

	next := createTestTask(t)
	if next.ID <= first.ID {
		t.Errorf("после удаления ID %d получили ID %d, ожидали больший", first.ID, next.ID)
	}
}

func TestSetTaskCompleted(t *testing.T) {
	task := createTestTask(t)
	for _, completed := range []bool{true, false} {
		updated, err := SetTaskCompleted(task.ID, completed)
		if err != nil {
			t.Fatalf("обновить задачу %d до completed=%t: %v", task.ID, completed, err)
		}
		want := task
		want.Completed = completed
		if updated != want {
			t.Errorf("получили %+v, ожидали %+v", updated, want)
		}
		stored := GetTasks()
		if len(stored) != 1 || stored[0] != want {
			t.Fatalf("ожидали в хранилище задачу %+v, получили %+v", want, stored)
		}
	}
}

func TestSetTaskCompletedMissingTask(t *testing.T) {
	task := createTestTask(t)
	if err := DeleteTask(task.ID); err != nil {
		t.Fatalf("удалить задачу: %v", err)
	}
	if _, err := SetTaskCompleted(task.ID, true); err != ErrTaskNotFound {
		t.Errorf("получили ошибку %v, ожидали %v", err, ErrTaskNotFound)
	}
}
