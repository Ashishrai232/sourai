---
phase: 4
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
    - "scripts/verify_stack.py verifies schema_version == 4 and exercises Daily, Weekly, Monthly, and Yearly /api/analytics endpoints plus live progress suggestions through the live Vite /api proxy across two full ./start.sh restarts."
    - "python3 -m unittest discover -s backend/tests -v passes 100% of Phase 1, Phase 2, Phase 3, and Phase 4 tests."
    - "npm --prefix frontend run typecheck and npm --prefix frontend run build pass with zero errors and zero SectionPreview leftovers."
    - "python3 scripts/verify_stack.py exits 0 with zero orphaned background server processes."
  artifacts:
    - "scripts/verify_stack.py includes comprehensive Phase 4 analytics and suggestion E2E assertions across restart."
  key_links:
    - "scripts/verify_stack.py starts ./start.sh against an isolated temp DB on free ephemeral ports and validates both Session 1 mutations and Session 2 restart persistence."
---

# Plan 4.8: Full-Stack Phase 4 E2E Verification & Empirical Quality Gate

## Objective
Extend `scripts/verify_stack.py` to test all Phase 4 multi-horizon analytics endpoints and live analytics suggestions end-to-end through the live Vite `/api` proxy across two full `./start.sh` restarts (`schema_version == 4`), then run the complete empirical backend, frontend, E2E, and code-hygiene verification gate.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- scripts/verify_stack.py
- backend/analytics.py
- backend/routes_analytics.py
- backend/suggestions.py

## Tasks

<task type="auto">
  <name>Extend scripts/verify_stack.py with Phase 4 Daily, Weekly, Monthly, Yearly & Progress Suggestions E2E checks</name>
  <files>
    scripts/verify_stack.py
  </files>
  <action>
    Update `scripts/verify_stack.py` to verify schema v4 and exercise all four `/api/analytics` horizons and live `"progress"` suggestions across full server restarts while preserving all Phase 1–3 checks.

    Steps:
    1. Update schema version assertions:
       - In `verify_default_db_ready`: assert `version >= 4`.
       - In Session 1 `/api/health` check: assert `health["schema_version"] == 4`.
    2. Add Phase 4 Analytics checks inside Session 1 (after Phase 2 & Phase 3 data is seeded via `ui_base`):
       - Query `GET /api/analytics?range=daily&date={today_str}` -> assert `score.tasks_completed == 2`, `score.sprints_beaten == 2`, `office_summary.completed_cycles == 2`, `score.habits_done == 1`, `reading.pages_read == 100`, `checkin.mood_score == 4`, `checkin.energy_score == 5`.
       - Query `GET /api/analytics?range=weekly&date={today_str}` -> assert `len(days) == 7`, `summary.total_tasks_completed >= 2`, `summary.total_office_cycles >= 2`, `summary.total_pages_read >= 100`.
       - Query `GET /api/analytics?range=monthly&date={today_str}` -> assert `len(daily_trend) >= 28`, `len(pillar_balance) >= 1`, `summary.total_tasks_completed >= 2`, `summary.books_completed >= 1`, `summary.goals_completed >= 1`.
       - Query `GET /api/analytics?range=yearly&date={today_str}` -> assert `len(heatmap) in (365, 366)`, `len(months) == 12`, today's heatmap cell has `level >= 1` and `tasks_completed == 2`, and `summary.books_finished >= 1`, `summary.pages_read >= 100`, `summary.goals_completed >= 1`, `summary.sprints_beaten >= 2`.
       - Measure latency or assert `query_ms < 150` on all 4 horizons.
       - Verify `GET /api/suggestions?section=progress&date={today_str}` returns `>= 2` live analytics-driven insights (`section == "progress"`).
    3. Add Phase 4 persistence checks inside Session 2 (after full `./start.sh` restart against the same `e2e.db`):
       - Re-query `daily`, `weekly`, `monthly`, and `yearly` `/api/analytics` endpoints and assert persisted totals (`tasks_completed == 2`, `books_finished >= 1`, `pages_read >= 100`, `goals_completed >= 1`, `office_cycles == 2`, `sprints_beaten == 2`, `heatmap` length `365/366`) survive restart identically!

    AVOID: Hardcoding `2026-12-09` instead of `today_str` in `verify_stack.py` (since `verify_stack.py` seeds all session data against `today_str`); AVOID leaving any background processes or port listeners open.
    USE: Existing `http_json` and `running_stack` context manager in `scripts/verify_stack.py`.
  </action>
  <verify>
    python3 scripts/verify_stack.py
  </verify>
  <done>
    scripts/verify_stack.py verifies full Phase 1-4 round-trips and analytics persistence across two restarts with clean port teardown.
  </done>
</task>

<task type="auto">
  <name>Run complete Phase 4 empirical verification suite (unittest, typecheck, vite build, verify_stack.py, hygiene check)</name>
  <files>
    scripts/verify_stack.py
  </files>
  <action>
    Execute every verification gate cleanly and capture fresh empirical proof of passing status before completing Phase 4.

    Steps:
    1. Run `python3 -m unittest discover -s backend/tests -v`.
    2. Run `npm --prefix frontend run typecheck`.
    3. Run `npm --prefix frontend run build`.
    4. Run `python3 scripts/verify_stack.py`.
    5. Run code hygiene check: `grep -rnE "TODO|FIXME|XXX|HACK|coming soon|console\.log|SectionPreview" backend frontend/src` (verify 0 unintended matches).

    AVOID: Skipping any command or reporting stale results; fix any discovered issue immediately and re-run after final edits.
    USE: Fresh direct command execution for every gate.
  </action>
  <verify>
    python3 -m unittest discover -s backend/tests -v && npm --prefix frontend run typecheck && npm --prefix frontend run build && python3 scripts/verify_stack.py
  </verify>
  <done>
    All backend tests, strict TypeScript typecheck, production Vite build, full-stack E2E verification across restart, and code hygiene checks pass with exit code 0.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `python3 -m unittest discover -s backend/tests -v` passes all Phase 1, 2, 3, and 4 tests.
- [ ] `npm --prefix frontend run typecheck` and `npm --prefix frontend run build` succeed with 0 errors.
- [ ] `python3 scripts/verify_stack.py` verifies all Phase 4 endpoints and persistence across full server restarts.

## Success Criteria
- [ ] All 2 tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero regressions, zero TypeScript errors, zero orphaned processes
