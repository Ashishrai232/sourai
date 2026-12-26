"""Pure-stdlib SQLite backup export, schema validator, and atomic restore engine."""

from __future__ import annotations

import sqlite3
from typing import Any

from backend.config import APP_NAME
from backend.db import utc_now_iso

INSERT_ORDER: tuple[str, ...] = (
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
)

DELETE_ORDER: tuple[str, ...] = (
    "book_logs",
    "books",
    "habit_logs",
    "habits",
    "focus_sessions",
    "tasks",
    "wants",
    "milestones",
    "goals",
    "daily_checkins",
    "pillars",
    "settings",
)

CORE_TABLES: tuple[str, ...] = INSERT_ORDER

_TABLE_COLUMNS: dict[str, tuple[str, ...]] = {
    "settings": (
        "id",
        "app_name",
        "theme",
        "accent_color",
        "sidebar_collapsed",
        "office_target_hours",
        "office_work_minutes",
        "office_break_minutes",
        "office_notifications_enabled",
        "created_at",
        "updated_at",
    ),
    "pillars": (
        "id",
        "name",
        "slug",
        "color",
        "icon",
        "sort_order",
        "is_active",
        "created_at",
        "updated_at",
    ),
    "goals": (
        "id",
        "title",
        "description",
        "pillar_id",
        "status",
        "target_date",
        "estimated_minutes",
        "timebox_minutes",
        "beat_timebox",
        "progress_override",
        "metric_current",
        "metric_target",
        "metric_unit",
        "completed_at",
        "created_at",
        "updated_at",
    ),
    "milestones": (
        "id",
        "goal_id",
        "title",
        "is_completed",
        "sort_order",
        "completed_at",
        "created_at",
        "updated_at",
    ),
    "tasks": (
        "id",
        "title",
        "notes",
        "pillar_id",
        "goal_id",
        "priority",
        "due_date",
        "scheduled_date",
        "estimated_minutes",
        "timebox_minutes",
        "beat_timebox",
        "is_completed",
        "completed_date",
        "completed_at",
        "created_at",
        "updated_at",
    ),
    "habits": (
        "id",
        "title",
        "description",
        "pillar_id",
        "time_of_day",
        "weekly_target",
        "streak_freezes",
        "is_grooming",
        "is_active",
        "sort_order",
        "created_at",
        "updated_at",
    ),
    "habit_logs": (
        "id",
        "habit_id",
        "log_date",
        "status",
        "note",
        "created_at",
    ),
    "focus_sessions": (
        "id",
        "mode",
        "label",
        "task_id",
        "goal_id",
        "planned_minutes",
        "actual_minutes",
        "actual_seconds",
        "is_office_cycle",
        "office_cycle_number",
        "beat_timebox",
        "status",
        "session_date",
        "started_at",
        "ended_at",
        "notes",
        "break_minutes",
    ),
    "books": (
        "id",
        "title",
        "author",
        "status",
        "total_pages",
        "current_page",
        "pillar_id",
        "cover_color",
        "rating",
        "takeaways",
        "started_date",
        "completed_date",
        "created_at",
        "updated_at",
    ),
    "book_logs": (
        "id",
        "book_id",
        "log_date",
        "pages_read",
        "page_after",
        "note",
        "created_at",
    ),
    "wants": (
        "id",
        "title",
        "category",
        "pillar_id",
        "estimated_cost",
        "currency",
        "priority",
        "why_note",
        "cooling_off_date",
        "status",
        "reward_goal_id",
        "purchased_date",
        "created_at",
        "updated_at",
    ),
    "daily_checkins": (
        "id",
        "checkin_date",
        "mood_score",
        "energy_score",
        "reflection",
        "created_at",
        "updated_at",
    ),
}


def get_current_schema_version(conn: sqlite3.Connection) -> int:
    """Return the highest applied migration version from schema_migrations."""
    row = conn.execute(
        "SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations"
    ).fetchone()
    return int(row[0]) if row is not None else 0


def export_backup(conn: sqlite3.Connection) -> dict[str, Any]:
    """Export all 12 core SOURAI tables as a deterministic JSON-serializable snapshot."""
    data: dict[str, list[dict[str, Any]]] = {}
    counts: dict[str, int] = {}

    for table in INSERT_ORDER:
        columns = _TABLE_COLUMNS[table]
        col_sql = ", ".join(columns)
        rows = conn.execute(f"SELECT {col_sql} FROM {table} ORDER BY id ASC").fetchall()
        table_rows = [
            {col: row[idx] for idx, col in enumerate(columns)} for row in rows
        ]
        data[table] = table_rows
        counts[table] = len(table_rows)

    return {
        "app": APP_NAME,
        "schema_version": get_current_schema_version(conn),
        "exported_at": utc_now_iso(),
        "counts": counts,
        "data": data,
    }
