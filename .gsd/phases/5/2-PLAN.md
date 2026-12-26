---
phase: 5
plan: 2
wave: 1
depends_on: []
files_modified:
  - backend/templates.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "backend/templates.py defines 3 curated, practical starter packs (Morning & Evening Self-Grooming Routine, Office 50-10 Starter Sprint + Daily Tasks, Mind & Reading Starter Pack) without auto-seeding new databases."
    - "list_templates(conn, target_date) reports accurate metadata, item breakdowns, existing counts, and is_applied status for each pack using read-only queries."
    - "apply_templates(conn, pack_ids, target_date) resolves pillar slugs with safe fallback to the first active pillar, inserts missing items inside a single transaction, links template tasks/wants to their template goals cleanly, and is strictly idempotent (zero duplicates on re-apply)."
  artifacts:
    - "backend/templates.py exports STARTER_PACK_IDS, list_templates, and apply_templates."
  key_links:
    - "backend/templates.py reuses BadRequestError, today_local_date, validate_iso_date from backend/validation.py and utc_now_iso from backend/db.py."
---

# Plan 5.2: Backend Optional Starter Self-Grooming & Growth Templates Engine (`REQ-15`)

## Objective
Implement `backend/templates.py` to provide optional, curated, idempotent starter packs (Self-Grooming Morning/Evening routines, Office 50-10 starter sprints/tasks, and Mind & Reading pack) that eliminate blank zero-state friction without modifying default DB bootstrapping or duplicating items on repeated installs.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- .gsd/RESEARCH.md
- backend/config.py
- backend/db.py
- backend/validation.py
- backend/migrations/001_initial_schema.sql
- backend/migrations/003_phase3_growth.sql

## Tasks

<task type="auto">
  <name>Define the 3 curated starter packs, pillar fallback resolver, and list_templates()</name>
  <files>
    backend/templates.py
  </files>
  <action>
    Create `backend/templates.py` using pure Python stdlib plus `backend.db.utc_now_iso` and `backend.validation.{BadRequestError, today_local_date, validate_iso_date}`.

    Steps:
    1. Define `STARTER_PACKS` (tuple of typed pack definitions, plus `STARTER_PACK_IDS` tuple):
       - **`grooming_daily`** — *"Morning & Evening Self-Grooming Routine"* (category `"self-grooming"`, pillar slug `"self-grooming-style"`, icon `"sparkles"`):
         6 habits:
         - Morning: `"Cleanse, Vitamin C & SPF 50"` (`is_grooming=1`, `weekly_target=6`, `streak_freezes=1`, desc `"Quick morning skincare shield before starting the day"`)
         - Morning: `"Oral care & cold water rinse"` (`is_grooming=1`, `weekly_target=7`, `streak_freezes=1`, desc `"Brush, floss/rinse, and refresh face"`)
         - Morning: `"Hydrate 500ml water & posture check"` (`is_grooming=0`, `weekly_target=6`, `streak_freezes=1`, desc `"Start hydrated with shoulders relaxed"`, pillar `"health-fitness"`)
         - Afternoon: `"Midday freshen-up, lip balm & posture reset"` (`is_grooming=1`, `weekly_target=5`, `streak_freezes=1`, desc `"5-minute grooming and screen break between focus blocks"`)
         - Evening: `"Night cleanse & moisturizer"` (`is_grooming=1`, `weekly_target=6`, `streak_freezes=1`, desc `"Wash off the day and lock in hydration before sleep"`)
         - Evening: `"Outfit & grooming prep for tomorrow"` (`is_grooming=1`, `weekly_target=5`, `streak_freezes=1`, desc `"Lay out clothes and essentials to remove morning friction"`)
       - **`office_sprint_starter`** — *"Office 50-10 Starter Sprint + Daily Tasks"* (category `"focus"`, pillar slug `"work-focus"`, icon `"timer"`):
         - 1 goal: `"Build a 5-hour Office 50-10 deep work streak"` (`status="active"`, `target_date_offset_days=14`, `estimated_minutes=60`, `timebox_minutes=50`, 3 milestones: `"Complete first 3 Office 50-10 cycles in one day"`, `"Hit a full 5/5 Office 50-10 day"`, `"Log 3 consecutive weekday target-met days"`)
         - 3 tasks:
           - `"Clear top priority deep-work block"` (`priority="urgent"`, `due_offset_days=0`, `scheduled_offset_days=0`, `estimated_minutes=60`, `timebox_minutes=50`, links to the pack's goal)
           - `"Inbox & weekly plan triage"` (`priority="high"`, `due_offset_days=0`, `scheduled_offset_days=0`, `estimated_minutes=60`, `timebox_minutes=50`, notes `"Batch process messages and lock next actions in 50 mins"`)
           - `"Review tomorrow's top 3 priorities"` (`priority="medium"`, `due_offset_days=0`, `scheduled_offset_days=0`, notes `"End-of-day shutdown review so tomorrow starts focused"`)
       - **`mind_reading_starter`** — *"Mind & Reading Starter Pack"* (category `"growth"`, pillar slug `"mind-reading"`, icon `"book-open"`):
         - 1 habit: `"Read 15 pages before sleep"` (`time_of_day="evening"`, `weekly_target=5`, `streak_freezes=1`, `is_grooming=0`, desc `"Phone-free evening wind-down reading block"`)
         - 1 goal: `"Read 12 high-impact books this year"` (`status="active"`, `metric_current=0.0`, `metric_target=12.0`, `metric_unit="books"`, 3 milestones: `"Finish first book with 3 key takeaways"`, `"Build a 7-day daily reading streak"`, `"Complete 3 books across 3 pillars"`)
         - 2 books (`status="to_read"`):
           - `"Atomic Habits"` by `"James Clear"` (`total_pages=320`, `cover_color="#6366f1"`)
           - `"Deep Work"` by `"Cal Newport"` (`total_pages=304`, `cover_color="#06b6d4"`)
         - 1 want (`status="waiting"`):
           - `"Minimalist desk reading lamp"` (`category="lifestyle"`, `priority="medium"`, `cooling_off_offset_days=14`, `why_note="Warm focused evening light for phone-free reading"`, links `reward_goal_id` to the reading goal)
    2. Implement `_resolve_pillar_id(conn: sqlite3.Connection, preferred_slug: str) -> int | None` that looks up active pillars by `slug`, falls back to the first active pillar ordered by `sort_order ASC, id ASC`, and falls back to any pillar or `None` if empty.
    3. Implement read-only `_inspect_pack_state(conn, pack)` checking existing rows by case-insensitive normalized keys (`LOWER(TRIM(title))` for habits/goals/tasks/wants, `LOWER(TRIM(title)) + LOWER(TRIM(author))` for books, `goal_id + LOWER(TRIM(title))` for milestones) so `list_templates(conn, target_date=None)` returns:
       `{"date": resolved_date, "packs": [...], "total_packs": 3, "applied_packs": int}` where each pack includes `id`, `title`, `description`, `category`, `icon`, `pillar_slug`, `item_counts` (`habits`, `goals`, `milestones`, `tasks`, `books`, `wants`), `preview_items` (short list of titles for UI display), `items_total`, `items_existing`, `is_applied` (`items_existing >= items_total`).

    AVOID: Auto-running `apply_templates` inside `seed_defaults()` or `init_db()` because starter templates must remain strictly optional (per `SPEC.md` and `RESEARCH.md`).
    AVOID: Hardcoding numeric `pillar_id` values (`1..5`) because users can rename, reorder, or delete default pillars in Settings.
  </action>
  <verify>
    python3 -c "import tempfile; from pathlib import Path; from backend.db import init_db, get_connection; from backend.templates import STARTER_PACK_IDS, list_templates; d = tempfile.TemporaryDirectory(); p = Path(d.name)/'t.db'; init_db(p); c = get_connection(p); res = list_templates(c, '2026-12-26'); c.close(); assert len(res['packs'])==3 and tuple(x['id'] for x in res['packs'])==STARTER_PACK_IDS and res['applied_packs']==0 and all(x['items_existing']==0 and not x['is_applied'] for x in res['packs']); print('TEMPLATES_LIST_OK', [(x['id'], x['items_total']) for x in res['packs']]); d.cleanup()"
  </verify>
  <done>
    `list_templates` returns all 3 packs with accurate counts, preview items, and `is_applied: False` on a fresh database without mutating any table.
  </done>
</task>

<task type="auto">
  <name>Implement idempotent transactional apply_templates()</name>
  <files>
    backend/templates.py
  </files>
  <action>
    Add `apply_templates(conn: sqlite3.Connection, pack_ids: list[str] | None = None, target_date: str | None = None) -> dict[str, Any]` to `backend/templates.py`.

    Steps:
    1. Validate `target_date` via `validate_iso_date` (default `today_local_date()`).
    2. Validate `pack_ids`: if `None`, raise `BadRequestError("validation_error", "Specify pack_ids or apply_all=true.")`; reject empty lists, non-strings, or unknown pack IDs with `BadRequestError("validation_error", ...)`. Deduplicate while preserving order.
    3. Compute `base_dt = date.fromisoformat(resolved_date)` and `now = utc_now_iso()`.
    4. Inside a single `with conn:` transaction, for each selected pack:
       - Resolve pillar IDs dynamically via `_resolve_pillar_id`.
       - Track `created` and `skipped` counters for `habits`, `goals`, `milestones`, `tasks`, `books`, `wants`.
       - Insert habits only if no habit exists with `LOWER(TRIM(title)) = LOWER(?)` (assign `sort_order` cleanly after current max).
       - Insert goals only if no goal exists with `LOWER(TRIM(title)) = LOWER(?)`; capture `goal_id` whether newly inserted or already present so milestones, tasks, and reward wants link properly.
       - Insert milestones only if no milestone exists for `(goal_id, LOWER(TRIM(title)))`.
       - Insert tasks only if no task exists with `LOWER(TRIM(title)) = LOWER(?)` (linking `goal_id` when the template specifies `goal_ref`).
       - Insert books only if no book exists with `LOWER(TRIM(title)) = LOWER(?) AND LOWER(TRIM(author)) = LOWER(?)`.
       - Insert wants only if no want exists with `LOWER(TRIM(title)) = LOWER(?)` (linking `reward_goal_id` when the template specifies `reward_goal_ref`, setting `cooling_off_date = (base_dt + timedelta(days=offset)).isoformat()`).
    5. Return:
       `{"date": resolved_date, "applied_pack_ids": selected_ids, "created": created_counts, "skipped": skipped_counts, "created_total": sum(created_counts.values()), "skipped_total": sum(skipped_counts.values()), "packs": list_templates(conn, resolved_date)["packs"]}`.

    AVOID: Re-inserting habits/tasks/books when `apply_templates` is called multiple times, or failing when a user already created a matching goal title.
    USE: Existing row ID lookup on duplicate goal titles so child milestones/tasks/wants stay wired safely even on partial overlap.
  </action>
  <verify>
    python3 -c "import tempfile; from pathlib import Path; from backend.db import init_db, get_connection; from backend.templates import STARTER_PACK_IDS, apply_templates; d = tempfile.TemporaryDirectory(); p = Path(d.name)/'t.db'; init_db(p); c = get_connection(p); r1 = apply_templates(c, list(STARTER_PACK_IDS), '2026-12-26'); r2 = apply_templates(c, list(STARTER_PACK_IDS), '2026-12-26'); c.close(); assert r1['created_total'] > 0 and r1['skipped_total'] == 0; assert r2['created_total'] == 0 and r2['skipped_total'] == r1['created_total']; assert all(x['is_applied'] for x in r2['packs']); print('TEMPLATES_APPLY_OK', r1['created'], r2['skipped_total']); d.cleanup()"
  </verify>
  <done>
    First `apply_templates` creates all curated rows cleanly (with goal links intact), second apply creates `0` rows and skips every existing item, and all 3 packs report `is_applied: True`.
  </done>
</task>

## Must-Haves
- [ ] Three curated starter packs exist and are never auto-seeded on DB init.
- [ ] `list_templates` accurately reports pack previews and applied status without modifying SQLite.
- [ ] `apply_templates` handles renamed/deleted pillars cleanly and is strictly idempotent.

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] No regressions in tests
