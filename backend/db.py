"""SQLite connection management, versioned migrations, and idempotent seeding."""

from __future__ import annotations

import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from backend.config import APP_NAME, DEFAULT_PILLARS, MIGRATIONS_DIR, get_db_path

_MIGRATION_PREFIX_RE = re.compile(r"^(\d+)_.*\.sql$")


def utc_now_iso() -> str:
    """Return an ISO-8601 UTC timestamp string (YYYY-MM-DDTHH:MM:SSZ)."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def resolve_db_path(db_path: Path | str | None = None) -> Path:
    """Resolve an optional override path to a concrete Path object."""
    if db_path is None:
        return get_db_path()
    return Path(db_path).expanduser()


def get_connection(db_path: Path | str | None = None) -> sqlite3.Connection:
    """Open a configured SQLite connection with WAL mode and foreign keys enabled."""
    resolved = resolve_db_path(db_path)
    resolved.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(resolved), timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA busy_timeout = 5000;")
    return conn


def _discover_migrations() -> list[tuple[int, Path]]:
    """Return sorted (version, file_path) tuples for *.sql migrations."""
    if not MIGRATIONS_DIR.exists():
        return []
    found: list[tuple[int, Path]] = []
    for path in MIGRATIONS_DIR.glob("*.sql"):
        match = _MIGRATION_PREFIX_RE.match(path.name)
        if not match:
            continue
        found.append((int(match.group(1)), path))
    found.sort(key=lambda item: (item[0], item[1].name))
    return found


def run_migrations(db_path: Path | str | None = None) -> int:
    """Apply all unapplied SQL migrations inside transactions and return schema version."""
    conn = get_connection(db_path)
    try:
        with conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version INTEGER PRIMARY KEY,
                    name TEXT NOT NULL,
                    applied_at TEXT NOT NULL
                )
                """
            )

        applied_rows = conn.execute(
            "SELECT version FROM schema_migrations"
        ).fetchall()
        applied_versions = {int(row["version"]) for row in applied_rows}

        for version, path in _discover_migrations():
            if version in applied_versions:
                continue
            sql_text = path.read_text(encoding="utf-8")
            if conn.in_transaction:
                conn.commit()
            try:
                conn.executescript(f"BEGIN;\n{sql_text}\nCOMMIT;")
            except Exception:
                if conn.in_transaction:
                    conn.rollback()
                raise
            with conn:
                conn.execute(
                    """
                    INSERT INTO schema_migrations (version, name, applied_at)
                    VALUES (?, ?, ?)
                    """,
                    (version, path.name, utc_now_iso()),
                )
            applied_versions.add(version)

        row = conn.execute(
            "SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations"
        ).fetchone()
        return int(row["version"]) if row is not None else 0
    finally:
        conn.close()


def seed_defaults(db_path: Path | str | None = None) -> None:
    """Seed singleton settings and default Life Pillars only on initial empty bootstrap."""
    conn = get_connection(db_path)
    try:
        with conn:
            settings_count = int(
                conn.execute("SELECT COUNT(*) AS cnt FROM settings").fetchone()["cnt"]
            )
            if settings_count > 0:
                return

            now = utc_now_iso()
            conn.execute(
                """
                INSERT INTO settings (
                    id,
                    app_name,
                    theme,
                    accent_color,
                    sidebar_collapsed,
                    office_target_hours,
                    office_work_minutes,
                    office_break_minutes,
                    created_at,
                    updated_at
                )
                VALUES (1, ?, 'dark', '#6366f1', 0, 5, 50, 10, ?, ?)
                """,
                (APP_NAME, now, now),
            )

            pillar_count = int(
                conn.execute("SELECT COUNT(*) AS cnt FROM pillars").fetchone()["cnt"]
            )
            if pillar_count == 0:
                conn.executemany(
                    """
                    INSERT INTO pillars (
                        name, slug, color, icon, sort_order, is_active, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
                    """,
                    [
                        (name, slug, color, icon, sort_order, now, now)
                        for name, slug, color, icon, sort_order in DEFAULT_PILLARS
                    ],
                )
    finally:
        conn.close()


def init_db(db_path: Path | str | None = None) -> int:
    """Run all migrations and initial seed; return the current schema version."""
    version = run_migrations(db_path)
    seed_defaults(db_path)
    return version
