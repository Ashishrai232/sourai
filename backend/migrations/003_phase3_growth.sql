-- SOURAI SQLite schema enhancements (v3)
-- Additive non-destructive migration for Phase 3 Goals, Bookshelf/Reading Logs, and Wants indexes.

ALTER TABLE goals
    ADD COLUMN progress_override INTEGER CHECK (progress_override IS NULL OR (progress_override BETWEEN 0 AND 100));

ALTER TABLE goals
    ADD COLUMN metric_current REAL CHECK (metric_current IS NULL OR metric_current >= 0);

ALTER TABLE goals
    ADD COLUMN metric_target REAL CHECK (metric_target IS NULL OR metric_target > 0);

ALTER TABLE goals
    ADD COLUMN metric_unit TEXT NOT NULL DEFAULT '';

ALTER TABLE books
    ADD COLUMN cover_color TEXT NOT NULL DEFAULT '#6366f1';

CREATE TABLE IF NOT EXISTS book_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    log_date TEXT NOT NULL,
    pages_read INTEGER NOT NULL CHECK (pages_read > 0),
    page_after INTEGER NOT NULL CHECK (page_after >= 0),
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_goals_status ON goals(status);
CREATE INDEX IF NOT EXISTS idx_goals_pillar_id ON goals(pillar_id);
CREATE INDEX IF NOT EXISTS idx_goals_target_date ON goals(target_date);
CREATE INDEX IF NOT EXISTS idx_books_pillar_id ON books(pillar_id);
CREATE INDEX IF NOT EXISTS idx_book_logs_book_id ON book_logs(book_id);
CREATE INDEX IF NOT EXISTS idx_book_logs_log_date ON book_logs(log_date);
CREATE INDEX IF NOT EXISTS idx_wants_pillar_id ON wants(pillar_id);
CREATE INDEX IF NOT EXISTS idx_wants_reward_goal_id ON wants(reward_goal_id);
CREATE INDEX IF NOT EXISTS idx_wants_cooling_off_date ON wants(cooling_off_date);
CREATE INDEX IF NOT EXISTS idx_focus_sessions_goal_id ON focus_sessions(goal_id);
