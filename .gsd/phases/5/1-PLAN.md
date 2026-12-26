---
phase: 5
plan: 1
wave: 1
depends_on: []
files_modified:
  - backend/backup.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "export_backup(conn) returns a complete, deterministic JSON-serializable snapshot covering all 12 core SQLite tables plus app='SOURAI', schema_version, exported_at, and per-table row counts."
    - "validate_backup_payload(payload, current_schema_version) strictly validates the envelope, table allowlist, column allowlists, types (rejecting bool-as-int and NaN/Inf floats), CHECK constraints, ISO dates, hex colors, UNIQUE keys, singleton settings id=1, >=1 active pillar, and in-memory FK integrity before touching SQLite."
    - "import_backup(conn, payload, dry_run=False) supports schema v1-v3 additive column defaults, leaves the database completely untouched when dry_run=True or validation fails, and performs an atomic BEGIN IMMEDIATE child-first delete / parent-first insert / PRAGMA foreign_key_check / COMMIT replace with guaranteed ROLLBACK on any error."
  artifacts:
    - "backend/backup.py exports CORE_TABLES, DELETE_ORDER, INSERT_ORDER, get_current_schema_version, export_backup, validate_backup_payload, and import_backup."
  key_links:
    - "backend/backup.py reuses BadRequestError, is_strict_int, validate_hex_color, and validate_iso_date from backend/validation.py, APP_NAME from backend/config.py, and utc_now_iso from backend/db.py."
---

# Plan 5.1: Backend Backup Export, Schema Validator & Atomic Restore Engine (`REQ-14`)

## Objective
Build the pure-stdlib SQLite backup engine in `backend/backup.py` that exports all 12 SOURAI core tables into a versioned JSON snapshot, rigorously validates incoming restore payloads (including backward-compatible defaults for v1–v3 backups), and restores them atomically inside a single transaction with rollback protection so bad input can never corrupt `./data/organizer.db`.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- backend/config.py
- backend/db.py
- backend/validation.py
- backend/migrations/001_initial_schema.sql
- backend/migrations/002_phase2_enhancements.sql
- backend/migrations/003_phase3_growth.sql
- backend/migrations/004_phase4_analytics_indexes.sql

## Tasks

<task type="auto">
  <name>Implement backup table specifications, ordering constants, and export_backup()</name>
  <files>
    backend/backup.py
  </files>
  <action>
    Create `backend/backup.py` with `from __future__ import annotations` and pure Python stdlib imports plus shared helpers from `backend.config`, `backend.db`, and `backend.validation`.

    Steps:
    1. Define exact FK-safe table ordering constants covering all 12 core tables (excluding `schema_migrations` and `sqlite_*`):
       - `INSERT_ORDER`: `("settings", "pillars", "goals", "milestones", "tasks", "habits", "habit_logs", "focus_sessions", "books", "book_logs", "wants", "daily_checkins")`
       - `DELETE_ORDER`: `("book_logs", "books", "habit_logs", "habits", "focus_sessions", "tasks", "wants", "milestones", "goals", "daily_checkins", "pillars", "settings")`
       - `CORE_TABLES = INSERT_ORDER`
       - `_TABLE_COLUMNS`: exact ordered tuple of every column in schema v4 for each of the 12 tables (cross-checked directly against `001_initial_schema.sql`, `002_phase2_enhancements.sql`, and `003_phase3_growth.sql`):
         - `settings`: `id, app_name, theme, accent_color, sidebar_collapsed, office_target_hours, office_work_minutes, office_break_minutes, office_notifications_enabled, created_at, updated_at`
         - `pillars`: `id, name, slug, color, icon, sort_order, is_active, created_at, updated_at`
         - `goals`: `id, title, description, pillar_id, status, target_date, estimated_minutes, timebox_minutes, beat_timebox, progress_override, metric_current, metric_target, metric_unit, completed_at, created_at, updated_at`
         - `milestones`: `id, goal_id, title, is_completed, sort_order, completed_at, created_at, updated_at`
         - `tasks`: `id, title, notes, pillar_id, goal_id, priority, due_date, scheduled_date, estimated_minutes, timebox_minutes, beat_timebox, is_completed, completed_date, completed_at, created_at, updated_at`
         - `habits`: `id, title, description, pillar_id, time_of_day, weekly_target, streak_freezes, is_grooming, is_active, sort_order, created_at, updated_at`
         - `habit_logs`: `id, habit_id, log_date, status, note, created_at`
         - `focus_sessions`: `id, mode, label, task_id, goal_id, planned_minutes, actual_minutes, actual_seconds, is_office_cycle, office_cycle_number, beat_timebox, status, session_date, started_at, ended_at, notes, break_minutes`
         - `books`: `id, title, author, status, total_pages, current_page, pillar_id, cover_color, rating, takeaways, started_date, completed_date, created_at, updated_at`
         - `book_logs`: `id, book_id, log_date, pages_read, page_after, note, created_at`
         - `wants`: `id, title, category, pillar_id, estimated_cost, currency, priority, why_note, cooling_off_date, status, reward_goal_id, purchased_date, created_at, updated_at`
         - `daily_checkins`: `id, checkin_date, mood_score, energy_score, reflection, created_at, updated_at`
    2. Implement `get_current_schema_version(conn: sqlite3.Connection) -> int` querying `SELECT COALESCE(MAX(version), 0) FROM schema_migrations`.
    3. Implement `export_backup(conn: sqlite3.Connection) -> dict[str, Any]` reading every table in `INSERT_ORDER` ordered by `id ASC`, converting each `sqlite3.Row` into a plain `dict` keyed by `_TABLE_COLUMNS[table]`, computing `counts: {table: len(rows)}`, and returning:
       `{"app": APP_NAME, "schema_version": get_current_schema_version(conn), "exported_at": utc_now_iso(), "counts": counts, "data": data}`.

    AVOID: Exporting `schema_migrations` or `sqlite_sequence` inside `data` because migration metadata must stay controlled by `backend/db.py` on disk.
    AVOID: Using `SELECT *` without explicit column projection in `_TABLE_COLUMNS[table]` because column order stability is needed for deterministic round-trip diffs.
    USE: Pure integer `0`/`1` flag values from SQLite during export so backup rows match SQLite schema directly without lossy conversion.
  </action>
  <verify>
    python3 -c "import tempfile; from pathlib import Path; from backend.db import init_db, get_connection; from backend.backup import CORE_TABLES, export_backup; d = tempfile.TemporaryDirectory(); p = Path(d.name)/'t.db'; init_db(p); c = get_connection(p); snap = export_backup(c); c.close(); assert snap['app']=='SOURAI' and snap['schema_version']==4 and tuple(snap['data'].keys())==CORE_TABLES and snap['counts']['settings']==1 and snap['counts']['pillars']==5; print('EXPORT_OK', snap['counts']); d.cleanup()"
  </verify>
  <done>
    `export_backup(conn)` executes cleanly against a fresh v4 DB, returning `app: "SOURAI"`, `schema_version: 4`, ISO `exported_at`, all 12 core tables in `data`, and matching row `counts`.
  </done>
</task>

<task type="auto">
  <name>Implement strict backup validator (v1-v4 compatible) and atomic import_backup()</name>
  <files>
    backend/backup.py
  </files>
  <action>
    Extend `backend/backup.py` with comprehensive Python-side validation and atomic transactional restore.

    Steps:
    1. Define additive column defaults for older schema backups:
       - `v1` (< 2): `settings.office_notifications_enabled = 0`, `focus_sessions.notes = ""`, `focus_sessions.break_minutes = 0`.
       - `v2` (< 3): `goals.progress_override = None`, `goals.metric_current = None`, `goals.metric_target = None`, `goals.metric_unit = ""`, `books.cover_color = "#6366f1"`, and missing `data["book_logs"]` defaults to `[]` with a warning entry.
       Add a warning string whenever a backup has `schema_version < current_schema_version` or when additive fields/tables were defaulted.
    2. Implement `validate_backup_payload(payload: Any, current_schema_version: int = 4) -> dict[str, Any]` returning `{"schema_version": int, "exported_at": str | None, "counts": dict[str, int], "warnings": list[str], "normalized_data": dict[str, list[dict[str, Any]]]}` or raising `BadRequestError("validation_error", summary_message, status=400)` with a descriptive `.errors: list[str]` attribute (or attaching detailed message list capped at 25 errors while reporting total error count so callers get actionable diagnostics).
       Validate EVERY rule before any DB mutation:
       - `payload` is a `dict`; `payload.get("app") == APP_NAME`.
       - `payload.get("schema_version")` is a strict int (`is_strict_int`) with `1 <= schema_version <= current_schema_version`.
       - `payload.get("data")` is a `dict`; reject any unknown table keys; require all tables expected for that `schema_version` (all 12 for v3+, all except `book_logs` for v1–v2).
       - Optional `exported_at` must be `None` or a non-empty `str`.
       - Each `data[table]` is a `list` of `dict` rows; reject unknown column keys and missing required columns (after applying allowed v1–v3 additive defaults).
       - Validate strict column types per table: booleans accepted ONLY for 0/1 flag columns (`sidebar_collapsed`, `office_notifications_enabled`, `is_active`, `beat_timebox`, `is_completed`, `is_grooming`, `is_office_cycle`) and normalized to `0`/`1`; strict int (`is_strict_int`) for integer/ID/minute/page/score columns; finite `int | float` (rejecting `bool`, `NaN`, `Inf`) for `estimated_cost`, `metric_current`, `metric_target`; `validate_hex_color` for `accent_color`, `color`, `cover_color`; `validate_iso_date` for all `*_date` / `log_date` / `session_date` / `checkin_date` columns; non-empty strings for required titles/names/timestamps (`created_at`, `updated_at`, `started_at`).
       - Validate EVERY SQLite `CHECK` enum and range constraint across all 12 tables:
         - `settings`: exactly 1 row, `id == 1`, `theme in ('dark','light')`, `office_target_hours in 1..16`, `office_work_minutes in 5..120`, `office_break_minutes in 1..60`.
         - `pillars`: >= 1 row, >= 1 row with `is_active == 1`, unique `id`, unique `name`, unique `slug`.
         - `goals`: `status in ('active','completed','paused','archived')`, `estimated_minutes`/`timebox_minutes > 0` or None, `progress_override in 0..100` or None, `metric_current >= 0` or None, `metric_target > 0` or None.
         - `milestones`: `goal_id` required int in `goals` ID set.
         - `tasks`: `priority in ('low','medium','high','urgent')`, `estimated_minutes`/`timebox_minutes > 0` or None.
         - `habits`: `time_of_day in ('morning','afternoon','evening','anytime')`, `weekly_target in 1..7`, `streak_freezes >= 0`.
         - `habit_logs`: `habit_id` required int in `habits` ID set, `status in ('completed','freeze','skipped')`, unique `(habit_id, log_date)`.
         - `focus_sessions`: `mode in ('pomodoro','office_50_10','sprint_50','custom','stopwatch')`, `planned_minutes/actual_minutes/actual_seconds/break_minutes >= 0`, `office_cycle_number >= 1` or None, `status in ('completed','interrupted','active')`.
         - `books`: `status in ('to_read','reading','completed','paused')`, `total_pages >= 0`, `current_page >= 0`, `rating in 1..5` or None.
         - `book_logs`: `book_id` required int in `books` ID set, `pages_read > 0`, `page_after >= 0`.
         - `wants`: `estimated_cost >= 0` or None, `priority in ('low','medium','high')`, `status in ('waiting','approved','purchased','archived')`.
         - `daily_checkins`: unique `checkin_date`, `mood_score in 1..5`, `energy_score in 1..5`.
       - Validate unique integer `id >= 1` within every table.
       - Validate all optional and required FK references in-memory against parsed parent ID sets (`goals.pillar_id`, `milestones.goal_id`, `tasks.pillar_id`, `tasks.goal_id`, `habits.pillar_id`, `habit_logs.habit_id`, `focus_sessions.task_id`, `focus_sessions.goal_id`, `books.pillar_id`, `book_logs.book_id`, `wants.pillar_id`, `wants.reward_goal_id`).
       - Note on `pillars` uniqueness: compare `name` and `slug` strictly matching SQLite UNIQUE constraints (exact match; warn or reject case-duplicates cleanly).
    3. Implement `BackupValidationError(BadRequestError)` (subclass of `BadRequestError` adding `self.errors: list[str]`) so `routes_backup.py` can return structured `{error, message, valid: False, errors}` with HTTP 400.
    4. Implement `import_backup(conn: sqlite3.Connection, payload: Any, dry_run: bool = False) -> dict[str, Any]`:
       - Calls `current_version = get_current_schema_version(conn)` and `validated = validate_backup_payload(payload, current_version)`.
       - If `dry_run` is `True`, return `{"valid": True, "dry_run": True, "mode": "replace", "schema_version": validated["schema_version"], "exported_at": validated["exported_at"], "counts": validated["counts"], "warnings": validated["warnings"], "errors": []}` without executing any write statements.
       - Otherwise ensure `PRAGMA foreign_keys = ON;`, ensure no lingering open transaction (`if conn.in_transaction: conn.commit()` ONLY if the caller left a read transaction open — better: raise `RuntimeError` if caller has uncommitted dirty changes? Actually `SELECT` in sqlite3 Python 3.12 with `isolation_level=""` does not open a transaction; still, guard with `if conn.in_transaction: conn.rollback()` or simply use `BEGIN IMMEDIATE` and handle cleanly), execute `conn.execute("BEGIN IMMEDIATE")`:
         - Delete every table in `DELETE_ORDER`.
         - Insert every validated row in `INSERT_ORDER` using explicit column lists and parameterized `?` placeholders.
         - Run `fk_issues = conn.execute("PRAGMA foreign_key_check").fetchall()`; if non-empty, raise `BackupValidationError(["Foreign key integrity check failed after restore."])`.
         - Run `conn.execute("COMMIT")`.
       - In `except sqlite3.IntegrityError as exc:`, execute `if conn.in_transaction: conn.execute("ROLLBACK")` and raise `BackupValidationError([f"Database integrity error during restore: {exc}"])`.
       - In `except Exception:`, execute `if conn.in_transaction: conn.execute("ROLLBACK")` and re-raise.
       - Return `{"valid": True, "dry_run": False, "restored": True, "mode": "replace", "schema_version": validated["schema_version"], "current_schema_version": current_version, "exported_at": validated["exported_at"], "counts": validated["counts"], "total_rows": sum(validated["counts"].values()), "warnings": validated["warnings"], "restored_at": utc_now_iso()}`.

    AVOID: Calling `PRAGMA foreign_keys = OFF` during import because keeping FK enforcement ON + using `DELETE_ORDER`/`INSERT_ORDER` proves referential integrity at SQLite engine level.
    AVOID: Using `conn.executescript()` inside import because `executescript()` implicitly commits any pending transaction and breaks atomic rollback.
    AVOID: Mutating or deleting any row before Python-side validation succeeds completely.
  </action>
  <verify>
    python3 - <<'EOF'
import copy, tempfile
from pathlib import Path
from backend.db import init_db, get_connection
from backend.backup import export_backup, import_backup, BackupValidationError

with tempfile.TemporaryDirectory() as d:
    p = Path(d) / "t.db"
    init_db(p)
    c = get_connection(p)
    snap = export_backup(c)
    dry = import_backup(c, snap, dry_run=True)
    assert dry["valid"] and dry["dry_run"]
    bad = copy.deepcopy(snap)
    bad["data"]["tasks"].append({
        "id": 1, "title": "bad", "notes": "", "pillar_id": 9999, "goal_id": None,
        "priority": "high", "due_date": None, "scheduled_date": None,
        "estimated_minutes": None, "timebox_minutes": None, "beat_timebox": 0,
        "is_completed": 0, "completed_date": None, "completed_at": None,
        "created_at": "2026-12-01T00:00:00Z", "updated_at": "2026-12-01T00:00:00Z",
    })
    rejected = False
    try:
        import_backup(c, bad)
    except BackupValidationError:
        rejected = True
    assert rejected
    snap2 = export_backup(c)
    assert snap2["counts"] == snap["counts"]
    c.close()
print("BACKUP_ENGINE_OK")
EOF
  </verify>
  <done>
    `validate_backup_payload` rejects malformed/bad-FK backups via `BackupValidationError` without touching DB, `dry_run=True` returns validated counts with zero writes, and `import_backup` performs atomic `BEGIN IMMEDIATE` replace with `PRAGMA foreign_key_check` and rollback safety.
  </done>
</task>

## Must-Haves
- [ ] `export_backup` exports all 12 core tables with `app="SOURAI"`, `schema_version`, `exported_at`, and `counts`.
- [ ] `validate_backup_payload` validates types, CHECK constraints, unique keys, singleton settings, >=1 active pillar, v1–v3 additive defaults, and FK references.
- [ ] `import_backup` rolls back atomically on any failure and never corrupts existing rows.

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] No regressions in tests
