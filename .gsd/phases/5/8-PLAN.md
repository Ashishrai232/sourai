---
phase: 5
plan: 8
wave: 4
depends_on:
  - "6"
  - "7"
files_modified:
  - scripts/verify_stack.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "scripts/verify_stack.py exercises Phase 5 starter templates (zero-state suggestions, apply, idempotent re-apply) on a dedicated temp DB AND exercises JSON backup export -> dry-run preview -> bad-import rollback -> destructive mutate -> full restore -> Session 3 restart parity across all 12 tables and all 4 analytics horizons on e2e.db."
    - "All existing Phase 1-4 assertions in scripts/verify_stack.py remain intact and green."
    - "The complete Milestone v1.0 verification gate passes: python3 -m unittest discover -s backend/tests -v, cd frontend && npm run typecheck && npm run build, and python3 scripts/verify_stack.py."
  artifacts:
    - "scripts/verify_stack.py updated with verify_phase5_templates and verify_phase5_backup_roundtrip helpers."
  key_links:
    - "verify_stack.py invokes live Vite /api proxy endpoints for /api/backup/export, /api/backup/import, /api/templates, and /api/templates/apply across ./start.sh restarts."
---

# Plan 5.8: Extended E2E Verification & Milestone v1.0 Quality Gate (`NFR-04`)

## Objective
Extend `scripts/verify_stack.py` to empirically verify JSON backup export, dry-run validation, atomic rollback, full restore across a `./start.sh` server restart, and idempotent starter templates through the live Vite proxy, then execute the entire backend, frontend build, and end-to-end verification suite as the final Phase 5 / Milestone v1.0 gate.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- scripts/verify_stack.py
- backend/routes_backup.py
- backend/backup.py
- backend/templates.py

## Tasks

<task type="auto">
  <name>Extend scripts/verify_stack.py with Phase 5 Backup Round-Trip & Starter Template E2E checks</name>
  <files>
    scripts/verify_stack.py
  </files>
  <action>
    Extend `scripts/verify_stack.py` cleanly without weakening or altering any existing Phase 1–4 assertions:

    Steps:
    1. Add a helper `http_json_allow_error(method, url, payload=None) -> tuple[int, dict[str, Any], Any]` (returning `(status, parsed_json, headers)` so tests can assert `Content-Disposition` / `Access-Control-Expose-Headers` and expected HTTP `400` validation rejections cleanly without raising).
    2. Add `verify_phase5_templates(templates_db: Path, today_str: str) -> None`:
       - Starts `./start.sh` against a fresh empty `templates_db`.
       - Confirms `GET /api/templates?date={today_str}` reports `3` packs, `applied_packs == 0`.
       - Confirms zero-state `GET /api/suggestions` includes `today-starter-templates`, `habits-starter-templates`, `settings-json-backup`, and `settings-starter-templates`.
       - Applies `grooming_daily` via `POST /api/templates/apply` -> asserts `created_total == 6`, `skipped_total == 0`.
       - Re-applies `grooming_daily` -> asserts `created_total == 0`, `skipped_total == 6`.
       - Applies `apply_all: true` -> asserts remaining 2 packs created while 6 grooming habits skipped, and all 3 packs report `is_applied == True`.
       - Confirms `habits` and `today` zero-state template suggestions disappeared while `settings-json-backup` persists.
       - Tears down cleanly (verifying ports closed).
    3. Add `verify_phase5_backup_export_and_mutate(ui_base: str, today_str: str) -> dict[str, Any]` called at the end of **Session 2** (after Phase 2–4 persistence parity is confirmed):
       - Calls `GET /api/backup/export` via `http_json_allow_error`; asserts HTTP `200`, `Content-Disposition` contains `attachment; filename="sourai-backup-`, `app == "SOURAI"`, `schema_version == 4`, all 12 core tables exist in `data`.
       - Calls `POST /api/backup/import?dry_run=1` with exported snapshot -> asserts `200`, `valid is True`, `dry_run is True`, counts match.
       - Performs destructive mutations against `ui_base` (PATCH settings theme/accent, create a junk task `"SHOULD BE WIPED BY RESTORE"`, delete a habit or mutate a task).
       - Captures mutated snapshot via `GET /api/backup/export`.
       - Posts a malformed backup (e.g., dangling `pillar_id: 9999` + wrong `theme: "neon"`) to `POST /api/backup/import` -> asserts HTTP `400` and `valid is False`.
       - Re-exports and asserts the DB equals the mutated snapshot byte-for-byte in `data` (confirming rollback preserved DB with zero partial wipe!).
       - Calls `POST /api/backup/import` with the **original pre-mutation snapshot** -> asserts HTTP `200`, `restored is True`.
       - Returns the original snapshot + `session2_analytics` for Session 3 verification.
    4. Add **Session 3**: restart `./start.sh` against the same `e2e_db`, re-export via `GET /api/backup/export`, assert exact `counts` and `data` equality across all 12 tables compared to the pre-mutation snapshot, and re-run `verify_phase4_analytics(ui_base, today_str)` confirming exact equality across all 4 horizons + `progress_suggestions`!
    5. Run `verify_phase5_templates(templates_db, today_str)` using a sibling temp DB inside the same `TemporaryDirectory` so `e2e.db`'s Phase 2–4 counts are never altered.

    AVOID: Modifying `data/organizer.db` with E2E mutations — always keep E2E runs isolated inside `tempfile.TemporaryDirectory()`.
    AVOID: Weakening any existing `assert` in `verify_phase4_analytics` or Session 1/2.
  </action>
  <verify>
    python3 -m py_compile scripts/verify_stack.py
  </verify>
  <done>
    `scripts/verify_stack.py` compiles cleanly and integrates both `verify_phase5_templates` and Session 2/3 backup round-trip + rollback verification.
  </done>
</task>

<task type="auto">
  <name>Run full Milestone v1.0 empirical quality gate (Backend tests, TS typecheck, Vite build, E2E stack verification)</name>
  <files>
    scripts/verify_stack.py
  </files>
  <action>
    Run every verification command empirically and confirm clean pass with zero warnings/errors:

    Steps:
    1. Run all backend unit and integration suites (`test_api_and_db`, `test_phase2_cockpit`, `test_phase3_growth`, `test_phase4_analytics`, `test_phase5_backup_templates`):
       `python3 -m unittest discover -s backend/tests -v`
    2. Run strict TypeScript check and production Vite build:
       `cd frontend && npm run typecheck && npm run build`
    3. Run the full-stack E2E launcher/proxy/restart/backup/templates suite:
       `python3 scripts/verify_stack.py`
    4. Verify default DB `./data/organizer.db` remains healthy at schema v4 via `GET` or `init_db()` inspection (never deleting user data) and run `git status --short` to ensure no stray temp files were left in the workspace.
    5. If any failure appears in Steps 1–3, fix the root cause in the offending file cleanly and re-run the affected + full suite until everything passes green.

    AVOID: Skipping any check or claiming success without observing exit code `0` and `[PASS]` output.
  </action>
  <verify>
    python3 -m unittest discover -s backend/tests -v && (cd frontend && npm run typecheck && npm run build) && python3 scripts/verify_stack.py
  </verify>
  <done>
    All backend tests pass with 0 failures/errors, `tsc --noEmit` and `vite build` exit 0, and `scripts/verify_stack.py` finishes with `[PASS] Full-stack SOURAI verification succeeded.` including Phase 5 backup round-trip, rollback, restart parity, and starter templates.
  </done>
</task>

## Must-Haves
- [ ] `scripts/verify_stack.py` tests starter templates idempotency and backup export/dry-run/rollback/restore/restart across the live Vite `/api` proxy.
- [ ] All backend test suites (`backend/tests/*`), frontend `typecheck`, `vite build`, and `verify_stack.py` pass empirically.
- [ ] No regressions in Phase 1–4 features or `./data/organizer.db`.

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] Milestone v1.0 code & E2E verification ready for independent `gsd-verifier` pass
