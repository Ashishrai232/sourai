---
phase: 3
plan: 3
wave: 2
depends_on:
  - "1"
files_modified:
  - backend/routes_growth.py
  - backend/routes_cockpit.py
  - backend/server.py
  - backend/suggestions.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "backend/routes_growth.py implements full validated REST CRUD & action endpoints for Goals & Milestones (/api/goals, /api/goals/<id>, /api/goals/<id>/milestones, /api/milestones/<id>, /api/milestones/<id>/toggle), Bookshelf (/api/books, /api/books/<id>, /api/books/<id>/progress), and Wants (/api/wants, /api/wants/<id>)."
    - "backend/server.py dispatches Phase 3 routes cleanly via dispatch_growth_route while backend/routes_cockpit.py drops the Phase 2 read-only GET /api/goals stub."
    - "backend/suggestions.py returns live date-aware SQLite recommendations for goals (behind-schedule targets, 50m sprint goal ready to launch with action_intent='start_goal_sprint'), bookshelf (active book needing today's pages with action_intent='focus_book'), and wants (cooling-off ended & goal-reward unlocked wants with action_intent='focus_want')."
  artifacts:
    - "backend/routes_growth.py handles all Goals, Milestones, Bookshelf, and Wants REST API endpoints."
    - "backend/server.py integrates dispatch_growth_route cleanly."
    - "backend/routes_cockpit.py delegates /api/goals to routes_growth.py without duplicate handlers."
    - "backend/suggestions.py generates live date-aware Phase 3 recommendations while preserving Phase 1/2 contracts."
  key_links:
    - "POST /api/books/<id>/progress updates books.current_page, auto-transitions status (to_read -> reading -> completed), and logs book_logs inside one transaction."
    - "backend/suggestions.py queries goals, milestones, books, book_logs, and wants via target_date."
---

# Plan 3.3: Phase 3 REST API (`routes_growth.py`), Server Wiring & Live Growth Suggestions

## Objective
Implement the complete Phase 3 REST API in a clean dedicated module (`backend/routes_growth.py`), wire it into `backend/server.py` (removing the old read-only `/api/goals` handler from `backend/routes_cockpit.py`), and upgrade `backend/suggestions.py` (`REQ-16`) so `goals`, `bookshelf`, `wants`, and `today` deliver live SQLite-driven recommendations.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- backend/validation.py
- backend/growth_metrics.py
- backend/routes_cockpit.py
- backend/server.py
- backend/suggestions.py

## Tasks

<task type="auto">
  <name>Create backend/routes_growth.py for Goals, Milestones, Bookshelf, and Wants REST API</name>
  <files>
    backend/routes_growth.py
  </files>
  <action>
    Implement `dispatch_growth_route(handler, conn, method, path, query) -> bool` in `backend/routes_growth.py` using Python 3.12 stdlib, `backend/validation.py`, and `backend/growth_metrics.py`.

    Steps:
    1. **Goals & Milestones**:
       - `GET /api/goals`: parse `status` (`all|active|completed|paused|archived`), `pillar_id`, `sprint_only`, `q`, `date` (default `today_local_date()`). Return `200 {"goals": fetch_goals(...)}`.
       - `GET /api/goals/<id>`: return `200 {"goal": goal}` or `404` if missing.
       - `POST /api/goals`: validate `title` (1..200), `description` (0..2000), `pillar_id`, `status` (default `'active'`), `target_date`, `estimated_minutes` (1..1440), `timebox_minutes` (1..1440), `is_sprint_50` (bool: when true defaults `estimated_minutes=60`, `timebox_minutes=50`), `progress_override` (0..100), `metric_current` (`>=0`), `metric_target` (`>0`, `0.001..1e9`), `metric_unit` (0..40), optional `milestones` list (max 50 items; each a non-empty string or `{title, is_completed?}`). Insert goal + initial milestones in one `with conn:` transaction; return `201 {"goal": ...}`.
       - `PATCH /api/goals/<id>`: partial updates including `beat_timebox`; transitions `status -> 'completed'` set `completed_at = utc_now_iso()`, reopening clears `completed_at = None`; toggling `is_sprint_50` sets/clears `timebox_minutes=50`. Return `200 {"goal": ...}`.
       - `DELETE /api/goals/<id>`: verify exists (`404`), delete inside `with conn:`, return `200 {"deleted": True, "id": goal_id}`.
       - `POST /api/goals/<id>/milestones`: verify goal exists (`404`), validate `title` (1..200), `is_completed` (bool), `sort_order` (0..10000, default max+1), insert milestone, return `201 {"milestone": ..., "goal": ...}`.
       - `PATCH /api/milestones/<id>`: partial update (`title`, `is_completed`, `sort_order`), update `completed_at` on completion flip, return `200 {"milestone": ..., "goal": ...}`.
       - `POST /api/milestones/<id>/toggle`: flip `is_completed` & `completed_at`, return `200 {"milestone": ..., "goal": ...}`.
       - `DELETE /api/milestones/<id>`: verify exists (`404`), delete milestone, return `200 {"deleted": True, "id": milestone_id, "goal": updated_goal}`.
    2. **Bookshelf**:
       - `GET /api/books`: parse `status` (`all|to_read|reading|completed|paused`), `pillar_id`, `q`, `date`. Fetch books + `summarize_books`. Return `200 {"books": books, "summary": summary}`.
       - `GET /api/books/<id>`: return `200 {"book": book}` or `404`.
       - `POST /api/books`: validate `title` (1..200), `author` (0..150), `status` (default `'to_read'`), `total_pages` (0..50000, default 0), `current_page` (0..50000, default 0; reject if `total_pages > 0 and current_page > total_pages`), `pillar_id`, `cover_color` (`validate_hex_color`, default `'#6366f1'`), `rating` (1..5 or None), `takeaways` (0..5000), `started_date`, `completed_date`. Auto-populate `started_date`/`completed_date` on `reading`/`completed` and set `current_page = total_pages` when created as `completed` with `total_pages > 0` and `current_page == 0`. Return `201 {"book": ...}`.
       - `PATCH /api/books/<id>`: partial updates with `current_page <= total_pages` validation (when `total_pages > 0`), status transitions (`to_read->reading` sets `started_date`; `->completed` sets `completed_date` and fills `current_page=total_pages` if `total_pages > 0` and `current_page` wasn't explicitly sent; reopening clears `completed_date=None`). Return `200 {"book": ...}`.
       - `POST /api/books/<id>/progress`: body `{delta_pages?, current_page?, date?, note?}`.
         - Require at least one of `delta_pages` (1..5000) or `current_page` (0..50000).
         - Compute `new_page` (if `delta_pages`: if `total_pages > 0 and old_page >= total_pages`, raise `BadRequestError("validation_error", f"Book is already at total_pages ({total_pages}/{total_pages}).")`; clamp `min(total_pages, old_page + delta_pages)` when `total_pages > 0`; if `current_page`: verify `<= total_pages` when `total_pages > 0`).
         - Update `books` (`current_page`, `started_date = COALESCE(started_date, log_date)`, auto-promote `to_read -> reading`, and if `total_pages > 0 and new_page >= total_pages` set `status = 'completed'`, `completed_date = COALESCE(completed_date, log_date)`).
         - If `pages_added = max(0, new_page - old_page) > 0`, insert row into `book_logs`.
         - Return `200 {"book": updated_book, "log": serialized_log_or_none}`.
       - `DELETE /api/books/<id>`: verify exists (`404`), delete book, return `200 {"deleted": True, "id": book_id}`.
    3. **Wants / Wishlist**:
       - `GET /api/wants`: parse `status` (`all|waiting|approved|purchased|archived`), `category` (string), `priority` (`all|low|medium|high`), `pillar_id`, `ready_only` (bool), `q`, `date`. Return `200 {"wants": wants, "summary": summarize_wants(wants)}`.
       - `POST /api/wants`: validate `title` (1..200), `category` (1..60, default `'General'`), `pillar_id`, `estimated_cost` (`validate_float_range(..., 0.0, 10_000_000.0, allow_none=True)`), `currency` (1..10, default `'USD'`), `priority` (`low|medium|high`, default `'medium'`), `why_note` (0..1000), `cooling_off_date`, `status` (`waiting|approved|purchased|archived`, default `'waiting'`), `reward_goal_id` (FK to `goals`), `purchased_date`. Auto-set `purchased_date = today_local_date()` if `status == 'purchased'` and `purchased_date is None`. Return `201 {"want": ...}`.
       - `PATCH /api/wants/<id>`: partial updates; transitions `-> purchased` set `purchased_date` if null; leaving `purchased` clears `purchased_date = None`. Return `200 {"want": ...}`.
       - `DELETE /api/wants/<id>`: verify exists (`404`), delete want, return `200 {"deleted": True, "id": want_id}`.

    AVOID: Duplicating query/serialization logic from `growth_metrics.py` inside `routes_growth.py`; AVOID allowing `current_page > total_pages` when `total_pages > 0`; AVOID raising `500` on invalid FKs or bad payloads.
    USE: `validate_allowed_keys`, `validate_str`, `validate_int_range`, `validate_float_range`, `validate_enum`, `validate_iso_date`, `validate_optional_fk`, `validate_hex_color`.
  </action>
  <verify>
    python3 -c "import backend.routes_growth as rg; assert callable(rg.dispatch_growth_route); print('routes_growth import OK')"
  </verify>
  <done>
    backend/routes_growth.py compiles cleanly and implements all Goals, Milestones, Bookshelf, and Wants endpoints with strict validation and atomic SQLite transactions.
  </done>
</task>

<task type="auto">
  <name>Wire dispatch_growth_route into backend/server.py and remove stub GET /api/goals from backend/routes_cockpit.py</name>
  <files>
    backend/server.py
    backend/routes_cockpit.py
  </files>
  <action>
    Connect `backend/routes_growth.py` cleanly into `backend/server.py` and remove the obsolete read-only `_handle_get_goals` stub from `backend/routes_cockpit.py` so `/api/goals` has a single authoritative handler.

    Steps:
    1. In `backend/server.py`:
       - Import `dispatch_growth_route` from `backend.routes_growth`.
       - In `_dispatch`, call `if dispatch_growth_route(self, conn, method, path, query): return` alongside `dispatch_cockpit_route`.
    2. In `backend/routes_cockpit.py`:
       - Remove the Phase 2 read-only `/api/goals` dispatch branch (`if path == "/api/goals" and method == "GET":`), `_handle_get_goals`, `_serialize_goal`, and unused `_GOAL_STATUSES` (since `routes_growth.py` now owns all `/api/goals*` endpoints).

    AVOID: Leaving two competing `/api/goals` handlers across `routes_growth.py` and `routes_cockpit.py`.
    USE: Clean single dispatch responsibility per module.
  </action>
  <verify>
    python3 -c "import json, tempfile, threading, urllib.request, pathlib; from backend.server import create_app_server; d = tempfile.TemporaryDirectory(); srv = create_app_server('127.0.0.1', 0, pathlib.Path(d.name)/'g.db', quiet=True); t = threading.Thread(target=srv.serve_forever, daemon=True); t.start(); port = srv.server_address[1]; base = f'http://127.0.0.1:{port}'; req = lambda m, p, b=None: json.loads(urllib.request.urlopen(urllib.request.Request(base+p, data=(json.dumps(b).encode() if b else None), headers={'Content-Type':'application/json'}, method=m)).read()); g = req('POST','/api/goals',{'title':'Launch SOURAI v3','is_sprint_50':True,'milestones':['Design','Build']})['goal']; bk = req('POST','/api/books',{'title':'Deep Work','author':'Cal Newport','total_pages':300,'status':'reading'})['book']; bp = req('POST',f\"/api/books/{bk['id']}/progress\",{'delta_pages':25})['book']; wn = req('POST','/api/wants',{'title':'Desk Lamp','category':'Tech & Gear','estimated_cost':80,'reward_goal_id':g['id']})['want']; assert g['milestones_total']==2 and bp['current_page']==25 and wn['reward_goal_id']==g['id']; srv.shutdown(); srv.server_close(); d.cleanup(); print('Growth API smoke OK')"
  </verify>
  <done>
    server.py dispatches all Phase 3 routes to routes_growth.py cleanly, and Goals, Milestones, Bookshelf, and Wants round-trip through live HTTP + SQLite.
  </done>
</task>

<task type="auto">
  <name>Upgrade backend/suggestions.py with live Phase 3 recommendations for goals, bookshelf, wants, and today</name>
  <files>
    backend/suggestions.py
  </files>
  <action>
    Upgrade `backend/suggestions.py` (`REQ-16`) to compute live date-aware SQLite suggestions for `goals`, `bookshelf`, `wants` (and optionally surface a sprint goal in `today` when no sprint task exists), preserving ALL existing Phase 1 & Phase 2 contracts and tests.

    Steps:
    1. In `_collect_context(conn, target_date)` inside `backend/suggestions.py`:
       - Import `fetch_goals`, `fetch_books`, `fetch_wants` from `backend.growth_metrics` (no circular import because `growth_metrics` does not import `suggestions`!).
       - Collect:
         - `goals_active`: `fetch_goals(conn, target_date, status="active")`
         - `behind_goal`: first active goal where `is_overdue` or (`target_date` within next 7 days and `progress_pct < 100`)
         - `next_sprint_goal`: first active goal where `is_sprint_50` and `not beat_timebox`
         - `reading_books_list`: `fetch_books(conn, target_date, status="reading")`
         - `to_read_books_list`: `fetch_books(conn, target_date, status="to_read")`
         - `wants_active`: `fetch_wants(conn, target_date)` filtered to `status in ("waiting", "approved")`
         - `ready_cooling_want`: first want where `status == "waiting"` and `is_cooling_off_complete`
         - `unlocked_reward_want`: first want where `status in ("waiting", "approved")` and `is_reward_unlocked`
         - `next_cooling_want`: first want where `status == "waiting"` and `cooling_off_days_left is not None and cooling_off_days_left > 0` (sorted ascending by `cooling_off_days_left`)
    2. Implement `_goals_suggestions(ctx)`, `_bookshelf_suggestions(ctx)`, and `_wants_suggestions(ctx)` (always returning at least 2 items per section with all 8 required Phase 1 keys and `action_section in VALID_SECTIONS`):
       - **`goals`**:
         - If `next_sprint_goal` exists: suggest `'Launch 50m sprint on goal: "{title}"'` (`badge="50-Min Sprint"`, `priority="high"`, `action_label="Start 50m Sprint"`, `action_section="today"`, `action_intent="start_goal_sprint"`, `action_target_id=next_sprint_goal["id"]`).
         - If `behind_goal` exists: highlight overdue or approaching `target_date` + milestone completion (`progress_pct%`), `action_label="Review Milestones"`, `action_section="goals"`.
         - If `unlocked_reward_want` exists: remind user their completed goal unlocked a wishlist reward (`action_section="wants"`).
         - Otherwise / additionally: show active goal progress or empty-state nudge to create a pillar goal with milestones & optional 50m sprint flag.
       - **`bookshelf`**:
         - Find first active book in `reading_books_list` with `pages_read_today == 0` (if any): high-priority `'Log today\'s pages for "{title}"'` showing `{current_page}/{total_pages}` pages (`badge="Reading Now"`, `priority="high"`, `action_label="Log +Pages"`, `action_section="bookshelf"`, `action_intent="focus_book"`, `action_target_id=book["id"]`).
         - Else if `reading_books_list` non-empty (already logged pages today): celebrate `{pages_read_today}p` logged today + show `pages_per_day` pace / estimated finish date.
         - Else if `to_read_books_list` non-empty: invite promoting `to_read_books_list[0]["title"]` to Reading Now (`action_intent="focus_book"`, `action_target_id=to_read_books_list[0]["id"]`).
         - Always include a second item pairing reading blocks with Mind & Reading focus sessions (`action_section="today"` or `"progress"`).
       - **`wants`**:
         - If `unlocked_reward_want` exists: `'Goal completed! Reward unlocked: "{title}"'` (`badge="Reward Unlocked"`, `priority="high"`, `action_label="Review Reward"`, `action_section="wants"`, `action_intent="focus_want"`, `action_target_id=unlocked_reward_want["id"]`).
         - If `ready_cooling_want` exists: `'Cooling-off complete for "{title}"'` (`badge="Ready to Decide"`, `priority="high"`, `action_label="Review Want"`, `action_section="wants"`, `action_intent="focus_want"`, `action_target_id=ready_cooling_want["id"]`).
         - Else if `next_cooling_want` exists: show `{cooling_off_days_left}d` left in cooling-off for `"{title}"` (`badge="Cooling-Off"`, `priority="medium"`, `action_section="wants"`, `action_intent="focus_want"`, `action_target_id=next_cooling_want["id"]`).
         - Always include goal-reward / intentional spending guidance as second item when needed so `>= 2` items are always returned.
       - **`today`**:
         - Keep ALL existing Phase 2 suggestion IDs and behaviors untouched (`today-office-50-10`, `today-office-complete`, `today-overdue-triage`, `today-launch-sprint-50`, `today-open-tasks`, `today-grooming-remaining`, `today-missing-checkin`) so Phase 2 tests pass identically; if neither `overdue_tasks > 0` nor `next_sprint_task` nor `open_tasks > 0`, and `next_sprint_goal` exists, surface `next_sprint_goal` (`action_intent="start_goal_sprint"`, `action_target_id=next_sprint_goal["id"]`)!

    AVOID: Modifying existing Phase 2 suggestion IDs (`today-office-50-10`, `today-launch-sprint-50`, `today-grooming-remaining`, `today-missing-checkin`, `habits-tod-progress`) that Phase 2 tests assert directly; AVOID returning fewer than 2 items for any section or using an `action_section` outside `VALID_SECTIONS`.
    USE: Existing `_item(...)` constructor and deterministic `target_date` filtering.
  </action>
  <verify>
    python3 -c "import json, tempfile, threading, urllib.request, pathlib; from backend.server import create_app_server; d = tempfile.TemporaryDirectory(); srv = create_app_server('127.0.0.1', 0, pathlib.Path(d.name)/'sug.db', quiet=True); t = threading.Thread(target=srv.serve_forever, daemon=True); t.start(); port = srv.server_address[1]; base = f'http://127.0.0.1:{port}'; req = lambda m, p, b=None: json.loads(urllib.request.urlopen(urllib.request.Request(base+p, data=(json.dumps(b).encode() if b else None), headers={'Content-Type':'application/json'}, method=m)).read()); g = req('POST','/api/goals',{'title':'Finish Spec','is_sprint_50':True,'status':'active'})['goal']; req('POST','/api/books',{'title':'Clean Code','status':'reading','total_pages':400}); req('POST','/api/wants',{'title':'Mechanical Keyboard','cooling_off_date':'2026-12-01','status':'waiting'}); sg = req('GET','/api/suggestions?section=goals&date=2026-12-09')['suggestions']; sb = req('GET','/api/suggestions?section=bookshelf&date=2026-12-09')['suggestions']; sw = req('GET','/api/suggestions?section=wants&date=2026-12-09')['suggestions']; assert any(i.get('action_intent')=='start_goal_sprint' for i in sg) and any(i.get('action_intent')=='focus_book' for i in sb) and any(i.get('action_intent')=='focus_want' for i in sw); srv.shutdown(); srv.server_close(); d.cleanup(); print('Phase 3 live suggestions OK')"
  </verify>
  <done>
    /api/suggestions returns live date-aware recommendations for goals, bookshelf, and wants alongside intact Phase 1/2 rules.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] All Goals, Milestones, Bookshelf, and Wants REST endpoints work end-to-end against SQLite.
- [ ] `backend/suggestions.py` generates live Phase 3 recommendations for `goals`, `bookshelf`, and `wants` with valid `action_intent`s.
- [ ] Zero duplicate `/api/goals` routing and zero external Python dependencies.

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] Phase 3 REST endpoints and live suggestions verified via live HTTP smoke checks
