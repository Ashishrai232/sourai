---
phase: 3
plan: 1
wave: 1
depends_on: []
files_modified:
  - backend/migrations/003_phase3_growth.sql
  - backend/validation.py
  - backend/growth_metrics.py
  - backend/routes_cockpit.py
  - backend/tests/test_api_and_db.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "Migration 003_phase3_growth.sql upgrades both fresh and existing v2 SQLite databases cleanly to schema version 3, adding goal progress/metric columns, book cover_color, book_logs table, and Phase 3 indexes without modifying 001 or 002 migrations."
    - "backend/validation.py supports strict float range validation (rejecting booleans, NaN, and Inf) and FK validation for books, wants, and milestones alongside pillars, goals, tasks, and habits."
    - "backend/growth_metrics.py deterministically computes Goal progress percentage (status/manual override/milestones/linked tasks/metric target) + linked tasks & focus rollups, Book reading pace (pages/day, pages today, estimated finish date), and Want cooling-off countdown & reward unlock status."
    - "POST and PATCH /api/focus-sessions with mode='sprint_50' linked to a goal_id automatically record goals.beat_timebox = 1 when beaten, optionally complete the goal when mark_goal_completed=true, and return updated_goal in the response."
  artifacts:
    - "backend/migrations/003_phase3_growth.sql upgrades schema cleanly to version 3."
    - "backend/validation.py adds validate_float_range and Phase 3 FK table allowlist."
    - "backend/growth_metrics.py centralizes Goal, Book, and Want serialization and computed metrics."
    - "backend/routes_cockpit.py updates focus session completion to propagate sprint_50 beat_timebox and completion to linked goals."
    - "backend/tests/test_api_and_db.py validates schema v3, book_logs table, Phase 3 indexes, and non-destructive v2 -> v3 upgrade."
  key_links:
    - "backend/db.py run_migrations() discovers and applies 003_phase3_growth.sql sequentially after 002."
    - "backend/routes_cockpit.py calls fetch_goal_by_id from backend/growth_metrics.py when returning updated_goal after goal-linked focus sessions."
---

# Plan 3.1: Schema v3 Migration, Validation Extensions, Growth Metrics Engine & Goal Sprint Hook

## Objective
Establish the Phase 3 backend persistence and computation foundation in Python 3.12 stdlib. This adds non-destructive `003_phase3_growth.sql` (goal metric/manual progress columns, book `cover_color`, `book_logs` daily reading log table, and Phase 3 indexes), extends `backend/validation.py`, implements deterministic Goal/Book/Want calculation & serialization helpers in `backend/growth_metrics.py`, and extends `backend/routes_cockpit.py` so 50-minute goal sprints record `beat_timebox` and optional completion directly onto linked goals.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- .gsd/DECISIONS.md
- backend/migrations/001_initial_schema.sql
- backend/migrations/002_phase2_enhancements.sql
- backend/db.py
- backend/validation.py
- backend/routes_cockpit.py
- backend/tests/test_api_and_db.py

## Tasks

<task type="auto">
  <name>Create migration 003_phase3_growth.sql, extend backend/validation.py, and update schema v3 tests in test_api_and_db.py</name>
  <files>
    backend/migrations/003_phase3_growth.sql
    backend/validation.py
    backend/tests/test_api_and_db.py
  </files>
  <action>
    Create the additive schema v3 migration, extend shared request validators for floats and Phase 3 foreign keys, and update `backend/tests/test_api_and_db.py` for schema v3 + v2->v3 upgrade coverage.

    Steps:
    1. Create `backend/migrations/003_phase3_growth.sql` (do NOT modify `001_initial_schema.sql` or `002_phase2_enhancements.sql`):
       - Alter `goals`:
         - `ALTER TABLE goals ADD COLUMN progress_override INTEGER CHECK (progress_override IS NULL OR (progress_override BETWEEN 0 AND 100));`
         - `ALTER TABLE goals ADD COLUMN metric_current REAL CHECK (metric_current IS NULL OR metric_current >= 0);`
         - `ALTER TABLE goals ADD COLUMN metric_target REAL CHECK (metric_target IS NULL OR metric_target > 0);`
         - `ALTER TABLE goals ADD COLUMN metric_unit TEXT NOT NULL DEFAULT '';`
       - Alter `books`:
         - `ALTER TABLE books ADD COLUMN cover_color TEXT NOT NULL DEFAULT '#6366f1';`
       - Create `book_logs` table for daily `+pages` reading history & accurate reading pace:
         ```sql
         CREATE TABLE IF NOT EXISTS book_logs (
             id INTEGER PRIMARY KEY AUTOINCREMENT,
             book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
             log_date TEXT NOT NULL,
             pages_read INTEGER NOT NULL CHECK (pages_read > 0),
             page_after INTEGER NOT NULL CHECK (page_after >= 0),
             note TEXT NOT NULL DEFAULT '',
             created_at TEXT NOT NULL
         );
         ```
       - Create Phase 3 indexes:
         - `idx_goals_status ON goals(status)`
         - `idx_goals_pillar_id ON goals(pillar_id)`
         - `idx_goals_target_date ON goals(target_date)`
         - `idx_books_pillar_id ON books(pillar_id)`
         - `idx_book_logs_book_id ON book_logs(book_id)`
         - `idx_book_logs_log_date ON book_logs(log_date)`
         - `idx_wants_pillar_id ON wants(pillar_id)`
         - `idx_wants_reward_goal_id ON wants(reward_goal_id)`
         - `idx_wants_cooling_off_date ON wants(cooling_off_date)`
         - `idx_focus_sessions_goal_id ON focus_sessions(goal_id)`
    2. Update `backend/validation.py`:
       - Expand `_ALLOWED_FK_TABLES` to `frozenset({"pillars", "goals", "tasks", "habits", "books", "wants", "milestones"})`.
       - Add `validate_float_range(value: Any, field_name: str, min_val: float, max_val: float, allow_none: bool = False) -> float | None`:
         - Reject `bool` explicitly (`isinstance(value, bool)` raises `BadRequestError("validation_error", ...)`).
         - Accept `int` or `float`, convert to `float`, verify `math.isfinite(num)` and `min_val <= num <= max_val`.
    3. Update `backend/tests/test_api_and_db.py`:
       - Add `"book_logs"` to `EXPECTED_CORE_TABLES` and the 10 new Phase 3 indexes to `EXPECTED_INDEXES`.
       - Update schema version assertions (`2 -> 3`) and `schema_migrations` list assertions (`(3, "003_phase3_growth.sql")`) across `TestSchemaAndMigrations` and `test_health_endpoint`.
       - Add `test_v2_database_upgrades_cleanly_to_v3` verifying non-destructive upgrade of an existing v2 database with existing goals/books/wants records preserved intact.

    AVOID: Modifying `001_initial_schema.sql` or `002_phase2_enhancements.sql` because existing databases already recorded v1/v2 in `schema_migrations`; AVOID rebuilding `wants` table to alter its `status` CHECK constraint (`('waiting', 'approved', 'purchased', 'archived')`), keeping existing schema integrity intact; AVOID accepting `bool` or `NaN`/`Inf` in `validate_float_range`; AVOID leaving `test_api_and_db.py` asserting `schema_version == 2` after adding migration 003.
    USE: Additive `ALTER TABLE` + `CREATE TABLE IF NOT EXISTS` in `003_phase3_growth.sql` and `math.isfinite` in `validation.py`.
  </action>
  <verify>
    python3 -m unittest backend.tests.test_api_and_db -v
  </verify>
  <done>
    Migration 003 upgrades schema cleanly to version 3 with all new columns, book_logs table, and indexes; validation.py validates finite float ranges and all Phase 3 FKs; test_api_and_db.py passes at schema v3.
  </done>
</task>

<task type="auto">
  <name>Create backend/growth_metrics.py with Goal, Book, and Want calculators and serializers</name>
  <files>
    backend/growth_metrics.py
  </files>
  <action>
    Implement clean, batch-friendly SQLite query helpers, deterministic calculators, and JSON serializers for Goals/Milestones, Bookshelf/Reading Logs, and Wants/Wishlist in `backend/growth_metrics.py`.

    Steps:
    1. **Milestones & Goals (`serialize_milestone`, `fetch_goals`, `fetch_goal_by_id`)**:
       - `serialize_milestone(row: sqlite3.Row) -> dict[str, Any]` returns `id, goal_id, title, is_completed (bool), sort_order, completed_at, created_at, updated_at`.
       - `fetch_goals(conn, target_date: str, status: str | None = None, pillar_id: int | None = None, sprint_only: bool = False, q: str | None = None) -> list[dict[str, Any]]`:
         - Queries `goals g LEFT JOIN pillars p ON p.id = g.pillar_id` with filters (`status` unless `"all"`, `pillar_id`, `timebox_minutes = 50` when `sprint_only`, case-insensitive `q` on `title`/`description`).
         - Batch-loads:
           - `milestones` ordered by `sort_order ASC, id ASC` grouped by `goal_id`.
           - Linked `tasks` summary rows (`id, title, priority, is_completed, due_date, timebox_minutes, beat_timebox`) grouped by `goal_id`.
           - Aggregated `focus_sessions` stats per `goal_id`: `COALESCE(SUM(actual_seconds), 0)` (converted to `round(secs / 60)`), `COUNT(*)`, and count of beaten `sprint_50` sessions (`mode='sprint_50' AND beat_timebox=1 AND status='completed'`).
           - Count of linked `wants` per `reward_goal_id`.
         - Computes `progress_pct` & `progress_source` for each goal:
           1. If `status == 'completed'`: `progress_pct = 100`, `progress_source = 'status'`
           2. Else if `progress_override is not None`: `progress_pct = int(progress_override)`, `progress_source = 'manual'`
           3. Else if `milestones_total > 0`: `progress_pct = round((milestones_completed / milestones_total) * 100)`, `progress_source = 'milestones'`
           4. Else if `linked_tasks_total > 0`: `progress_pct = round((linked_tasks_completed / linked_tasks_total) * 100)`, `progress_source = 'tasks'`
           5. Else if `metric_target is not None and metric_target > 0`: `progress_pct = min(100, round(((metric_current or 0.0) / metric_target) * 100))`, `progress_source = 'metric'`
           6. Else: `progress_pct = 0`, `progress_source = 'none'`.
         - Computes `is_sprint_50 = (timebox_minutes == 50)` and `is_overdue = (status == 'active' and target_date_col is not None and target_date_col < target_date)`.
         - Preserves ALL Phase 2 `GoalSummary` fields (`id, title, description, pillar_id, pillar_name, pillar_color, status, target_date, estimated_minutes, timebox_minutes, beat_timebox, completed_at, created_at, updated_at`) plus `is_sprint_50, progress_override, metric_current, metric_target, metric_unit, progress_pct, progress_source, milestones_total, milestones_completed, linked_tasks_total, linked_tasks_completed, focus_minutes_logged, focus_sessions_count, sprints_beaten_count, milestones, linked_tasks, reward_wants_count, is_overdue`.
       - `fetch_goal_by_id(conn, goal_id: int, target_date: str | None = None) -> dict[str, Any] | None`.
    2. **Bookshelf (`serialize_book_log`, `fetch_books`, `fetch_book_by_id`, `summarize_books`)**:
       - `fetch_books(conn, target_date: str, status: str | None = None, pillar_id: int | None = None, q: str | None = None) -> list[dict[str, Any]]`:
         - Queries `books b LEFT JOIN pillars p ON p.id = b.pillar_id`.
         - Batch-loads `book_logs` (ordered by `log_date DESC, id DESC`), extracts `pages_read_today` (sum of `pages_read` where `log_date == target_date`) and `recent_logs` (up to 10 most recent).
         - Computes:
           - `progress_pct`: `100` if `status == 'completed'` else (`min(100, round((current_page / total_pages) * 100))` if `total_pages > 0` else `0`).
           - `remaining_pages`: `0` if `status == 'completed'` or `total_pages <= 0` else `max(0, total_pages - current_page)`.
           - `pages_per_day`: if `current_page > 0`, pick `start_d` = `started_date` or earliest log date or `created_at[:10]`; `end_d` = `completed_date` (if `status == 'completed'` and set) else `target_date`; `days = max(1, (date.fromisoformat(end_d) - date.fromisoformat(start_d)).days + 1)`; `round(current_page / days, 1)`. Else `0.0`.
           - `estimated_days_left` & `estimated_finish_date`: if `remaining_pages == 0`: `0` and `completed_date`; elif `pages_per_day > 0` and `total_pages > 0`: `math.ceil(remaining_pages / pages_per_day)` and `(date.fromisoformat(target_date) + timedelta(days=est_days)).isoformat()`; else `None` and `None`.
       - `summarize_books(books: list[dict[str, Any]]) -> dict[str, Any]` returns counts (`total`, `to_read`, `reading`, `completed`, `paused`, `pages_read_today`, `total_pages_read`, `avg_rating`).
    3. **Wants / Wishlist (`fetch_wants`, `fetch_want_by_id`, `summarize_wants`)**:
       - `fetch_wants(conn, target_date: str, status: str | None = None, category: str | None = None, priority: str | None = None, pillar_id: int | None = None, ready_only: bool = False, q: str | None = None) -> list[dict[str, Any]]`:
         - Queries `wants w LEFT JOIN pillars p ON p.id = w.pillar_id LEFT JOIN goals g ON g.id = w.reward_goal_id`.
         - Computes:
           - `cooling_off_days_left`: `(date.fromisoformat(cooling_off_date) - date.fromisoformat(target_date)).days` if `cooling_off_date` else `None`.
           - `is_cooling_off_complete`: `cooling_off_date is not None and cooling_off_date <= target_date`.
           - `is_reward_unlocked`: `reward_goal_id is not None and reward_goal_status == 'completed'`.
           - `is_ready_to_buy`: `status in ('waiting', 'approved') and (cooling_off_date is None or cooling_off_date <= target_date) and (reward_goal_id is None or reward_goal_status == 'completed')`.
         - If `ready_only=True`, filter `item["is_ready_to_buy"]`.
       - `summarize_wants(wants: list[dict[str, Any]]) -> dict[str, Any]` returns `total, waiting, approved, purchased, archived, ready_count, active_estimated_cost, purchased_cost`.

    AVOID: Performing N+1 SQLite queries inside loops when listing goals or books (batch-load milestones, tasks, focus stats, and book_logs with `IN (...)`); AVOID dividing by zero when `total_pages == 0`, `metric_target == 0`, or `days == 0`.
    USE: Pure Python 3.12 `sqlite3`, `datetime.date`, `math.ceil`, and batch dict lookups keyed by `goal_id` / `book_id`.
  </action>
  <verify>
    python3 -c "import tempfile, pathlib; from backend.db import init_db, get_connection, utc_now_iso; from backend.growth_metrics import fetch_goals, fetch_books, fetch_wants; d = tempfile.TemporaryDirectory(); p = pathlib.Path(d.name)/'m.db'; init_db(p); c = get_connection(p); now = utc_now_iso(); c.execute(\"INSERT INTO goals (title, timebox_minutes, estimated_minutes, created_at, updated_at) VALUES ('Goal 1', 50, 60, ?, ?)\", (now, now)); gid = c.execute('SELECT last_insert_rowid()').fetchone()[0]; c.execute(\"INSERT INTO milestones (goal_id, title, is_completed, created_at, updated_at) VALUES (?, 'M1', 1, ?, ?)\", (gid, now, now)); c.execute(\"INSERT INTO milestones (goal_id, title, is_completed, created_at, updated_at) VALUES (?, 'M2', 0, ?, ?)\", (gid, now, now)); c.commit(); gs = fetch_goals(c, '2026-12-09'); assert len(gs)==1 and gs[0]['progress_pct']==50 and gs[0]['is_sprint_50'] is True; assert fetch_books(c, '2026-12-09') == [] and fetch_wants(c, '2026-12-09') == []; c.close(); d.cleanup(); print('Growth metrics OK')"
  </verify>
  <done>
    backend/growth_metrics.py accurately calculates and serializes Goal progress/rollups, Book reading pace/finish dates, and Want cooling-off/reward unlock states without N+1 queries.
  </done>
</task>

<task type="auto">
  <name>Update backend/routes_cockpit.py to propagate sprint_50 outcomes and completion to linked goals</name>
  <files>
    backend/routes_cockpit.py
  </files>
  <action>
    Extend focus session creation and patching in `backend/routes_cockpit.py` so 50-minute sprints linked to a `goal_id` update `goals.beat_timebox` (and optionally `goals.status = 'completed'`) inside the same SQLite transaction, returning `"updated_goal"` alongside `"updated_task"`.

    Steps:
    1. In `backend/routes_cockpit.py`:
       - Import `fetch_goal_by_id` from `backend.growth_metrics`.
       - Add `"mark_goal_completed"` to `_FOCUS_CREATE_KEYS` and `_FOCUS_PATCH_KEYS`.
       - In `_handle_create_focus_session`:
         - Validate `mark_goal_completed = validate_bool(payload["mark_goal_completed"], "mark_goal_completed") if payload.get("mark_goal_completed") is not None else False`.
         - Inside `with conn:`, after inserting `focus_sessions`:
           - If `goal_id is not None` and `status == "completed"` and `mode == "sprint_50"` and `beat_timebox`:
             update `goals SET beat_timebox = 1, updated_at = ? WHERE id = ?`.
           - If `mark_goal_completed` and `goal_id is not None` and `status == "completed"`:
             update `goals SET status = 'completed', completed_at = COALESCE(completed_at, ?), beat_timebox = CASE WHEN ? THEN ? ELSE beat_timebox END, updated_at = ? WHERE id = ?`.
         - Fetch `updated_goal = fetch_goal_by_id(conn, goal_id, session_date)` whenever `goal_id is not None` and `status == "completed"` and (`mode == "sprint_50"` or `mark_goal_completed`), else `None`.
         - Include `"updated_goal": updated_goal` in the `201` JSON response (alongside existing `"session"`, `"office_summary"`, `"updated_task"`).
       - In `_handle_patch_focus_session`:
         - Validate `mark_goal_completed` similarly.
         - Determine `final_goal_id = updates.get("goal_id", existing["goal_id"])`.
         - Inside `with conn:`, apply the same `goals.beat_timebox` / `mark_goal_completed` updates when `final_status == "completed"` and `final_goal_id is not None`.
         - Return `"updated_goal": updated_goal` in the `200` JSON response.

    AVOID: Breaking existing Phase 2 callers or tests (`updated_task`, `office_summary`, `session` must keep identical keys and values); AVOID overwriting an already-earned `goals.beat_timebox = 1` back to `0` if a subsequent session goes overtime (only set `beat_timebox = 1` when `beat_timebox` is true, unless explicitly marking completed).
    USE: Atomic single `with conn:` SQLite transaction for focus session + task/goal updates.
  </action>
  <verify>
    python3 -m unittest discover -s backend/tests -v
  </verify>
  <done>
    Goal-linked sprint_50 focus sessions automatically update goals.beat_timebox and optionally mark the goal completed inside a single transaction, and all existing backend tests pass.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `backend/migrations/003_phase3_growth.sql` upgrades schema to v3 cleanly while preserving `001` and `002` untouched.
- [ ] `backend/validation.py` enforces finite float bounds and Phase 3 FK allowlist.
- [ ] `backend/growth_metrics.py` accurately computes Goal progress, Book pace/ETA, and Want cooling-off/reward unlock states.
- [ ] `backend/routes_cockpit.py` updates `goals.beat_timebox` and returns `updated_goal` on goal-linked `sprint_50` completions without regressing Phase 1/2 tests.

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] `python3 -m unittest discover -s backend/tests -v` passes with zero regressions
