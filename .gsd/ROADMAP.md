---
milestone: v1.0
version: 0.1.0
updated: 2026-12-08T12:27:00+05:30
---

# Roadmap

> **Current Phase:** 5 - JSON Backup/Restore, Starter Templates & End-to-End Polish
> **Status:** Planned (Ready to execute)

## Must-Haves (from SPEC)

- [ ] On-disk SQLite persistence (`./data/organizer.db`) + local API + JSON backup/restore
- [ ] Daily Cockpit with To-Dos, Self-Grooming Habits (Morning/Afternoon/Evening), Mood/Energy, and linked Focus Timer
- [ ] Goals + Milestones, Visual Bookshelf, and Intentional Wants/Wishlist
- [ ] Daily, Weekly, Monthly, and Yearly Graph Views (bars, trend lines, completion rings, 365-day heatmap)

---

## Phases

### Phase 1: Foundation, Local-First SQLite DB & App Shell
**Status:** ✅ Complete
**Objective:** Scaffold **SOURAI** (React + TypeScript + Vite + Tailwind frontend) and Python 3.12 local REST API backed by versioned on-disk SQLite (`./data/organizer.db`), plus the responsive navigation shell, dark/light theme, accent customization, contextual Suggestion Bar slot, and `./start.sh` unified launcher.
**Requirements:** REQ-01, REQ-02, REQ-16 (scaffold), NFR-01, NFR-02
**Plans:**
- [x] `1-PLAN.md` (Wave 1): Versioned SQLite schema, Python 3.12 REST API, and unittest suite
- [x] `2-PLAN.md` (Wave 1): SOURAI React/TS/Vite/Tailwind scaffold, typed API client, and 7-section responsive AppShell
- [x] `3-PLAN.md` (Wave 2): SuggestionBar, Settings & Life Pillars CRUD, `./start.sh` launcher, and E2E verification

---

### Phase 2: Today Cockpit, To-Dos, Self-Grooming Habits & Focus Timer
**Status:** ✅ Complete
**Depends on:** Phase 1
**Objective:** Build the daily execution cockpit: 1-tap To-Do CRUD, Morning/Afternoon/Evening self-grooming & habit tracker with forgiving weekly streaks, daily mood/energy check-in, linked Focus Timer with dedicated **Office 50-10 mode** (5-hour daily target + reminders) and **50-min sprint challenges**, plus live Suggestion Bar rules.
**Requirements:** REQ-03, REQ-04, REQ-05, REQ-06, REQ-16, REQ-17, REQ-18
**Plans:**
- [x] `1-PLAN.md` (Wave 1): Schema v2 migration, forgiving streak engine, Phase 2 Cockpit REST API, and live date-aware suggestions
- [x] `2-PLAN.md` (Wave 1): Phase 2 TypeScript domain types, typed API client, and persistent Focus Timer / Office 50-10 hook
- [x] `3-PLAN.md` (Wave 2): Backend unittest integration suite for schema v2, To-Dos, habits, Office 50-10, 50m sprints, check-ins, and suggestions
- [x] `4-PLAN.md` (Wave 2): Habits & Self-Grooming tracker UI, Today Routines card, and 1-tap Mood & Energy check-in card
- [x] `5-PLAN.md` (Wave 2): To-Do CRUD & 50m sprint launcher panel, Focus Timer & Office 50-10 panel, and cross-section MiniTimerBar
- [x] `6-PLAN.md` (Wave 3): Today Cockpit assembly, App/AppShell/SuggestionBar/Settings wiring, and full-stack E2E + build verification

---

### Phase 3: Goals, Visual Bookshelf & Wants (Wishlist)
**Status:** ✅ Complete
**Depends on:** Phase 2
**Objective:** Implement Goals & Milestones (linked to tasks/habits + 50-min sprints), the visual Bookshelf (To-Read/Reading/Completed, `+pages` quick logger, pace, takeaways), and the Wants/Wishlist module with priority, reward goal links, and cooling-off dates.
**Requirements:** REQ-07, REQ-08, REQ-09, REQ-16, REQ-18
**Plans:**
- [x] `1-PLAN.md` (Wave 1): Schema v3 migration, validation extensions, growth metrics engine, and goal sprint completion hook
- [x] `2-PLAN.md` (Wave 1): Phase 3 TypeScript contracts, typed API client, and Focus Timer goal sprint support
- [x] `3-PLAN.md` (Wave 2): Phase 3 REST API (`routes_growth.py`), server routing wiring, and live growth suggestions
- [x] `4-PLAN.md` (Wave 2): Goals & Milestones Manager UI with automatic progress and 50-min sprint launch
- [x] `5-PLAN.md` (Wave 2): Visual Bookshelf Tracker UI with `+pages` logging, pace, ETA, rating, and takeaways
- [x] `6-PLAN.md` (Wave 2): Intentional Wants / Wishlist Tracker UI with cooling-off countdown and reward goal linkage
- [x] `7-PLAN.md` (Wave 3): Phase 3 backend integration tests for Goals, Bookshelf, Wants, Suggestions, and restart durability
- [x] `8-PLAN.md` (Wave 3): `App.tsx` Phase 3 module wiring, cross-module sync, `SuggestionBar` intents, and `SectionPreview` cleanup
- [x] `9-PLAN.md` (Wave 4): Extended `verify_stack.py` E2E verification and full empirical backend/frontend quality gate

---

### Phase 4: Progress Analytics & Graph Views (Daily / Weekly / Monthly / Yearly)
**Status:** ✅ Complete
**Depends on:** Phase 3
**Objective:** Build SQL-backed aggregation endpoints and interactive Recharts + custom 365-day SVG heatmap views covering Daily, Weekly, Monthly, and Yearly progress across tasks, self-grooming consistency, focus minutes, reading pace, and mood trends.
**Requirements:** REQ-10, REQ-11, REQ-12, REQ-13, REQ-16, NFR-01
**Plans:**
- [x] `1-PLAN.md` (Wave 1): Schema v4 analytics indexes, `backend/analytics.py` multi-horizon SQL aggregation engine, and `test_api_and_db.py` updates
- [x] `2-PLAN.md` (Wave 1): Phase 4 TypeScript analytics contracts, typed `api.getAnalytics` client helper, and shared chart/date utilities
- [x] `3-PLAN.md` (Wave 2): `/api/analytics` REST dispatcher in `routes_analytics.py`, `server.py` wiring, and live analytics-driven Progress suggestions
- [x] `4-PLAN.md` (Wave 2): `DailyAnalyticsView` (`REQ-10`) and `WeeklyAnalyticsView` (`REQ-11`) modular Recharts & SVG components
- [x] `5-PLAN.md` (Wave 2): Custom 365-day `ActivityHeatmap365` SVG matrix, `MonthlyAnalyticsView` (`REQ-12`), and `YearlyAnalyticsView` (`REQ-13`)
- [x] `6-PLAN.md` (Wave 3): `ProgressView` container with period navigation & drill-down, `App.tsx` full wiring, and `SectionPreview.tsx` cleanup
- [x] `7-PLAN.md` (Wave 3): Comprehensive `backend/tests/test_phase4_analytics.py` integration, suggestion, and `<150ms` multi-year `NFR-01` benchmark suite
- [x] `8-PLAN.md` (Wave 4): Extended `scripts/verify_stack.py` Phase 4 E2E verification across restart and full empirical quality gate

---

### Phase 5: JSON Backup/Restore, Starter Templates & End-to-End Polish
**Status:** 🔄 Planned (Ready to execute)
**Depends on:** Phase 4
**Objective:** Add 1-click full JSON export & validated import/restore, optional starter self-grooming templates for zero-state onboarding, keyboard shortcuts, and full end-to-end verification.
**Requirements:** REQ-14, REQ-15, REQ-16, NFR-03, NFR-04
**Plans:**
- [ ] `1-PLAN.md` (Wave 1): Backend 12-table JSON backup export, strict v1–v4 validator, and atomic restore engine
- [ ] `2-PLAN.md` (Wave 1): Backend optional idempotent starter self-grooming, Office 50-10, and reading templates engine
- [ ] `3-PLAN.md` (Wave 1): Phase 5 TypeScript contracts, backup/template API client methods, and keyboard shortcuts hook + modal
- [ ] `4-PLAN.md` (Wave 2): Backup & templates REST router, `server.py` header/size-cap wiring, and additive live suggestions
- [ ] `5-PLAN.md` (Wave 2): `DataBackupCard`, `StarterTemplatesCard`, and `SettingsView` integration with scroll anchors
- [ ] `6-PLAN.md` (Wave 3): `AppShell` shortcuts/a11y polish, zero-state template CTAs, and `App.tsx` full Phase 5 & restore wiring
- [ ] `7-PLAN.md` (Wave 3): Backend integration suite for backup round-trip, rollback, v1 compat, templates, and suggestions
- [ ] `8-PLAN.md` (Wave 4): Extended `scripts/verify_stack.py` E2E checks and full Milestone v1.0 quality gate

---

## Progress Summary

| Phase | Status | Plans | Complete |
|-------|--------|-------|----------|
| 1 - Foundation & DB | ✅ | 3/3 | 2026-12-08 |
| 2 - Cockpit, Habits & Timer | ✅ | 6/6 | 2026-12-08 |
| 3 - Goals, Books & Wants | ✅ | 9/9 | 2026-12-09 |
| 4 - Analytics & Graph Views | ✅ | 8/8 | 2026-12-18 |
| 5 - Backup, Templates & Polish | ⬜ | 0 | — |
