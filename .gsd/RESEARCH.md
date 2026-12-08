---
phase: 0
researched_at: 2026-12-08
discovery_level: 2
---

# Project Research — Personal Self-Grooming & Life Organizer

## Objective
Determine the most effective UX architecture, module synergies, visualization types, and local-first storage strategy for a single-user personal self-grooming and life organizer web application.

## Discovery Level
**Level 2** — Standard architectural and UX product research before locking roadmap and implementation stack.

## Key Decisions

### Decision 1: Local-First Persistence Strategy
**Question:** Should a single-user personal organizer store data in JSON (`localStorage` / IndexedDB / JSON files) or a relational DBMS (SQLite)?
**Options Considered:**
1. **Browser `localStorage` / IndexedDB + JSON export:** Zero backend setup, direct JS object shapes, but `localStorage` is volatile (can be wiped when clearing browser data) and filtering multi-year history requires heavy JS array reduction.
2. **SQLite WASM (OPFS) in-browser:** Runs SQLite in the browser without a server, but adds WebWorker/WASM MIME setup overhead and still stores inside browser-managed OPFS rather than an easily inspectable local file.
3. **On-disk SQLite (`data/organizer.db`) via lightweight local API + 1-click JSON export/import:** Data lives permanently on the user's filesystem (survives browser cache clears), SQL handles `GROUP BY` / `strftime` aggregations for Daily/Weekly/Monthly/Yearly charts effortlessly, and JSON export/import provides portable human-readable backups.

**Decision:** Use **on-disk SQLite (`./data/organizer.db`) via a lightweight local REST API + 1-click JSON export/import**.
**Confidence:** High

### Decision 2: Frontend Stack & Charting
**Question:** What frontend stack provides clean dark/light UI, responsive layout, and rich bar/line/heatmap visualizations?
**Options Considered:**
1. **Plain HTML/CSS/JS:** Minimal dependencies, but building reactive state, nested milestones, timers, and responsive charts becomes brittle.
2. **React + TypeScript + Vite + Tailwind CSS + Recharts (+ custom SVG 365-day heatmap):** Fast dev loop, strong typing for domain models, clean Recharts integration for bar/line/area/radar charts, plus a crisp custom SVG GitHub-style contribution heatmap.

**Decision:** Use **React + TypeScript + Vite + Tailwind CSS + Recharts + Lucide icons**.
**Confidence:** High

### Decision 3: Timer & To-Do Integration
**Question:** Should the Focus/Pomodoro timer operate independently or link directly to To-Dos, Habits, and Goals?
**Decision:** **Optional direct linking ("Start Focus" on any task or goal, or run standalone).** Completed focus sessions automatically log minutes against the linked item and roll up into daily/weekly/monthly/yearly analytics.
**Confidence:** High

## Findings

### What Works in Personal Self-Improvement / Life OS Apps
1. **Prevent "Dashboard Fatigue" via Progressive Disclosure:**
   - The main view ("Today's Cockpit") should show only what matters *today*: Today's Completion %, Active Streak, Focus Timer, Today's To-Dos, and Morning/Afternoon/Evening Self-Grooming routines.
   - Deep multi-month/yearly analytics, bookshelf management, and wishlist review live in dedicated views or drill-downs.
2. **1-Tap Execution & Time-of-Day Grouping:**
   - Self-grooming and daily habits work best when grouped into **Morning**, **Afternoon**, and **Evening** blocks with single-click checkoff.
3. **Forgiving Streak Mechanics:**
   - Strict all-or-nothing streaks cause demotivation after a single missed day. Flexible weekly targets (e.g., `5/7 days`) plus a "Streak Freeze" preserve long-term consistency.
4. **Connected Modules Create Momentum:**
   - **Goals → Milestones → Tasks/Habits:** Breaking big goals into milestones and linking daily tasks prevents overwhelm and updates goal progress automatically.
   - **Reading Library:** Visual bookshelf (*To-Read*, *Reading Now*, *Completed*) with quick `+pages` logging, reading pace (pages/day), estimated finish date, and key takeaways.
   - **Intentional Wants (Wishlist):** Tracking desired purchases (grooming gear, books, tools, experiences) with priority, cost, and a cooling-off date curbs impulse spending and doubles as goal rewards.
   - **Energy / Mood Correlation:** A fast 1-click daily mood/energy score alongside tasks/habits surfaces patterns (e.g., focus vs. energy trends).
5. **Best Graph Views Across Time Horizons:**
   - **Daily:** Completion ring + today's focus session blocks + pillar breakdown bar.
   - **Weekly:** Grouped bar chart (tasks completed, self-grooming habits hit, focus minutes per day Mon–Sun).
   - **Monthly:** Daily score trend line/area chart + life-pillar balance bar/radar chart.
   - **Yearly:** **GitHub-style 365-day activity heatmap** + 12-month bar chart + yearly totals (books finished, goals achieved, total focus hours).

## Patterns to Follow
- **F-Pattern Cockpit Layout:** Put Today's Completion Score, Active Focus Timer, and Next Actions in the top/left focal area.
- **Dark-Mode First + Custom Accent:** Self-grooming/reflection apps are frequently opened morning and night; dark mode with customizable accent color creates ownership.
- **Tabular Numerals (`tabular-nums`):** Keep timers, streak counts, percentages, and page numbers aligned without jitter.
- **Zero-State Starter Templates:** Provide optional 1-click starter templates (e.g., Morning/Night Skincare & Grooming routine, 15-min Reading habit) so the app isn't bleak on first launch.

## Anti-Patterns to Avoid
- **Cramming all lifetime charts onto the home screen:** Causes cognitive overload and abandonment.
- **Volatile browser-only `localStorage` as sole persistence:** Risk of losing months/years of personal history on browser reset.
- **Punitive streak resets:** Avoid wiping all motivation for missing a single day.
- **Disconnected modules:** A to-do list, timer, goals, and analytics that don't share data force double-entry.

## Dependencies Identified
| Package | Purpose |
|---------|---------|
| `react`, `react-dom`, `typescript`, `vite` | Fast SPA frontend build and type safety |
| `tailwindcss` | Utility styling, dark/light themes, responsive grid |
| `recharts` | Bar, line/area, and radar charts for Daily/Weekly/Monthly/Yearly views |
| `lucide-react` | Clean, consistent iconography |
| Local SQLite (`sqlite3` via Python 3.12 stdlib or Node SQLite) | Durable on-disk relational persistence (`./data/organizer.db`) |

## Risks
- **Native addon build issues if using Node `better-sqlite3`:** Mitigated by checking native build availability in Phase 1 or using Python 3.12's built-in `sqlite3` (zero native compilation) for the local API.
- **Scope creep across 6 modules:** Mitigated by phasing the roadmap strictly: Foundation/DB → Cockpit/Tasks/Habits/Timer → Goals/Books/Wants → Analytics/Graphs → Backup/Polish.

## Recommendations for Planning
1. Design a single unified SQLite schema in Phase 1 so tasks, self-grooming routines, focus sessions, goals, books, wants, and daily check-ins share clean foreign keys and date indices (`YYYY-MM-DD`).
2. Build a single `/api/analytics?range=daily|weekly|monthly|yearly` aggregation layer backed by SQL queries so charts stay fast regardless of history size.
3. Ship starter self-grooming routine templates as an optional onboarding action rather than hardcoding user data.
