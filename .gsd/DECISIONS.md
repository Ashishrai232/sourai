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

*Last updated: 2026-12-08*
