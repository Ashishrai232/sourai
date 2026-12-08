# DECISIONS.md — Architecture Decision Records

> **Purpose**: Log significant technical decisions and their rationale.

---

## Decisions

## [DECISION-001] Local-First On-Disk SQLite + JSON Backup

**Date**: 2026-12-08
**Status**: Accepted

### Context
The user wants a personal self-grooming and life organizer that is strictly local-first, durable over years, and supports daily/weekly/monthly/yearly graph visualizations across to-dos, routines, focus sessions, books, goals, and wants.

### Decision
Use an on-disk SQLite database (`./data/organizer.db`) served by a local API alongside a React + TypeScript + Vite + Recharts frontend, paired with 1-click JSON export/import.

### Rationale
- Survives browser cache clears and profile resets (unlike `localStorage`).
- Native SQL `GROUP BY` and date functions make multi-year Daily/Weekly/Monthly/Yearly aggregations and heatmaps fast and clean.
- JSON export/import preserves portability and human-readable backups.

### Consequences
- Requires running a lightweight local server process (handled by a single `dev` / `start` command).

### Alternatives Considered
- Browser `localStorage` / IndexedDB only (higher risk of accidental cache wipe; heavier JS aggregation code).
- In-browser SQLite WASM (more bundler/OPFS boilerplate for a desktop local app).

---

## Phase 1 Decisions

**Date**: 2026-12-08

### Scope
- **App Name**: **SOURAI**
- **Default Life Pillars**: Self-Grooming & Style, Health & Fitness, Mind & Reading, Work & Focus, Environment & Lifestyle (editable in Settings).
- **Navigation Sections**: Today | Habits & Grooming | Goals | Bookshelf | Wants | Progress | Settings (collapsible sidebar on desktop, bottom nav on mobile).
- **Contextual Suggestion Bar**: Add a lightweight, rule-based **Suggestion Bar** in each section that surfaces helpful recommendations tailored to the user's current state (e.g., overdue/high-priority to-dos, missed morning/evening grooming items, focus session nudges, active book reading pace tips, or wishlist cooling-off/goal-reward reminders).

### Approach
- **Chose**: **Option A** — Python 3.12 (`sqlite3` stdlib + lightweight local HTTP/REST API) paired with React + TypeScript + Vite + Tailwind CSS + Recharts frontend.
- **Reason**: Zero native C++ build friction; `sqlite3` is built into Python 3.12 on this machine; clean separation between durable local SQLite persistence (`./data/organizer.db`) and reactive SPA UI.
- **Visual Defaults**: Dark mode default (with Light mode toggle) and customizable accent color.
- **Launch Workflow**: Single launcher (`./start.sh` and root `npm run dev`) starting both the local Python SQLite API and Vite frontend on `localhost`.

### Constraints
- All SQLite schema changes must use versioned migrations (`schema_migrations` table) so `./data/organizer.db` upgrades cleanly for future sessions without losing personal history.
- Suggestion Bar must compute recommendations purely locally (deterministic rules over SQLite data, zero external API calls).

---

*Last updated: 2026-12-08*
