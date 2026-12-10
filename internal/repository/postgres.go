package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	model "calendar-task-planner/internal/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrEmailTaken        = errors.New("email already in use")
	ErrUserNotFound      = errors.New("user not found")
	ErrTitleRequired     = errors.New("title is required")
	ErrTitleTooLong      = errors.New("title is too long")
	ErrDescritionTooLong = errors.New("description is too long")
	ErrSessionNotFound   = errors.New("session not found")
)

type PostgresStore struct {
	pool *pgxpool.Pool
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool}
}

func (s *PostgresStore) CreateUser(ctx context.Context, email, username, passwordHash string) (model.User, error) {
	var user model.User
	err := s.pool.QueryRow(ctx, `INSERT INTO users (email, username, password_hash)
		VALUES ($1, $2, $3)
		RETURNING id, email, username`, email, username, passwordHash).Scan(&user.ID, &user.Email, &user.Username)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == "users_email_key" {
		return model.User{}, ErrEmailTaken
	}
	return user, err
}

func (s *PostgresStore) FindUserCredentials(ctx context.Context, email string) (model.User, string, error) {
	var user model.User
	var hash string
	err := s.pool.QueryRow(ctx, `SELECT id, email, username, password_hash FROM users WHERE email = $1`, email).
		Scan(&user.ID, &user.Email, &user.Username, &hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return model.User{}, "", ErrUserNotFound
	}
	return user, hash, err
}

func (s *PostgresStore) RotateRefreshToken(ctx context.Context, oldHash, newHash string) (model.User, time.Time, error) {
	var user model.User
	var expiresAt time.Time
	err := s.pool.QueryRow(ctx, `UPDATE auth_sessions AS session
		SET refresh_token_hash = $2, updated_at = NOW()
		FROM users AS account
		WHERE session.refresh_token_hash = $1
		  AND session.revoked_at IS NULL
		  AND session.expires_at > NOW()
		  AND account.id = session.user_id
		RETURNING session.user_id, account.email, account.username, session.expires_at`, oldHash, newHash).
		Scan(&user.ID, &user.Email, &user.Username, &expiresAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return model.User{}, time.Time{}, ErrSessionNotFound
	}
	if err != nil {
		return model.User{}, time.Time{}, fmt.Errorf("rotate refresh token: %w", err)
	}
	return user, expiresAt, nil
}

func (s *PostgresStore) CreateSession(ctx context.Context, userID int64, refreshTokenHash string, expiresAt time.Time) (model.AuthSession, error) {
	var session model.AuthSession
	err := s.pool.QueryRow(ctx, `INSERT INTO auth_sessions (user_id, refresh_token_hash, expires_at)
		VALUES ($1, $2, $3)
		RETURNING id, user_id, refresh_token_hash, expires_at, created_at, updated_at`, userID, refreshTokenHash, expiresAt).
		Scan(&session.ID, &session.UserID, &session.RefreshTokenHash, &session.ExpiresAt, &session.CreatedAt, &session.UpdatedAt)
	if err != nil {
		return model.AuthSession{}, fmt.Errorf("create session: %w", err)
	}
	return session, nil
}

const taskColumns = `id, title, description, COALESCE(category, ''), start_at, end_at, completed`

func (s *PostgresStore) GetTasks(ctx context.Context, ownerID int64) ([]model.Task, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+taskColumns+` FROM tasks WHERE owner_id = $1 ORDER BY id`, ownerID)
	if err != nil {
		return nil, fmt.Errorf("list tasks: %w", err)
	}
	defer rows.Close()

	tasks := make([]model.Task, 0)
	for rows.Next() {
		task, err := scanTask(rows)
		if err != nil {
			return nil, fmt.Errorf("read task: %w", err)
		}
		tasks = append(tasks, task)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list tasks: %w", err)
	}
	return tasks, nil
}

func (s *PostgresStore) GetCategoryColors(ctx context.Context, userID int64) (map[string]string, error) {
	row := s.pool.QueryRow(ctx, `SELECT category_colors FROM user_preferences WHERE user_id = $1`, userID)
	var categoryColors map[string]string
	err := row.Scan(&categoryColors)
	if errors.Is(err, pgx.ErrNoRows) {
		return map[string]string{}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get category colors: %w", err)
	}
	return categoryColors, nil
}

func (s *PostgresStore) SetCategoryColors(ctx context.Context, userID int64, categoryColors map[string]*string) error {
	if len(categoryColors) == 0 {
		return nil
	}
	if err := validateCategoryColors(categoryColors); err != nil {
		return err
	}

	_, err := s.pool.Exec(ctx, `INSERT INTO user_preferences (user_id, category_colors)
		VALUES ($1, jsonb_strip_nulls($2::jsonb))
		ON CONFLICT (user_id) DO UPDATE
		SET category_colors = jsonb_strip_nulls(user_preferences.category_colors || $2::jsonb)`, userID, categoryColors)
	if err != nil {
		return fmt.Errorf("set category colors: %w", err)
	}

	return nil
}

func (s *PostgresStore) CreateTask(ctx context.Context, ownerID int64, task model.Task) (model.Task, error) {
	if err := validateTask(task); err != nil {
		return model.Task{}, err
	}
	return s.writeTask(ctx, `INSERT INTO tasks
	(owner_id, title, description, category, start_at, end_at, completed)
		VALUES ($1, $2, $3, NULLIF($4, ''), $5, $6, $7)`,
		ownerID, task.Title, task.Description, string(task.Category), task.StartAt, task.EndAt, task.Completed)
}

func (s *PostgresStore) DeleteTask(ctx context.Context, ownerID, id int64) error {
	result, err := s.pool.Exec(ctx, `DELETE FROM tasks WHERE owner_id = $1 AND id = $2`, ownerID, id)
	if err != nil {
		return fmt.Errorf("delete task: %w", err)
	}
	if result.RowsAffected() == 0 {
		return ErrTaskNotFound
	}
	return nil
}

func (s *PostgresStore) SetTaskCompleted(ctx context.Context, ownerID, id int64, completed bool) (model.Task, error) {
	return s.writeTask(ctx, `UPDATE tasks SET completed = $3 WHERE owner_id = $1 AND id = $2`, ownerID, id, completed)
}

func (s *PostgresStore) SetTaskCategory(ctx context.Context, ownerID, id int64, category model.Category) (model.Task, error) {
	if category != "" && !validCategory(category) {
		return model.Task{}, ErrCategoryNotFound
	}
	return s.writeTask(ctx, `UPDATE tasks SET category = NULLIF($3, '') WHERE owner_id = $1 AND id = $2`, ownerID, id, string(category))
}

func (s *PostgresStore) UpdateTask(ctx context.Context, ownerID, id int64, title, description *string) (model.Task, error) {
	if err := validateUpdateTask(title, description); err != nil {
		return model.Task{}, err
	}

	return s.writeTask(ctx, `
		UPDATE tasks
		SET title = COALESCE($3::text, title),
		    description = COALESCE($4::text, description)
		WHERE owner_id = $1 AND id = $2
	`, ownerID, id, title, description)
}

func (s *PostgresStore) ScheduleTask(ctx context.Context, ownerID, id int64, startAt, endAt time.Time) (model.Task, error) {
	if err := validateSchedule(startAt, endAt); err != nil {
		return model.Task{}, err
	}
	return s.writeTask(ctx, `UPDATE tasks SET start_at = $3, end_at = $4 WHERE owner_id = $1 AND id = $2`, ownerID, id, startAt, endAt)
}

func (s *PostgresStore) UnscheduleTask(ctx context.Context, ownerID, id int64) (model.Task, error) {
	return s.writeTask(ctx, `UPDATE tasks SET start_at = NULL, end_at = NULL WHERE owner_id = $1 AND id = $2`, ownerID, id)
}

func (s *PostgresStore) writeTask(ctx context.Context, query string, args ...any) (model.Task, error) {
	task, err := scanTask(s.pool.QueryRow(ctx, query+` RETURNING `+taskColumns, args...))
	if errors.Is(err, pgx.ErrNoRows) {
		return model.Task{}, ErrTaskNotFound
	}
	if err != nil {
		return model.Task{}, fmt.Errorf("write task: %w", err)
	}
	return task, nil
}

func scanTask(row pgx.Row) (model.Task, error) {
	var task model.Task
	var category string
	err := row.Scan(&task.ID, &task.Title, &task.Description, &category, &task.StartAt, &task.EndAt, &task.Completed)
	task.Category = model.Category(category)
	return task, err
}
