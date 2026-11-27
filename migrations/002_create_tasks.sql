-- +goose Up

CREATE TABLE tasks (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_id bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title text NOT NULL,
    description text NOT NULL DEFAULT '',
    category text,
    start_at timestamptz,
    end_at timestamptz,
    completed boolean NOT NULL DEFAULT false,

    CONSTRAINT tasks_title_not_blank CHECK (btrim(title) <> ''),
    CONSTRAINT tasks_category_valid CHECK (
        category IS NULL OR category IN (
            'important_urgent',
            'important_not_urgent',
            'not_important_urgent',
            'not_important_not_urgent'
        )
    ),
    CONSTRAINT tasks_schedule_valid CHECK (
        (start_at IS NULL AND end_at IS NULL)
        OR (start_at IS NOT NULL AND end_at IS NOT NULL AND end_at > start_at)
    )
);

CREATE INDEX tasks_owner_id_idx ON tasks (owner_id);
