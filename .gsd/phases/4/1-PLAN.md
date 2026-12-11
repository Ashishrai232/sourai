---
phase: 4
plan: 1
wave: 1
depends_on: []
files_modified:
  - backend/migrations/004_phase4_analytics_indexes.sql
  - backend/analytics.py
  - backend/tests/test_api_and_db.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "Migration 004_phase4_analytics_indexes.sql upgrades both fresh and existing v3 SQLite databases cleanly to schema version 4, adding covering analytics indexes without altering 001, 002, or 003 migrations."
    - "backend/analytics.py computes Daily, Weekly, Monthly, and Yearly rollups from SQLite using bounded batch GROUP BY queries (zero N+1 day-by-day loops) so multi-year aggregations execute well under 150ms."
    - "Daily analytics preserves 1:1 score consistency with /api/cockpit when querying today while isolating historical days cleanly, and exposes focus mode breakdown, Office 50-10 summary, 50-min sprint wins, habit time-of-day breakdown, reading pages/logs, completed tasks, and mood/energy check-in."
    - "Weekly, Monthly, and Yearly analytics compute 7-day Mon-Sun grouped metrics with prior-week deltas, full-month daily score & focus trends + Life Pillar balance + Mood-vs-Focus Pearson correlation, and 365/366-day heatmap grid + 12-month rollups + yearly totals."
  artifacts:
    - "backend/migrations/004_phase4_analytics_indexes.sql exists and upgrades schema_migrations to version 4."
    - "backend/analytics.py exports get_analytics, get_daily_analytics, get_weekly_analytics, get_monthly_analytics, get_yearly_analytics, compute_daily_series, compute_pillar_balance, and compute_mood_focus_correlation."
    - "backend/tests/test_api_and_db.py validates schema v4, Phase 4 indexes, and non-destructive v3 -> v4 migration."
  key_links:
    - "backend/db.py run_migrations() automatically discovers and applies 004_phase4_analytics_indexes.sql sequentially after 003."
    - "backend/analytics.py reuses compute_office_summary from backend/routes_cockpit.py and week_bounds from backend/streaks.py so Office 50-10 and Mon-Sun ISO week boundaries match the rest of SOURAI."
---

# Plan 4.1: Schema v4 Analytics Indexes & SQL-Backed Multi-Horizon Analytics Engine

## Objective
Create the Phase 4 SQLite indexing migration (`004_phase4_analytics_indexes.sql`) and implement the core pure-stdlib aggregation engine in `backend/analytics.py` covering Daily (`REQ-10`), Weekly (`REQ-11`), Monthly (`REQ-12`), and Yearly (`REQ-13`) horizons, plus update `backend/tests/test_api_and_db.py` to assert schema version 4 cleanly.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- .gsd/DECISIONS.md
- backend/migrations/001_initial_schema.sql
- backend/migrations/002_phase2_enhancements.sql
- backend/migrations/003_phase3_growth.sql
- backend/db.py
- backend/routes_cockpit.py
- backend/streaks.py
- backend/tests/test_api_and_db.py

## Tasks

<task type="auto">
  <name>Create 004_phase4_analytics_indexes.sql and update schema v4 migration tests</name>
  <files>
    backend/migrations/004_phase4_analytics_indexes.sql
    backend/tests/test_api_and_db.py
  </files>
  <action>
    Add non-destructive composite indexes for multi-year range scans in `004_phase4_analytics_indexes.sql` and update `backend/tests/test_api_and_db.py` for schema v4 and v3->v4 upgrade verification.

    Steps:
    1. Create `backend/migrations/004_phase4_analytics_indexes.sql` (do NOT modify `001`, `002`, or `003` migration files):
       ```sql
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
       ```
    2. Update `backend/tests/test_api_and_db.py`:
       - Add the 5 new index names (`idx_tasks_completed_pillar_date`, `idx_habit_logs_date_status`, `idx_focus_sessions_date_status_mode`, `idx_goals_status_completed_at`, `idx_book_logs_date_pages`) to `EXPECTED_INDEXES`.
       - Update schema version assertions (`3 -> 4`) and `schema_migrations` list assertions (`(4, "004_phase4_analytics_indexes.sql")`) across `test_initial_migration_creates_tables_indexes_and_pragmas`, `test_v1_database_upgrades_cleanly_to_v2`, `test_v2_database_upgrades_cleanly_to_v3`, `test_init_db_is_idempotent_and_preserves_deleted_pillars`, and `test_health_endpoint`.
       - Add `test_v3_database_upgrades_cleanly_to_v4` creating a v3 database (running `001`..`003` + inserting sample rows and recording migrations 1..3), running `init_db(self.db_path)`, and asserting it upgrades cleanly to version `4` with all 5 new indexes and preserved data.

    AVOID: Modifying `001_initial_schema.sql`, `002_phase2_enhancements.sql`, or `003_phase3_growth.sql` because existing user databases already recorded those migrations; AVOID forgetting to update `test_v1_database_upgrades_cleanly_to_v2` / `test_v2_database_upgrades_cleanly_to_v3` which assert the latest migrated version from `init_db()`.
    USE: `CREATE INDEX IF NOT EXISTS` statements strictly scoped to Phase 4 range aggregations.
  </action>
  <verify>
    python3 -m unittest backend.tests.test_api_and_db -v
  </verify>
  <done>
    Migration 004 upgrades fresh and v1/v2/v3 databases cleanly to schema version 4 with all 5 analytics indexes, and all tests in test_api_and_db.py pass.
  </done>
</task>

<task type="auto">
  <name>Implement SQL-backed aggregation engine in backend/analytics.py</name>
  <files>
    backend/analytics.py
  </files>
  <action>
    Implement `backend/analytics.py` using Python 3.12 stdlib + `sqlite3` `GROUP BY` range queries so Daily, Weekly, Monthly, and Yearly analytics compute deterministically with zero N+1 loops.

    Steps:
    1. Constants & Shared Helpers:
       - `VALID_ANALYTICS_RANGES: tuple[str, ...] = ("daily", "weekly", "monthly", "yearly")`.
       - `_DAY_LABELS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")` and `_MONTH_LABELS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")`.
       - `_fetch_range_daily_maps(conn: sqlite3.Connection, start_date: str, end_date: str) -> dict[str, Any]`:
         Runs flat indexed `GROUP BY` queries for `BETWEEN ? AND ?`:
         - Completed tasks & beaten sprint tasks per `completed_date` (`is_completed = 1`).
         - Open planned tasks per `COALESCE(scheduled_date, due_date)` (`is_completed = 0`).
         - Habit logs per `log_date` joined with `habits WHERE is_active = 1`: `completed`, `frozen`, `grooming_done`.
         - Focus sessions per `session_date` (`status IN ('completed', 'interrupted')`): `sessions_count`, `total_seconds`, `office_cycles` (`is_office_cycle = 1 AND status = 'completed'`), `office_seconds` (`is_office_cycle = 1`), `sprints_beaten` (`mode = 'sprint_50' AND beat_timebox = 1 AND status = 'completed'`).
         - Book logs per `log_date`: `pages_read`, `books_touched`.
         - Daily check-ins per `checkin_date`: `mood_score`, `energy_score`.
         - Scalar `active_habits_total` (`SELECT COUNT(*) FROM habits WHERE is_active = 1`) and `total_open_tasks` (`SELECT COUNT(*) FROM tasks WHERE is_completed = 0`).
       - `compute_daily_series(conn: sqlite3.Connection, start_date: str, end_date: str) -> list[dict[str, Any]]`:
         Uses `_fetch_range_daily_maps(conn, start_date, end_date)` to build per-day normalized dicts (`date`, `tasks_completed`, `habits_completed`, `habits_frozen`, `habits_done`, `grooming_completed`, `focus_minutes`, `office_cycles`, `pages_read`, `sprints_beaten`, `score_pct`, `mood_score`, `energy_score`) for any contiguous `[start_date, end_date]` window without duplicating loop code across Weekly, Monthly, Yearly, or Suggestions.
       - `_compute_day_score_pct(...)`: when `day_iso == today_local_date()`, use `tasks_open = total_open_tasks` so Daily and Today Cockpit `score_pct` match 1:1; for any other day, use `tasks_open = open_planned_on_day` so future backlog never depresses historical day scores. Compute `completed_items = tasks_completed + habits_done` and `total_items = tasks_open + tasks_completed + active_habits_total`; `round((completed_items / total_items) * 100) if total_items > 0 else 0`.
       - `_compute_heatmap_level(tasks_completed: int, habits_done: int, focus_minutes: int, pages_read: int, has_checkin: bool) -> tuple[int, int]`:
         Compute `activity_score = tasks_completed + habits_done + (focus_minutes // 25 if focus_minutes >= 25 else (1 if focus_minutes > 0 else 0)) + (1 if pages_read > 0 else 0) + (1 if has_checkin else 0)`. Map `0 -> 0`, `1..2 -> 1`, `3..5 -> 2`, `6..9 -> 3`, `10+ -> 4`.
    2. `compute_pillar_balance(conn: sqlite3.Connection, start_date: str, end_date: str) -> list[dict[str, Any]]`:
       - Query active pillars ordered by `sort_order ASC, id ASC`.
       - Batch-aggregate per `pillar_id` over `[start_date, end_date]`:
         - `tasks_completed` (`tasks` where `is_completed = 1 AND completed_date BETWEEN ? AND ?`)
         - `habits_done` (`habit_logs` joined to active `habits` where `status IN ('completed', 'freeze') AND log_date BETWEEN ? AND ?`)
         - `focus_minutes` (`focus_sessions fs LEFT JOIN tasks t ON t.id = fs.task_id LEFT JOIN goals g ON g.id = fs.goal_id` grouped by `COALESCE(t.pillar_id, g.pillar_id)` where `session_date BETWEEN ? AND ? AND fs.status IN ('completed', 'interrupted')`)
         - `pages_read` (`book_logs bl JOIN books b ON b.id = bl.book_id` where `log_date BETWEEN ? AND ?`)
         - `goals_active` and `goals_completed` (`goals` completed in range via `completed_at >= ? AND completed_at < next_day` or active overall).
       - Compute `activity_points = tasks_completed * 2 + habits_done + round(focus_minutes / 25) + round(pages_read / 20)` and `share_pct` across active pillars.
    3. `compute_mood_focus_correlation(day_points: list[dict[str, Any]]) -> dict[str, Any]`:
       - Filter days with non-null `mood_score` and `energy_score`.
       - Compute `logged_days`, `avg_mood`, `avg_energy`, `avg_focus_high_mood` (`mood >= 4`), `avg_focus_low_mood` (`mood <= 3`), `avg_focus_high_energy` (`energy >= 4`), `avg_focus_low_energy` (`energy <= 3`).
       - Compute `pearson_mood_focus` and `pearson_energy_focus` safely when `len >= 3` and both series have non-zero variance (else `None`).
       - Produce a clear deterministic `insight` string summarizing the pattern (or explaining when `< 3` check-ins are logged).
    4. `get_daily_analytics(conn: sqlite3.Connection, target_date: str) -> dict[str, Any]`:
       - Return `range: "daily"`, `date: target_date`, `period: { start_date, end_date, label }`.
       - `score`: `{ score_pct, completed_items, total_items, tasks_completed, tasks_open, habits_done, habits_completed, habits_frozen, habits_total, sprints_beaten, sprints_total, focus_minutes, pages_read }`.
       - `office_summary`: reuse `compute_office_summary(conn, target_date)`.
       - `focus_blocks`: `{ total_minutes, total_sessions, sprints_total, sprints_beaten, by_mode: [{ mode, label, sessions, minutes }], sessions: [...] }` (joining `tasks.title` and `goals.title`, `status IN ('completed', 'interrupted')`).
       - `habits_breakdown`: `{ total, completed, frozen, done, completion_pct, grooming_total, grooming_done, other_total, other_done, by_time_of_day: { morning, afternoon, evening, anytime }, items: [{ id, title, time_of_day, is_grooming, pillar_name, pillar_color, status }] }`.
       - `reading`: `{ pages_read, books_touched, books_completed, entries: [{ id, book_id, book_title, author, cover_color, pages_read, page_after, note }] }`.
       - `tasks_completed_list`: tasks completed on `target_date` with pillar & `beat_timebox` context.
       - `checkin`: `{ mood_score, energy_score, reflection, updated_at } | None`.
    5. `get_weekly_analytics(conn: sqlite3.Connection, target_date: str) -> dict[str, Any]`:
       - Compute Mon–Sun `week_start, week_end = week_bounds(date.fromisoformat(target_date))`.
       - Also fetch prior week `[prev_start, prev_end]` via `_fetch_range_daily_maps` for `delta_vs_prev_week`.
       - Build 7-item `days` list (`date`, `day_label`, `tasks_completed`, `habits_completed`, `habits_frozen`, `habits_done`, `grooming_completed`, `focus_minutes`, `office_cycles`, `pages_read`, `sprints_beaten`, `score_pct`, `mood_score`, `energy_score`).
       - Compute `weekly_targets_met` across active habits (counting habits whose effective logs in `[week_start, week_end]` >= `weekly_target`), `habit_consistency_pct` (`round(total_habits_done / (active_habits_total * 7) * 100)` if `active_habits_total > 0` else `0`), `office_days_target_met`, `avg_score_pct`, `avg_mood`, `avg_energy`, `active_days`, and `summary` + `delta_vs_prev_week`.
    6. `get_monthly_analytics(conn: sqlite3.Connection, target_date: str) -> dict[str, Any]`:
       - Compute `month_start = f"{year:04d}-{month:02d}-01"`, `month_end = f"{year:04d}-{month:02d}-{days_in_month:02d}"` via `calendar.monthrange`.
       - Build `daily_trend` for every day `1..days_in_month` (`date`, `day`, `label`, `score_pct`, `focus_minutes`, `tasks_completed`, `habits_done`, `office_cycles`, `pages_read`, `mood_score`, `energy_score`).
       - Compute `pillar_balance` via `compute_pillar_balance(conn, month_start, month_end)`.
       - Compute `mood_focus_correlation` via `compute_mood_focus_correlation(daily_trend)`.
       - Compute monthly `summary` (`days_in_month`, `active_days`, `avg_score_pct`, `total_tasks_completed`, `total_habits_done`, `total_focus_minutes`, `total_focus_hours`, `total_office_cycles`, `total_sprints_beaten`, `total_pages_read`, `books_completed`, `goals_completed`, `best_day`).
    7. `get_yearly_analytics(conn: sqlite3.Connection, target_date: str) -> dict[str, Any]`:
       - Use calendar year `year = int(target_date[:4])`, `year_start = f"{year:04d}-01-01"`, `year_end = f"{year:04d}-12-31"`.
       - Build `heatmap` array for every calendar day of the year (`date`, `month`, `weekday`, `week_index`, `tasks_completed`, `habits_done`, `focus_minutes`, `office_cycles`, `pages_read`, `score_pct`, `mood_score`, `activity_score`, `level` in `0..4`).
       - Compute `longest_active_streak_days` and `active_days` directly over `heatmap`.
       - Build 12-item `months` rollup (`month` `1..12`, `month_key` `"YYYY-MM"`, `month_label` `"Jan"`..`"Dec"`, `tasks_completed`, `habits_done`, `focus_minutes`, `focus_hours`, `office_cycles`, `office_hours`, `sprints_beaten`, `pages_read`, `books_finished`, `goals_completed`, `active_days`).
       - Compute `summary` (`year`, `total_days`, `active_days`, `longest_active_streak_days`, `total_focus_minutes`, `total_focus_hours`, `office_cycles`, `office_work_minutes`, `office_hours`, `tasks_completed`, `habits_done`, `sprints_beaten`, `books_finished`, `pages_read`, `goals_completed`, `avg_mood`, `avg_energy`).
    8. `get_analytics(conn: sqlite3.Connection, range_name: str = "daily", target_date: str | None = None) -> dict[str, Any]`:
       Validate `range_name` and `target_date`, dispatch to the 4 horizon builders, and attach `query_ms` (round elapsed ms cleanly for observability).

    AVOID: Executing per-day SQL queries inside a `for` loop across 7, 31, or 365 days (would violate NFR-01's <150ms budget on multi-year datasets); AVOID computing `pearson_r` without checking for `denom == 0` or `< 3` points; AVOID filtering `habits` by `created_at <= d` when tests log historical dates on newly created habits (use `habits WHERE is_active = 1` consistently with `streaks.py`).
    USE: Bounded `BETWEEN ? AND ?` `GROUP BY` queries over indexed columns and shared helpers (`compute_office_summary`, `week_bounds`).
  </action>
  <verify>
    python3 -m py_compile backend/analytics.py && python3 -m unittest backend.tests.test_api_and_db -v
  </verify>
  <done>
    backend/analytics.py compiles cleanly, uses bounded SQL GROUP BY queries, provides all 4 horizon builders + pillar balance + mood-focus correlation, and all schema v4 DB/API tests pass.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `backend/migrations/004_phase4_analytics_indexes.sql` upgrades schema cleanly to version 4 with zero mutations to `001`/`002`/`003`.
- [ ] `backend/tests/test_api_and_db.py` verifies schema v4, Phase 4 indexes, and v3->v4 upgrade integrity.
- [ ] `backend/analytics.py` implements `get_analytics`, `get_daily_analytics`, `get_weekly_analytics`, `get_monthly_analytics`, `get_yearly_analytics`, `compute_pillar_balance`, and `compute_mood_focus_correlation` using flat indexed `GROUP BY` queries.

## Success Criteria
- [ ] All 2 tasks verified passing
- [ ] Must-haves confirmed
- [ ] `python3 -m unittest backend.tests.test_api_and_db -v` passes with zero errors
