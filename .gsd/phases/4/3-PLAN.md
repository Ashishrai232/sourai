---
phase: 4
plan: 3
wave: 2
depends_on:
  - "1"
files_modified:
  - backend/routes_analytics.py
  - backend/server.py
  - backend/suggestions.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "GET /api/analytics?range=daily|weekly|monthly|yearly&date=YYYY-MM-DD validates query parameters strictly (400 validation_error on invalid range or date) and returns the aggregated payload from backend/analytics.py."
    - "backend/server.py dispatches analytics routes via dispatch_analytics_route without affecting any Phase 1-3 endpoints."
    - "GET /api/suggestions?section=progress&date=YYYY-MM-DD surfaces live analytics-driven insights (best/weakest Life Pillar, weekly habit consistency vs target, Office 50-10 pace, mood-focus correlation or check-in prompt, reading streak/pace) with valid action_section and action_intent fields."
  artifacts:
    - "backend/routes_analytics.py exports dispatch_analytics_route."
    - "backend/server.py integrates dispatch_analytics_route."
    - "backend/suggestions.py upgrades the 'progress' section with _progress_suggestions(conn, ctx)."
  key_links:
    - "backend/routes_analytics.py calls get_analytics from backend/analytics.py."
    - "backend/server.py _dispatch calls dispatch_analytics_route(self, conn, method, path, query)."
    - "backend/suggestions.py uses compute_pillar_balance, compute_mood_focus_correlation, and weekly/reading analytics helpers from backend/analytics.py."
---

# Plan 4.3: `/api/analytics` REST Router, Server Wiring & Analytics-Driven Progress Suggestions (`REQ-16`)

## Objective
Expose the SQL-backed multi-horizon analytics engine over REST at `GET /api/analytics?range=daily|weekly|monthly|yearly&date=YYYY-MM-DD` via a modular `backend/routes_analytics.py` handler wired into `backend/server.py`, and upgrade `backend/suggestions.py` (`REQ-16`) so the `progress` section delivers live, actionable analytics insights.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- backend/analytics.py
- backend/server.py
- backend/suggestions.py
- backend/validation.py

## Tasks

<task type="auto">
  <name>Create backend/routes_analytics.py and wire into backend/server.py</name>
  <files>
    backend/routes_analytics.py
    backend/server.py
  </files>
  <action>
    Implement the Phase 4 REST route dispatcher in `backend/routes_analytics.py` and register it cleanly inside `backend/server.py`.

    Steps:
    1. Create `backend/routes_analytics.py`:
       - Import `VALID_ANALYTICS_RANGES`, `get_analytics` from `backend.analytics`.
       - Import `today_local_date`, `validate_enum`, `validate_iso_date` from `backend.validation`.
       - Define `_handle_get_analytics(handler: Any, conn: sqlite3.Connection, query: dict[str, list[str]]) -> None`:
         - Extract `raw_range = (query.get("range", ["daily"])[0] or "daily").strip().lower()` (if `"range"` key was provided with empty value, validate against `VALID_ANALYTICS_RANGES` or default to `"daily"` when omitted; reject invalid strings like `"quarterly"` with `400 validation_error` via `validate_enum`).
         - Extract `raw_date = query.get("date", [None])[0]`; validate via `validate_iso_date(raw_date, "date")` if non-empty, else `today_local_date()`.
         - Call `payload = get_analytics(conn, range_name, target_date)` and send `handler._send_json(200, payload)`.
       - Define `dispatch_analytics_route(handler: Any, conn: sqlite3.Connection, method: str, path: str, query: dict[str, list[str]]) -> bool`:
         - Handle `path == "/api/analytics" and method == "GET"` -> `_handle_get_analytics(...)` and return `True`.
         - Return `False` otherwise.
    2. Update `backend/server.py`:
       - Import `dispatch_analytics_route` from `backend.routes_analytics`.
       - Inside `SouraiRequestHandler._dispatch`, call `if dispatch_analytics_route(self, conn, method, path, query): return` alongside `dispatch_cockpit_route` and `dispatch_growth_route`.

    AVOID: Breaking existing `/api/*` routing or returning 500 on invalid `range` / `date` query parameters (must raise `BadRequestError("validation_error", ...)` -> HTTP 400); AVOID adding external pip dependencies.
    USE: Existing `BadRequestError` error pipeline in `SouraiRequestHandler._dispatch`.
  </action>
  <verify>
    python3 -m py_compile backend/routes_analytics.py backend/server.py && python3 -m unittest backend.tests.test_api_and_db -v
  </verify>
  <done>
    GET /api/analytics?range=daily|weekly|monthly|yearly&date=YYYY-MM-DD is wired cleanly in server.py with strict validation and all existing API tests pass.
  </done>
</task>

<task type="auto">
  <name>Upgrade backend/suggestions.py for live analytics-driven Progress insights (REQ-16)</name>
  <files>
    backend/suggestions.py
  </files>
  <action>
    Upgrade the `"progress"` branch in `backend/suggestions.py` into a dedicated `_progress_suggestions(conn, ctx)` builder that computes live analytics insights directly from SQLite state.

    Steps:
    1. Import `compute_daily_series`, `compute_mood_focus_correlation`, `compute_pillar_balance`, and `get_weekly_analytics` from `backend.analytics`.
    2. Implement `_progress_suggestions(conn: sqlite3.Connection, ctx: dict[str, Any]) -> list[dict[str, Any]]` (always returning >= 2 normalized `_item(...)` entries with `section == "progress"` and `action_section in VALID_SECTIONS`):
       - **Insight 1 — Weekly Consistency vs Target**:
         Use `weekly = get_weekly_analytics(conn, target_date)` summary:
         - If active habits > 0: highlight `weekly_targets_met` / `active_habits_total` and `habit_consistency_pct` (e.g., if `habit_consistency_pct < 70`: priority `"high"`, action `"Open Routines"`, `action_section="habits"`, `action_intent="navigate"`; else celebrate consistency and link `"Weekly View"`, `action_section="progress"`, `action_intent="open_progress_weekly"`).
       - **Insight 2 — Best & Weakest Life Pillar (30-day rolling window)**:
         From `compute_pillar_balance(conn, start_30d, target_date)` where `start_30d = (date.fromisoformat(target_date) - timedelta(days=29)).isoformat()`:
         - Find pillars sorted by `activity_points` (`best` vs `weakest`). If `len(pillars) >= 2` and `best["activity_points"] > 0` and `weakest["pillar_id"] != best["pillar_id"]`:
           emit e.g. `f'{best["pillar_name"]} leads ({best["share_pct"]}%) · {weakest["pillar_name"]} is quietest'` with description detailing tasks/habits/focus counts and action `action_section="goals"`, `action_intent="navigate"` (or `"open_progress_monthly"`).
       - **Insight 3 — Office 50-10 Pace**:
         From `ctx["office_summary"]` & `weekly["summary"]["total_office_cycles"]`:
         - If `not office["is_target_met"]` and `office["remaining_cycles"] > 0`:
           emit `"Office 50-10 pace"` insight with `action_label="Start Office 50-10"`, `action_section="today"`, `action_intent="start_office"`.
         - Else emit Office milestone celebration with `action_section="progress"`, `action_intent="open_progress_daily"`.
       - **Insight 4 — Mood–Focus Correlation**:
         From `rolling_days = compute_daily_series(conn, start_30d, target_date)` and `corr = compute_mood_focus_correlation(rolling_days)`:
         - If `corr["logged_days"] >= 3` and (`corr["avg_focus_high_energy"]` / `corr["avg_focus_low_energy"]` or `corr["pearson_energy_focus"]` / `corr["pearson_mood_focus"]` is non-null):
           emit live correlation insight (`action_section="progress"`, `action_intent="open_progress_monthly"`).
         - Else if `ctx["today_checkin"] is None`:
           emit `"Log today's Mood & Energy to unlock correlation trends"` with `action_section="today"`, `action_intent="focus_checkin"`.
       - **Insight 5 — Reading Streak & Weekly Velocity**:
         Query recent `book_logs` (`log_date <= target_date`) to compute consecutive reading streak ending today/yesterday + weekly pages read (`weekly["summary"]["total_pages_read"]`):
         - If `reading_streak >= 2` or `week_pages > 0`:
           emit e.g. `f"{reading_streak}-day reading streak · {week_pages} pages this week"` (targeting active reading book via `action_intent="focus_book"`, `action_target_id=...` if a `reading` book exists, else `action_section="bookshelf"`).
       - **Clean Empty-DB Fallback**:
         Ensure if fewer than 2 insights fired (e.g., completely blank initial DB), append clean `"progress-four-horizons"` (`action_section="today"`) and `"progress-start-cadence"` (`action_section="habits"`) items so `len(items) >= 2` ALWAYS holds!
    3. Keep `test_api_and_db.py` contract intact: every item has all 10 required keys, `item["section"] == "progress"`, `item["action_section"] in VALID_SECTIONS`, and valid `action_intent`s matching `frontend/src/types/sourai.ts`.

    AVOID: Returning fewer than 2 suggestions on empty databases (`test_api_and_db.py` asserts `len(items) >= 2` across all 7 sections); AVOID emitting any `action_section` outside `VALID_SECTIONS`.
    USE: Deterministic rules over SQLite data via `backend/analytics.py` helpers.
  </action>
  <verify>
    python3 -m unittest discover -s backend/tests -v
  </verify>
  <done>
    GET /api/suggestions?section=progress returns live analytics-driven insights covering pillars, weekly consistency, Office 50-10 pace, mood-focus correlation, and reading streak, and all existing backend tests pass.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `GET /api/analytics?range=daily|weekly|monthly|yearly&date=YYYY-MM-DD` routes cleanly and rejects invalid query params with `400 validation_error`.
- [ ] `GET /api/suggestions?section=progress` computes live analytics-driven suggestions with valid `action_section` and `action_intent` values.
- [ ] All existing backend tests pass with zero regressions.

## Success Criteria
- [ ] All 2 tasks verified passing
- [ ] Must-haves confirmed
- [ ] `python3 -m unittest discover -s backend/tests -v` exits 0
