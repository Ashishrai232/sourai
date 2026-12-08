-- SOURAI initial SQLite schema (v1)
-- Covers all Phase 1-4 core tables with strict constraints and YYYY-MM-DD indexes.

CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    app_name TEXT NOT NULL DEFAULT 'SOURAI',
    theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
    accent_color TEXT NOT NULL DEFAULT '#6366f1',
    sidebar_collapsed INTEGER NOT NULL DEFAULT 0 CHECK (sidebar_collapsed IN (0, 1)),
    office_target_hours INTEGER NOT NULL DEFAULT 5 CHECK (office_target_hours BETWEEN 1 AND 16),
    office_work_minutes INTEGER NOT NULL DEFAULT 50 CHECK (office_work_minutes BETWEEN 5 AND 120),
    office_break_minutes INTEGER NOT NULL DEFAULT 10 CHECK (office_break_minutes BETWEEN 1 AND 60),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pillars (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    color TEXT NOT NULL DEFAULT '#6366f1',
    icon TEXT NOT NULL DEFAULT 'sparkles',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    pillar_id INTEGER REFERENCES pillars(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused', 'archived')),
    target_date TEXT,
    estimated_minutes INTEGER CHECK (estimated_minutes IS NULL OR estimated_minutes > 0),
    timebox_minutes INTEGER CHECK (timebox_minutes IS NULL OR timebox_minutes > 0),
    beat_timebox INTEGER NOT NULL DEFAULT 0 CHECK (beat_timebox IN (0, 1)),
    completed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS milestones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    is_completed INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    pillar_id INTEGER REFERENCES pillars(id) ON DELETE SET NULL,
    goal_id INTEGER REFERENCES goals(id) ON DELETE SET NULL,
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
    due_date TEXT,
    scheduled_date TEXT,
    estimated_minutes INTEGER CHECK (estimated_minutes IS NULL OR estimated_minutes > 0),
    timebox_minutes INTEGER CHECK (timebox_minutes IS NULL OR timebox_minutes > 0),
    beat_timebox INTEGER NOT NULL DEFAULT 0 CHECK (beat_timebox IN (0, 1)),
    is_completed INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
    completed_date TEXT,
    completed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS habits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    pillar_id INTEGER REFERENCES pillars(id) ON DELETE SET NULL,
    time_of_day TEXT NOT NULL DEFAULT 'morning' CHECK (time_of_day IN ('morning', 'afternoon', 'evening', 'anytime')),
    weekly_target INTEGER NOT NULL DEFAULT 5 CHECK (weekly_target BETWEEN 1 AND 7),
    streak_freezes INTEGER NOT NULL DEFAULT 1 CHECK (streak_freezes >= 0),
    is_grooming INTEGER NOT NULL DEFAULT 1 CHECK (is_grooming IN (0, 1)),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS habit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    log_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'freeze', 'skipped')),
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE(habit_id, log_date)
);

CREATE TABLE IF NOT EXISTS focus_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mode TEXT NOT NULL DEFAULT 'pomodoro' CHECK (mode IN ('pomodoro', 'office_50_10', 'sprint_50', 'custom', 'stopwatch')),
    label TEXT NOT NULL DEFAULT '',
    task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
    goal_id INTEGER REFERENCES goals(id) ON DELETE SET NULL,
    planned_minutes INTEGER NOT NULL DEFAULT 25 CHECK (planned_minutes >= 0),
    actual_minutes INTEGER NOT NULL DEFAULT 0 CHECK (actual_minutes >= 0),
    actual_seconds INTEGER NOT NULL DEFAULT 0 CHECK (actual_seconds >= 0),
    is_office_cycle INTEGER NOT NULL DEFAULT 0 CHECK (is_office_cycle IN (0, 1)),
    office_cycle_number INTEGER CHECK (office_cycle_number IS NULL OR office_cycle_number >= 1),
    beat_timebox INTEGER NOT NULL DEFAULT 0 CHECK (beat_timebox IN (0, 1)),
    status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'interrupted', 'active')),
    session_date TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT
);

CREATE TABLE IF NOT EXISTS books (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    author TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'to_read' CHECK (status IN ('to_read', 'reading', 'completed', 'paused')),
    total_pages INTEGER NOT NULL DEFAULT 0 CHECK (total_pages >= 0),
    current_page INTEGER NOT NULL DEFAULT 0 CHECK (current_page >= 0),
    pillar_id INTEGER REFERENCES pillars(id) ON DELETE SET NULL,
    rating INTEGER CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5)),
    takeaways TEXT NOT NULL DEFAULT '',
    started_date TEXT,
    completed_date TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'general',
    pillar_id INTEGER REFERENCES pillars(id) ON DELETE SET NULL,
    estimated_cost REAL CHECK (estimated_cost IS NULL OR estimated_cost >= 0),
    currency TEXT NOT NULL DEFAULT 'USD',
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
    why_note TEXT NOT NULL DEFAULT '',
    cooling_off_date TEXT,
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'approved', 'purchased', 'archived')),
    reward_goal_id INTEGER REFERENCES goals(id) ON DELETE SET NULL,
    purchased_date TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_checkins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    checkin_date TEXT NOT NULL UNIQUE,
    mood_score INTEGER NOT NULL CHECK (mood_score BETWEEN 1 AND 5),
    energy_score INTEGER NOT NULL CHECK (energy_score BETWEEN 1 AND 5),
    reflection TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_scheduled_date ON tasks(scheduled_date);
CREATE INDEX IF NOT EXISTS idx_tasks_completed_date ON tasks(completed_date);
CREATE INDEX IF NOT EXISTS idx_habit_logs_log_date ON habit_logs(log_date);
CREATE INDEX IF NOT EXISTS idx_focus_sessions_session_date ON focus_sessions(session_date);
CREATE INDEX IF NOT EXISTS idx_books_status ON books(status);
CREATE INDEX IF NOT EXISTS idx_books_completed_date ON books(completed_date);
CREATE INDEX IF NOT EXISTS idx_wants_status ON wants(status);
CREATE INDEX IF NOT EXISTS idx_daily_checkins_date ON daily_checkins(checkin_date);
CREATE INDEX IF NOT EXISTS idx_milestones_goal_id ON milestones(goal_id);
