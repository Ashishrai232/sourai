---
phase: 2
plan: 3
wave: 2
depends_on:
  - "1"
files_modified:
  - backend/tests/test_api_and_db.py
  - backend/tests/test_phase2_cockpit.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "Updated Phase 1 regression tests verify schema version 2, migration 002_phase2_enhancements.sql application on both fresh and pre-existing v1 SQLite databases, and settings.office_notifications_enabled persistence."
    - "Integration tests in test_phase2_cockpit.py verify Tasks CRUD, filtering/sorting, 1-tap complete/reopen, FK validation, and 50m sprint beat-the-clock / overtime atomic completion against real on-disk SQLite and live ThreadingHTTPServer."
    - "Integration tests verify Habits CRUD, Morning/Afternoon/Evening grouping, 1-tap log toggling, Streak Freeze decrement/refund, and forgiving Mon-Sun weekly streak math across multi-week logs."
    - "Integration tests verify Focus Sessions, Office 50-10 cycle counting (5 cycles / 250 active work min default), Daily Mood & Energy check-in partial/full upserts, /api/cockpit scoring, live date-aware /api/suggestions, and persistence across server restarts."
  artifacts:
    - "backend/tests/test_api_and_db.py verifies schema v2, v1->v2 upgrade durability, and updated settings/suggestions contracts."
    - "backend/tests/test_phase2_cockpit.py tests all Phase 2 endpoints, forgiving streaks, Office 50-10 math, 50m sprints, and restart durability."
  key_links:
    - "backend/tests/test_phase2_cockpit.py imports create_app_server from backend.server and exercises live urllib HTTP calls against real SQLite files."
    - "All tests run via python3 -m unittest discover -s backend/tests -v with zero mocks."
---

# Plan 2.3: Backend Integration Tests for Schema v2, Cockpit CRUD, Forgiving Streaks & Office 50-10

## Objective
Update the Phase 1 test baseline for schema v2 (`002_phase2_enhancements.sql`) and build a thorough, zero-mock Python `unittest` integration suite covering every Phase 2 backend capability (`REQ-03`, `REQ-04`, `REQ-05`, `REQ-06`, `REQ-16`, `REQ-17`, `REQ-18`) against real on-disk SQLite and ephemeral `ThreadingHTTPServer` instances.

## Context
Load these files for context:
- .gsd/REQUIREMENTS.md
- backend/migrations/001_initial_schema.sql
- backend/migrations/002_phase2_enhancements.sql
- backend/streaks.py
- backend/routes_cockpit.py
- backend/suggestions.py
- backend/tests/test_api_and_db.py

## Tasks

<task type="auto">
  <name>Update test_api_and_db.py for schema v2, v1-to-v2 upgrade path, and office_notifications_enabled</name>
  <files>
    backend/tests/test_api_and_db.py
  </files>
  <action>
    Update `backend/tests/test_api_and_db.py` so existing Phase 1 tests align cleanly with schema v2 (`002_phase2_enhancements.sql`) and verify upgrading an existing v1 SQLite database without losing data.

    Steps:
    1. Update `TestSchemaAndMigrations` in `backend/tests/test_api_and_db.py`:
       - Assert `init_db(self.db_path)` returns `2` (or latest migration version `2`) and `schema_migrations` contains `(1, '001_initial_schema.sql')` and `(2, '002_phase2_enhancements.sql')`.
       - Verify `settings` includes `office_notifications_enabled` and `focus_sessions` includes `notes` and `break_minutes`.
       - Add `test_v1_database_upgrades_cleanly_to_v2`: execute `001_initial_schema.sql` directly into a temp DB, seed a custom settings row (`theme='light'`) and custom pillar, record migration `1` in `schema_migrations`, then call `init_db(db_path)` and assert schema upgrades to `2`, custom settings/pillar remain intact, and `office_notifications_enabled` defaults to `0`.
    2. Update `TestRestApiAndPersistence`:
       - Update `/api/health` assertion `data["schema_version"] == 2`.
       - Verify `GET /api/settings` includes `office_notifications_enabled: False` by default; test `PATCH /api/settings` rejects non-bool `"office_notifications_enabled": 1` with `400` and persists `office_notifications_enabled: True` across server restart.

    AVOID: Weakening or removing existing Phase 1 validation, last-pillar guard, or restart durability assertions; AVOID touching files outside `backend/tests/`.
    USE: Real temporary SQLite files via `tempfile.TemporaryDirectory`.
  </action>
  <verify>
    python3 -m unittest backend.tests.test_api_and_db -v
  </verify>
  <done>
    All tests in test_api_and_db.py pass with schema v2 assertions and v1->v2 upgrade verification.
  </done>
</task>

<task type="auto">
  <name>Write backend/tests/test_phase2_cockpit.py covering Tasks, Habits/Streaks, Focus/Office 50-10, 50m Sprints, Check-ins & Live Suggestions</name>
  <files>
    backend/tests/test_phase2_cockpit.py
  </files>
  <action>
    Create `backend/tests/test_phase2_cockpit.py` testing all Phase 2 routes and edge cases against a live ephemeral `create_app_server("127.0.0.1", 0, db_path, quiet=True)`.

    Steps:
    1. **Tasks & 50-Min Sprints (`REQ-03`, `REQ-18`)**:
       - Create regular and `is_sprint_50=True` (`estimated_minutes=60`, `timebox_minutes=50`) tasks linked to a pillar (and test invalid `pillar_id` / `goal_id` -> `400`, blank title -> `400`, invalid `due_date="2026-02-30"` -> `400`).
       - Test `GET /api/tasks` filtering (`status=open`, `status=completed`, `sprint_only=1`, `q=...`, `pillar_id=...`) and sorting (`priority`, `due_date`).
       - Test 1-tap `POST /api/tasks/<id>/toggle` sets `is_completed=True` & `completed_date`, then toggling again reopens and clears `completed_date` & `beat_timebox`.
       - Test `DELETE /api/tasks/<id>` removes task while preserving past `focus_sessions` (`task_id` becomes `NULL` via `ON DELETE SET NULL`).
    2. **Self-Grooming Habits & Forgiving Weekly Streaks (`REQ-04`)**:
       - Create Morning/Afternoon/Evening habits with `weekly_target=5`, `streak_freezes=1`.
       - Log multi-week history via `POST /api/habits/<id>/log` (e.g., 5 completions in week `-2`, 4 completions + 1 freeze in week `-1`, 2 completions so far in current week `date=Wednesday`) and verify:
         - Current in-progress week does NOT break the `2`-week streak (`current_streak_weeks == 2`).
         - Completing 3 more days in current week bumps `current_streak_weeks` to `3` and `week_target_met == True`.
       - Verify Streak Freeze consumption (`streak_freezes` decrements `1 -> 0`), attempting a second freeze returns `400 validation_error`, and toggling off the freeze refunds `0 -> 1`.
    3. **Focus Timer, Office 50-10 Mode & Beat-the-Clock Sprints (`REQ-05`, `REQ-17`, `REQ-18`)**:
       - Log `sprint_50` session on a sprint task with `actual_seconds=2700` (45m <= 50m) and `mark_task_completed=True`: verify `session.beat_timebox is True` and the linked task becomes `is_completed=True` + `beat_timebox=True`.
       - Log another `sprint_50` session with `actual_seconds=3300` (55m > 50m overtime) and `mark_task_completed=True`: verify `session.beat_timebox is False` and task `beat_timebox is False`.
       - Log 5 `office_50_10` cycles (`planned_minutes=50`, `actual_seconds=3000`) for `today` and verify `GET /api/focus/office-summary?date=...` transitions cleanly from `0/5` (`progress_pct=0`, `is_target_met=False`, `reminder_level` not `"complete"`) to `5/5` (`completed_cycles=5`, `logged_work_minutes=250`, `target_work_minutes=250`, `progress_pct=100`, `is_target_met=True`, `reminder_level=="complete"`).
    4. **Daily Mood & Energy Check-ins, Unified Cockpit & Live Suggestions (`REQ-06`, `REQ-16`)**:
       - Test `PUT /api/checkins/<YYYY-MM-DD>` partial 1-tap mood update (`{"mood_score": 4}`), followed by energy + reflection update (`{"energy_score": 5, "reflection": "Strong morning routine"}`), rejecting out-of-range `0` or `6` or bool with `400`.
       - Test `GET /api/cockpit?date=...` returns consistent `tasks`, `habits`, `habits_summary`, `checkin`, `office_summary`, `recent_sessions`, and `score`.
       - Test `GET /api/suggestions?section=today&date=...` reflects live SQLite changes (sprint nudge disappears after sprint task completed; check-in prompt disappears after check-in logged; Office reminder updates to complete after 5 cycles).
       - Restart server completely against the same SQLite file and assert all Phase 2 entities persist intact.

    AVOID: Mocking SQLite or calling handler internals directly; AVOID flaky reliance on hardcoded wall-clock dates (pass explicit `YYYY-MM-DD` test dates anchored around a fixed Monday/Wednesday like `2026-12-09` for multi-week streak assertions!).
    USE: Real `urllib.request` calls against `create_app_server("127.0.0.1", 0, db_path, quiet=True)` and explicit deterministic `YYYY-MM-DD` dates.
  </action>
  <verify>
    python3 -m unittest discover -s backend/tests -v
  </verify>
  <done>
    All tests across test_api_and_db.py and test_phase2_cockpit.py pass (exit 0) against real SQLite and live HTTP servers.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `backend/tests/test_api_and_db.py` passes with schema v2 and v1->v2 upgrade coverage.
- [ ] `backend/tests/test_phase2_cockpit.py` covers Tasks, Sprint 50m beat-the-clock/overtime, Habits + Streak Freezes + forgiving weekly streaks, Office 50-10 progress math, Daily Check-ins, `/api/cockpit`, live `/api/suggestions`, and restart persistence.
- [ ] `python3 -m unittest discover -s backend/tests -v` exits 0 with zero skipped or mocked DB tests.

## Success Criteria
- [ ] All 2 tasks verified passing
- [ ] Must-haves confirmed
- [ ] Full backend test suite green
