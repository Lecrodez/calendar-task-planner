-- +goose Up

CREATE TABLE user_preferences (
    user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    category_colors jsonb NOT NULL DEFAULT '{}'::jsonb,

    CONSTRAINT user_preferences_category_colors_object CHECK (jsonb_typeof(category_colors) = 'object')
);
