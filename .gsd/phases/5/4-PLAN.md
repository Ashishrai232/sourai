---
phase: 5
plan: 4
wave: 2
depends_on:
  - "1"
  - "2"
files_modified:
  - backend/routes_backup.py
  - backend/server.py
  - backend/suggestions.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "GET /api/backup/export returns the complete 12-table JSON snapshot with Content-Disposition attachment filename and Cache-Control: no-store."
    - "POST /api/backup/import supports a 25 MB payload cap and optional ?dry_run=1 preview; invalid payloads return HTTP 400 with structured {error, message, valid: false, errors: [...]} without mutating SQLite."
    - "GET /api/templates and POST /api/templates/apply expose optional starter packs cleanly via backend/templates.py."
    - "backend/server.py exposes Content-Disposition in CORS headers and dispatches backup/template routes cleanly without impacting Phase 1-4 endpoints."
    - "backend/suggestions.py adds settings-json-backup and zero-state today-starter-templates / habits-starter-templates / settings-starter-templates suggestions using open_backup / open_templates intents while preserving all existing suggestion IDs."
  artifacts:
    - "backend/routes_backup.py exports dispatch_backup_route and MAX_BACKUP_BODY_BYTES."
    - "backend/server.py wires dispatch_backup_route, optional content_disposition on _send_bytes/_send_json, and optional max_bytes on _read_json_body."
    - "backend/suggestions.py emits backup and zero-state starter template suggestions additively."
  key_links:
    - "backend/routes_backup.py delegates to export_backup/import_backup in backend/backup.py and list_templates/apply_templates in backend/templates.py."
    - "backend/server.py _dispatch invokes dispatch_backup_route(self, conn, method, path, query)."
---

# Plan 5.4: Backup & Templates REST API Router, `server.py` Wiring & Suggestions (`REQ-14`, `REQ-15`, `REQ-16`)

## Objective
Expose the backup export/import engine and starter template engine over local REST endpoints via `backend/routes_backup.py`, wire CORS/download-header and larger body-size support into `backend/server.py`, and surface backup/starter-template nudges in `backend/suggestions.py` without breaking any existing Phase 1–4 API contracts or suggestion IDs.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- backend/backup.py
- backend/templates.py
- backend/routes_analytics.py
- backend/server.py
- backend/suggestions.py
- backend/validation.py

## Tasks

<task type="auto">
  <name>Create backend/routes_backup.py for /api/backup/* and /api/templates*</name>
  <files>
    backend/routes_backup.py
  </files>
  <action>
    Create `backend/routes_backup.py` following the exact modular dispatcher style of `backend/routes_analytics.py`.

    Steps:
    1. Define `MAX_BACKUP_BODY_BYTES = 26_214_400` (25 MB) so multi-year backups import safely while regular endpoints stay capped at 1 MB.
    2. Implement handlers:
       - `_handle_export_backup(handler, conn)`: calls `export_backup(conn)`, builds filename `f"sourai-backup-{today_local_date()}.json"`, and sends HTTP `200` with `handler._send_json(200, snapshot, content_disposition=f'attachment; filename="{filename}"')`.
       - `_handle_import_backup(handler, conn, query)`:
         - Parses optional `dry_run` query param via `parse_bool_query(raw, "dry_run") or False`.
         - Reads request JSON via `handler._read_json_body(max_bytes=MAX_BACKUP_BODY_BYTES)`.
         - Calls `import_backup(conn, payload, dry_run=dry_run)`.
         - Catches `BackupValidationError as exc` and sends `handler._send_json(400, {"error": exc.error, "message": exc.message, "valid": False, "dry_run": dry_run, "errors": exc.errors})`.
         - On success, sends HTTP `200` with result JSON.
       - `_handle_get_templates(handler, conn, query)`:
         - Reads optional `date` query param validated via `validate_iso_date` (default `today_local_date()`).
         - Sends `handler._send_json(200, list_templates(conn, target_date))`.
       - `_handle_apply_templates(handler, conn)`:
         - Reads JSON body via `handler._read_json_body(allow_empty=False)`.
         - Validates allowed keys `{"pack_id", "pack_ids", "apply_all", "date"}` via `validate_allowed_keys`.
         - Resolves selected IDs cleanly:
           - If `apply_all` is `True`: use `list(STARTER_PACK_IDS)`.
           - Else if `pack_ids` is provided: validate it is a `list` of strings.
           - Else if `pack_id` is provided: validate it is a `str` and wrap as `[pack_id]`.
           - Else raise `BadRequestError("validation_error", "Provide pack_id, pack_ids, or apply_all=true.")`.
         - Validates optional `date` via `validate_iso_date` (default `today_local_date()`).
         - Calls `apply_templates(conn, selected_ids, target_date)` and sends HTTP `200` with the result.
    3. Export `dispatch_backup_route(handler, conn, method, path, query) -> bool` routing:
       - `GET /api/backup/export`
       - `POST /api/backup/import`
       - `GET /api/templates`
       - `POST /api/templates/apply`

    AVOID: Returning HTTP `500` on malformed backup fields or unknown template pack IDs — always return structured HTTP `400` validation errors (and `413` for oversized payloads via `_read_json_body`).
  </action>
  <verify>
    python3 -c "import backend.routes_backup as rb; assert callable(rb.dispatch_backup_route) and rb.MAX_BACKUP_BODY_BYTES == 26_214_400; print('ROUTES_BACKUP_IMPORT_OK')"
  </verify>
  <done>
    `backend/routes_backup.py` imports cleanly and exposes `dispatch_backup_route` and `MAX_BACKUP_BODY_BYTES`.
  </done>
</task>

<task type="auto">
  <name>Update backend/server.py for Content-Disposition, max_bytes body cap, and route wiring</name>
  <files>
    backend/server.py
  </files>
  <action>
    Make minimal, surgical edits to `backend/server.py`:

    Steps:
    1. Import `dispatch_backup_route` from `backend.routes_backup`.
    2. In `_send_cors_headers`, add `self.send_header("Access-Control-Expose-Headers", "Content-Disposition")` so browsers can read backup export filenames.
    3. Add optional `content_disposition: str | None = None` parameter to `_send_bytes` and `_send_json`; if provided, send `self.send_header("Content-Disposition", content_disposition)`.
    4. Add optional `max_bytes: int = _MAX_BODY_BYTES` parameter to `_read_json_body(self, allow_empty: bool = False, max_bytes: int = _MAX_BODY_BYTES)`. If `length > max_bytes`, raise `_BadRequestError("payload_too_large", f"Request body exceeds maximum size of {max_bytes} bytes.", status=413)`; keep `length <= 0` returning `400 invalid_json`.
    5. In `_dispatch`, call `if dispatch_backup_route(self, conn, method, path, query): return` right after `dispatch_analytics_route`.

    AVOID: Raising `_MAX_BODY_BYTES` globally for all endpoints — keep default `1_048_576` (1 MB) everywhere except `POST /api/backup/import`.
  </action>
  <verify>
    python3 -m unittest backend.tests.test_api_and_db -v
  </verify>
  <done>
    `backend/server.py` wires `dispatch_backup_route` cleanly and all existing tests in `test_api_and_db.py` pass without regression.
  </done>
</task>

<task type="auto">
  <name>Add backup reminder & zero-state starter template suggestions to backend/suggestions.py</name>
  <files>
    backend/suggestions.py
  </files>
  <action>
    Make strictly additive updates to `backend/suggestions.py` (`REQ-16` completion) while keeping ALL existing suggestion IDs and `progress` suggestions untouched:

    Steps:
    1. In `_today_suggestions(ctx)`: when `ctx["active_habits"] == 0 and ctx["open_tasks"] == 0`, append:
       `_item("today-starter-templates", "today", "Skip the blank slate with optional starter routines", "Install curated Morning/Evening self-grooming, Office 50-10 sprint, or reading starter packs in one click—never auto-added.", "Starter Pack", "medium", "Browse Templates", "settings", action_intent="open_templates")`.
    2. In `_habits_suggestions(ctx)`: inside the `if active_habits == 0:` branch, append a 3rd item:
       `_item("habits-starter-templates", "habits", "Load the Morning & Evening Self-Grooming Starter Pack", "Jump-start 6 skincare, hygiene, hydration, and reset routines without duplicates—you can customize or delete any item.", "Starter Pack", "high", "Browse Templates", "settings", action_intent="open_templates")`.
    3. In `get_suggestions` for `section == "settings"`: keep `settings-pillars-count` and `settings-office-cadence` as the first two items, append:
       - `_item("settings-json-backup", "settings", "Back up your local SQLite history as JSON", "Download a portable 1-click JSON snapshot of all 12 tables and restore anytime with strict schema validation.", "Backup", "medium", "Export Backup", "settings", action_intent="open_backup")`
       - When `ctx["active_habits"] == 0 and ctx["open_tasks"] == 0`: append `_item("settings-starter-templates", "settings", "Optional starter packs are ready to install", "Populate Morning/Evening self-grooming, Office 50-10 sprint tasks, or reading goals idempotently in one click.", "Starter Pack", "low", "Browse Templates", "settings", action_intent="open_templates")`.

    AVOID: Modifying `_progress_suggestions` or removing/renaming any existing suggestion ID so Phase 2–4 tests keep passing.
  </action>
  <verify>
    python3 -c "import tempfile; from pathlib import Path; from backend.db import init_db, get_connection; from backend.suggestions import get_suggestions; d = tempfile.TemporaryDirectory(); p = Path(d.name)/'t.db'; init_db(p); c = get_connection(p); t={x['id'] for x in get_suggestions(c,'today','2026-12-26')}; h={x['id'] for x in get_suggestions(c,'habits','2026-12-26')}; s={x['id'] for x in get_suggestions(c,'settings','2026-12-26')}; c.close(); assert 'today-starter-templates' in t and 'habits-starter-templates' in h and 'settings-json-backup' in s and 'settings-starter-templates' in s; print('SUGGESTIONS_P5_OK'); d.cleanup()"
  </verify>
  <done>
    Zero-state DB emits `today-starter-templates`, `habits-starter-templates`, `settings-json-backup`, and `settings-starter-templates` with valid `open_templates`/`open_backup` intents and zero regressions on existing suggestions.
  </done>
</task>

## Must-Haves
- [ ] `GET /api/backup/export`, `POST /api/backup/import` (with `?dry_run=1` and 25 MB limit), `GET /api/templates`, and `POST /api/templates/apply` are live via `backend/server.py`.
- [ ] `Access-Control-Expose-Headers: Content-Disposition` is set so browser JS reads the exported backup filename.
- [ ] Backup and zero-state template suggestions are emitted additively from `backend/suggestions.py`.

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] No regressions in `backend.tests.test_api_and_db`
