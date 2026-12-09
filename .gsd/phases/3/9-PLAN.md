---
phase: 3
plan: 9
wave: 4
depends_on:
  - "7"
  - "8"
files_modified:
  - scripts/verify_stack.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "scripts/verify_stack.py verifies schema_version == 3 and exercises full Phase 3 round-trips (Goals + Milestones + 50m Goal Sprint beat-the-clock, Bookshelf + +10/+25 page progress + pace + auto-completion, Wants + cooling-off + reward goal unlocking, and live Phase 3 suggestions) through the live Vite /api proxy across two full stack restarts."
    - "python3 -m unittest discover -s backend/tests -v passes 100% of Phase 1, Phase 2, and Phase 3 tests."
    - "npm --prefix frontend run typecheck and npm --prefix frontend run build pass with zero errors."
    - "python3 scripts/verify_stack.py exits 0 with zero orphaned background server processes."
  artifacts:
    - "scripts/verify_stack.py includes comprehensive Phase 3 E2E persistence and proxy assertions."
  key_links:
    - "scripts/verify_stack.py starts ./start.sh against an isolated temp DB on free ephemeral ports and validates both Session 1 mutations and Session 2 restart persistence."
---

# Plan 3.9: Full-Stack Phase 3 E2E Verification & Empirical Quality Gate

## Objective
Extend `scripts/verify_stack.py` to test every Phase 3 capability end-to-end through the live Vite `/api` proxy across two full `./start.sh` restarts (`schema_version == 3`), then execute the entire backend, frontend, E2E, and code-hygiene verification suite.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- scripts/verify_stack.py
- backend/routes_growth.py
- backend/suggestions.py

## Tasks

<task type="auto">
  <name>Extend scripts/verify_stack.py with Phase 3 Goals, Bookshelf, Wants & Live Suggestions E2E tests</name>
  <files>
    scripts/verify_stack.py
  </files>
  <action>
    Update `scripts/verify_stack.py` to cover all Phase 3 endpoints and persistence guarantees across full stack restarts while preserving all Phase 1 and Phase 2 checks.

    Steps:
    1. Update schema version assertions:
       - `verify_default_db_ready`: assert `version >= 3`.
       - In Session 1 `/api/health` check: assert `health["schema_version"] == 3` and `"book_logs" in health["tables"]`.
    2. Add Phase 3 checks inside Session 1 (via `ui_base` Vite `/api` proxy):
       - **Goals & Milestones + 50m Goal Sprint (`REQ-07`, `REQ-18`)**:
         - Create a 50m sprint goal (`POST /api/goals` with `is_sprint_50: True`, `target_date: "2026-12-31"`, `milestones: ["Outline", "Draft"]`) -> assert `progress_pct == 0`, `is_sprint_50 is True`, `milestones_total == 2`.
         - Toggle 1st milestone via `POST /api/milestones/<id>/toggle` -> assert `goal.progress_pct == 50`.
         - Log a beat-the-clock `sprint_50` focus session linked to `goal_id` (`actual_seconds: 2500`, `session_date: today_str`, `mark_goal_completed: False`) -> assert `session.beat_timebox is True` and `updated_goal.beat_timebox is True`.
         - Create a second goal (`"E2E Reward Trigger Goal"`) to test Wants reward unlock.
       - **Bookshelf + `+pages` Pace + Auto-Completion (`REQ-08`)**:
         - Create a book (`POST /api/books` with `title: "E2E Systems Book"`, `total_pages: 100`, `status: "to_read"`, `cover_color: "#10b981"`).
         - Log `+25` pages (`POST /api/books/<id>/progress` `{"delta_pages": 25, "date": today_str}`) -> assert `status == "reading"`, `current_page == 25`, `pages_per_day > 0`, `estimated_days_left == 3`.
         - Log `+75` pages (`POST /api/books/<id>/progress` `{"delta_pages": 75, "date": today_str}`) -> assert `status == "completed"`, `current_page == 100`, `progress_pct == 100`.
         - Add a second `reading` book with `current_page: 20, total_pages: 200` and save rating `5` + takeaway via `PATCH`.
       - **Wants + Cooling-Off + Reward Goal Unlock (`REQ-09`)**:
         - Create a want (`POST /api/wants` with `category: "Tech & Gear"`, `estimated_cost: 120`, `priority: "high"`, `why_note: "Ergonomic upgrade"`, `cooling_off_date: today_str`, `reward_goal_id: reward_goal_id`).
         - Assert initially `is_cooling_off_complete is True`, `is_reward_unlocked is False`, `is_ready_to_buy is False`.
         - Complete `reward_goal_id` via `PATCH /api/goals/<id>` `{"status": "completed"}` -> fetch `GET /api/wants` and assert `is_reward_unlocked is True` and `is_ready_to_buy is True`!
       - **Live Phase 3 Suggestions (`REQ-16`)**:
         - Assert `GET /api/suggestions?section=goals|bookshelf|wants&date=<today_str>` return dynamic items matching our seeded sprint goal / reading book / unlocked reward want!
    3. Add Phase 3 assertions inside Session 2 (after full `./start.sh` teardown + restart against the SAME `e2e.db`):
       - Verify goals, milestone progress (`50%`), `beat_timebox == True`, completed book (`100/100`), reading book takeaways/rating, and unlocked reward want all survived full restart!

    AVOID: Leaving any hardcoded localhost port (`8000` / `5173`) or background server running; preserve clean `running_stack` context manager teardown.
    USE: Deterministic `today_str` for date-sensitive queries (`?date={today_str}`).
  </action>
  <verify>
    python3 scripts/verify_stack.py
  </verify>
  <done>
    scripts/verify_stack.py verifies full Phase 1-3 round-trips across two restarts with clean port teardown.
  </done>
</task>

<task type="auto">
  <name>Run complete Phase 3 empirical verification suite (unittest, typecheck, vite build, verify_stack.py, hygiene check)</name>
  <files>
    scripts/verify_stack.py
  </files>
  <action>
    Execute every required verification gate cleanly and capture empirical proof of passing status before finishing Phase 3.

    Steps:
    1. Run `python3 -m unittest discover -s backend/tests -v`.
    2. Run `npm --prefix frontend run typecheck`.
    3. Run `npm --prefix frontend run build`.
    4. Run `python3 scripts/verify_stack.py`.
    5. Run hygiene check `grep -rnE "TODO|FIXME|XXX|HACK|coming soon|console\.log" backend frontend/src` (verify 0 unintended matches).

    AVOID: Skipping any check or reporting cached/assumed results; if any failure occurs, diagnose and fix before completing.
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
- [ ] `python3 -m unittest discover -s backend/tests -v` passes all Phase 1, 2, and 3 tests.
- [ ] `npm --prefix frontend run typecheck` and `npm --prefix frontend run build` succeed with 0 errors.
- [ ] `python3 scripts/verify_stack.py` verifies all Phase 3 endpoints and persistence across full server restarts.

## Success Criteria
- [ ] All 2 tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero regressions, zero TypeScript errors, zero orphaned processes
