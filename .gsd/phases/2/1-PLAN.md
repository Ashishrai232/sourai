---
phase: 2
plan: 1
wave: 1
depends_on: []
files_modified:
  - backend/migrations/002_phase2_enhancements.sql
  - backend/validation.py
  - backend/streaks.py
  - backend/routes_cockpit.py
  - backend/server.py
  - backend/suggestions.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "Migration 002_phase2_enhancements.sql upgrades both fresh and existing v1 SQLite databases cleanly to schema version 2, adding office_notifications_enabled to settings and notes/break_minutes + indexes to focus_sessions/tasks/habits without mutating 001_initial_schema.sql."
    - "REST endpoints /api/tasks, /api/habits, /api/focus-sessions, /api/focus/office-summary, /api/checkins, /api/goals, and /api/cockpit persist all mutations in SQLite with strict input/FK validation and zero external network calls."
    - "Forgiving weekly streak calculation computes Mon-Sun weekly progress, weekly target satisfaction, streak freeze consumption/refund, and consecutive weekly streaks cleanly in backend/streaks.py."
    - "Office 50-10 summary accurately tracks completed cycles and logged office work minutes against office_target_hours * office_work_minutes (default 5h = 5 cycles / 250 active work min) with behind/remaining reminder metadata."
    - "Time-boxed 50-minute sprint sessions (mode='sprint_50') automatically compute beat_timebox (<= planned_minutes * 60s) and can atomically mark the linked task completed with beat_timebox recorded."
    - "backend/suggestions.py serves live date-aware recommendations for Today, Habits & Grooming, Office 5h target reminders, 50m sprints, and missing check-ins while preserving all 8 required SuggestionItem fields."
  artifacts:
    - "backend/migrations/002_phase2_enhancements.sql upgrades settings, focus_sessions, and indexes to version 2."
    - "backend/validation.py centralizes strict JSON/date/int/FK validation helpers."
    - "backend/streaks.py implements forgiving weekly target and streak freeze calculations for habits."
    - "backend/routes_cockpit.py implements Phase 2 cockpit, tasks, habits, focus timer, check-ins, and goals handlers."
    - "backend/server.py dispatches all Phase 2 routes and persists settings.office_notifications_enabled."
    - "backend/suggestions.py computes live SQLite-backed recommendations accepting optional date=YYYY-MM-DD."
  key_links:
    - "backend/server.py delegates Phase 2 /api/* routes to backend/routes_cockpit.py and passes ?date=YYYY-MM-DD to backend/suggestions.py."
    - "backend/routes_cockpit.py uses backend/streaks.py for /api/habits and /api/cockpit habit statistics."
    - "POST/PATCH /api/focus-sessions with mode='sprint_50' and mark_task_completed=true updates both focus_sessions and the linked tasks row inside one SQLite transaction."
---

# Plan 2.1: Schema v2 Migration, Forgiving Streaks Engine, Cockpit REST API & Live Suggestions

## Objective
Build the complete Phase 2 backend persistence, business-logic, and REST API layer for **SOURAI** in Python 3.12 stdlib. This adds a non-destructive `002_phase2_enhancements.sql` migration, strict shared validators, the forgiving weekly habit streak engine (`REQ-04`), full CRUD and action endpoints for To-Dos (`REQ-03`), Self-Grooming Habits (`REQ-04`), Focus Sessions & Office 50-10 progress (`REQ-05`, `REQ-17`), 50-min "1-hour goal" sprints (`REQ-18`), Daily Mood & Energy check-ins (`REQ-06`), and live SQLite-backed contextual suggestions (`REQ-16`).

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- .gsd/DECISIONS.md
- backend/migrations/001_initial_schema.sql
- backend/db.py
- backend/server.py
- backend/suggestions.py

## Tasks

<task type="auto">
  <name>Create migration 002, shared validation helpers, and forgiving weekly streak engine</name>
  <files>
    backend/migrations/002_phase2_enhancements.sql
    backend/validation.py
    backend/streaks.py
  </files>
  <action>
    Create the versioned schema v2 migration, shared request validators, and deterministic forgiving streak engine using Python 3.12 stdlib only.

    Steps:
    1. Create `backend/migrations/002_phase2_enhancements.sql` (do NOT modify `001_initial_schema.sql`):
       - `ALTER TABLE settings ADD COLUMN office_notifications_enabled INTEGER NOT NULL DEFAULT 0 CHECK (office_notifications_enabled IN (0, 1));`
       - `ALTER TABLE focus_sessions ADD COLUMN notes TEXT NOT NULL DEFAULT '';`
       - `ALTER TABLE focus_sessions ADD COLUMN break_minutes INTEGER NOT NULL DEFAULT 0 CHECK (break_minutes >= 0);`
       - Add supporting indexes:
         `CREATE INDEX IF NOT EXISTS idx_focus_sessions_task_id ON focus_sessions(task_id);`
         `CREATE INDEX IF NOT EXISTS idx_focus_sessions_mode_date ON focus_sessions(mode, session_date);`
         `CREATE INDEX IF NOT EXISTS idx_tasks_pillar_id ON tasks(pillar_id);`
         `CREATE INDEX IF NOT EXISTS idx_tasks_goal_id ON tasks(goal_id);`
         `CREATE INDEX IF NOT EXISTS idx_habits_active_order ON habits(is_active, time_of_day, sort_order);`
    2. Create `backend/validation.py`:
       - Define `BadRequestError(Exception)` with `error: str`, `message: str`, `status: int = 400`.
       - Helpers:
         - `today_local_date() -> str` returning `datetime.now().strftime("%Y-%m-%d")`.
         - `is_strict_int(value: Any) -> bool` (`isinstance(value, int) and not isinstance(value, bool)`).
         - `validate_hex_color(value: Any, field_name: str = "color") -> str`.
         - `validate_iso_date(value: Any, field_name: str = "date", allow_none: bool = False) -> str | None`: requires exact `YYYY-MM-DD` format AND valid calendar date via `date.fromisoformat(cleaned)`.
         - `validate_str(value: Any, field_name: str, min_len: int = 0, max_len: int = 200, allow_none: bool = False, strip: bool = True) -> str | None`.
         - `validate_int_range(value: Any, field_name: str, min_val: int, max_val: int, allow_none: bool = False) -> int | None` (using `is_strict_int`).
         - `validate_bool(value: Any, field_name: str) -> bool`.
         - `validate_enum(value: Any, field_name: str, allowed: tuple[str, ...]) -> str`.
         - `validate_optional_fk(conn: sqlite3.Connection, table: str, row_id: Any, field_name: str) -> int | None`: allows `None`, validates strict positive int, verifies `SELECT 1 FROM <table> WHERE id = ?` exists (raising `BadRequestError("validation_error", ...)` if missing).
    3. Create `backend/streaks.py`:
       - Implement `week_bounds(ref_date: date) -> tuple[date, date]` returning `(monday, sunday)` for `ref_date`'s ISO week (`ref_date - timedelta(days=ref_date.weekday())`).
       - Implement `compute_habit_stats(habit_row: sqlite3.Row, logs: list[sqlite3.Row], ref_date_str: str) -> dict[str, Any]`:
         - Map `logs` by `log_date -> status` (`completed` | `freeze` | `skipped`).
         - `today_status = log_map.get(ref_date_str)`.
         - Current week (`week_start`..`week_end`):
           - `week_completed`: count of `'completed'` in current week.
           - `week_freezes`: count of `'freeze'` in current week.
           - `week_effective`: `week_completed + week_freezes`.
           - `week_target_met`: `week_effective >= weekly_target`.
           - `week_days`: 7 items for Mon..Sun (`[{"date": iso, "day_label": "Mon".."Sun", "status": status_or_none}]`).
         - Group all `completed`/`freeze` dates into ISO-week Monday buckets (`week_monday -> effective_count`).
         - Compute `current_streak_weeks`:
           - Count consecutive full past weeks (`prev_monday = week_start - 7 days`, stepping back 7 days while `bucket[w] >= weekly_target`).
           - If current week already satisfies `week_effective >= weekly_target`, add `1` (`current_streak_weeks = prior_weeks + 1`); otherwise keep `prior_weeks` so an in-progress week never breaks a prior streak!
         - Compute `best_streak_weeks`: longest run of consecutive Mondays across all logged weeks where `effective >= weekly_target` (capped `>= current_streak_weeks`).
         - Compute `current_day_streak`: consecutive days ending at `ref_date` (or `ref_date - 1 day` if `ref_date` has no log yet, i.e., forgiving same-day grace) where status is `'completed'` or `'freeze'`.

    AVOID: Mutating `backend/migrations/001_initial_schema.sql` because existing `./data/organizer.db` already recorded migration v1 in `schema_migrations`; AVOID using `datetime.utcnow().date()` because late-night local checkoffs would drift into tomorrow in UTC+ timezones; AVOID accepting `bool` as `int` (`isinstance(True, int)` is `True` in Python).
    USE: Additive `002_phase2_enhancements.sql`, strict `is_strict_int()`, and local calendar `YYYY-MM-DD` date handling.
  </action>
  <verify>
    python3 -c "import tempfile, pathlib; from backend.db import init_db, get_connection; from backend.streaks import compute_habit_stats; d = tempfile.TemporaryDirectory(); p = pathlib.Path(d.name)/'t.db'; v = init_db(p); c = get_connection(p); cols = {r['name'] for r in c.execute('PRAGMA table_info(settings)').fetchall()}; fcols = {r['name'] for r in c.execute('PRAGMA table_info(focus_sessions)').fetchall()}; assert v == 2 and 'office_notifications_enabled' in cols and {'notes','break_minutes'}.issubset(fcols); c.close(); d.cleanup(); print('Schema v2 & streaks OK')"
  </verify>
  <done>
    Migration 002 upgrades schema cleanly to v2 with new columns & indexes, validation helpers enforce strict types/dates/FKs, and streaks.py computes Mon-Sun weekly targets and forgiving streaks accurately.
  </done>
</task>

<task type="auto">
  <name>Implement Phase 2 Cockpit REST routes and wire into backend/server.py</name>
  <files>
    backend/routes_cockpit.py
    backend/server.py
  </files>
  <action>
    Implement all Phase 2 REST endpoints in `backend/routes_cockpit.py` and delegate them cleanly from `backend/server.py` (while updating `settings` serialization/validation in `server.py` to support `office_notifications_enabled`).

    Steps:
    1. Create `backend/routes_cockpit.py` exposing `dispatch_cockpit_route(handler, conn, method, path, query) -> bool` (returns `True` if handled, `False` otherwise) and shared `compute_office_summary(conn, target_date: str) -> dict[str, Any]` (also reusable by `suggestions.py`):
       - **Goals read (`GET /api/goals`)**: optional `?status=active`, returns `{"goals": [...]}` ordered by `created_at DESC`.
       - **Tasks (`GET /api/tasks`, `POST /api/tasks`, `PATCH /api/tasks/<id>`, `POST /api/tasks/<id>/toggle`, `DELETE /api/tasks/<id>`)**:
         - `GET /api/tasks`: joins `pillars` (`pillar_name`, `pillar_color`), `goals` (`goal_title`), and aggregated `COALESCE(SUM(focus_sessions.actual_minutes), 0) AS focus_minutes_logged`. Supports filters `status` (`all|open|completed`), `pillar_id`, `priority`, `due_date`, `sprint_only` (`1|true`), `q` (case-insensitive substring in title/notes), and `sort` (`smart|priority|due_date|created_at`).
         - `POST /api/tasks`: validates `title` (1..200), `notes` (0..2000), `pillar_id`, `goal_id`, `priority` (`low|medium|high|urgent`), `due_date`, `scheduled_date`, `estimated_minutes` (1..1440), `timebox_minutes` (1..1440), plus optional boolean `is_sprint_50` (when true, defaults `estimated_minutes=60`, `timebox_minutes=50`). Returns `201 {"task": ...}`.
         - `PATCH /api/tasks/<id>`: partial updates; when `is_completed` changes `0->1`, sets `completed_date` (provided `completed_date` or `today_local_date()`) and `completed_at = utc_now_iso()`; when `1->0`, clears `completed_date=None`, `completed_at=None`, `beat_timebox=0`. Returns `200 {"task": ...}` (`404` if missing).
         - `POST /api/tasks/<id>/toggle`: optional `{"date": "YYYY-MM-DD"}`, flips completion state and returns `200 {"task": ...}`.
         - `DELETE /api/tasks/<id>`: deletes task and returns `200 {"deleted": True, "id": task_id}`.
       - **Habits & Self-Grooming (`GET /api/habits`, `POST /api/habits`, `PATCH /api/habits/<id>`, `DELETE /api/habits/<id>`, `POST /api/habits/<id>/log`)**:
         - `GET /api/habits`: validates optional `date` (default `today_local_date()`), `include_inactive`, `time_of_day`. Fetches active/matching habits, batch-queries `habit_logs` for those habits, joins `pillars`, computes `compute_habit_stats(..., ref_date)` for each habit, and builds `summary` (`total`, `completed_today`, `frozen_today`, `completion_pct`, `by_time_of_day`). Returns `200 {"date": target_date, "habits": [...], "summary": ...}`.
         - `POST /api/habits`: validates `title` (1..120), `description` (0..500), `pillar_id`, `time_of_day` (`morning|afternoon|evening|anytime`, default `morning`), `weekly_target` (1..7, default 5), `streak_freezes` (0..10, default 1), `is_grooming` (bool, default True), `sort_order`. Returns `201 {"habit": <HabitWithStats>}`.
         - `PATCH /api/habits/<id>` & `DELETE /api/habits/<id>`: validates existence (`404`), updates/deletes cleanly.
         - `POST /api/habits/<id>/log`: body `{"date"?: "YYYY-MM-DD", "status"?: "completed"|"freeze"|"skipped"|null, "note"?: str, "toggle"?: bool}` (defaults: `date=today`, `status="completed"`, `toggle=True`). Inside transaction: handles toggling off existing same status (refunding `+1` `streak_freezes` if deleting `'freeze'`), consuming `-1` `streak_freezes` when setting `'freeze'` (returning `400 validation_error` if `streak_freezes < 1`), or upserting `'completed'`/`'skipped'`. Returns `200 {"habit": <updated HabitWithStats for date>}`.
       - **Focus Sessions & Office 50-10 (`GET /api/focus-sessions`, `POST /api/focus-sessions`, `PATCH /api/focus-sessions/<id>`, `DELETE /api/focus-sessions/<id>`, `GET /api/focus/office-summary`)**:
         - `compute_office_summary(conn, target_date)`: reads `office_target_hours`, `office_work_minutes`, `office_break_minutes` from `settings`; sums `actual_seconds` and counts `completed` cycles for `session_date = target_date AND is_office_cycle = 1 AND status IN ('completed', 'interrupted')`; computes `completed_cycles`, `target_cycles`, `target_work_minutes`, `logged_work_seconds`, `logged_work_minutes`, `equivalent_office_hours`, `remaining_cycles`, `remaining_work_minutes`, `progress_pct`, `is_target_met`, `reminder_level` (`"complete" | "behind" | "active"`), `reminder_message`.
         - `POST /api/focus-sessions`: validates `mode` (`pomodoro|office_50_10|sprint_50|custom|stopwatch`), `task_id`, `goal_id`, `planned_minutes` (`0..480`), `actual_seconds` (`0..86400`), `actual_minutes` (derived if omitted as `round(actual_seconds / 60)`), `status` (`completed|interrupted|active`), `session_date` (default `today_local_date()`), `notes` (0..1000), `break_minutes` (`0..120`), `mark_task_completed` (bool). Auto-sets `is_office_cycle = True` when `mode == 'office_50_10'`, auto-assigns `office_cycle_number` (`prior_cycles_today + 1`), and for `mode == 'sprint_50'` & `status == 'completed'` auto-computes `beat_timebox = (0 < actual_seconds <= planned_minutes * 60)` unless explicitly passed. When `mark_task_completed=True` and `task_id` is set and `status == 'completed'`, marks linked task completed (`completed_date = session_date`, `beat_timebox = session_beat_timebox if mode=='sprint_50'`). Returns `201 {"session": ..., "office_summary": ..., "updated_task": ...}`.
         - `PATCH /api/focus-sessions/<id>`: updates status/seconds/notes/beat_timebox/ended_at (and optional `mark_task_completed`). Returns `200 {"session": ..., "office_summary": ..., "updated_task": ...}`.
         - `DELETE /api/focus-sessions/<id>`: deletes session and returns `200 {"deleted": True, "id": session_id}`.
       - **Daily Check-ins (`GET /api/checkins`, `PUT /api/checkins/<YYYY-MM-DD>`, `POST /api/checkins`)**:
         - `GET /api/checkins`: validates optional `date` (default today); returns `{"date": target_date, "checkin": <row|null>, "recent": [<last 7 checkins ordered DESC>]}`.
         - `PUT /api/checkins/<date>` & `POST /api/checkins`: validates date, accepts partial or full `{mood_score?: 1..5, energy_score?: 1..5, reflection?: str}` (at least one field required; on insert defaults missing mood/energy to `3`), upserts on `checkin_date`, returns `200 {"checkin": ...}`.
       - **Unified Today Cockpit (`GET /api/cockpit?date=YYYY-MM-DD`)**:
         - Single SQLite read returning `{date, tasks, habits, habits_summary, checkin, office_summary, recent_sessions, score}` where `score` computes `tasks_completed_today`, `tasks_open`, `habits_completed_today`, `habits_total`, `sprints_beaten_today`, `focus_minutes_today`, `completed_items`, `total_items`, `score_pct`.
    2. Update `backend/server.py`:
       - Import `BadRequestError` from `backend.validation` (alias `_BadRequestError = BadRequestError` so existing callers/tests stay seamless) and `dispatch_cockpit_route` from `backend.routes_cockpit`.
       - Add `"office_notifications_enabled"` to `_SETTINGS_EDITABLE_FIELDS`, `_serialize_settings` (`bool(row["office_notifications_enabled"])`), and `_validate_settings_patch` (strict `bool`).
       - In `_dispatch`, after `/api/suggestions`, invoke `if dispatch_cockpit_route(self, conn, method, path, query): return`.
       - Notice `_dispatch` catches `BadRequestError` cleanly and returns structured JSON `400`/`404`/`409`.

    AVOID: Duplicating validation/serialization logic inside `server.py` (keep `server.py` slim by putting cockpit routes in `routes_cockpit.py`); AVOID returning `500` on SQLite `IntegrityError` for nonexistent foreign keys (validate FKs upfront via `validate_optional_fk` to return `400 validation_error`); AVOID leaking open `sqlite3.Connection` objects.
    USE: Single `with closing(get_connection(...))` per request, explicit `with conn:` transactions for multi-table updates (streak freeze + habit_log, sprint completion + task update), and helper methods on `handler` (`_read_json_body`, `_send_json`, `_send_error_json`).
  </action>
  <verify>
    python3 -c "import json, tempfile, threading, urllib.request, pathlib; from backend.server import create_app_server; d = tempfile.TemporaryDirectory(); srv = create_app_server('127.0.0.1', 0, pathlib.Path(d.name)/'s.db', quiet=True); t = threading.Thread(target=srv.serve_forever, daemon=True); t.start(); port = srv.server_address[1]; base = f'http://127.0.0.1:{port}'; req = lambda m, p, b=None: json.loads(urllib.request.urlopen(urllib.request.Request(base+p, data=(json.dumps(b).encode() if b else None), headers={'Content-Type':'application/json'}, method=m)).read()); t_res = req('POST', '/api/tasks', {'title':'Sprint Task','is_sprint_50':True}); h_res = req('POST', '/api/habits', {'title':'Morning Skincare','time_of_day':'morning'}); c_res = req('GET', '/api/cockpit'); assert t_res['task']['timebox_minutes']==50 and h_res['habit']['time_of_day']=='morning' and len(c_res['tasks'])==1; srv.shutdown(); srv.server_close(); d.cleanup(); print('Cockpit API smoke OK')"
  </verify>
  <done>
    All Phase 2 REST endpoints (/api/tasks, /api/habits, /api/focus-sessions, /api/focus/office-summary, /api/checkins, /api/goals, /api/cockpit) and settings.office_notifications_enabled respond cleanly with SQLite persistence.
  </done>
</task>

<task type="auto">
  <name>Upgrade backend/suggestions.py with live date-aware SQLite contextual recommendations</name>
  <files>
    backend/suggestions.py
    backend/server.py
  </files>
  <action>
    Upgrade `backend/suggestions.py` from static counts to live date-aware local recommendations driven by tasks, overdue items, 50-min sprints, Morning/Afternoon/Evening self-grooming routines, Office 50-10 daily progress, and daily Mood/Energy check-ins.

    Steps:
    1. In `backend/suggestions.py`:
       - Update `get_suggestions(conn: sqlite3.Connection, section: str, target_date: str | None = None) -> list[dict[str, Any]]`:
         - Default `target_date` to `today_local_date()` (from `backend.validation`).
         - Update `_item(...)` to preserve ALL 8 required Phase 1 keys (`id`, `section`, `title`, `description`, `badge`, `priority`, `action_label`, `action_section`) and accept optional `action_intent: str = "navigate"` and `action_target_id: int | None = None` so Phase 1 contracts remain 100% intact while Phase 2 UI can launch timers or scroll directly.
         - Collect rich local state for `target_date`:
           - `overdue_tasks`: open tasks with `due_date < target_date`
           - `urgent_high_tasks`: open tasks with `priority IN ('urgent', 'high')`
           - `next_sprint_task`: first open task with `timebox_minutes == 50` (id, title)
           - `habits_remaining_by_tod`: counts of active habits without a `'completed'` or `'freeze'` log on `target_date`, grouped by `morning`, `afternoon`, `evening`
           - `closest_habit_to_target`: active habit with remaining `1..2` days to meet its `weekly_target` in current week
           - `today_checkin`: whether `daily_checkins` has a row for `target_date`
           - `office_summary`: call `compute_office_summary(conn, target_date)` (or shared query) for real `completed_cycles`, `target_cycles`, `remaining_cycles`, `remaining_work_minutes`, `is_target_met`.
       - Implement contextual rules per section (always returning at least 2 helpful items per section with valid `action_section` in `VALID_SECTIONS`):
         - **`today`**:
           1. If `not office_summary["is_target_met"]`: suggest starting/continuing Office 50-10 (`"{completed}/{target} Office cycles logged today — {remaining_cycles} cycle(s) ({remaining_work_minutes}m) left"`, priority `"high"` if remaining > 0, `action_label="Start Office 50-10"`, `action_section="today"`, `action_intent="start_office"`). If target met: celebrate completion (`"5/5 Office 50-10 target hit today!"`, priority `"low"`).
           2. If `overdue_tasks > 0`: high-priority nudge (`"{overdue_tasks} overdue task(s) need triage"`, `action_section="today"`, `action_intent="navigate"`). Else if `next_sprint_task`: (`'Launch 50m sprint: "{title}"'`, badge `"50-Min Sprint"`, priority `"high"`, `action_label="Start 50m Sprint"`, `action_section="today"`, `action_intent="start_sprint"`, `action_target_id=next_sprint_task["id"]`).
           3. If total unchecked active habits today > 0: highlight Morning/Afternoon/Evening self-grooming remaining (`"{total_rem} grooming/habit checkoff(s) remaining today"`, badge `"Self-Grooming"`, `action_label="Open Routines"`, `action_section="habits"`).
           4. If `today_checkin is None`: suggest 1-tap Mood & Energy check-in (`"Log today's Mood & Energy check-in"`, badge `"Check-In"`, priority `"medium"`, `action_label="Check In Now"`, `action_section="today"`, `action_intent="focus_checkin"`).
         - **`habits`**:
           - If `active_habits == 0`: invite creating Morning & Evening self-grooming routines.
           - Else show real unchecked time-of-day counts (e.g., `"Morning: X left · Evening: Y left today"`), plus forgiving weekly target encouragement (e.g., highlighting `closest_habit_to_target` or available `streak_freezes`), and pillar balance link.
         - **`goals` / `bookshelf` / `wants` / `progress` / `settings`**: retain dynamic SQLite-backed messages enriched with today's live focus/check-in state (`office_summary["logged_work_minutes"]`, `open_tasks`, `active_habits`, `settings`).
    2. In `backend/server.py`:
       - In `_handle_get_suggestions`, parse optional `?date=YYYY-MM-DD` (validate via `validate_iso_date(..., allow_none=True)`) and pass `target_date` to `get_suggestions(conn, section, target_date)`.

    AVOID: Breaking the Phase 1 `SuggestionItem` contract (every item MUST still include `id`, `section`, `title`, `description`, `badge`, `priority`, `action_label`, `action_section` where `action_section` is in `VALID_SECTIONS`); AVOID importing `routes_cockpit` in a circular way (keep shared `compute_office_summary` in a cycle-free location or import lazily/put helper in `backend/office.py` or `routes_cockpit.py` without importing `suggestions.py`).
    USE: Validated `target_date` local string and clean, deterministic SQLite queries.
  </action>
  <verify>
    python3 -c "import json, tempfile, threading, urllib.request, pathlib; from backend.server import create_app_server; d = tempfile.TemporaryDirectory(); srv = create_app_server('127.0.0.1', 0, pathlib.Path(d.name)/'s.db', quiet=True); t = threading.Thread(target=srv.serve_forever, daemon=True); t.start(); port = srv.server_address[1]; base = f'http://127.0.0.1:{port}'; req = lambda m, p, b=None: json.loads(urllib.request.urlopen(urllib.request.Request(base+p, data=(json.dumps(b).encode() if b else None), headers={'Content-Type':'application/json'}, method=m)).read()); req('POST','/api/tasks',{'title':'Deep Spec','is_sprint_50':True}); s = req('GET','/api/suggestions?section=today'); assert any(i.get('action_intent')=='start_sprint' for i in s['suggestions']); srv.shutdown(); srv.server_close(); d.cleanup(); print('Live suggestions OK')"
  </verify>
  <done>
    /api/suggestions returns live date-aware SQLite recommendations across all 7 sections including Office 50-10 target progress, 50m sprint launch nudges, remaining self-grooming routines, and missing daily check-in prompts.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `backend/migrations/002_phase2_enhancements.sql` upgrades schema cleanly to version 2 while keeping `001_initial_schema.sql` untouched.
- [ ] All Phase 2 REST endpoints (`/api/tasks`, `/api/habits`, `/api/focus-sessions`, `/api/focus/office-summary`, `/api/checkins`, `/api/goals`, `/api/cockpit`, `/api/suggestions`) validate inputs strictly and persist to SQLite.
- [ ] `backend/streaks.py` accurately calculates Mon–Sun weekly targets, streak freezes, and forgiving consecutive weekly streaks.
- [ ] `backend/suggestions.py` produces live contextual recommendations from SQLite state without external network calls.

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero external Python pip dependencies introduced
