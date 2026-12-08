# SPEC.md — Project Specification

> **Status**: `FINALIZED`
>
> ⚠️ **Planning Lock**: No code may be written until this spec is marked `FINALIZED`.

## Vision
**SOURAI** — a private, local-first personal organizer and self-grooming command center tailored exclusively to one user. It unifies daily to-dos, morning/afternoon/evening self-grooming routines and habits, an optional linked focus timer, long-term goals, a reading library, an intentional wishlist ("wants"), and a smart per-section Suggestion Bar—all feeding into rich daily, weekly, monthly, and yearly visual progress graphs.

## Goals
1. **Unified Personal Cockpit** — Manage daily to-dos, self-grooming routines (Morning/Afternoon/Evening), daily mood/energy check-ins, and an optional linked Focus Timer (Pomodoro & custom) in one frictionless view.
2. **Self-Growth Modules** — Organize life pillars through Goals & Milestones, a visual Bookshelf (reading log, pace, takeaways), and an Intentional Wants/Wishlist tracker (priority, cost, cooling-off timer).
3. **True Local-First Durability** — Persist all personal history locally on disk in SQLite (`./data/organizer.db`) with 1-click full JSON export and restore—zero cloud lock-in, zero account required.
4. **Multi-Horizon Visual Progress** — Reflect progress across **Daily, Weekly, Monthly, and Yearly** views using bar charts, trend lines, completion rings, pillar breakdowns, streaks, and a 365-day GitHub-style activity heatmap.

## Non-Goals (Out of Scope)
- Multi-user authentication, team collaboration, or social sharing feeds
- Cloud hosting, third-party SaaS sync, or mobile native apps (web browser only, responsive layout)
- External e-commerce checkout or third-party Goodreads/calendar API integrations in v1.0

## Users
Single personal user running the web app locally on their own machine for daily self-grooming, planning, focus execution, and long-term self-tracking.

## Constraints
- **Local-First Persistence**: Primary storage must live on local disk (SQLite database + JSON export/import), requiring no external internet connection to operate.
- **Zero-Friction Daily UX**: Checking off a habit or task must take 1 click; dark mode default with customizable accent color.
- **Traceable History**: All completions, focus sessions, reading logs, and check-ins store `YYYY-MM-DD` timestamps so historical graphs remain accurate over years.

## Success Criteria
- [ ] User can create/complete daily to-dos and Morning/Afternoon/Evening self-grooming habits in 1 click, with data persisting across server/browser restarts.
- [ ] Focus timer includes Pomodoro presets, a dedicated **Office Mode (50-10 rule per hour)** tracking a **5-hour daily target with reminders**, and **50-minute time-boxed "1-hour goal" sprints**.
- [ ] Goals (with milestones and 50-min sprint targets), Bookshelf (with page progress & pace), and Wants/Wishlist (with priority & cooling-off status) are fully functional and stored in SQLite.
- [ ] Analytics page renders interactive graphs for **Daily, Weekly, Monthly, and Yearly** horizons, including bar/line charts and a 365-day activity heatmap.
- [ ] User can export the entire database to a `.json` file and restore/import from JSON without data loss.

## Technical Requirements

| Requirement | Priority | Notes |
|-------------|----------|-------|
| React + TypeScript + Vite + Tailwind CSS UI | Must-have | Responsive dark/light theme, custom accent color |
| On-disk SQLite (`./data/organizer.db`) + local REST API | Must-have | Durable local-first persistence + SQL aggregations |
| Recharts + custom 365-day SVG heatmap | Must-have | Daily, Weekly, Monthly, Yearly graph views |
| 1-click JSON export & import backup | Must-have | Portable user-owned backup |
| Optional starter self-grooming templates | Should-have | Avoids blank zero-state on first launch |

---

*Last updated: 2026-12-08*
