"""Integration tests for SQLite migrations, seeding, REST API, and restart durability."""

from __future__ import annotations

import json
import math
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from backend.config import MIGRATIONS_DIR
from backend.db import get_connection, init_db, utc_now_iso
from backend.growth_metrics import (
    fetch_book_by_id,
    fetch_books,
    fetch_goal_by_id,
    fetch_goals,
    fetch_want_by_id,
    fetch_wants,
    summarize_books,
    summarize_wants,
)
from backend.server import SouraiHTTPServer, create_app_server
from backend.suggestions import VALID_SECTIONS
from backend.validation import (
    BadRequestError,
    validate_float_range,
    validate_optional_fk,
)

EXPECTED_CORE_TABLES = {
    "settings",
    "pillars",
    "goals",
    "milestones",
    "tasks",
    "habits",
    "habit_logs",
    "focus_sessions",
    "books",
    "book_logs",
    "wants",
    "daily_checkins",
}

EXPECTED_INDEXES = {
    "idx_tasks_due_date",
    "idx_tasks_scheduled_date",
    "idx_tasks_completed_date",
    "idx_habit_logs_log_date",
    "idx_focus_sessions_session_date",
    "idx_books_status",
    "idx_books_completed_date",
    "idx_wants_status",
    "idx_daily_checkins_date",
    "idx_milestones_goal_id",
    "idx_focus_sessions_task_id",
    "idx_focus_sessions_mode_date",
    "idx_tasks_pillar_id",
    "idx_tasks_goal_id",
    "idx_habits_active_order",
    "idx_goals_status",
    "idx_goals_pillar_id",
    "idx_goals_target_date",
    "idx_books_pillar_id",
    "idx_book_logs_book_id",
    "idx_book_logs_log_date",
    "idx_wants_pillar_id",
    "idx_wants_reward_goal_id",
    "idx_wants_cooling_off_date",
    "idx_focus_sessions_goal_id",
    "idx_tasks_completed_pillar_date",
    "idx_habit_logs_date_status",
    "idx_focus_sessions_date_status_mode",
    "idx_goals_status_completed_at",
    "idx_book_logs_date_pages",
}


class _HTTPTestClient:
    """Thin urllib wrapper against a live ephemeral SouraiHTTPServer."""

    def __init__(self, base_url: str) -> None:
        self.base_url = base_url

    def request(
        self,
        method: str,
        path: str,
        body: Any = None,
        raw_bytes: bytes | None = None,
    ) -> tuple[int, dict[str, Any], dict[str, str]]:
        data: bytes | None = None
        headers: dict[str, str] = {}
        if raw_bytes is not None:
            data = raw_bytes
            headers["Content-Type"] = "application/json"
        elif body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"

        req = urllib.request.Request(
            f"{self.base_url}{path}",
            data=data,
            headers=headers,
            method=method,
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                raw = resp.read().decode("utf-8")
                parsed = json.loads(raw) if raw else {}
                return resp.status, parsed, dict(resp.headers.items())
        except urllib.error.HTTPError as err:
            raw = err.read().decode("utf-8")
            parsed = json.loads(raw) if raw else {}
            resp_headers = dict(err.headers.items()) if err.headers else {}
            return err.code, parsed, resp_headers


def _start_test_server(
    db_path: Path,
) -> tuple[SouraiHTTPServer, threading.Thread, _HTTPTestClient]:
    server = create_app_server("127.0.0.1", 0, db_path=db_path, quiet=True)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    port = server.server_address[1]
    client = _HTTPTestClient(f"http://127.0.0.1:{port}")
    return server, thread, client


class TestSchemaAndMigrations(unittest.TestCase):
    """Verify on-disk SQLite initialization, versioned migrations, and durability."""

    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp_dir.cleanup)
        self.db_path = Path(self.tmp_dir.name) / "organizer.db"

    def test_initial_migration_creates_tables_indexes_and_pragmas(self) -> None:
        version = init_db(self.db_path)
        self.assertEqual(version, 4)
        self.assertTrue(self.db_path.is_file())

        conn = get_connection(self.db_path)
        self.addCleanup(conn.close)

        fk = conn.execute("PRAGMA foreign_keys").fetchone()[0]
        self.assertEqual(fk, 1)

        journal = str(conn.execute("PRAGMA journal_mode").fetchone()[0]).lower()
        self.assertEqual(journal, "wal")

        tables = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
            ).fetchall()
        }
        self.assertIn("schema_migrations", tables)
        self.assertTrue(EXPECTED_CORE_TABLES.issubset(tables))

        indexes = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'index'"
            ).fetchall()
        }
        self.assertTrue(EXPECTED_INDEXES.issubset(indexes))

        migrations = conn.execute(
            "SELECT version, name FROM schema_migrations ORDER BY version ASC"
        ).fetchall()
        self.assertEqual(
            [(int(row["version"]), row["name"]) for row in migrations],
            [
                (1, "001_initial_schema.sql"),
                (2, "002_phase2_enhancements.sql"),
                (3, "003_phase3_growth.sql"),
                (4, "004_phase4_analytics_indexes.sql"),
            ],
        )

        settings_cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(settings)").fetchall()
        }
        self.assertIn("office_notifications_enabled", settings_cols)

        focus_cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(focus_sessions)").fetchall()
        }
        self.assertTrue({"notes", "break_minutes"}.issubset(focus_cols))

        goal_cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(goals)").fetchall()
        }
        self.assertTrue(
            {"progress_override", "metric_current", "metric_target", "metric_unit"}.issubset(
                goal_cols
            )
        )

        book_cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(books)").fetchall()
        }
        self.assertIn("cover_color", book_cols)

        book_log_cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(book_logs)").fetchall()
        }
        self.assertTrue(
            {
                "id",
                "book_id",
                "log_date",
                "pages_read",
                "page_after",
                "note",
                "created_at",
            }.issubset(book_log_cols)
        )

        pillars_count = conn.execute("SELECT COUNT(*) FROM pillars").fetchone()[0]
        self.assertEqual(pillars_count, 5)

    def test_v1_database_upgrades_cleanly_to_v2(self) -> None:
        v1_sql = (MIGRATIONS_DIR / "001_initial_schema.sql").read_text(
            encoding="utf-8"
        )
        now = "2026-12-08T10:00:00Z"
        conn = get_connection(self.db_path)
        try:
            conn.executescript(v1_sql)
            with conn:
                conn.execute(
                    """
                    INSERT INTO settings (
                        id, app_name, theme, accent_color, sidebar_collapsed,
                        office_target_hours, office_work_minutes, office_break_minutes,
                        created_at, updated_at
                    )
                    VALUES (1, 'SOURAI', 'light', '#10b981', 1, 6, 45, 15, ?, ?)
                    """,
                    (now, now),
                )
                conn.execute(
                    """
                    INSERT INTO pillars (
                        name, slug, color, icon, sort_order, is_active,
                        created_at, updated_at
                    )
                    VALUES ('Custom Craft', 'custom-craft', '#ec4899', 'pen-tool', 1, 1, ?, ?)
                    """,
                    (now, now),
                )
                conn.execute(
                    """
                    INSERT INTO schema_migrations (version, name, applied_at)
                    VALUES (1, '001_initial_schema.sql', ?)
                    """,
                    (now,),
                )
        finally:
            conn.close()

        upgraded_version = init_db(self.db_path)
        self.assertEqual(upgraded_version, 4)

        conn = get_connection(self.db_path)
        self.addCleanup(conn.close)

        migrations = conn.execute(
            "SELECT version, name FROM schema_migrations ORDER BY version ASC"
        ).fetchall()
        self.assertEqual(
            [(int(row["version"]), row["name"]) for row in migrations],
            [
                (1, "001_initial_schema.sql"),
                (2, "002_phase2_enhancements.sql"),
                (3, "003_phase3_growth.sql"),
                (4, "004_phase4_analytics_indexes.sql"),
            ],
        )

        settings_row = conn.execute("SELECT * FROM settings WHERE id = 1").fetchone()
        self.assertIsNotNone(settings_row)
        self.assertEqual(settings_row["theme"], "light")
        self.assertEqual(settings_row["accent_color"], "#10b981")
        self.assertEqual(settings_row["sidebar_collapsed"], 1)
        self.assertEqual(settings_row["office_target_hours"], 6)
        self.assertEqual(settings_row["office_notifications_enabled"], 0)

        pillar_rows = conn.execute("SELECT name, slug FROM pillars").fetchall()
        self.assertEqual(len(pillar_rows), 1)
        self.assertEqual(pillar_rows[0]["name"], "Custom Craft")
        self.assertEqual(pillar_rows[0]["slug"], "custom-craft")

        focus_cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(focus_sessions)").fetchall()
        }
        self.assertTrue({"notes", "break_minutes"}.issubset(focus_cols))

        indexes = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'index'"
            ).fetchall()
        }
        self.assertTrue(EXPECTED_INDEXES.issubset(indexes))

    def test_v2_database_upgrades_cleanly_to_v3(self) -> None:
        v1_sql = (MIGRATIONS_DIR / "001_initial_schema.sql").read_text(
            encoding="utf-8"
        )
        v2_sql = (MIGRATIONS_DIR / "002_phase2_enhancements.sql").read_text(
            encoding="utf-8"
        )
        now = "2026-12-08T10:00:00Z"
        conn = get_connection(self.db_path)
        try:
            conn.executescript(v1_sql)
            conn.executescript(v2_sql)
            with conn:
                conn.execute(
                    """
                    INSERT INTO settings (
                        id, app_name, theme, accent_color, sidebar_collapsed,
                        office_target_hours, office_work_minutes, office_break_minutes,
                        office_notifications_enabled, created_at, updated_at
                    )
                    VALUES (1, 'SOURAI', 'dark', '#6366f1', 0, 5, 50, 10, 1, ?, ?)
                    """,
                    (now, now),
                )
                pillar_cur = conn.execute(
                    """
                    INSERT INTO pillars (
                        name, slug, color, icon, sort_order, is_active,
                        created_at, updated_at
                    )
                    VALUES ('Mind & Reading', 'mind-reading', '#8b5cf6', 'book-open', 1, 1, ?, ?)
                    """,
                    (now, now),
                )
                pillar_id = pillar_cur.lastrowid
                goal_cur = conn.execute(
                    """
                    INSERT INTO goals (
                        title, description, pillar_id, status, target_date,
                        estimated_minutes, timebox_minutes, created_at, updated_at
                    )
                    VALUES ('Read 12 books', 'Annual reading target', ?, 'active', '2026-12-31', 60, 50, ?, ?)
                    """,
                    (pillar_id, now, now),
                )
                goal_id = goal_cur.lastrowid
                book_cur = conn.execute(
                    """
                    INSERT INTO books (
                        title, author, status, total_pages, current_page,
                        pillar_id, started_date, created_at, updated_at
                    )
                    VALUES ('Deep Work', 'Cal Newport', 'reading', 300, 120, ?, '2026-12-01', ?, ?)
                    """,
                    (pillar_id, now, now),
                )
                book_id = book_cur.lastrowid
                conn.execute(
                    """
                    INSERT INTO wants (
                        title, category, pillar_id, estimated_cost, priority,
                        why_note, cooling_off_date, status, reward_goal_id,
                        created_at, updated_at
                    )
                    VALUES ('Desk Lamp', 'workspace', ?, 95.5, 'high', 'Better lighting', '2026-12-20', 'waiting', ?, ?, ?)
                    """,
                    (pillar_id, goal_id, now, now),
                )
                conn.execute(
                    """
                    INSERT INTO schema_migrations (version, name, applied_at)
                    VALUES (1, '001_initial_schema.sql', ?), (2, '002_phase2_enhancements.sql', ?)
                    """,
                    (now, now),
                )
        finally:
            conn.close()

        upgraded_version = init_db(self.db_path)
        self.assertEqual(upgraded_version, 4)

        conn = get_connection(self.db_path)
        self.addCleanup(conn.close)

        migrations = conn.execute(
            "SELECT version, name FROM schema_migrations ORDER BY version ASC"
        ).fetchall()
        self.assertEqual(
            [(int(row["version"]), row["name"]) for row in migrations],
            [
                (1, "001_initial_schema.sql"),
                (2, "002_phase2_enhancements.sql"),
                (3, "003_phase3_growth.sql"),
                (4, "004_phase4_analytics_indexes.sql"),
            ],
        )

        goal_row = conn.execute("SELECT * FROM goals WHERE id = ?", (goal_id,)).fetchone()
        self.assertIsNotNone(goal_row)
        self.assertEqual(goal_row["title"], "Read 12 books")
        self.assertEqual(goal_row["timebox_minutes"], 50)
        self.assertIsNone(goal_row["progress_override"])
        self.assertIsNone(goal_row["metric_current"])
        self.assertIsNone(goal_row["metric_target"])
        self.assertEqual(goal_row["metric_unit"], "")

        book_row = conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
        self.assertIsNotNone(book_row)
        self.assertEqual(book_row["title"], "Deep Work")
        self.assertEqual(book_row["current_page"], 120)
        self.assertEqual(book_row["cover_color"], "#6366f1")

        want_row = conn.execute("SELECT * FROM wants LIMIT 1").fetchone()
        self.assertIsNotNone(want_row)
        self.assertEqual(want_row["title"], "Desk Lamp")
        self.assertEqual(want_row["reward_goal_id"], goal_id)
        self.assertEqual(want_row["estimated_cost"], 95.5)

        indexes = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'index'"
            ).fetchall()
        }
        self.assertTrue(EXPECTED_INDEXES.issubset(indexes))

        with conn:
            conn.execute(
                """
                INSERT INTO book_logs (book_id, log_date, pages_read, page_after, note, created_at)
                VALUES (?, '2026-12-08', 25, 145, 'Chapter 4', ?)
                """,
                (book_id, now),
            )
        self.assertEqual(
            conn.execute("SELECT COUNT(*) FROM book_logs").fetchone()[0], 1
        )
        with conn:
            conn.execute("DELETE FROM books WHERE id = ?", (book_id,))
        self.assertEqual(
            conn.execute("SELECT COUNT(*) FROM book_logs").fetchone()[0], 0
        )

    def test_v3_database_upgrades_cleanly_to_v4(self) -> None:
        v1_sql = (MIGRATIONS_DIR / "001_initial_schema.sql").read_text(
            encoding="utf-8"
        )
        v2_sql = (MIGRATIONS_DIR / "002_phase2_enhancements.sql").read_text(
            encoding="utf-8"
        )
        v3_sql = (MIGRATIONS_DIR / "003_phase3_growth.sql").read_text(
            encoding="utf-8"
        )
        now = "2026-12-09T10:00:00Z"
        conn = get_connection(self.db_path)
        try:
            conn.executescript(v1_sql)
            conn.executescript(v2_sql)
            conn.executescript(v3_sql)
            with conn:
                conn.execute(
                    """
                    INSERT INTO settings (
                        id, app_name, theme, accent_color, sidebar_collapsed,
                        office_target_hours, office_work_minutes, office_break_minutes,
                        office_notifications_enabled, created_at, updated_at
                    )
                    VALUES (1, 'SOURAI', 'dark', '#6366f1', 0, 5, 50, 10, 1, ?, ?)
                    """,
                    (now, now),
                )
                pillar_id = conn.execute(
                    """
                    INSERT INTO pillars (
                        name, slug, color, icon, sort_order, is_active,
                        created_at, updated_at
                    )
                    VALUES ('Work & Focus', 'work-focus', '#3b82f6', 'briefcase', 1, 1, ?, ?)
                    """,
                    (now, now),
                ).lastrowid
                goal_id = conn.execute(
                    """
                    INSERT INTO goals (
                        title, description, pillar_id, status, completed_at,
                        created_at, updated_at
                    )
                    VALUES ('Ship v4 analytics', 'Milestone rollout', ?, 'completed', ?, ?, ?)
                    """,
                    (pillar_id, now, now, now),
                ).lastrowid
                task_id = conn.execute(
                    """
                    INSERT INTO tasks (
                        title, pillar_id, goal_id, is_completed, completed_date,
                        completed_at, created_at, updated_at
                    )
                    VALUES ('Benchmark SQL indexes', ?, ?, 1, '2026-12-09', ?, ?, ?)
                    """,
                    (pillar_id, goal_id, now, now, now),
                ).lastrowid
                habit_id = conn.execute(
                    """
                    INSERT INTO habits (
                        title, pillar_id, time_of_day, weekly_target, is_grooming,
                        is_active, created_at, updated_at
                    )
                    VALUES ('Morning Stretch', ?, 'morning', 5, 1, 1, ?, ?)
                    """,
                    (pillar_id, now, now),
                ).lastrowid
                conn.execute(
                    """
                    INSERT INTO habit_logs (habit_id, log_date, status, note, created_at)
                    VALUES (?, '2026-12-09', 'completed', 'Done early', ?)
                    """,
                    (habit_id, now),
                )
                conn.execute(
                    """
                    INSERT INTO focus_sessions (
                        mode, label, task_id, goal_id, planned_minutes, actual_minutes,
                        actual_seconds, is_office_cycle, status, session_date, started_at, ended_at
                    )
                    VALUES ('office_50_10', 'Deep sprint', ?, ?, 50, 50, 3000, 1, 'completed', '2026-12-09', ?, ?)
                    """,
                    (task_id, goal_id, now, now),
                )
                book_id = conn.execute(
                    """
                    INSERT INTO books (
                        title, author, status, total_pages, current_page, pillar_id,
                        cover_color, started_date, created_at, updated_at
                    )
                    VALUES ('Designing Data-Intensive Apps', 'Martin Kleppmann', 'reading', 600, 120, ?, '#3b82f6', '2026-12-01', ?, ?)
                    """,
                    (pillar_id, now, now),
                ).lastrowid
                conn.execute(
                    """
                    INSERT INTO book_logs (book_id, log_date, pages_read, page_after, note, created_at)
                    VALUES (?, '2026-12-09', 30, 150, 'Indexes chapter', ?)
                    """,
                    (book_id, now),
                )
                conn.execute(
                    """
                    INSERT INTO schema_migrations (version, name, applied_at)
                    VALUES
                        (1, '001_initial_schema.sql', ?),
                        (2, '002_phase2_enhancements.sql', ?),
                        (3, '003_phase3_growth.sql', ?)
                    """,
                    (now, now, now),
                )
        finally:
            conn.close()

        upgraded_version = init_db(self.db_path)
        self.assertEqual(upgraded_version, 4)

        conn = get_connection(self.db_path)
        self.addCleanup(conn.close)

        migrations = conn.execute(
            "SELECT version, name FROM schema_migrations ORDER BY version ASC"
        ).fetchall()
        self.assertEqual(
            [(int(row["version"]), row["name"]) for row in migrations],
            [
                (1, "001_initial_schema.sql"),
                (2, "002_phase2_enhancements.sql"),
                (3, "003_phase3_growth.sql"),
                (4, "004_phase4_analytics_indexes.sql"),
            ],
        )

        indexes = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'index'"
            ).fetchall()
        }
        phase4_indexes = {
            "idx_tasks_completed_pillar_date",
            "idx_habit_logs_date_status",
            "idx_focus_sessions_date_status_mode",
            "idx_goals_status_completed_at",
            "idx_book_logs_date_pages",
        }
        self.assertTrue(phase4_indexes.issubset(indexes))
        self.assertTrue(EXPECTED_INDEXES.issubset(indexes))

        self.assertEqual(
            conn.execute("SELECT title FROM tasks WHERE id = ?", (task_id,)).fetchone()["title"],
            "Benchmark SQL indexes",
        )
        self.assertEqual(
            conn.execute("SELECT pages_read FROM book_logs WHERE book_id = ?", (book_id,)).fetchone()["pages_read"],
            30,
        )
        self.assertEqual(
            conn.execute("SELECT actual_seconds FROM focus_sessions WHERE task_id = ?", (task_id,)).fetchone()["actual_seconds"],
            3000,
        )
        self.assertEqual(
            conn.execute("SELECT status FROM goals WHERE id = ?", (goal_id,)).fetchone()["status"],
            "completed",
        )
        self.assertEqual(
            conn.execute("SELECT status FROM habit_logs WHERE habit_id = ?", (habit_id,)).fetchone()["status"],
            "completed",
        )

    def test_validation_float_range_and_phase3_fk_allowlist(self) -> None:
        init_db(self.db_path)
        conn = get_connection(self.db_path)
        self.addCleanup(conn.close)

        self.assertEqual(validate_float_range(12, "cost", 0.0, 100.0), 12.0)
        self.assertEqual(validate_float_range(12.5, "cost", 0.0, 100.0), 12.5)
        self.assertIsNone(validate_float_range(None, "cost", 0.0, 100.0, allow_none=True))

        for bad_val in (True, False, "12.5", math.nan, math.inf, -math.inf, -0.1, 100.1, None):
            with self.assertRaises(BadRequestError):
                validate_float_range(bad_val, "cost", 0.0, 100.0, allow_none=False)

        now = "2026-12-08T12:00:00Z"
        with conn:
            g_id = conn.execute(
                "INSERT INTO goals (title, created_at, updated_at) VALUES ('G', ?, ?)",
                (now, now),
            ).lastrowid
            m_id = conn.execute(
                "INSERT INTO milestones (goal_id, title, created_at, updated_at) VALUES (?, 'M', ?, ?)",
                (g_id, now, now),
            ).lastrowid
            b_id = conn.execute(
                "INSERT INTO books (title, created_at, updated_at) VALUES ('B', ?, ?)",
                (now, now),
            ).lastrowid
            w_id = conn.execute(
                "INSERT INTO wants (title, created_at, updated_at) VALUES ('W', ?, ?)",
                (now, now),
            ).lastrowid

        self.assertEqual(validate_optional_fk(conn, "milestones", m_id, "milestone_id"), m_id)
        self.assertEqual(validate_optional_fk(conn, "books", b_id, "book_id"), b_id)
        self.assertEqual(validate_optional_fk(conn, "wants", w_id, "want_id"), w_id)
        self.assertIsNone(validate_optional_fk(conn, "books", None, "book_id"))
        with self.assertRaises(BadRequestError):
            validate_optional_fk(conn, "books", 999999, "book_id")

    def test_init_db_is_idempotent_and_preserves_deleted_pillars(self) -> None:
        self.assertEqual(init_db(self.db_path), 4)
        self.assertEqual(init_db(self.db_path), 4)

        conn = get_connection(self.db_path)
        try:
            self.assertEqual(
                conn.execute("SELECT COUNT(*) FROM pillars").fetchone()[0], 5
            )
            self.assertEqual(
                conn.execute("SELECT COUNT(*) FROM schema_migrations").fetchone()[0], 4
            )
            with conn:
                conn.execute(
                    "DELETE FROM pillars WHERE slug = ?", ("environment-lifestyle",)
                )
        finally:
            conn.close()

        # Simulate server restart / re-initialization
        self.assertEqual(init_db(self.db_path), 4)
        conn = get_connection(self.db_path)
        try:
            slugs = [
                row["slug"]
                for row in conn.execute(
                    "SELECT slug FROM pillars ORDER BY sort_order ASC"
                ).fetchall()
            ]
            self.assertEqual(len(slugs), 4)
            self.assertNotIn("environment-lifestyle", slugs)
        finally:
            conn.close()

    def test_foreign_key_cascade_and_set_null_constraints(self) -> None:
        init_db(self.db_path)
        conn = get_connection(self.db_path)
        self.addCleanup(conn.close)

        pillar_id = conn.execute(
            "SELECT id FROM pillars ORDER BY id ASC LIMIT 1"
        ).fetchone()["id"]
        now = "2026-12-08T12:00:00Z"

        with conn:
            goal_cur = conn.execute(
                """
                INSERT INTO goals (title, pillar_id, created_at, updated_at)
                VALUES (?, ?, ?, ?)
                """,
                ("Read 12 books", pillar_id, now, now),
            )
            goal_id = goal_cur.lastrowid
            conn.execute(
                """
                INSERT INTO milestones (goal_id, title, created_at, updated_at)
                VALUES (?, ?, ?, ?)
                """,
                (goal_id, "Finish book 1", now, now),
            )
            conn.execute(
                """
                INSERT INTO tasks (title, pillar_id, goal_id, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                ("Read 20 pages", pillar_id, goal_id, now, now),
            )

        with conn:
            conn.execute("DELETE FROM pillars WHERE id = ?", (pillar_id,))

        task_row = conn.execute(
            "SELECT pillar_id, goal_id FROM tasks LIMIT 1"
        ).fetchone()
        self.assertIsNone(task_row["pillar_id"])
        self.assertEqual(task_row["goal_id"], goal_id)

        with conn:
            conn.execute("DELETE FROM goals WHERE id = ?", (goal_id,))

        self.assertEqual(
            conn.execute("SELECT COUNT(*) FROM milestones").fetchone()[0], 0
        )
        task_after = conn.execute("SELECT goal_id FROM tasks LIMIT 1").fetchone()
        self.assertIsNone(task_after["goal_id"])


class TestRestApiAndPersistence(unittest.TestCase):
    """Verify live ThreadingHTTPServer endpoints, validation, and restart durability."""

    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp_dir.cleanup)
        self.db_path = Path(self.tmp_dir.name) / "api_test.db"
        self.server, self.thread, self.client = _start_test_server(self.db_path)
        self.addCleanup(self._stop_server)

    def _stop_server(self) -> None:
        if self.server is not None:
            self.server.shutdown()
            self.server.server_close()
            self.thread.join(timeout=2)
            self.server = None  # type: ignore[assignment]

    def test_health_endpoint(self) -> None:
        status, data, headers = self.client.request("GET", "/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["app"], "SOURAI")
        self.assertEqual(data["schema_version"], 4)
        self.assertEqual(headers.get("Access-Control-Allow-Origin"), "*")
        self.assertTrue(EXPECTED_CORE_TABLES.issubset(set(data["tables"])))

    def test_cors_preflight_and_unknown_routes(self) -> None:
        status, _, headers = self.client.request("OPTIONS", "/api/settings")
        self.assertEqual(status, 204)
        self.assertEqual(headers.get("Access-Control-Allow-Origin"), "*")

        status_404, err_404, _ = self.client.request("GET", "/api/does-not-exist")
        self.assertEqual(status_404, 404)
        self.assertEqual(err_404["error"], "not_found")

    def test_settings_validation_and_restart_persistence(self) -> None:
        status, defaults, _ = self.client.request("GET", "/api/settings")
        self.assertEqual(status, 200)
        self.assertEqual(defaults["app_name"], "SOURAI")
        self.assertEqual(defaults["theme"], "dark")
        self.assertEqual(defaults["accent_color"], "#6366f1")
        self.assertIs(defaults["sidebar_collapsed"], False)
        self.assertEqual(defaults["office_target_hours"], 5)
        self.assertEqual(defaults["office_work_minutes"], 50)
        self.assertEqual(defaults["office_break_minutes"], 10)
        self.assertIs(defaults["office_notifications_enabled"], False)

        invalid_payloads = [
            {"theme": "neon"},
            {"accent_color": "red"},
            {"accent_color": "#12345z"},
            {"sidebar_collapsed": "yes"},
            {"office_notifications_enabled": 1},
            {"office_notifications_enabled": "true"},
            {"office_target_hours": True},
            {"office_target_hours": 0},
            {"office_target_hours": 17},
            {"office_work_minutes": 4},
            {"office_break_minutes": 61},
            {},
            {"unknown_field": 123},
        ]
        for bad in invalid_payloads:
            code, err, _ = self.client.request("PATCH", "/api/settings", body=bad)
            self.assertEqual(code, 400, f"Expected 400 for {bad}, got {code}: {err}")
            self.assertEqual(err["error"], "validation_error")

        code_json, err_json, _ = self.client.request(
            "PATCH", "/api/settings", raw_bytes=b"{not-json"
        )
        self.assertEqual(code_json, 400)
        self.assertEqual(err_json["error"], "invalid_json")

        code_ok, updated, _ = self.client.request(
            "PATCH",
            "/api/settings",
            body={
                "theme": "light",
                "accent_color": "#10B981",
                "sidebar_collapsed": True,
                "office_target_hours": 6,
                "office_notifications_enabled": True,
            },
        )
        self.assertEqual(code_ok, 200)
        self.assertEqual(updated["theme"], "light")
        self.assertEqual(updated["accent_color"], "#10b981")
        self.assertIs(updated["sidebar_collapsed"], True)
        self.assertEqual(updated["office_target_hours"], 6)
        self.assertIs(updated["office_notifications_enabled"], True)

        # Restart server completely against the same SQLite DB file
        self._stop_server()
        self.server, self.thread, self.client = _start_test_server(self.db_path)

        status_after, persisted, _ = self.client.request("GET", "/api/settings")
        self.assertEqual(status_after, 200)
        self.assertEqual(persisted["theme"], "light")
        self.assertEqual(persisted["accent_color"], "#10b981")
        self.assertIs(persisted["sidebar_collapsed"], True)
        self.assertEqual(persisted["office_target_hours"], 6)
        self.assertIs(persisted["office_notifications_enabled"], True)

        # Verify PUT works cleanly too
        code_put, put_res, _ = self.client.request(
            "PUT",
            "/api/settings",
            body={"office_work_minutes": 45, "office_break_minutes": 15},
        )
        self.assertEqual(code_put, 200)
        self.assertEqual(put_res["office_work_minutes"], 45)
        self.assertEqual(put_res["office_break_minutes"], 15)

    def test_pillars_crud_validation_and_last_pillar_guard(self) -> None:
        status, body, _ = self.client.request("GET", "/api/pillars")
        self.assertEqual(status, 200)
        self.assertEqual(len(body["pillars"]), 5)
        self.assertEqual(body["pillars"][0]["name"], "Self-Grooming & Style")

        # Create 6th pillar
        code_create, created, _ = self.client.request(
            "POST",
            "/api/pillars",
            body={
                "name": "Creative Writing",
                "color": "#EC4899",
                "icon": "pen-tool",
            },
        )
        self.assertEqual(code_create, 201)
        new_pillar = created["pillar"]
        self.assertEqual(new_pillar["name"], "Creative Writing")
        self.assertEqual(new_pillar["slug"], "creative-writing")
        self.assertEqual(new_pillar["color"], "#ec4899")
        self.assertEqual(new_pillar["sort_order"], 6)
        self.assertIs(new_pillar["is_active"], True)

        # Duplicate name conflict (including case-insensitive check)
        code_dup, err_dup, _ = self.client.request(
            "POST", "/api/pillars", body={"name": "creative writing"}
        )
        self.assertEqual(code_dup, 409)
        self.assertEqual(err_dup["error"], "conflict")

        # Invalid hex color / blank name
        code_bad_color, _, _ = self.client.request(
            "POST", "/api/pillars", body={"name": "Music", "color": "blue"}
        )
        self.assertEqual(code_bad_color, 400)
        code_blank, _, _ = self.client.request(
            "POST", "/api/pillars", body={"name": "   "}
        )
        self.assertEqual(code_blank, 400)

        # Patch pillar
        pid = new_pillar["id"]
        code_patch, patched, _ = self.client.request(
            "PATCH",
            f"/api/pillars/{pid}",
            body={"name": "Deep Writing", "color": "#8B5CF6", "is_active": False},
        )
        self.assertEqual(code_patch, 200)
        self.assertEqual(patched["pillar"]["name"], "Deep Writing")
        self.assertEqual(patched["pillar"]["color"], "#8b5cf6")
        self.assertIs(patched["pillar"]["is_active"], False)

        # Active-only default excludes inactive; include_inactive=1 includes it
        _, active_only, _ = self.client.request("GET", "/api/pillars")
        self.assertEqual(len(active_only["pillars"]), 5)
        _, all_pillars, _ = self.client.request(
            "GET", "/api/pillars?include_inactive=1"
        )
        self.assertEqual(len(all_pillars["pillars"]), 6)

        # Nonexistent pillar -> 404
        code_missing, _, _ = self.client.request(
            "PATCH", "/api/pillars/999999", body={"name": "Nope"}
        )
        self.assertEqual(code_missing, 404)

        # Delete newly created pillar -> 200
        code_del, del_body, _ = self.client.request("DELETE", f"/api/pillars/{pid}")
        self.assertEqual(code_del, 200)
        self.assertIs(del_body["deleted"], True)
        self.assertEqual(del_body["id"], pid)

        # Delete 4 of the 5 remaining pillars, then verify guard prevents deleting the last one
        _, remaining_res, _ = self.client.request("GET", "/api/pillars")
        remaining = remaining_res["pillars"]
        for pillar in remaining[:-1]:
            c_del, _, _ = self.client.request(
                "DELETE", f"/api/pillars/{pillar['id']}"
            )
            self.assertEqual(c_del, 200)

        last_id = remaining[-1]["id"]
        code_last_del, err_last_del, _ = self.client.request(
            "DELETE", f"/api/pillars/{last_id}"
        )
        self.assertEqual(code_last_del, 400)
        self.assertEqual(err_last_del["error"], "validation_error")

        code_last_disable, err_last_disable, _ = self.client.request(
            "PATCH", f"/api/pillars/{last_id}", body={"is_active": False}
        )
        self.assertEqual(code_last_disable, 400)
        self.assertEqual(err_last_disable["error"], "validation_error")

        # Restart server and verify deleted default pillars were NOT resurrected
        self._stop_server()
        self.server, self.thread, self.client = _start_test_server(self.db_path)
        _, after_restart, _ = self.client.request(
            "GET", "/api/pillars?include_inactive=1"
        )
        self.assertEqual(len(after_restart["pillars"]), 1)
        self.assertEqual(after_restart["pillars"][0]["id"], last_id)

    def test_suggestions_across_all_sections_and_invalid_section(self) -> None:
        required_keys = {
            "id",
            "section",
            "title",
            "description",
            "badge",
            "priority",
            "action_label",
            "action_section",
        }
        for section in VALID_SECTIONS:
            code, body, _ = self.client.request(
                "GET", f"/api/suggestions?section={section}"
            )
            self.assertEqual(code, 200)
            self.assertEqual(body["section"], section)
            items = body["suggestions"]
            self.assertGreaterEqual(len(items), 2)
            for item in items:
                self.assertTrue(required_keys.issubset(item.keys()))
                self.assertEqual(item["section"], section)
                self.assertIn(item["action_section"], VALID_SECTIONS)

        code_invalid, err_invalid, _ = self.client.request(
            "GET", "/api/suggestions?section=invalid"
        )
        self.assertEqual(code_invalid, 400)
        self.assertEqual(err_invalid["error"], "validation_error")

    def test_goal_sprint_focus_session_hooks(self) -> None:
        conn = get_connection(self.db_path)
        now = utc_now_iso()
        try:
            with conn:
                goal_a = conn.execute(
                    """
                    INSERT INTO goals (
                        title, status, estimated_minutes, timebox_minutes,
                        created_at, updated_at
                    )
                    VALUES ('Ship Sprint Goal A', 'active', 60, 50, ?, ?)
                    """,
                    (now, now),
                ).lastrowid
                goal_b = conn.execute(
                    """
                    INSERT INTO goals (
                        title, status, estimated_minutes, timebox_minutes,
                        created_at, updated_at
                    )
                    VALUES ('Ship Sprint Goal B', 'active', 60, 50, ?, ?)
                    """,
                    (now, now),
                ).lastrowid
        finally:
            conn.close()

        # 1. Beaten sprint_50 POST sets goals.beat_timebox = True and returns updated_goal
        c1, r1, _ = self.client.request(
            "POST",
            "/api/focus-sessions",
            body={
                "mode": "sprint_50",
                "label": "Sprint A1",
                "goal_id": goal_a,
                "planned_minutes": 50,
                "actual_seconds": 2500,
                "status": "completed",
                "session_date": "2026-12-09",
            },
        )
        self.assertEqual(c1, 201)
        self.assertIsNone(r1["updated_task"])
        self.assertIsNotNone(r1["updated_goal"])
        self.assertEqual(r1["updated_goal"]["id"], goal_a)
        self.assertIs(r1["updated_goal"]["beat_timebox"], True)
        self.assertEqual(r1["updated_goal"]["status"], "active")
        self.assertEqual(r1["updated_goal"]["sprints_beaten_count"], 1)
        self.assertEqual(r1["updated_goal"]["focus_minutes_logged"], 42)

        # 2. Subsequent overtime sprint_50 without mark_goal_completed must NOT reset beat_timebox to False
        c2, r2, _ = self.client.request(
            "POST",
            "/api/focus-sessions",
            body={
                "mode": "sprint_50",
                "label": "Sprint A2 overtime",
                "goal_id": goal_a,
                "planned_minutes": 50,
                "actual_seconds": 3300,
                "status": "completed",
                "session_date": "2026-12-09",
            },
        )
        self.assertEqual(c2, 201)
        self.assertIs(r2["session"]["beat_timebox"], False)
        self.assertIsNotNone(r2["updated_goal"])
        self.assertIs(r2["updated_goal"]["beat_timebox"], True)
        self.assertEqual(r2["updated_goal"]["focus_sessions_count"], 2)

        # 3. Non-sprint pomodoro linked to goal without mark_goal_completed leaves updated_goal None
        c3, r3, _ = self.client.request(
            "POST",
            "/api/focus-sessions",
            body={
                "mode": "pomodoro",
                "label": "Pomo on A",
                "goal_id": goal_a,
                "planned_minutes": 25,
                "actual_seconds": 1500,
                "status": "completed",
                "session_date": "2026-12-09",
            },
        )
        self.assertEqual(c3, 201)
        self.assertIsNone(r3["updated_goal"])

        # 4. PATCH active sprint_50 session to completed with mark_goal_completed=True
        c4, r4, _ = self.client.request(
            "POST",
            "/api/focus-sessions",
            body={
                "mode": "sprint_50",
                "label": "Sprint B active",
                "goal_id": goal_b,
                "planned_minutes": 50,
                "actual_seconds": 0,
                "status": "active",
                "session_date": "2026-12-09",
            },
        )
        self.assertEqual(c4, 201)
        self.assertIsNone(r4["updated_goal"])
        sess_b_id = r4["session"]["id"]

        c5, r5, _ = self.client.request(
            "PATCH",
            f"/api/focus-sessions/{sess_b_id}",
            body={
                "status": "completed",
                "actual_seconds": 2800,
                "mark_goal_completed": True,
            },
        )
        self.assertEqual(c5, 200)
        self.assertIs(r5["session"]["beat_timebox"], True)
        self.assertIsNotNone(r5["updated_goal"])
        self.assertEqual(r5["updated_goal"]["id"], goal_b)
        self.assertEqual(r5["updated_goal"]["status"], "completed")
        self.assertEqual(r5["updated_goal"]["progress_pct"], 100)
        self.assertEqual(r5["updated_goal"]["progress_source"], "status")
        self.assertIs(r5["updated_goal"]["beat_timebox"], True)
        self.assertIsNotNone(r5["updated_goal"]["completed_at"])

        # 5. PATCH completed sprint_50 session with only mark_goal_completed=True completes goal A
        sess_a1_id = r1["session"]["id"]
        c6, r6, _ = self.client.request(
            "PATCH",
            f"/api/focus-sessions/{sess_a1_id}",
            body={"mark_goal_completed": True},
        )
        self.assertEqual(c6, 200)
        self.assertIsNotNone(r6["updated_goal"])
        self.assertEqual(r6["updated_goal"]["id"], goal_a)
        self.assertEqual(r6["updated_goal"]["status"], "completed")
        self.assertIs(r6["updated_goal"]["beat_timebox"], True)

        # 6. Invalid mark_goal_completed type returns 400 validation_error
        c_bad, err_bad, _ = self.client.request(
            "POST",
            "/api/focus-sessions",
            body={
                "mode": "sprint_50",
                "goal_id": goal_a,
                "mark_goal_completed": "yes",
            },
        )
        self.assertEqual(c_bad, 400)
        self.assertEqual(err_bad["error"], "validation_error")


class TestGrowthMetrics(unittest.TestCase):
    """Verify deterministic Goal, Book, and Want calculators in backend/growth_metrics.py."""

    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp_dir.cleanup)
        self.db_path = Path(self.tmp_dir.name) / "growth_metrics.db"
        init_db(self.db_path)
        self.conn = get_connection(self.db_path)
        self.addCleanup(self.conn.close)

    def test_goal_progress_precedence_and_rollups(self) -> None:
        now = utc_now_iso()
        ref_date = "2026-12-09"
        with self.conn:
            # 1. Milestone-driven sprint_50 goal (50% via 1/2 milestones), overdue
            g1 = self.conn.execute(
                """
                INSERT INTO goals (
                    title, description, status, target_date, estimated_minutes,
                    timebox_minutes, created_at, updated_at
                )
                VALUES ('Goal 1', 'Sprint goal', 'active', '2026-12-08', 60, 50, ?, ?)
                """,
                (now, now),
            ).lastrowid
            self.conn.execute(
                """
                INSERT INTO milestones (goal_id, title, is_completed, sort_order, created_at, updated_at)
                VALUES (?, 'M1', 1, 1, ?, ?), (?, 'M2', 0, 2, ?, ?)
                """,
                (g1, now, now, g1, now, now),
            )
            self.conn.execute(
                """
                INSERT INTO tasks (title, goal_id, is_completed, created_at, updated_at)
                VALUES ('T1', ?, 1, ?, ?)
                """,
                (g1, now, now),
            )
            self.conn.execute(
                """
                INSERT INTO focus_sessions (
                    mode, goal_id, planned_minutes, actual_minutes, actual_seconds,
                    beat_timebox, status, session_date, started_at, ended_at
                )
                VALUES ('sprint_50', ?, 50, 45, 2700, 1, 'completed', ?, ?, ?)
                """,
                (g1, ref_date, now, now),
            )
            self.conn.execute(
                """
                INSERT INTO wants (title, reward_goal_id, status, created_at, updated_at)
                VALUES ('Reward 1', ?, 'waiting', ?, ?)
                """,
                (g1, now, now),
            )

            # 2. Manual override takes precedence over milestones
            g2 = self.conn.execute(
                """
                INSERT INTO goals (title, status, progress_override, created_at, updated_at)
                VALUES ('Goal Manual', 'active', 72, ?, ?)
                """,
                (now, now),
            ).lastrowid
            self.conn.execute(
                "INSERT INTO milestones (goal_id, title, is_completed, created_at, updated_at) VALUES (?, 'M', 0, ?, ?)",
                (g2, now, now),
            )

            # 3. Tasks fallback when no milestones
            g3 = self.conn.execute(
                "INSERT INTO goals (title, status, created_at, updated_at) VALUES ('Goal Tasks', 'active', ?, ?)",
                (now, now),
            ).lastrowid
            self.conn.execute(
                """
                INSERT INTO tasks (title, goal_id, is_completed, created_at, updated_at)
                VALUES ('A', ?, 1, ?, ?), ('B', ?, 0, ?, ?), ('C', ?, 0, ?, ?)
                """,
                (g3, now, now, g3, now, now, g3, now, now),
            )

            # 4. Metric fallback when no milestones or tasks (capped at 100)
            g4 = self.conn.execute(
                """
                INSERT INTO goals (
                    title, status, metric_current, metric_target, metric_unit,
                    created_at, updated_at
                )
                VALUES ('Goal Metric', 'active', 15, 20, 'km', ?, ?)
                """,
                (now, now),
            ).lastrowid

            # 5. Completed status overrides everything to 100
            g5 = self.conn.execute(
                """
                INSERT INTO goals (
                    title, status, progress_override, created_at, updated_at
                )
                VALUES ('Goal Done', 'completed', 20, ?, ?)
                """,
                (now, now),
            ).lastrowid

            # 6. Empty goal -> 0 / none
            g6 = self.conn.execute(
                "INSERT INTO goals (title, status, created_at, updated_at) VALUES ('Goal Empty', 'active', ?, ?)",
                (now, now),
            ).lastrowid

        goals = fetch_goals(self.conn, ref_date)
        by_id = {g["id"]: g for g in goals}
        self.assertEqual(len(goals), 6)

        self.assertEqual(by_id[g1]["progress_pct"], 50)
        self.assertEqual(by_id[g1]["progress_source"], "milestones")
        self.assertIs(by_id[g1]["is_sprint_50"], True)
        self.assertIs(by_id[g1]["is_overdue"], True)
        self.assertEqual(by_id[g1]["milestones_total"], 2)
        self.assertEqual(by_id[g1]["milestones_completed"], 1)
        self.assertEqual(by_id[g1]["linked_tasks_total"], 1)
        self.assertEqual(by_id[g1]["linked_tasks_completed"], 1)
        self.assertEqual(by_id[g1]["focus_minutes_logged"], 45)
        self.assertEqual(by_id[g1]["focus_sessions_count"], 1)
        self.assertEqual(by_id[g1]["sprints_beaten_count"], 1)
        self.assertEqual(by_id[g1]["reward_wants_count"], 1)

        self.assertEqual(by_id[g2]["progress_pct"], 72)
        self.assertEqual(by_id[g2]["progress_source"], "manual")

        self.assertEqual(by_id[g3]["progress_pct"], 33)
        self.assertEqual(by_id[g3]["progress_source"], "tasks")

        self.assertEqual(by_id[g4]["progress_pct"], 75)
        self.assertEqual(by_id[g4]["progress_source"], "metric")
        self.assertEqual(by_id[g4]["metric_unit"], "km")

        self.assertEqual(by_id[g5]["progress_pct"], 100)
        self.assertEqual(by_id[g5]["progress_source"], "status")

        self.assertEqual(by_id[g6]["progress_pct"], 0)
        self.assertEqual(by_id[g6]["progress_source"], "none")

        self.assertEqual(len(fetch_goals(self.conn, ref_date, sprint_only=True)), 1)
        self.assertEqual(len(fetch_goals(self.conn, ref_date, q="metric")), 1)
        self.assertIsNotNone(fetch_goal_by_id(self.conn, g1, ref_date))
        self.assertIsNone(fetch_goal_by_id(self.conn, 999999, ref_date))

    def test_books_and_wants_calculators(self) -> None:
        now = utc_now_iso()
        ref_date = "2026-12-09"
        self.assertEqual(fetch_books(self.conn, ref_date), [])
        self.assertEqual(fetch_wants(self.conn, ref_date), [])

        with self.conn:
            b_reading = self.conn.execute(
                """
                INSERT INTO books (
                    title, author, status, total_pages, current_page,
                    started_date, cover_color, created_at, updated_at
                )
                VALUES ('Clean Code', 'Robert Martin', 'reading', 400, 100, '2026-12-05', '#10b981', ?, ?)
                """,
                (now, now),
            ).lastrowid
            self.conn.execute(
                """
                INSERT INTO book_logs (book_id, log_date, pages_read, page_after, note, created_at)
                VALUES (?, '2026-12-09', 30, 100, 'Morning', ?)
                """,
                (b_reading, now),
            )
            b_zero = self.conn.execute(
                """
                INSERT INTO books (title, status, total_pages, current_page, created_at, updated_at)
                VALUES ('Zero Pages', 'to_read', 0, 0, ?, ?)
                """,
                (now, now),
            ).lastrowid
            b_unread = self.conn.execute(
                """
                INSERT INTO books (title, status, total_pages, current_page, created_at, updated_at)
                VALUES ('Unread Book', 'to_read', 300, 0, ?, ?)
                """,
                (now, now),
            ).lastrowid
            b_done = self.conn.execute(
                """
                INSERT INTO books (
                    title, status, total_pages, current_page, rating,
                    started_date, completed_date, created_at, updated_at
                )
                VALUES ('Done Book', 'completed', 200, 200, 5, '2026-12-01', '2026-12-05', ?, ?)
                """,
                (now, now),
            ).lastrowid

            g_done = self.conn.execute(
                "INSERT INTO goals (title, status, created_at, updated_at) VALUES ('Unlocked Goal', 'completed', ?, ?)",
                (now, now),
            ).lastrowid
            g_open = self.conn.execute(
                "INSERT INTO goals (title, status, created_at, updated_at) VALUES ('Locked Goal', 'active', ?, ?)",
                (now, now),
            ).lastrowid

            w_ready = self.conn.execute(
                """
                INSERT INTO wants (
                    title, category, estimated_cost, priority, cooling_off_date,
                    status, reward_goal_id, created_at, updated_at
                )
                VALUES ('Keyboard', 'tech', 150.0, 'high', '2026-12-08', 'waiting', ?, ?, ?)
                """,
                (g_done, now, now),
            ).lastrowid
            w_locked = self.conn.execute(
                """
                INSERT INTO wants (
                    title, category, estimated_cost, priority, cooling_off_date,
                    status, reward_goal_id, created_at, updated_at
                )
                VALUES ('Headphones', 'tech', 200.0, 'medium', '2026-12-12', 'approved', ?, ?, ?)
                """,
                (g_open, now, now),
            ).lastrowid

        books = fetch_books(self.conn, ref_date)
        b_map = {b["id"]: b for b in books}
        self.assertEqual(b_map[b_reading]["progress_pct"], 25)
        self.assertEqual(b_map[b_reading]["remaining_pages"], 300)
        self.assertEqual(b_map[b_reading]["pages_read_today"], 30)
        # 5 days inclusive (Dec 5..Dec 9) -> 100 / 5 = 20.0 pages/day; ceil(300/20) = 15 days -> 2026-12-24
        self.assertEqual(b_map[b_reading]["pages_per_day"], 20.0)
        self.assertEqual(b_map[b_reading]["estimated_days_left"], 15)
        self.assertEqual(b_map[b_reading]["estimated_finish_date"], "2026-12-24")

        self.assertEqual(b_map[b_zero]["progress_pct"], 0)
        self.assertEqual(b_map[b_zero]["remaining_pages"], 0)
        self.assertEqual(b_map[b_zero]["pages_per_day"], 0.0)
        self.assertEqual(b_map[b_zero]["estimated_days_left"], 0)
        self.assertIsNone(b_map[b_zero]["estimated_finish_date"])

        self.assertEqual(b_map[b_unread]["progress_pct"], 0)
        self.assertEqual(b_map[b_unread]["remaining_pages"], 300)
        self.assertEqual(b_map[b_unread]["pages_per_day"], 0.0)
        self.assertIsNone(b_map[b_unread]["estimated_days_left"])
        self.assertIsNone(b_map[b_unread]["estimated_finish_date"])

        self.assertEqual(b_map[b_done]["progress_pct"], 100)
        self.assertEqual(b_map[b_done]["remaining_pages"], 0)
        self.assertEqual(b_map[b_done]["estimated_days_left"], 0)
        self.assertEqual(b_map[b_done]["estimated_finish_date"], "2026-12-05")
        self.assertIsNotNone(fetch_book_by_id(self.conn, b_reading, ref_date))

        book_summary = summarize_books(books)
        self.assertEqual(book_summary["total"], 4)
        self.assertEqual(book_summary["pages_read_today"], 30)
        self.assertEqual(book_summary["total_pages_read"], 300)
        self.assertEqual(book_summary["avg_rating"], 5.0)

        wants = fetch_wants(self.conn, ref_date)
        w_map = {w["id"]: w for w in wants}
        self.assertEqual(w_map[w_ready]["cooling_off_days_left"], -1)
        self.assertIs(w_map[w_ready]["is_cooling_off_complete"], True)
        self.assertIs(w_map[w_ready]["is_reward_unlocked"], True)
        self.assertIs(w_map[w_ready]["is_ready_to_buy"], True)

        self.assertEqual(w_map[w_locked]["cooling_off_days_left"], 3)
        self.assertIs(w_map[w_locked]["is_cooling_off_complete"], False)
        self.assertIs(w_map[w_locked]["is_reward_unlocked"], False)
        self.assertIs(w_map[w_locked]["is_ready_to_buy"], False)

        ready_wants = fetch_wants(self.conn, ref_date, ready_only=True)
        self.assertEqual([w["id"] for w in ready_wants], [w_ready])
        self.assertIsNotNone(fetch_want_by_id(self.conn, w_ready, ref_date))

        want_summary = summarize_wants(wants)
        self.assertEqual(want_summary["total"], 2)
        self.assertEqual(want_summary["ready_count"], 1)
        self.assertEqual(want_summary["active_estimated_cost"], 350.0)
        self.assertEqual(want_summary["purchased_cost"], 0.0)


if __name__ == "__main__":
    unittest.main()
