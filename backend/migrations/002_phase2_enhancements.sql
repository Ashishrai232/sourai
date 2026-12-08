-- SOURAI SQLite schema enhancements (v2)
-- Additive non-destructive migration for Phase 2 cockpit features and query indexes.

ALTER TABLE settings
    ADD COLUMN office_notifications_enabled INTEGER NOT NULL DEFAULT 0 CHECK (office_notifications_enabled IN (0, 1));

ALTER TABLE focus_sessions
    ADD COLUMN notes TEXT NOT NULL DEFAULT '';

ALTER TABLE focus_sessions
    ADD COLUMN break_minutes INTEGER NOT NULL DEFAULT 0 CHECK (break_minutes >= 0);

CREATE INDEX IF NOT EXISTS idx_focus_sessions_task_id ON focus_sessions(task_id);
CREATE INDEX IF NOT EXISTS idx_focus_sessions_mode_date ON focus_sessions(mode, session_date);
CREATE INDEX IF NOT EXISTS idx_tasks_pillar_id ON tasks(pillar_id);
CREATE INDEX IF NOT EXISTS idx_tasks_goal_id ON tasks(goal_id);
CREATE INDEX IF NOT EXISTS idx_habits_active_order ON habits(is_active, time_of_day, sort_order);
