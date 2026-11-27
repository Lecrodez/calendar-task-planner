package repository

import (
	"reflect"
	"testing"
	"time"

	model "calendar-task-planner/internal/models"
	"calendar-task-planner/internal/testdatabase"
)

const testOwnerID int64 = 1

func newTaskTestStore(t *testing.T) *PostgresStore {
	t.Helper()
	store := NewPostgresStore(testdatabase.Open(t))
	user, err := store.CreateUser(t.Context(), "owner@example.test", "Owner", "test-only")
	if err != nil || user.ID != testOwnerID {
		t.Fatalf("create task owner %d: %v", user.ID, err)
	}
	return store
}

func getTestTasks(t *testing.T, store *PostgresStore) []model.Task {
	t.Helper()
	tasks, err := store.GetTasks(t.Context(), testOwnerID)
	if err != nil {
		t.Fatalf("прочитать задачи: %v", err)
	}
	return tasks
}

func validTask() model.Task {
	start := time.Date(2026, time.November, 12, 18, 0, 0, 0, time.UTC)
	end := start.Add(time.Hour)
	return model.Task{Title: "Test task", StartAt: &start, EndAt: &end}
}

func createTestTask(t *testing.T, store *PostgresStore) model.Task {
	t.Helper()
	task, err := store.CreateTask(t.Context(), testOwnerID, validTask())
	if err != nil {
		t.Fatalf("создать задачу: %v", err)
	}
	return task
}

func TestCreateTaskConcurrent(t *testing.T) {
	store := newTaskTestStore(t)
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
			task, err := store.CreateTask(t.Context(), testOwnerID, validTask())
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
	}

	stored := make(map[int64]int, workers)
	for _, task := range getTestTasks(t, store) {
		stored[task.ID]++
	}
	for id := range ids {
		if stored[id] != 1 {
			t.Errorf("ожидали одну сохранённую задачу с ID %d, получили %d", id, stored[id])
		}
	}
}

func TestGetTasksReturnsIndependentSnapshot(t *testing.T) {
	store := newTaskTestStore(t)
	first := createTestTask(t, store)
	second := createTestTask(t, store)
	snapshot := getTestTasks(t, store)
	if len(snapshot) != 2 || snapshot[0].ID != first.ID || snapshot[1].ID != second.ID {
		t.Fatalf("ожидали снимок с ID %d и %d, получили %+v", first.ID, second.ID, snapshot)
	}

	if err := store.DeleteTask(t.Context(), testOwnerID, first.ID); err != nil {
		t.Fatalf("удалить задачу: %v", err)
	}
	if snapshot[0].ID != first.ID || snapshot[1].ID != second.ID {
		t.Errorf("удаление изменило ранее полученный снимок: %+v", snapshot)
	}
	remaining := getTestTasks(t, store)
	if len(remaining) != 1 || remaining[0].ID != second.ID {
		t.Errorf("ожидали только задачу %d, получили %+v", second.ID, remaining)
	}
}

func TestCreateTaskDoesNotReuseDeletedID(t *testing.T) {
	store := newTaskTestStore(t)
	first := createTestTask(t, store)
	if err := store.DeleteTask(t.Context(), testOwnerID, first.ID); err != nil {
		t.Fatalf("удалить задачу: %v", err)
	}

	next := createTestTask(t, store)
	if next.ID <= first.ID {
		t.Errorf("после удаления ID %d получили ID %d, ожидали больший", first.ID, next.ID)
	}
}

func TestSetTaskCompleted(t *testing.T) {
	store := newTaskTestStore(t)
	task := createTestTask(t, store)
	for _, completed := range []bool{true, false} {
		updated, err := store.SetTaskCompleted(t.Context(), testOwnerID, task.ID, completed)
		if err != nil {
			t.Fatalf("обновить задачу %d до completed=%t: %v", task.ID, completed, err)
		}
		want := task
		want.Completed = completed
		if !reflect.DeepEqual(updated, want) {
			t.Errorf("получили %+v, ожидали %+v", updated, want)
		}
		stored := getTestTasks(t, store)
		if len(stored) != 1 || !reflect.DeepEqual(stored[0], want) {
			t.Fatalf("ожидали в хранилище задачу %+v, получили %+v", want, stored)
		}
	}
}

func TestSetTaskCompletedMissingTask(t *testing.T) {
	store := newTaskTestStore(t)
	task := createTestTask(t, store)
	if err := store.DeleteTask(t.Context(), testOwnerID, task.ID); err != nil {
		t.Fatalf("удалить задачу: %v", err)
	}
	if _, err := store.SetTaskCompleted(t.Context(), testOwnerID, task.ID, true); err != ErrTaskNotFound {
		t.Errorf("получили ошибку %v, ожидали %v", err, ErrTaskNotFound)
	}
}

func TestPostgresTaskDatesArePersisted(t *testing.T) {
	store := newTaskTestStore(t)
	input := validTask()
	wantStart, wantEnd := *input.StartAt, *input.EndAt
	created, err := store.CreateTask(t.Context(), testOwnerID, input)
	if err != nil {
		t.Fatalf("создать задачу: %v", err)
	}

	checkCopy := func(source string, task model.Task) {
		t.Helper()
		if task.StartAt == nil || task.EndAt == nil {
			t.Fatalf("%s: ожидаются обе даты", source)
		}
		*task.StartAt = time.Time{}
		*task.EndAt = time.Time{}
		stored := getTestTasks(t, store)
		if len(stored) != 1 || stored[0].StartAt == nil || stored[0].EndAt == nil ||
			!stored[0].StartAt.Equal(wantStart) || !stored[0].EndAt.Equal(wantEnd) {
			t.Fatalf("%s: изменение копии повлияло на хранилище: %+v", source, stored)
		}
	}
	checkCopy("входная задача", input)
	checkCopy("ответ CreateTask", created)
	checkCopy("ответ GetTasks", getTestTasks(t, store)[0])
	updated, err := store.ScheduleTask(t.Context(), testOwnerID, created.ID, wantStart, wantEnd)
	if err != nil {
		t.Fatalf("запланировать задачу: %v", err)
	}
	checkCopy("ответ ScheduleTask", updated)
}
