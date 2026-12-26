# SOURAI — Personal Organizer & Self-Grooming Cockpit

**SOURAI** is an offline-first personal organizer, Office `50-10` deep-work timer, self-grooming routine tracker, goals & reading workspace, mindful wants ledger, and multi-horizon progress analytics dashboard.

It runs in two interchangeable local-first storage modes using the exact same UI and portable JSON backup format:

1. **Local SQLite Mode (Full Stack):** Python 3.12 standard-library HTTP server + SQLite (`./data/organizer.db`) paired with the React/Vite UI.
2. **Browser IndexedDB Mode (Static / GitHub Pages):** Zero-backend browser-local `IndexedDB` persistence (`sourai_local_db`), automatically active when deployed as a static site (such as GitHub Pages).

---

## Key Features

- **Today Cockpit & Office `50-10` Cadence**
  - Focus timer supporting **Office 50-10** (five 50-minute work / 10-minute break cycles targeting a 5-hour workday by default), **50m Beat-the-Clock Sprint**, **Classic 25/5 Pomodoro**, **Custom**, and **Stopwatch**.
  - Quick-add priority tasks with `50m` sprint boxing, daily mood & energy check-ins, and live daily score ring.
- **Habits & Self-Grooming**
  - Morning, afternoon, and evening routine grouping with forgiving weekly frequency targets, streak freezes, and 7-day interactive grid.
- **Goals & Milestones**
  - Long-term goals grouped by 5 customizable Life Pillars, checklist milestones, numeric metrics, or 50-minute sprint targets.
- **Bookshelf & Wants Ledger**
  - Reading progress logger with pages/day pace estimation and finish-date projection.
  - Intentional Wants tracker with configurable cooling-off dates and goal-reward unlock gating.
- **Progress Analytics (Daily / Weekly / Monthly / Yearly)**
  - Daily activity log, weekly delta comparisons, monthly 31-day trend + Life Pillar balance + Mood vs. Focus correlation, and a full-year calendar heatmap.
- **Atmosphere Themes & Starter Packs**
  - Three self-hosted themes (**Obsidian Midnight**, **Obsidian Charcoal**, **Alabaster Minimal**), light/dark modes, custom accent colors, one-click starter packs, and full JSON backup export/validation/import.

---

## Quick Start (Local SQLite Stack)

Requires **Python 3.12+** and **Node.js 20+** (first run installs `frontend/node_modules` automatically if missing).

```bash
./start.sh
```

Environment variables supported by `./start.sh`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `SOURAI_API_HOST` | `127.0.0.1` | Backend HTTP bind host |
| `SOURAI_API_PORT` | `8000` | Backend REST API port (auto-picks free port if unset) |
| `SOURAI_UI_PORT` | `5173` | Frontend Vite port (auto-picks free port if unset) |
| `SOURAI_DB_PATH` | `./data/organizer.db` | Local SQLite database file path |

---

## GitHub Pages Deployment (Browser-Local IndexedDB)

`.github/workflows/deploy-pages.yml` builds `frontend/` with `VITE_BASE_PATH=/sourai/` and `VITE_STATIC_MODE=1` and publishes `frontend/dist` to GitHub Pages whenever changes are pushed to `main`.

1. Open your GitHub repository **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push to `main` (or run the **Deploy SOURAI to GitHub Pages** workflow manually).

All data created in the GitHub Pages version is saved privately in your browser's `IndexedDB`, and you can move data freely between **Browser Storage** and **Local SQLite** at any time using **Settings → Data Backup & Restore (JSON)**.

---

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `1` – `7` | Jump across Today, Habits, Goals, Bookshelf, Wants, Progress, and Settings |
| `N` | Quick-add a task on Today |
| `T` | Start, pause, or resume the Focus Timer |
| `Space` | Toggle the Focus Timer while on Today |
| `?` | Toggle the keyboard shortcuts modal |
| `Esc` | Close open modals or dialogs |

---

## Verification & Tests

```bash
# Typecheck & production bundle check
npm --prefix frontend run typecheck
npm --prefix frontend run build

# Python stdlib backend unit tests
python3 -m unittest discover -s backend/tests -v

# Full stack end-to-end verification (starts API + tests backup/analytics/CRUD/static build)
python3 scripts/verify_stack.py
```
