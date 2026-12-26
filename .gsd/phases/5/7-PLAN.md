---
phase: 5
plan: 7
wave: 3
depends_on:
  - "4"
files_modified:
  - backend/tests/test_phase5_backup_templates.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "backend/tests/test_phase5_backup_templates.py verifies GET /api/backup/export headers and all 12 core tables, dry-run validation preview (zero DB mutation), full wipe/mutate + round-trip restore across server restart, and exact analytics parity before export vs after restore."
    - "Malformed backups (invalid JSON, wrong app, future schema_version, invalid enum/CHECK, bad FK reference, duplicate unique keys, missing active pillar, oversized payload 413, and v1/v2 backward-compatible defaults) are rigorously tested and prove atomic rollback preserves prior DB contents completely."
    - "Starter template tests verify GET /api/templates zero-state metadata, single/multi/all pack application, strict idempotency (second run creates 0 rows), renamed/deleted pillar fallback, and additive live suggestions (settings-json-backup, today-starter-templates, habits-starter-templates)."
  artifacts:
    - "backend/tests/test_phase5_backup_templates.py exists and passes under python3 -m unittest discover -s backend/tests -v."
  key_links:
    - "Tests exercise live ephemeral SouraiHTTPServer endpoints via urllib matching backend/tests/test_phase4_analytics.py conventions."
---

# Plan 5.7: Phase 5 Backend Integration Tests (Backup, Rollback, Templates & Suggestions)

## Objective
Create a thorough `unittest` integration suite in `backend/tests/test_phase5_backup_templates.py` verifying every edge case of JSON export/import, atomic rollback safety, v1–v3 backward compatibility, idempotent starter templates, pillar fallback, and Phase 5 live suggestions.

## Context
Load these files for context:
- backend/backup.py
- backend/templates.py
- backend/routes_backup.py
- backend/suggestions.py
- backend/tests/test_phase4_analytics.py

## Tasks

<task type="auto">
  <name>Write comprehensive backup export, dry-run, round-trip restore, and rollback tests</name>
  <files>
    backend/tests/test_phase5_backup_templates.py
  </files>
  <action>
    Create `backend/tests/test_phase5_backup_templates.py` mirroring the `_HTTPTestClient` + `_start_test_server` + `tempfile.TemporaryDirectory` pattern from `backend/tests/test_phase4_analytics.py`.

    Steps:
    1. Seed rich realistic state across ALL 12 core tables (updated settings, custom pillar, active + completed goals, milestones, sprint & standard tasks, grooming habits, habit logs with freeze, focus sessions with Office 50-10 cycle, books, book logs, wants with reward_goal_id, daily check-in).
    2. **Export test**: `GET /api/backup/export` returns `200`, `Content-Disposition` contains `attachment; filename="sourai-backup-` and `.json`, `Cache-Control: no-store`, `Access-Control-Expose-Headers` includes `Content-Disposition`, `app == "SOURAI"`, `schema_version == 4`, all 12 core tables present in `data`, and `counts` matches every table length.
    3. **Dry-run preview test**: `POST /api/backup/import?dry_run=1` with exported snapshot returns `200`, `valid: True`, `dry_run: True`, matching `counts`; mutating a task beforehand and dry-running the old backup does NOT revert the DB mutation.
    4. **Full wipe/mutate + restore + restart parity test**:
       - Capture analytics payloads (`daily`, `weekly`, `monthly`, `yearly`) before mutation.
       - Mutate settings, delete a task/book/habit, add junk rows.
       - `POST /api/backup/import` with original snapshot -> `200`, `restored: True`, matching `total_rows`.
       - Stop server, restart new `SouraiHTTPServer` against same `db_path`.
       - Confirm exported snapshot matches original `counts` and exact row contents across all 12 tables, AND all 4 analytics horizons (ignoring transient `query_ms`) match pre-mutation snapshots exactly!
    5. **Strict validation & atomic rollback tests** (confirming HTTP `400` with `valid: False` and `errors` list, AND confirming existing DB snapshot stays 100% unchanged after every rejected import):
       - Wrong `app` (`"OTHER"`)
       - Unsupported future `schema_version` (`99`), bool `schema_version` (`True`), `schema_version: 0`
       - Missing required table or unknown extra table
       - Unknown column inside a row
       - Invalid `theme` enum, invalid hex color, invalid ISO date (`"2026-02-30"`), `bool` in integer field, `NaN`/`Infinity` cost/metric
       - Duplicate `id`, duplicate `(habit_id, log_date)`, duplicate `checkin_date`
       - Zero active pillars (`is_active: 0` on all pillars)
       - Invalid `settings` (`id != 1` or 2 settings rows)
       - Dangling FK (`tasks.pillar_id = 9999`, `book_logs.book_id = 9999`, `milestones.goal_id = 9999`)
       - Malformed non-JSON request body (`400 invalid_json`)
       - Oversized body (`413 payload_too_large`) tested safely by patching `backend.routes_backup.MAX_BACKUP_BODY_BYTES` to a small integer (e.g. `128`) with `unittest.mock.patch` so the test is instant and uses minimal memory.
       - Mid-transaction SQLite error rollback test (e.g., inject an invalid row or temporarily mock `PRAGMA foreign_key_check` / `sqlite3.IntegrityError` inside `import_backup` after deletes have run, proving prior rows are rolled back intact!).
    6. **Backward compatibility test**: construct a minimal v1-style backup (`schema_version: 1`, omitting `office_notifications_enabled`, `focus_sessions.notes/break_minutes`, `goals.progress_override/metric_*`, `books.cover_color`, and `book_logs`) and verify `POST /api/backup/import?dry_run=1` and actual restore succeed with `warnings` non-empty and sane defaults populated in SQLite.
  </action>
  <verify>
    python3 -m unittest backend.tests.test_phase5_backup_templates -v
  </verify>
  <done>
    All backup export, dry-run, round-trip restart, v1 compatibility, and validation/rollback tests pass cleanly.
  </done>
</task>

<task type="auto">
  <name>Add starter templates, pillar fallback, idempotency, and Phase 5 suggestion tests</name>
  <files>
    backend/tests/test_phase5_backup_templates.py
  </files>
  <action>
    Extend `backend/tests/test_phase5_backup_templates.py` with a `Phase5TemplatesAndSuggestionsTests` test class:

    Steps:
    1. **Zero-state template listing**: fresh DB has 0 habits/tasks/goals/books/wants (confirming templates are NOT auto-seeded). `GET /api/templates?date=2026-12-26` returns 3 packs (`grooming_daily`, `office_sprint_starter`, `mind_reading_starter`), all `items_existing == 0` and `is_applied is False`, `applied_packs == 0`.
    2. **Zero-state suggestions**: on fresh DB, `GET /api/suggestions` emits:
       - `today`: contains `"today-starter-templates"` with `action_intent == "open_templates"`
       - `habits`: contains `"habits-starter-templates"` with `action_intent == "open_templates"`
       - `settings`: contains `"settings-json-backup"` (`open_backup`) and `"settings-starter-templates"` (`open_templates`).
    3. **Single-pack apply & idempotency**:
       - `POST /api/templates/apply` with `{"pack_id": "grooming_daily", "date": "2026-12-26"}` returns `200`, `created["habits"] == 6`, `skipped_total == 0`, and `grooming_daily` now reports `is_applied is True`.
       - Calling it a second time returns `created_total == 0`, `skipped["habits"] == 6`.
       - Verify `today-starter-templates` and `habits-starter-templates` disappear from suggestions once habits exist, while `settings-json-backup` remains present.
    4. **Apply all + cross-entity linkage**:
       - `POST /api/templates/apply` with `{"apply_all": True, "date": "2026-12-26"}` creates the remaining packs (`office_sprint_starter` and `mind_reading_starter`) while skipping all 6 already-installed grooming habits!
       - Verify sprint task links to the office goal (`goal_id is not None`), reading want links to the reading goal (`reward_goal_id is not None`), and books `Atomic Habits` / `Deep Work` exist with `status == "to_read"`.
       - Applying `apply_all` again yields `created_total == 0`.
    5. **Validation & pillar fallback**:
       - Reject missing `pack_id`/`pack_ids`/`apply_all`, unknown `pack_id`, empty `pack_ids`, and invalid date with HTTP `400`.
       - Delete/replace default pillars so only 1 custom pillar (`"Custom Focus"`) remains, then apply `grooming_daily` + `mind_reading_starter`: verify all created rows cleanly attach to the surviving custom pillar with zero errors!
  </action>
  <verify>
    python3 -m unittest discover -s backend/tests -v
  </verify>
  <done>
    Every unit and integration test across Phases 1–5 (`test_api_and_db`, `test_phase2_cockpit`, `test_phase3_growth`, `test_phase4_analytics`, and `test_phase5_backup_templates`) passes with 0 failures and 0 errors.
  </done>
</task>

## Must-Haves
- [ ] All 12 tables round-trip identically across wipe/mutate, restore, and server restart.
- [ ] Every invalid backup case (including simulated mid-transaction failure) returns HTTP 400/413 and leaves prior DB rows untouched.
- [ ] Starter template idempotency, goal/reward linking, pillar fallback, and zero-state suggestion lifecycle are empirically verified.

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] Full backend test suite green with zero regressions
