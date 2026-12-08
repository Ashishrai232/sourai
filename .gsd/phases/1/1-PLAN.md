---
phase: 1
plan: 1
wave: 1
depends_on: []
files_modified:
  - backend/__init__.py
  - backend/config.py
  - backend/migrations/001_initial_schema.sql
  - backend/db.py
  - backend/suggestions.py
  - backend/server.py
  - backend/tests/__init__.py
  - backend/tests/test_api_and_db.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "Running backend initialization creates ./data/organizer.db (or configured SOURAI_DB_PATH) with schema_migrations recording version 1 and all 11 core tables."
    - "Default settings (SOURAI, theme='dark', accent_color='#6366f1', office_target_hours=5, office_work_minutes=50, office_break_minutes=10) and 5 default Life Pillars are seeded once on fresh DB creation and persist across restarts without resurrecting deleted pillars."
    - "Local Python 3.12 ThreadingHTTPServer serves /api/health, /api/settings (GET/PATCH/PUT), /api/pillars (GET/POST/PATCH/DELETE), and /api/suggestions (GET) with strict input validation and SQLite persistence."
    - "Automated unittest suite runs against an isolated temporary on-disk SQLite DB and live ephemeral HTTP server with zero mocked DB layers."
  artifacts:
    - "backend/migrations/001_initial_schema.sql defines schema_migrations, settings, pillars, goals, milestones, tasks, habits, habit_logs, focus_sessions, books, wants, daily_checkins, and YYYY-MM-DD indexes."
    - "backend/db.py provides get_connection(), run_migrations(), and seed_defaults()."
    - "backend/server.py provides create_app_server() and CLI entrypoint python3 -m backend.server."
    - "backend/suggestions.py computes local deterministic recommendations from SQLite state."
    - "backend/tests/test_api_and_db.py verifies schema, migrations, CRUD, validation, and restart durability."
  key_links:
    - "backend/server.py invokes run_migrations() and seed_defaults() on startup via backend/db.py."
    - "GET/PATCH /api/settings reads and updates the singleton settings row (id = 1) in SQLite."
    - "GET/POST/PATCH/DELETE /api/pillars queries and mutates the pillars table in SQLite."
    - "GET /api/suggestions calls backend/suggestions.py which queries SQLite tables locally."
---

# Plan 1.1: Versioned SQLite Schema, Migrations & Python 3.12 Local REST API

## Objective
Build the durable local-first backend for **SOURAI** using zero-dependency Python 3.12 stdlib (`sqlite3`, `http.server.ThreadingHTTPServer`, `json`, `unittest`). This delivers the versioned on-disk SQLite schema (`./data/organizer.db` with `schema_migrations` covering all Phase 1–4 tables), idempotent default settings & Life Pillars seeding, REST endpoints (`/api/health`, `/api/settings`, `/api/pillars`, `/api/suggestions`), and real integration tests against a temporary on-disk SQLite database.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- .gsd/REQUIREMENTS.md
- .gsd/DECISIONS.md
- .gsd/RESEARCH.md

## Tasks

<task type="auto">
  <name>Create config, versioned SQLite migration 001, and idempotent DB/seed layer</name>
  <files>
    backend/__init__.py
    backend/config.py
    backend/migrations/001_initial_schema.sql
    backend/db.py
  </files>
  <action>
    Create the Python backend package and SQLite persistence layer using only Python 3.12 stdlib.

    Steps:
    1. Create `backend/__init__.py` (empty package marker) and `backend/config.py`:
       - Resolve `ROOT_DIR = Path(__file__).resolve().parent.parent`.
       - Provide `get_db_path() -> Path` reading `os.environ.get("SOURAI_DB_PATH")` or defaulting to `ROOT_DIR / "data" / "organizer.db"`.
       - Provide `get_host() -> str` (`SOURAI_API_HOST`, default `"127.0.0.1"`) and `get_port() -> int` (`SOURAI_API_PORT`, default `8000`).
       - Define `DEFAULT_PILLARS` tuple matching `.gsd/DECISIONS.md`:
         1. `("Self-Grooming & Style", "self-grooming-style", "#10b981", "sparkles", 1)`
         2. `("Health & Fitness", "health-fitness", "#f43f5e", "heart-pulse", 2)`
         3. `("Mind & Reading", "mind-reading", "#6366f1", "book-open", 3)`
         4. `("Work & Focus", "work-focus", "#f59e0b", "timer", 4)`
         5. `("Environment & Lifestyle", "environment-lifestyle", "#06b6d4", "home", 5)`
    2. Create `backend/migrations/001_initial_schema.sql` defining all Phase 1–4 tables with `CHECK` constraints, `ON DELETE SET NULL` / `CASCADE` foreign keys, and `YYYY-MM-DD` date indexes:
       - `settings`: `id INTEGER PRIMARY KEY CHECK (id = 1)`, `app_name TEXT NOT NULL DEFAULT 'SOURAI'`, `theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light'))`, `accent_color TEXT NOT NULL DEFAULT '#6366f1'`, `sidebar_collapsed INTEGER NOT NULL DEFAULT 0 CHECK (sidebar_collapsed IN (0, 1))`, `office_target_hours INTEGER NOT NULL DEFAULT 5 CHECK (office_target_hours BETWEEN 1 AND 16)`, `office_work_minutes INTEGER NOT NULL DEFAULT 50 CHECK (office_work_minutes BETWEEN 5 AND 120)`, `office_break_minutes INTEGER NOT NULL DEFAULT 10 CHECK (office_break_minutes BETWEEN 1 AND 60)`, `created_at TEXT NOT NULL`, `updated_at TEXT NOT NULL`.
       - `pillars`: `id INTEGER PRIMARY KEY AUTOINCREMENT`, `name TEXT NOT NULL UNIQUE`, `slug TEXT NOT NULL UNIQUE`, `color TEXT NOT NULL DEFAULT '#6366f1'`, `icon TEXT NOT NULL DEFAULT 'sparkles'`, `sort_order INTEGER NOT NULL DEFAULT 0`, `is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))`, `created_at TEXT NOT NULL`, `updated_at TEXT NOT NULL`.
       - `goals`: `id`, `title`, `description`, `pillar_id` (`REFERENCES pillars(id) ON DELETE SET NULL`), `status` (`'active' | 'completed' | 'paused' | 'archived'`), `target_date`, `estimated_minutes`, `timebox_minutes`, `beat_timebox` (`0|1`), `completed_at`, `created_at`, `updated_at`.
       - `milestones`: `id`, `goal_id` (`REFERENCES goals(id) ON DELETE CASCADE`), `title`, `is_completed` (`0|1`), `sort_order`, `completed_at`, `created_at`, `updated_at`.
       - `tasks`: `id`, `title`, `notes`, `pillar_id` (`ON DELETE SET NULL`), `goal_id` (`ON DELETE SET NULL`), `priority` (`'low' | 'medium' | 'high' | 'urgent'`), `due_date`, `scheduled_date`, `estimated_minutes`, `timebox_minutes`, `beat_timebox` (`0|1`), `is_completed` (`0|1`), `completed_date`, `completed_at`, `created_at`, `updated_at`.
       - `habits`: `id`, `title`, `description`, `pillar_id` (`ON DELETE SET NULL`), `time_of_day` (`'morning' | 'afternoon' | 'evening' | 'anytime'`), `weekly_target` (`BETWEEN 1 AND 7`, default 5), `streak_freezes` (default 1), `is_grooming` (`0|1`), `is_active` (`0|1`), `sort_order`, `created_at`, `updated_at`.
       - `habit_logs`: `id`, `habit_id` (`REFERENCES habits(id) ON DELETE CASCADE`), `log_date`, `status` (`'completed' | 'freeze' | 'skipped'`), `note`, `created_at`, `UNIQUE(habit_id, log_date)`.
       - `focus_sessions`: `id`, `mode` (`'pomodoro' | 'office_50_10' | 'sprint_50' | 'custom' | 'stopwatch'`), `label`, `task_id` (`ON DELETE SET NULL`), `goal_id` (`ON DELETE SET NULL`), `planned_minutes`, `actual_minutes`, `actual_seconds`, `is_office_cycle` (`0|1`), `office_cycle_number`, `beat_timebox` (`0|1`), `status` (`'completed' | 'interrupted' | 'active'`), `session_date`, `started_at`, `ended_at`.
       - `books`: `id`, `title`, `author`, `status` (`'to_read' | 'reading' | 'completed' | 'paused'`), `total_pages`, `current_page`, `pillar_id` (`ON DELETE SET NULL`), `rating` (`NULL OR 1..5`), `takeaways`, `started_date`, `completed_date`, `created_at`, `updated_at`.
       - `wants`: `id`, `title`, `category`, `pillar_id` (`ON DELETE SET NULL`), `estimated_cost`, `currency` (default `'USD'`), `priority` (`'low' | 'medium' | 'high'`), `why_note`, `cooling_off_date`, `status` (`'waiting' | 'approved' | 'purchased' | 'archived'`), `reward_goal_id` (`ON DELETE SET NULL`), `purchased_date`, `created_at`, `updated_at`.
       - `daily_checkins`: `id`, `checkin_date` (`UNIQUE`), `mood_score` (`1..5`), `energy_score` (`1..5`), `reflection`, `created_at`, `updated_at`.
       - Add indexes on `tasks(due_date)`, `tasks(scheduled_date)`, `tasks(completed_date)`, `habit_logs(log_date)`, `focus_sessions(session_date)`, `books(status)`, `books(completed_date)`, `wants(status)`, `daily_checkins(checkin_date)`.
    3. Create `backend/db.py`:
       - `utc_now_iso() -> str` returning ISO-8601 UTC timestamp (`YYYY-MM-DDTHH:MM:SSZ`).
       - `get_connection(db_path: Path | str | None = None) -> sqlite3.Connection`: ensures parent dir exists (`mkdir(parents=True, exist_ok=True)`), connects with `timeout=10.0`, sets `row_factory = sqlite3.Row`, executes `PRAGMA foreign_keys = ON;`, `PRAGMA journal_mode = WAL;`, `PRAGMA busy_timeout = 5000;`.
       - `run_migrations(db_path: Path | str | None = None) -> int`: creates `schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)` if absent, sorts `backend/migrations/*.sql` by numeric filename prefix (e.g. `001`), skips already-recorded versions, executes unapplied SQL cleanly via `conn.executescript()` or explicit `BEGIN` transaction + `INSERT INTO schema_migrations`, and returns the latest `schema_version`.
       - `seed_defaults(db_path: Path | str | None = None) -> None`: inside a transaction, checks if `SELECT COUNT(*) FROM settings` is `0`. ONLY when `settings` is empty (initial bootstrap), inserts default `settings` row (`id=1`) AND inserts `DEFAULT_PILLARS` into `pillars`. (If `settings` already exists, never re-insert deleted pillars!)
       - `init_db(db_path: Path | str | None = None) -> int`: runs `run_migrations` then `seed_defaults`, returns schema version.

    AVOID: External pip packages (SQLAlchemy, Alembic, FastAPI) because the environment uses Python 3.12 stdlib only; AVOID `executescript()` leaving an implicit open transaction uncommitted—commit/close explicitly and check `PRAGMA foreign_keys = ON` on every connection; AVOID unconditionally re-seeding pillars on every restart because deleted/edited user pillars must stay deleted/edited.
    USE: `sqlite3.Row`, explicit transactions, and `backend/migrations/001_initial_schema.sql` tracked in `schema_migrations`.
  </action>
  <verify>
    python3 -c "import tempfile, pathlib; from backend.db import init_db, get_connection; d = tempfile.TemporaryDirectory(); p = pathlib.Path(d.name) / 'test.db'; v = init_db(p); c = get_connection(p); tables = {r[0] for r in c.execute('SELECT name FROM sqlite_master WHERE type=?', ('table',))}; pillars = c.execute('SELECT COUNT(*) FROM pillars').fetchone()[0]; print(v, len(tables), pillars); assert v == 1 and {'schema_migrations','settings','pillars','tasks','habits','habit_logs','focus_sessions','goals','milestones','books','wants','daily_checkins'}.issubset(tables) and pillars == 5; c.close(); d.cleanup()"
  </verify>
  <done>
    Temp SQLite DB initializes with schema_version=1, all 11 core tables + schema_migrations present, and 5 default Life Pillars + 1 settings row seeded cleanly.
  </done>
</task>

<task type="auto">
  <name>Implement local Suggestion Bar engine and ThreadingHTTPServer REST API</name>
  <files>
    backend/suggestions.py
    backend/server.py
  </files>
  <action>
    Build the deterministic local Suggestion Bar scaffold and stdlib HTTP REST server.

    Steps:
    1. Create `backend/suggestions.py`:
       - Define `VALID_SECTIONS = ("today", "habits", "goals", "bookshelf", "wants", "progress", "settings")`.
       - Implement `get_suggestions(conn: sqlite3.Connection, section: str) -> list[dict[str, Any]]`:
         - Validate `section` is in `VALID_SECTIONS` (raise `ValueError` otherwise).
         - Query real local counts from `settings`, `pillars`, `tasks`, `habits`, `goals`, `books`, `wants`, `focus_sessions` using `conn`.
         - Return 2–3 deterministic, helpful local `SuggestionItem` dicts (`id`, `section`, `title`, `description`, `badge`, `priority`, `action_label`, `action_section`) tailored to the requested section and current DB state (e.g., in `today`: prompt customizing Life Pillars/accent if settings untouched or starting a 50-10 Office Focus block toward the configured `office_target_hours`h daily target; in `habits`: highlight active pillar count and Morning/Afternoon/Evening routine setup; in `goals`: highlight 50-min "1-hour goal" sprint targets; in `bookshelf`: suggest adding active reading book; in `wants`: highlight cooling-off period discipline; in `progress`: explain Daily/Weekly/Monthly/Yearly rollups; in `settings`: display current active pillars count and Office 50-10 cadence).
         - Zero external network requests.
    2. Create `backend/server.py`:
       - Define `SouraiHTTPServer(ThreadingHTTPServer)` with `allow_reuse_address = True`, `daemon_threads = True`, and `self.db_path: Path`.
       - Implement `SouraiRequestHandler(BaseHTTPRequestHandler)`:
         - Helper `_send_json(status: int, payload: dict[str, Any])` returning `Content-Type: application/json; charset=utf-8` and localhost CORS headers (`Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET, POST, PATCH, PUT, DELETE, OPTIONS`, `Access-Control-Allow-Headers: Content-Type`).
         - Handle `OPTIONS` returning `204`.
         - Helper `_read_json_body() -> dict[str, Any]` validating `Content-Length`, decoding UTF-8 JSON, returning `400` JSON error (`{"error": "invalid_json", "message": "..."}`) on malformed JSON or non-object payload.
         - Suppress noisy stdout access logs during tests unless `SOURAI_VERBOSE_LOGS=1` or implement clean `log_message` respecting server flag.
         - Open `get_connection(self.server.db_path)` per request inside `try...finally: conn.close()` (or `contextlib.closing`) so SQLite file handles are always released promptly.
         - Routes:
           - `GET /api/health`: queries `schema_migrations` max version and `sqlite_master` table names; returns `200` `{"status": "ok", "app": "SOURAI", "db_path": str(db_path), "schema_version": version, "tables": [...], "timestamp": utc_now_iso()}`.
           - `GET /api/settings`: returns `200` settings JSON with `sidebar_collapsed` converted to `bool(row["sidebar_collapsed"])`.
           - `PATCH /api/settings` & `PUT /api/settings`: validates non-empty allowed subset (`theme` in `('dark','light')`, `accent_color` matching `^#[0-9a-fA-F]{6}$` stored lowercase, `sidebar_collapsed` `bool`, `office_target_hours` int `1..16`, `office_work_minutes` int `5..120`, `office_break_minutes` int `1..60`). Rejects invalid types/ranges/unknown-only payloads with `400` `{"error": "validation_error", "message": "..."}`. Updates row `id = 1` + `updated_at`, returns `200` updated settings dict.
           - `GET /api/pillars`: optional query `?include_inactive=1` (default returns active pillars or all ordered by `sort_order ASC, id ASC`; let's return all ordered when `include_inactive=1` and active-only by default, with `is_active` as bool). Returns `200` `{"pillars": [...]}`.
           - `POST /api/pillars`: validates trimmed `name` (1..60 chars), optional `color` matching `^#[0-9a-fA-F]{6}$` (default `#6366f1`), optional `icon` (1..40 chars, default `'sparkles'`), optional `sort_order` (int, default `max(sort_order)+1`), optional `is_active` (bool, default `True`). Generates URL-safe lowercase `slug` from `name` (with numeric suffix if needed while catching duplicate `name` as `409` `{"error": "conflict", "message": "A pillar with this name already exists."}`). Returns `201` `{"pillar": {...}}`.
           - `PATCH /api/pillars/<id>`: validates pillar exists (`404` if missing), validates any supplied fields (`name`, `color`, `icon`, `sort_order`, `is_active`), prevents disabling the last active pillar (`400` `{"error": "validation_error", "message": "At least one active life pillar is required."}`), handles duplicate name (`409`), updates and returns `200` `{"pillar": {...}}`.
           - `DELETE /api/pillars/<id>`: checks pillar exists (`404` if missing), prevents deleting if total active/remaining pillars <= 1 (`400` `{"error": "validation_error", "message": "At least one life pillar must remain."}`), deletes row and returns `200` `{"deleted": true, "id": pillar_id}`.
           - `GET /api/suggestions`: parses `?section=...` (default `"today"`). If invalid section, returns `400`. Calls `get_suggestions(conn, section)` and returns `200` `{"section": section, "suggestions": [...]}`.
           - Unknown `/api/*` paths return `404` `{"error": "not_found", "message": "Endpoint not found."}`.
           - Optional static serving: if `SOURAI_SERVE_STATIC=1` and `frontend/dist/index.html` exists, serve non-`/api/*` GET requests from `frontend/dist/` with SPA fallback to `index.html`.
       - Implement `create_app_server(host: str | None = None, port: int | None = None, db_path: Path | str | None = None, quiet: bool = False) -> SouraiHTTPServer`: runs `init_db(resolved_db_path)` before binding server.
       - Implement `main()` entrypoint (`if __name__ == "__main__":`) printing `SOURAI API listening on http://{host}:{port}` and handling `KeyboardInterrupt` cleanly.

    AVOID: Blocking single-threaded `HTTPServer` because concurrent browser requests from Vite/React can stall; AVOID silent `500` HTML tracebacks—always catch unexpected exceptions and return clean JSON `500` responses; AVOID importing `bool` as `int` silently when validating integer settings fields (`isinstance(val, int) and not isinstance(val, bool)`!).
    USE: `ThreadingHTTPServer`, strict `bool` vs `int` type checks, and parameterized `?` SQL queries everywhere.
  </action>
  <verify>
    python3 -c "import json, tempfile, threading, urllib.request, pathlib; from backend.server import create_app_server; d = tempfile.TemporaryDirectory(); srv = create_app_server('127.0.0.1', 0, pathlib.Path(d.name)/'s.db', quiet=True); t = threading.Thread(target=srv.serve_forever, daemon=True); t.start(); port = srv.server_address[1]; r = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{port}/api/health').read()); assert r['status']=='ok' and r['app']=='SOURAI' and r['schema_version']==1; srv.shutdown(); srv.server_close(); d.cleanup(); print('API smoke OK on port', port)"
  </verify>
  <done>
    Ephemeral ThreadingHTTPServer boots cleanly, initializes SQLite DB, and returns valid JSON from /api/health with schema_version=1.
  </done>
</task>

<task type="auto">
  <name>Write unittest integration suite verifying SQLite migrations, REST endpoints, and restart persistence</name>
  <files>
    backend/tests/__init__.py
    backend/tests/test_api_and_db.py
  </files>
  <action>
    Create an automated integration test suite using Python stdlib `unittest` against a real temporary on-disk SQLite database and live `ThreadingHTTPServer` (zero mocks).

    Steps:
    1. Create `backend/tests/__init__.py`.
    2. Create `backend/tests/test_api_and_db.py` with `unittest.TestCase` classes covering:
       - **Schema & Migration Integrity**:
         - `init_db` creates temp DB file, records version `1` in `schema_migrations`, creates all 11 core tables (`settings`, `pillars`, `goals`, `milestones`, `tasks`, `habits`, `habit_logs`, `focus_sessions`, `books`, `wants`, `daily_checkins`).
         - Re-running `init_db` on the same file is idempotent (no duplicate pillars, no duplicate migration error).
         - Deleted default pillar stays deleted when `init_db` runs again (verifies restart doesn't overwrite user edits).
         - Foreign keys pragma is enforced (`PRAGMA foreign_keys` returns `1`) and WAL mode is enabled.
       - **Health & Settings API + Validation**:
         - `GET /api/health` returns `200`, `app == "SOURAI"`, `schema_version == 1`, and expected table list.
         - `GET /api/settings` returns defaults (`theme == "dark"`, `accent_color == "#6366f1"`, `office_target_hours == 5`, `office_work_minutes == 50`, `office_break_minutes == 10`).
         - `PATCH /api/settings` rejects invalid theme (`"neon"`), bad hex (`"red"`), boolean passed as `office_target_hours`, or out-of-range numbers with `400`.
         - `PATCH /api/settings` updates `theme = "light"`, `accent_color = "#10B981"` (normalized `#10b981`), `sidebar_collapsed = True`, `office_target_hours = 6`; after shutting down server and starting a brand-new server instance against the SAME temp DB file, `GET /api/settings` returns those exact persisted values.
       - **Life Pillars CRUD & Guards**:
         - `GET /api/pillars` returns the 5 default pillars in order.
         - `POST /api/pillars` creates a 6th pillar (`201`), rejects duplicate name (`409`), rejects invalid hex color (`400`).
         - `PATCH /api/pillars/<id>` updates name/color (`200`), returns `404` for nonexistent ID.
         - `DELETE /api/pillars/<id>` deletes created pillar (`200`); deleting down until only 1 pillar remains and trying to delete the final remaining pillar returns `400` (last-pillar guard).
       - **Suggestions Endpoint**:
         - `GET /api/suggestions?section=today` (and iterating through all 7 valid sections) returns `200` with non-empty `suggestions` list containing expected keys (`id`, `section`, `title`, `description`, `action_label`, `action_section`).
         - `GET /api/suggestions?section=invalid` returns `400`.

    AVOID: Mocking `sqlite3` or stubbing HTTP handler internals; AVOID leaving temp directories behind on failure (use `addCleanup` or `tearDown` with `TemporaryDirectory.cleanup()`).
    USE: Real `urllib.request.Request` calls against `create_app_server("127.0.0.1", 0, db_path, quiet=True)` and `unittest.TestCase`.
  </action>
  <verify>
    python3 -m unittest discover -s backend/tests -v
  </verify>
  <done>
    All unittest cases pass (exit code 0) verifying SQLite schema/migrations, validation, CRUD, suggestions, and persistence across server restart.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `backend/migrations/001_initial_schema.sql` covers `schema_migrations`, `settings`, `pillars`, `tasks`, `habits`, `habit_logs`, `focus_sessions`, `goals`, `milestones`, `books`, `wants`, and `daily_checkins` with `YYYY-MM-DD` indexes.
- [ ] `backend/server.py` exposes `/api/health`, `/api/settings`, `/api/pillars`, and `/api/suggestions` on Python 3.12 stdlib `ThreadingHTTPServer` with zero external dependencies.
- [ ] `python3 -m unittest discover -s backend/tests -v` passes completely against a real temp SQLite DB and live server.

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero external Python pip dependencies introduced
