---
milestone: v1.0
updated: 2026-12-08T12:27:00+05:30
---

# Requirements

## Overview

Functional and non-functional requirements derived from `.gsd/SPEC.md` for full traceability across the 5-phase GSD roadmap.

---

## Functional Requirements

| ID | Requirement | Source | Phase | Status |
|----|-------------|--------|-------|--------|
| REQ-01 | Local REST API backed by on-disk SQLite (`./data/organizer.db`) with schema for tasks, habits, habit_logs, focus_sessions, goals, milestones, books, wants, daily_checkins, settings | SPEC Goal 3 | 1 | Complete |
| REQ-02 | Responsive app shell with sidebar navigation, dark/light mode toggle, accent color picker, and Today Cockpit placeholder | SPEC Goal 1 | 1 | Complete |
| REQ-03 | To-Do CRUD (title, pillar/category, priority, due date, optional goal link, 1-tap complete) | SPEC Goal 1 | 2 | Complete |
| REQ-04 | Self-Grooming & Daily Habits tracker grouped by Morning/Afternoon/Evening with 1-tap checkoff and forgiving weekly streaks | SPEC Goal 1 | 2 | Complete |
| REQ-05 | Focus Timer (Pomodoro 25/5, 50/10, custom duration/stopwatch) with optional task/goal link and automatic session logging | SPEC Goal 1 | 2 | Complete |
| REQ-06 | Daily 1-tap Mood & Energy check-in + quick daily reflection note | SPEC Goal 1 | 2 | Complete |
| REQ-07 | Goals & Milestones manager across life pillars with automatic progress bar calculation | SPEC Goal 2 | 3 | Complete |
| REQ-08 | Bookshelf tracker (To-Read, Reading Now, Completed) with page progress bar, quick `+pages` log, reading pace, and takeaways | SPEC Goal 2 | 3 | Complete |
| REQ-09 | Wants / Wishlist tracker (category, cost, priority, "why", cooling-off target date, status) | SPEC Goal 2 | 3 | Complete |
| REQ-10 | Daily Analytics view: completion ring, focus blocks bar, grooming/habit breakdown, mood/energy badge | SPEC Goal 4 | 4 | Complete |
| REQ-11 | Weekly Analytics view: 7-day grouped bar chart (tasks, habits, focus minutes) and weekly consistency summary | SPEC Goal 4 | 4 | Complete |
| REQ-12 | Monthly Analytics view: daily score trend line/area chart and pillar balance chart | SPEC Goal 4 | 4 | Complete |
| REQ-13 | Yearly Analytics view: 365-day GitHub-style activity heatmap, 12-month rollup bar chart, and yearly milestones/books totals | SPEC Goal 4 | 4 | Complete |
| REQ-14 | 1-click full JSON export backup and JSON import/restore with schema validation | SPEC Goal 3 | 5 | Complete |
| REQ-15 | Optional starter templates (self-grooming morning/evening checklist, sample reading goal) on empty state | SPEC Goal 1 | 5 | Complete |
| REQ-16 | Contextual Suggestion Bar in each section recommending relevant next actions, routines, books, or wishlist items based on local state | Phase 1 Discussion | 2–5 | Complete |
| REQ-17 | Dedicated Office Timer mode applying the 50-10 rule (50m work / 10m break per hour), tracking a 5-hour daily office work target with progress meter and reminders | Phase 1 Discussion | 2, 4 | Complete |
| REQ-18 | Support time-boxed "1-hour goal in 50 mins" sprint tasks/goals (estimated 60m, target 50m) launchable into the 50-min timer with beat-the-clock completion tracking | Phase 1 Discussion | 2, 3 | Complete |

---

## Non-Functional Requirements

| ID | Requirement | Category | Phase | Status |
|----|-------------|----------|-------|--------|
| NFR-01 | Local API queries and chart aggregations respond in < 150ms for multi-year datasets | Performance | 1, 4 | Complete |
| NFR-02 | Works completely offline on localhost with zero external network calls required at runtime | Local-First | All | Complete |
| NFR-03 | Responsive layout usable on desktop and mobile viewports | UX | All | Complete |
| NFR-04 | Automated backend API/DB tests + E2E verification across restart | Quality | All | Complete |

---

## Constraints

| ID | Constraint | Source | Impact |
|----|------------|--------|--------|
| CON-01 | No cloud database or mandatory auth | SPEC | All storage via local SQLite + JSON |
| CON-02 | Planning lock: follow SPEC -> PLAN -> EXECUTE -> VERIFY per phase | PROJECT_RULES.md | Each phase must be planned and verified before advancing |

---

## Traceability Matrix

| Requirement | Plans | Tests | Status |
|-------------|-------|-------|--------|
| REQ-01..REQ-02 | 1.1, 1.2, 1.3 | backend/tests + scripts/verify_stack.py | Complete |
| REQ-03..REQ-06, REQ-17, REQ-18 | 2.1–2.6 | test_phase2_cockpit + verify_stack.py | Complete (Phase 2) |
| REQ-07..REQ-09, REQ-18 | 3.1–3.9 | test_phase3_growth + verify_stack.py | Complete (Phase 3) |
| REQ-10..REQ-13, NFR-01 | 4.1–4.8 | test_phase4_analytics + verify_stack.py | Complete (Phase 4) |
| REQ-14..REQ-16, NFR-03, NFR-04 | 5.1–5.8 | test_phase5_backup_templates + verify_stack.py | Complete (Phase 5) |
