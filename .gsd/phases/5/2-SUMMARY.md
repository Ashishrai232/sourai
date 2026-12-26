---
phase: 5
plan: 2
completed_at: 2026-12-26T08:45:32Z
duration_minutes: 2
---

# Summary: Plan 5.2 — Backend Optional Starter Self-Grooming & Growth Templates Engine (`REQ-15`)

## Results
- 2/2 tasks completed
- All verifications passed (plan `<verify>` checks + edge-case assertions)
- Zero external pip dependencies introduced (Python 3.12 stdlib + existing `backend.db` / `backend.validation`)
- Default DB bootstrapping (`init_db` / `seed_defaults`) left untouched — starter packs remain strictly optional

## Tasks Completed
| Task | Description | Commit | Status |
|------|-------------|--------|--------|
| 1 | Define the 3 curated starter packs, pillar fallback resolver, and `list_templates()` | `7c1d03b` | ✅ |
| 2 | Implement idempotent transactional `apply_templates()` | `8270da9` | ✅ |

## Deviations Applied
- [Rule 2 - Missing Critical] Added `_ALLOWED_TITLE_TABLES` allowlist guard inside `_find_by_title()` to prevent accidental table-name interpolation if reused.
- [Rule 2 - Missing Critical] Rejected bare strings and non-list/tuple values in `_validate_pack_ids()` (in addition to `None`, empty lists, non-string items, and unknown IDs).

## Files Changed
- `backend/templates.py` — Created optional starter templates module exporting `STARTER_PACKS`, `STARTER_PACK_IDS`, `list_templates`, and `apply_templates` with frozen dataclass definitions for 3 curated packs (`grooming_daily`, `office_sprint_starter`, `mind_reading_starter`), dynamic pillar slug resolution with active/any/`None` fallback, read-only case/whitespace-insensitive state inspection, and single-transaction idempotent installation linking milestones, tasks, and reward wants to newly created or pre-existing goals.

## Must-Haves Confirmed
- Three curated starter packs exist and are never auto-seeded on DB init (`habits=0`, `goals=0`, `tasks=0`, `books=0`, `wants=0` after `init_db`).
- `list_templates(conn, target_date)` accurately reports metadata, `item_counts`, `preview_items`, `items_total`, `items_existing`, `is_applied`, `total_packs`, and `applied_packs` without modifying SQLite.
- `apply_templates(conn, pack_ids, target_date)` handles renamed/deactivated/deleted pillars cleanly, deduplicates `pack_ids`, links template milestones/tasks/wants to matching goal IDs, and is strictly idempotent on repeated calls.

## Verification
- Task 1 `<verify>` (`list_templates` on fresh DB): ✅ Passed — `TEMPLATES_LIST_OK [('grooming_daily', 6), ('office_sprint_starter', 7), ('mind_reading_starter', 8)]`
- Task 2 `<verify>` (`apply_templates` idempotency): ✅ Passed — `TEMPLATES_APPLY_OK {'habits': 7, 'goals': 2, 'milestones': 6, 'tasks': 3, 'books': 2, 'wants': 1} 21`
- Edge-case verification (zero auto-seed, 6 invalid input `BadRequestError` checks, `pack_ids` deduplication, case/whitespace-insensitive pre-existing goal matching & child linking, deactivated/deleted/empty pillar fallback, item-level pillar override, reward want `cooling_off_date` offset `2027-01-09`): ✅ Passed — `EDGE_CASES_ALL_OK`

## Deferred
None.
