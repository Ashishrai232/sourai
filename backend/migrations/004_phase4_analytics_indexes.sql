-- SOURAI SQLite schema enhancements (v4)
-- Additive covering indexes for Phase 4 Daily/Weekly/Monthly/Yearly analytics queries (NFR-01).

CREATE INDEX IF NOT EXISTS idx_tasks_completed_pillar_date
    ON tasks(is_completed, completed_date, pillar_id);

CREATE INDEX IF NOT EXISTS idx_habit_logs_date_status
    ON habit_logs(log_date, status, habit_id);

CREATE INDEX IF NOT EXISTS idx_focus_sessions_date_status_mode
    ON focus_sessions(session_date, status, mode, is_office_cycle);

CREATE INDEX IF NOT EXISTS idx_goals_status_completed_at
    ON goals(status, completed_at);

CREATE INDEX IF NOT EXISTS idx_book_logs_date_pages
    ON book_logs(log_date, pages_read, book_id);
