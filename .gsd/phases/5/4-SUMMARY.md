---
phase: 5
plan: 4
completed_at: 2026-12-26T08:51:49Z
duration_minutes: 3
---

# Summary: Plan 5.4 — Backup & Templates REST API Router, `server.py` Wiring & Suggestions (`REQ-14`, `REQ-15`, `REQ-16`)

## Results
- 3/3 tasks completed and committed atomically
- Zero external dependencies added (Python 3.12 stdlib only)
- All task verifications, `backend.tests.test_api_and_db` (15/15), and an ephemeral live HTTP smoke test passed

## Tasks Completed
| Task | Description | Commit | Status |
|------|-------------|--------|--------|
| 1 | Create `backend/routes_backup.py` for `/api/backup/*` and `/api/templates*` | `4d2e504` | ✅ |
| 2 | Update `backend/server.py` for `Content-Disposition`, `max_bytes` body cap, and route wiring | `ff9617f` | ✅ |
| 3 | Add backup reminder & zero-state starter template suggestions to `backend/suggestions.py` | `c7a413a` | ✅ |

## Deviations Applied
None — executed as planned.

## Files Changed
- `backend/routes_backup.py` - Added `MAX_BACKUP_BODY_BYTES = 26_214_400`, `_handle_export_backup`, `_handle_import_backup` (with `?dry_run=` and structured HTTP 400 validation errors), `_handle_get_templates`, `_handle_apply_templates` (`pack_id`, `pack_ids`, `apply_all`, optional `date`), and `dispatch_backup_route`.
- `backend/server.py` - Imported and wired `dispatch_backup_route`, added `Access-Control-Expose-Headers: Content-Disposition` in `_send_cors_headers`, added optional `content_disposition` parameter to `_send_bytes` and `_send_json`, and added optional `max_bytes` parameter to `_read_json_body` returning HTTP `413` `payload_too_large` when `length > max_bytes` while keeping default `1_048_576` bytes and HTTP `400` `invalid_json` for `length <= 0`.
- `backend/suggestions.py` - Additively appended zero-state `today-starter-templates`, `habits-starter-templates`, `settings-starter-templates` (`action_intent="open_templates"`), and persistent `settings-json-backup` (`action_intent="open_backup"`) without changing `_progress_suggestions` or any existing suggestion IDs.

## Verification
- `python3 -c "import backend.routes_backup as rb; assert callable(rb.dispatch_backup_route) and rb.MAX_BACKUP_BODY_BYTES == 26_214_400; print('ROUTES_BACKUP_IMPORT_OK')"`: ✅ Passed (`ROUTES_BACKUP_IMPORT_OK`)
- `python3 -m unittest backend.tests.test_api_and_db -v` (after Task 2): ✅ Passed (`Ran 15 tests in 4.689s / OK`)
- `python3 -c "... get_suggestions ..."` (Task 3 zero-state check): ✅ Passed (`SUGGESTIONS_P5_OK`)
- Ephemeral live HTTP smoke test (`GET /api/backup/export`, `POST /api/backup/import?dry_run=1` valid & invalid 400, `GET /api/templates`, `POST /api/templates/apply` single / `apply_all` idempotency / unknown pack 400, oversized body HTTP 413 on `/api/pillars`, non-empty `settings` suggestions): ✅ Passed (`E2E_HTTP_P5_4_OK attachment; filename="sourai-backup-2026-12-26.json" 400 413 ['settings-pillars-count', 'settings-office-cadence', 'settings-json-backup']`)
- `python3 -m unittest backend.tests.test_api_and_db -v` (after Task 3): ✅ Passed (`Ran 15 tests in 4.715s / OK`)

## Must-Haves Confirmed
- [x] `GET /api/backup/export`, `POST /api/backup/import` (with `?dry_run=1` and 25 MB limit), `GET /api/templates`, and `POST /api/templates/apply` are live via `backend/server.py`.
- [x] `Access-Control-Expose-Headers: Content-Disposition` is set so browser JS reads the exported backup filename.
- [x] Backup and zero-state template suggestions are emitted additively from `backend/suggestions.py`.

## Deferred
None.
