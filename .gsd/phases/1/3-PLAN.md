---
phase: 1
plan: 3
wave: 2
depends_on:
  - "1"
  - "2"
files_modified:
  - frontend/src/components/SuggestionBar.tsx
  - frontend/src/components/SectionPreview.tsx
  - frontend/src/components/SettingsView.tsx
  - frontend/src/App.tsx
  - start.sh
  - package.json
  - scripts/verify_stack.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "Reusable SuggestionBar renders in every SOURAI section, fetches live local suggestions from /api/suggestions?section=<id>, and lets the user navigate via suggestion CTA or dismiss temporarily."
    - "SettingsView allows switching Dark/Light theme, picking accent presets or a custom hex color, and adding/editing/deleting Life Pillars—all persisted to ./data/organizer.db via /api/settings and /api/pillars across page reloads and server restarts."
    - "Single unified launcher ./start.sh (and root npm run dev) starts both the Python 3.12 SQLite API (127.0.0.1:8000) and Vite dev server (127.0.0.1:5173) cleanly and terminates both processes on exit without orphaned servers."
    - "End-to-end empirical verification confirms Vite -> /api proxy -> SQLite round-trips, persistence across restart, clean frontend build, and backend unittest suite passing."
  artifacts:
    - "frontend/src/components/SuggestionBar.tsx implements contextual local Suggestion Bar."
    - "frontend/src/components/SettingsView.tsx implements theme, accent color, Office 50-10 config display/edit, and Life Pillars CRUD."
    - "frontend/src/components/SectionPreview.tsx renders Today Cockpit & Phase 2-4 module previews using live SQLite pillars."
    - "start.sh and root package.json launch and coordinate backend + frontend cleanly."
  key_links:
    - "SuggestionBar fetches GET /api/suggestions?section=<activeSection> and routes action_section clicks to AppShell navigation."
    - "SettingsView mutations call PATCH /api/settings and POST/PATCH/DELETE /api/pillars and update root App state + CSS accent tokens immediately."
    - "start.sh launches python3 -m backend.server and npm --prefix frontend run dev, trapping EXIT/INT/TERM cleanly."
---

# Plan 1.3: Contextual Suggestion Bar, Settings & Pillars CRUD, and Unified Launcher

## Objective
Wire the **SOURAI** frontend shell to the live SQLite REST API with a reusable contextual `SuggestionBar`, full `SettingsView` (Dark/Light mode, customizable accent color, Office 50-10 cadence, and editable Life Pillars backed by SQLite), crisp Today Cockpit & section previews, and the unified `./start.sh` (plus root `package.json`) launcher—then verify the full stack end-to-end against real SQLite persistence.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/DECISIONS.md
- .gsd/REQUIREMENTS.md
- backend/server.py
- frontend/src/types/sourai.ts
- frontend/src/api/client.ts
- frontend/src/components/AppShell.tsx

## Tasks

<task type="auto">
  <name>Build reusable contextual SuggestionBar and Today/Module SectionPreview components</name>
  <files>
    frontend/src/components/SuggestionBar.tsx
    frontend/src/components/SectionPreview.tsx
  </files>
  <action>
    Implement the contextual Suggestion Bar slot and clean section preview views for Today and upcoming Phases 2–4 sections.

    Steps:
    1. Create `frontend/src/components/SuggestionBar.tsx`:
       - Props: `section: SectionId`, `suggestions: SuggestionItem[]`, `loading: boolean`, `onAction: (targetSection: SectionId) => void`.
       - Renders a sleek horizontal bar (`rounded-xl border border-accent/25 bg-accent/10 px-4 py-3`) with a `Sparkles` icon, `"SOURAI Suggestions"` label, active suggestion pill/cards (max 2 visible or switcher arrows if >1), priority badge (`high` / `medium` / `low`), CTA button calling `onAction(item.action_section)`, and a per-session dismiss `X` button (`dismissedIds` state so dismissed items stay hidden cleanly without mutating DB).
       - Handles empty/loading state smoothly without layout jump.
    2. Create `frontend/src/components/SectionPreview.tsx`:
       - Props: `section: Exclude<SectionId, "settings">`, `pillars: Pillar[]`, `settings: Settings | null`, `health: HealthStatus | null`, `onNavigate: (section: SectionId) => void`.
       - For `"today"` (Today Cockpit placeholder):
         - Renders the F-pattern cockpit preview grid:
           - Top metrics row (`tabular-nums`): Today's Score (`0%` ready for Phase 2), Office 50-10 Target (`0 / {settings.office_target_hours}h` with `{work}/{break}` rule pill), and Active Life Pillars count (`pillars.length`).
           - Two-column preview panels for To-Dos + Focus Timer (`50-10` & `50-min sprint` readiness) and Morning / Afternoon / Evening Self-Grooming Routine blocks, plus quick `"Customize Pillars & Theme"` CTA linking to `settings`.
           - Displays active Life Pillars as color-coded chips pulled directly from SQLite `/api/pillars`.
       - For `"habits"`, `"goals"`, `"bookshelf"`, `"wants"`, `"progress"`:
         - Renders clean, purposeful Phase 1 workspace cards showing the module's scope (e.g., Morning/Afternoon/Evening self-grooming & forgiving weekly streaks; Goals + 50-min sprints; Bookshelf `+pages` & pace; Wants cooling-off tracker; Daily/Weekly/Monthly/Yearly Recharts + 365-day heatmap), active SQLite pillars, and local DB schema readiness badge (`schema_version`, `db_path` basename).

    AVOID: Cramming stub fake data arrays pretending to be saved user records—always clearly distinguish real SQLite state (`pillars`, `settings`, `health`) from Phase 2–4 module previews.
    USE: `tabular-nums` for metric counters and real `pillars` color dots from SQLite.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    SuggestionBar.tsx and SectionPreview.tsx compile cleanly under strict TypeScript checks.
  </done>
</task>

<task type="auto">
  <name>Build SettingsView (Theme, Accent Color, Life Pillars CRUD) and wire full SQLite state in App.tsx</name>
  <files>
    frontend/src/components/SettingsView.tsx
    frontend/src/App.tsx
  </files>
  <action>
    Create the Settings & Life Pillars management view and wire all live API state into `App.tsx`.

    Steps:
    1. Create `frontend/src/components/SettingsView.tsx`:
       - Props:
         - `settings: Settings | null`
         - `pillars: Pillar[]`
         - `health: HealthStatus | null`
         - `savingSettings: boolean`
         - `onUpdateSettings: (patch: SettingsUpdate) => Promise<void>`
         - `onCreatePillar: (payload: PillarCreate) => Promise<void>`
         - `onUpdatePillar: (id: number, patch: PillarUpdate) => Promise<void>`
         - `onDeletePillar: (id: number) => Promise<void>`
       - Sections inside `SettingsView`:
         - **Appearance & Theme**:
           - Dark Mode (default) vs Light Mode toggle buttons calling `onUpdateSettings({ theme })`.
           - Accent Color picker: 6 curated SOURAI swatches (`#6366f1` Indigo, `#10b981` Emerald, `#f43f5e` Rose, `#f59e0b` Amber, `#06b6d4` Cyan, `#8b5cf6` Violet) PLUS a native `<input type="color">` + hex display for arbitrary custom accent colors, saving via `onUpdateSettings({ accent_color })`.
         - **Office 50-10 & Focus Defaults**:
           - Editable numeric inputs for `office_target_hours` (1–16, default 5), `office_work_minutes` (default 50), `office_break_minutes` (default 10) with explicit `"Save Focus Cadence"` submit calling `onUpdateSettings(...)` and inline validation feedback.
         - **Life Pillars Manager**:
           - Lists all pillars from SQLite with color dot, name, slug, edit button (inline edit form for `name` + `color` calling `onUpdatePillar`), and delete button (calling `onDeletePillar`, disabling/surfacing clear backend error if only 1 pillar remains).
           - `"Add Life Pillar"` inline form (`name` input + color picker/swatches + `"Add Pillar"` submit calling `onCreatePillar`).
           - Displays clear error banner if API returns `400` or `409` (e.g., duplicate pillar name).
         - **Local Storage Diagnostics**:
           - Read-only card showing SQLite DB path (`health.db_path`), schema version (`v{health.schema_version}`), and table count (`{health.tables.length} tables`).
    2. Update `frontend/src/App.tsx`:
       - Load `getHealth()`, `getSettings()`, `getPillars()`, and `getSuggestions(activeSection)` cleanly.
       - Whenever `activeSection` changes (or after settings/pillars mutate), fetch fresh `getSuggestions(activeSection)` so the contextual `SuggestionBar` reflects live SQLite state immediately.
       - Wire `onUpdateSettings`, `onCreatePillar`, `onUpdatePillar`, `onDeletePillar` to `api.*` methods, update React state from the authoritative server response, and apply `applyThemeAndAccent` immediately on change and on initial hydration.
       - Render `<SuggestionBar />` above either `<SettingsView />` (when `activeSection === "settings"`) or `<SectionPreview />` (for all other 6 sections) inside `<AppShell>`.

    AVOID: Storing theme, accent, or pillars solely in `localStorage`—all edits must persist through `/api/settings` and `/api/pillars` to SQLite `./data/organizer.db`; AVOID swallowing API errors silently—surface actionable error banners to the user.
    USE: Authoritative server responses returned by `PATCH /api/settings` and `/api/pillars` mutations.
  </action>
  <verify>
    npm --prefix frontend run typecheck
    npm --prefix frontend run build
  </verify>
  <done>
    Frontend typecheck and production Vite build pass cleanly with SettingsView, SuggestionBar, and SectionPreview fully wired to App.tsx.
  </done>
</task>

<task type="auto">
  <name>Create unified ./start.sh, root package.json, and run full-stack persistence & proxy verification</name>
  <files>
    start.sh
    package.json
    scripts/verify_stack.py
  </files>
  <action>
    Create the unified local launch workflow (`./start.sh` and root `package.json`) and a reproducible end-to-end verification script (`scripts/verify_stack.py`).

    Steps:
    1. Create `start.sh` at repository root and mark executable (`chmod +x start.sh`):
       - Resolve `ROOT_DIR` dynamically via `BASH_SOURCE[0]`.
       - Support `--help` flag printing usage without launching servers.
       - Verify `python3` is available and install `frontend/node_modules` via `npm --prefix "$ROOT_DIR/frontend" install` only if `frontend/node_modules` does not exist.
       - Export `SOURAI_API_HOST="${SOURAI_API_HOST:-127.0.0.1}"` and `SOURAI_API_PORT="${SOURAI_API_PORT:-8000}"`.
       - Define `cleanup()` trapped on `EXIT INT TERM` that terminates `$FRONTEND_PID` (and any child processes via `pkill -TERM -P` if available) and `$BACKEND_PID`, waits cleanly, and leaves zero orphaned processes on ports `8000` or `5173`.
       - Start `python3 -m backend.server` in background (`BACKEND_PID=$!`), then poll `http://${SOURAI_API_HOST}:${SOURAI_API_PORT}/api/health` up to 40 times (0.25s sleep) with `python3` stdlib `urllib.request` until backend responds 200.
       - Launch Vite directly via `"$ROOT_DIR/frontend/node_modules/.bin/vite" --config "$ROOT_DIR/frontend/vite.config.ts" --host 127.0.0.1 --port 5173 "$ROOT_DIR/frontend"` in background (`FRONTEND_PID=$!`) so there is no intermediate `npm` wrapper holding child sockets; poll `http://127.0.0.1:5173/` until ready, print clear local URLs (`SOURAI UI: http://127.0.0.1:5173`, `SOURAI API: http://127.0.0.1:${SOURAI_API_PORT}`), and `wait "$FRONTEND_PID"`.
    2. Create root `package.json`:
       - Name `"sourai"`, `"private": true`.
       - Scripts:
         - `"dev": "bash ./start.sh"`
         - `"build": "npm --prefix frontend run build"`
         - `"test:backend": "python3 -m unittest discover -s backend/tests -v"`
         - `"typecheck": "npm --prefix frontend run typecheck"`
         - `"verify:e2e": "python3 scripts/verify_stack.py"`
    3. Create `scripts/verify_stack.py` (Python 3.12 stdlib only) to verify the complete running stack:
       - Create a `tempfile.TemporaryDirectory()` holding `e2e.db` and pass `SOURAI_DB_PATH` in `env`.
       - Spawn `bash ./start.sh` with `start_new_session=True`.
       - Poll `http://127.0.0.1:5173/` (assert HTML contains `"SOURAI"`) and `http://127.0.0.1:5173/api/health` (assert `status == "ok"` and `schema_version == 1` via Vite `/api` proxy!).
       - Send `PATCH http://127.0.0.1:5173/api/settings` (`{"theme": "light", "accent_color": "#10b981", "office_target_hours": 6}`), `POST http://127.0.0.1:5173/api/pillars` (`{"name": "Creative Arts", "color": "#8b5cf6"}`), and `GET http://127.0.0.1:5173/api/suggestions?section=settings` (assert non-empty suggestions).
       - Terminate the `./start.sh` process group cleanly (`os.killpg(proc.pid, signal.SIGTERM)`) in `try...finally`, verify ports `8000` and `5173` are closed.
       - Restart `bash ./start.sh` pointing to the SAME `e2e.db`, poll `/api/health`, verify `GET http://127.0.0.1:5173/api/settings` returns `"light"`, `"#10b981"`, and `6`, and `GET http://127.0.0.1:5173/api/pillars` includes `"Creative Arts"`.
       - Terminate `./start.sh` cleanly again (`os.killpg`) and clean up the temporary directory.
       - Also initialize default DB once (`from backend.db import init_db; init_db()`) or check default path resolution so `./data/organizer.db` is verified ready.

    AVOID: Leaving background `./start.sh`, `python3 -m backend.server`, or `vite` processes running after verification; AVOID chaining shell commands with `&&` or `||` in `<verify>` lines; AVOID running `npm run dev &` in `start.sh` where killing `npm` orphans `vite`.
    USE: Direct `frontend/node_modules/.bin/vite`, `trap cleanup EXIT INT TERM`, `os.killpg` in `scripts/verify_stack.py`, and isolated `SOURAI_DB_PATH`.
  </action>
  <verify>
    python3 -m unittest discover -s backend/tests -v
    npm --prefix frontend run typecheck
    npm --prefix frontend run build
    bash -n start.sh
    python3 scripts/verify_stack.py
  </verify>
  <done>
    `./start.sh` passes `bash -n`, `scripts/verify_stack.py` passes proving live Vite proxy + API CRUD + SQLite persistence across restart + zero orphan processes, and all backend unit tests + frontend typecheck/build pass.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] Contextual `SuggestionBar` displays local rule-based suggestions in all 7 sections via `/api/suggestions`.
- [ ] `SettingsView` persists Dark/Light theme, customizable accent color, Office 50-10 settings, and editable Life Pillars directly to SQLite across browser reloads and server restarts.
- [ ] `./start.sh` and `npm run dev` launch both backend and frontend cleanly on localhost and shut down cleanly without orphan processes.
- [ ] End-to-end Vite proxy -> Python REST API -> SQLite persistence check passes with empirical HTTP + DB evidence.

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] No regressions in backend unit tests or frontend build
