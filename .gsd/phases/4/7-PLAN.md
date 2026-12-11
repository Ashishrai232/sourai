---
phase: 4
plan: 7
wave: 3
depends_on:
  - "3"
files_modified:
  - backend/tests/test_phase4_analytics.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "backend/tests/test_phase4_analytics.py thoroughly tests GET /api/analytics query validation (400 on invalid range/date) and exact calculations across empty and richly seeded datasets for Daily, Weekly, Monthly, and Yearly endpoints."
    - "Tests verify leap-year (2024: 366 days, Feb 29) and standard-year (2026: 365 days) calendar bounds, ISO week boundaries spanning year transitions, Office 50-10 cycle metrics, 50m sprints beaten, pillar focus/reading/habit/task attribution, and Mood-vs-Focus correlation."
    - "Tests verify REQ-16 live analytics suggestions for section=progress (best/weakest pillar, weekly habit consistency, Office 50-10 pace, mood-focus correlation, reading streak, and empty-DB >= 2 fallback)."
    - "Tests verify NFR-01 empirically by seeding a multi-year SQLite dataset (3 years / 1,095 days, >5,000 rows across tasks, habit_logs, focus_sessions, book_logs, daily_checkins) and asserting all 4 /api/analytics horizons respond in < 150ms."
  artifacts:
    - "backend/tests/test_phase4_analytics.py exists and passes under python3 -m unittest."
  key_links:
    - "backend/tests/test_phase4_analytics.py boots an ephemeral SouraiHTTPServer via create_app_server against an isolated TemporaryDirectory SQLite DB."
---

# Plan 4.7: Backend Phase 4 Analytics, Suggestions & Multi-Year Performance Test Suite

## Objective
Build a comprehensive `unittest` integration and performance suite in `backend/tests/test_phase4_analytics.py` validating every Phase 4 endpoint contract (`REQ-10`, `REQ-11`, `REQ-12`, `REQ-13`, `REQ-16`) and empirically proving `NFR-01` (`< 150ms` response times across multi-year datasets).

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- backend/analytics.py
- backend/routes_analytics.py
- backend/suggestions.py
- backend/tests/test_phase3_growth.py

## Tasks

<task type="auto">
  <name>Create backend/tests/test_phase4_analytics.py covering validation, Daily, Weekly, Monthly, and Yearly endpoints</name>
  <files>
    backend/tests/test_phase4_analytics.py
  </files>
  <action>
    Create `backend/tests/test_phase4_analytics.py` modeled cleanly after `test_phase3_growth.py` using `SouraiHTTPServer` on `127.0.0.1:0` with an isolated temp DB.

    Steps:
    1. Implement `Phase4AnalyticsTestBase` with `_HTTPTestClient`, `_start_test_server`, `_restart_server`, and seed helpers.
    2. Add `test_analytics_query_validation_and_empty_db_defaults`:
       - Verify `GET /api/analytics?range=invalid` and `GET /api/analytics?range=daily&date=2026-02-30` and `?date=not-a-date` return `400 validation_error`.
       - Verify empty DB returns `200` cleanly across `daily`, `weekly`, `monthly`, and `yearly` with zero `ZeroDivisionError`/`NaN` (`score_pct == 0`, `heatmap` length 365 for 2026 and 366 for 2024, `months` length 12, `avg_mood is None`).
    3. Add `test_daily_and_weekly_analytics_accuracy`:
       - Seed tasks (completed + open + beaten 50m sprint), Morning/Afternoon/Evening habits (grooming vs non-grooming, completed + freeze), focus sessions (`office_50_10`, `sprint_50` beaten & overtime, `pomodoro`), `book_logs`, and `daily_checkins` across two consecutive weeks (`2026-11-30..2026-12-06` and `2026-12-07..2026-12-13`, plus a cross-year week check around `2026-12-31`).
       - Assert Daily response matches `/api/cockpit` totals, `by_mode` minutes/sessions, `office_summary` cycles/5h progress, `habits_breakdown` time-of-day counts & grooming split, `reading.pages_read` + entries, and `checkin` mood/energy/reflection.
       - Assert Weekly response covers Mon–Sun 7 days, exact `tasks_completed`, `habits_done`, `focus_minutes`, `office_cycles`, `weekly_targets_met`, `habit_consistency_pct`, and `delta_vs_prev_week`.
    4. Add `test_monthly_and_yearly_analytics_heatmap_and_rollups`:
       - Seed multi-month records across 2026 (`Jan`, `Jun`, `Dec`) including task-linked & goal-linked focus sessions across distinct pillars, completed books, completed goals, and varied mood/energy check-ins (`mood_score` 2 vs 5 paired with low vs high `focus_minutes`).
       - Assert Monthly `daily_trend` length (`31` for Dec, `29` for `2024-02`), `pillar_balance` sums & `share_pct`, and `mood_focus_correlation` (`avg_focus_high_mood > avg_focus_low_mood`, positive `pearson_mood_focus` > 0.5).
       - Assert Yearly `heatmap` length (`365` for 2026, `366` for 2024), active cells with `level` in `1..4`, `months` length `12` matching monthly aggregates, and `summary` totals (`total_focus_hours`, `office_hours`, `tasks_completed`, `sprints_beaten`, `books_finished`, `pages_read`, `goals_completed`, `longest_active_streak_days`).

    AVOID: Depending on real wall-clock `date.today()` for fixed historical assertions (pass explicit deterministic `?date=YYYY-MM-DD`); AVOID sharing mutable DB files across test methods.
    USE: `tempfile.TemporaryDirectory` per test class/method and explicit ISO dates.
  </action>
  <verify>
    python3 -m unittest backend.tests.test_phase4_analytics -v
  </verify>
  <done>
    All Daily, Weekly, Monthly, Yearly, leap-year, and query validation tests in test_phase4_analytics.py pass cleanly.
  </done>
</task>

<task type="auto">
  <name>Add live progress suggestions tests and NFR-01 multi-year (<150ms) performance benchmark to test_phase4_analytics.py</name>
  <files>
    backend/tests/test_phase4_analytics.py
  </files>
  <action>
    Extend `backend/tests/test_phase4_analytics.py` with full coverage for `REQ-16` live analytics suggestions and an empirical `NFR-01` multi-year dataset latency benchmark.

    Steps:
    1. Add `test_progress_suggestions_live_analytics_insights`:
       - Verify empty DB `GET /api/suggestions?section=progress&date=2026-12-09` returns `>= 2` valid suggestions with `section == "progress"` and valid `action_section`.
       - Seed realistic pillar imbalance (heavy Work & Focus tasks/sessions vs quiet Mind & Reading), habits near/meeting target, incomplete Office 50-10 cycles, missing check-in, and multi-day reading streak -> verify `GET /api/suggestions?section=progress&date=2026-12-09` surfaces dynamic insights (including pillar comparison, Office 50-10 `start_office`, check-in/correlation, and reading streak `focus_book`), and verifies updates dynamically once Office target & check-in are logged!
    2. Add `test_multi_year_analytics_performance_under_150ms` (`NFR-01`):
       - Bulk-insert a realistic 3-year SQLite dataset directly inside a single transaction (~1,095 days from `2024-01-01` to `2026-12-31`: ~2,000 tasks, ~6,500 habit logs across 6 habits, ~3,000 focus sessions, ~1,100 book logs, ~900 daily check-ins).
       - Warm up connection once or measure live HTTP `GET /api/analytics?range=...&date=2026-12-15` using `time.perf_counter()` across all 4 ranges (`daily`, `weekly`, `monthly`, `yearly`).
       - Assert HTTP 200 and elapsed wall-clock latency `< 0.15` seconds (`150ms`) for EVERY range (`daily`, `weekly`, `monthly`, `yearly`), printing measured timings cleanly when verbose.
    3. Run full backend suite `python3 -m unittest discover -s backend/tests -v`.

    AVOID: Inserting 10,000 rows via 10,000 HTTP POST calls in test setup (seed via `executemany` inside one SQLite transaction so setup takes < 0.2s while query latency tests the real HTTP + SQLite path!); AVOID flaky sub-10ms thresholds that could fail on busy CI machines — assert `< 0.15` (`150ms`) matching `NFR-01` directly.
    USE: `conn.executemany(...)` for fast deterministic 3-year fixture seeding and `time.perf_counter()` over live HTTP requests.
  </action>
  <verify>
    python3 -m unittest discover -s backend/tests -v
  </verify>
  <done>
    test_phase4_analytics.py verifies live progress suggestions and proves Daily/Weekly/Monthly/Yearly endpoints respond in < 150ms over a 3-year dataset; all backend tests pass.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `backend/tests/test_phase4_analytics.py` validates `/api/analytics` across all 4 ranges, leap years, edge cases, and error paths.
- [ ] `REQ-16` live analytics suggestions for `"progress"` are empirically tested.
- [ ] `NFR-01` multi-year latency `< 150ms` per horizon is verified over a 3-year dataset.

## Success Criteria
- [ ] All 2 tasks verified passing
- [ ] Must-haves confirmed
- [ ] `python3 -m unittest discover -s backend/tests -v` passes 100%
