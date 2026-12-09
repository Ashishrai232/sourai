---
phase: 3
plan: 7
wave: 3
depends_on:
  - "3"
files_modified:
  - backend/tests/test_phase3_growth.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "backend/tests/test_phase3_growth.py verifies Goals & Milestones CRUD, progress calculation across milestones/tasks/metric/manual override, and 50m goal sprints updating goals.beat_timebox and completion."
    - "backend/tests/test_phase3_growth.py verifies Bookshelf CRUD, +10/+25/custom +pages progress logging, reading pace (pages/day & estimated_finish_date), auto-promotion to completed, ratings, and takeaways."
    - "backend/tests/test_phase3_growth.py verifies Wants CRUD, cooling-off countdowns, reward_goal_id unlocking when linked goal completes, live Phase 3 suggestions, and full server restart persistence."
    - "All backend unit & integration tests pass cleanly with python3 -m unittest discover -s backend/tests -v."
  artifacts:
    - "backend/tests/test_phase3_growth.py provides full Phase 3 API, metrics, suggestions, and durability test coverage."
  key_links:
    - "test_phase3_growth.py verifies focus_sessions sprint_50 updates goals.beat_timebox and unlocks linked reward wants when goal completes."
---

# Plan 3.7: Phase 3 Growth Integration Test Suite

## Objective
Create a dedicated, comprehensive backend integration test suite (`backend/tests/test_phase3_growth.py`) verifying every Phase 3 endpoint, calculator, validation guard, live suggestion rule, and server restart persistence path across Goals & Milestones (`REQ-07`, `REQ-18`), Visual Bookshelf (`REQ-08`), Intentional Wants (`REQ-09`), and live Suggestions (`REQ-16`).

## Context
Load these files for context:
- backend/migrations/003_phase3_growth.sql
- backend/growth_metrics.py
- backend/routes_growth.py
- backend/suggestions.py
- backend/tests/test_phase2_cockpit.py

## Tasks

<task type="auto">
  <name>Add TestGoalsMilestonesAndSprints and TestBookshelfAndReadingPace to backend/tests/test_phase3_growth.py</name>
  <files>
    backend/tests/test_phase3_growth.py
  </files>
  <action>
    Create `backend/tests/test_phase3_growth.py` following the ephemeral `SouraiHTTPServer` test harness pattern in `test_phase2_cockpit.py`, starting with test base setup plus Goals/Milestones/50m Sprint and Bookshelf integration tests.

    Steps:
    1. Create `Phase3GrowthTestBase(unittest.TestCase)` with `TEST_DATE = "2026-12-09"`, temporary directory SQLite DB, `_start_test_server`, `_stop_server`, `_restart_server`, and `_get_pillars`.
    2. Implement `TestGoalsMilestonesAndSprints(Phase3GrowthTestBase)`:
       - Test `POST /api/goals` validation errors (blank title, invalid pillar_id, invalid status, progress_override out of 0..100 or bool).
       - Create a goal with `is_sprint_50: True` and initial `milestones: ["M1", "M2", "M3"]`; verify `estimated_minutes == 60`, `timebox_minutes == 50`, `progress_pct == 0`, `progress_source == "milestones"`.
       - Toggle 1 milestone via `POST /api/milestones/<id>/toggle` -> `progress_pct == 33`; add 4th milestone -> `progress_pct == 25`; toggle 2nd -> `50%`; delete a milestone -> recalculates cleanly.
       - Create a second goal with linked tasks (`progress_source == "tasks"`) and a third goal with `metric_target: 100, metric_current: 40, metric_unit: "km"` (`progress_pct == 40, progress_source == "metric"`) and test `progress_override` precedence (`progress_source == "manual"`).
       - Test status filters (`active`, `completed`, `paused`, `archived`, `all`), `pillar_id`, `sprint_only=1`, and `q` search.
       - Test `POST /api/focus-sessions` with `mode="sprint_50"`, `goal_id=...`, `planned_minutes=50`, `actual_seconds=2600` (43m <= 50m) -> asserts `session.beat_timebox is True` and `updated_goal.beat_timebox is True` and `updated_goal.focus_minutes_logged > 0`.
       - Test `DELETE /api/goals/<id>` cascades milestones and sets `NULL` on linked tasks/wants.
    3. Implement `TestBookshelfAndReadingPace(Phase3GrowthTestBase)`:
       - Test `POST /api/books` validation (`current_page > total_pages`, invalid rating `0`/`6`, invalid `cover_color`).
       - Create a `to_read` book (`total_pages: 200`, `cover_color: "#10b981"`).
       - Log `+25` pages via `POST /api/books/<id>/progress` with `date: "2026-12-07"`: verify auto-promotion `to_read -> reading`, `started_date == "2026-12-07"`, `current_page == 25`, `progress_pct == 13`.
       - Log `+25` pages on `"2026-12-09"` (`GET /api/books?date=2026-12-09`): verify `current_page == 50`, `pages_read_today == 25`, `pages_per_day == 16.7` (`50 / 3` inclusive days), `estimated_days_left == 9`, `estimated_finish_date == "2026-12-18"`.
       - Log `+200` near end -> clamps to `200/200`, auto-promotes to `status == "completed"`, sets `completed_date`, `progress_pct == 100`. Verify subsequent `+10` returns `400 validation_error`.
       - Test rating `1..5`, takeaways update (`PATCH`), shelf filtering, and `DELETE`.

    AVOID: Depending on `date.today()` in pace/ETA assertions (always pass explicit deterministic `?date=2026-12-09` and `session_date`/`log_date`).
    USE: Deterministic `TEST_DATE = "2026-12-09"` and strict status/field assertions.
  </action>
  <verify>
    python3 -m unittest backend.tests.test_phase3_growth -v
  </verify>
  <done>
    Goals, Milestones, 50m Goal Sprint, and Bookshelf integration tests in test_phase3_growth.py pass cleanly.
  </done>
</task>

<task type="auto">
  <name>Add TestWantsCoolingOffAndGoalRewards and TestPhase3SuggestionsAndRestartDurability to backend/tests/test_phase3_growth.py</name>
  <files>
    backend/tests/test_phase3_growth.py
  </files>
  <action>
    Extend `backend/tests/test_phase3_growth.py` with full integration tests for Intentional Wants/Wishlist, live Phase 3 Suggestions, and multi-restart SQLite durability, then execute the entire backend test suite.

    Steps:
    1. Implement `TestWantsCoolingOffAndGoalRewards(Phase3GrowthTestBase)`:
       - Test `POST /api/wants` validation (`estimated_cost < 0`, `estimated_cost: True`, invalid `reward_goal_id`).
       - Create a want linked to an active goal (`reward_goal_id`) with `cooling_off_date: "2026-12-12"` and verify on `date=2026-12-09`: `cooling_off_days_left == 3`, `is_cooling_off_complete is False`, `is_reward_unlocked is False`, `is_ready_to_buy is False`.
       - Query on `date=2026-12-12`: `is_cooling_off_complete is True`, still `is_ready_to_buy is False` because `reward_goal_status == "active"`.
       - Complete the linked goal (`PATCH /api/goals/<id>` `status: "completed"`): verify `is_reward_unlocked is True` and `is_ready_to_buy is True`!
       - Test `ready_only=1`, `category`, `priority`, status transitions (`approved`, `purchased` sets `purchased_date`, `archived`), and `DELETE`.
    2. Implement `TestPhase3SuggestionsAndRestartDurability(Phase3GrowthTestBase)`:
       - Seed a 50m sprint goal, an active reading book without today's pages, a want whose cooling-off ended, and a want linked to a completed reward goal.
       - Verify `/api/suggestions?section=goals|bookshelf|wants&date=2026-12-09` return live data-backed recommendations with expected `action_intent`s (`start_goal_sprint`, `focus_book`, `focus_want`).
       - Restart server completely (`_restart_server()`) against the same SQLite DB and verify goals, milestones, focus minutes, `beat_timebox`, books, `book_logs`, and wants all persist intact!
    3. Run the complete backend suite `python3 -m unittest discover -s backend/tests -v`.

    AVOID: Leaving any mock shortcuts in restart durability tests (always stop and start a fresh `SouraiHTTPServer` against `self.db_path`).
    USE: Full HTTP requests before and after `_restart_server()`.
  </action>
  <verify>
    python3 -m unittest discover -s backend/tests -v
  </verify>
  <done>
    Full backend test suite (Phase 1, Phase 2, and Phase 3) passes 100% with zero failures.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `test_phase3_growth.py` verifies Goals, Milestones, 50m goal sprints, Bookshelf + pace, Wants + cooling-off + goal rewards, Phase 3 suggestions, and restart persistence.
- [ ] `python3 -m unittest discover -s backend/tests -v` passes completely.

## Success Criteria
- [ ] All 2 tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero backend test failures
