"""Phase 2 Cockpit REST API handlers (tasks, habits, focus timer, check-ins, goals)."""

from __future__ import annotations

import re
import sqlite3
from datetime import datetime
from typing import Any

from backend.db import utc_now_iso
from backend.growth_metrics import fetch_goal_by_id
from backend.streaks import compute_habit_stats
from backend.validation import (
    BadRequestError,
    is_strict_int,
    parse_bool_query,
    today_local_date,
    validate_allowed_keys,
    validate_bool,
    validate_enum,
    validate_int_range,
    validate_iso_date,
    validate_optional_fk,
    validate_str,
)

_TASK_ID_RE = re.compile(r"^/api/tasks/(\d+)$")
_TASK_TOGGLE_RE = re.compile(r"^/api/tasks/(\d+)/toggle$")
_HABIT_ID_RE = re.compile(r"^/api/habits/(\d+)$")
_HABIT_LOG_RE = re.compile(r"^/api/habits/(\d+)/log$")
_FOCUS_ID_RE = re.compile(r"^/api/focus-sessions/(\d+)$")
_CHECKIN_DATE_RE = re.compile(r"^/api/checkins/([^/]+)$")

_TASK_PRIORITIES: tuple[str, ...] = ("low", "medium", "high", "urgent")
_TASK_STATUS_FILTERS: tuple[str, ...] = ("all", "open", "completed")
_TASK_SORTS: tuple[str, ...] = ("smart", "priority", "due_date", "created_at")
_TIME_OF_DAY_OPTIONS: tuple[str, ...] = ("morning", "afternoon", "evening", "anytime")
_HABIT_LOG_STATUSES: tuple[str, ...] = ("completed", "freeze", "skipped")
_FOCUS_MODES: tuple[str, ...] = (
    "pomodoro",
    "office_50_10",
    "sprint_50",
    "custom",
    "stopwatch",
)
_FOCUS_STATUSES: tuple[str, ...] = ("completed", "interrupted", "active")
_GOAL_STATUSES: tuple[str, ...] = ("active", "completed", "paused", "archived")

_TASK_CREATE_KEYS = frozenset(
    {
        "title",
        "notes",
        "pillar_id",
        "goal_id",
        "priority",
        "due_date",
        "scheduled_date",
        "estimated_minutes",
        "timebox_minutes",
        "is_sprint_50",
    }
)
_TASK_PATCH_KEYS = _TASK_CREATE_KEYS | frozenset(
    {"is_completed", "completed_date", "beat_timebox"}
)
_HABIT_KEYS = frozenset(
    {
        "title",
        "description",
        "pillar_id",
        "time_of_day",
        "weekly_target",
        "streak_freezes",
        "is_grooming",
        "is_active",
        "sort_order",
    }
)
_FOCUS_CREATE_KEYS = frozenset(
    {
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
        "mark_task_completed",
        "mark_goal_completed",
    }
)
_FOCUS_PATCH_KEYS = frozenset(
    {
        "label",
        "task_id",
        "goal_id",
        "planned_minutes",
        "actual_minutes",
        "actual_seconds",
        "beat_timebox",
        "status",
        "notes",
        "break_minutes",
        "ended_at",
        "mark_task_completed",
        "mark_goal_completed",
    }
)

_TASK_BASE_SELECT = """
    SELECT
        t.*,
        p.name AS pillar_name,
        p.color AS pillar_color,
        g.title AS goal_title,
        COALESCE(fs.focus_minutes_logged, 0) AS focus_minutes_logged
    FROM tasks t
    LEFT JOIN pillars p ON p.id = t.pillar_id
    LEFT JOIN goals g ON g.id = t.goal_id
    LEFT JOIN (
        SELECT task_id, COALESCE(SUM(actual_minutes), 0) AS focus_minutes_logged
        FROM focus_sessions
        WHERE task_id IS NOT NULL
        GROUP BY task_id
    ) fs ON fs.task_id = t.id
"""

_FOCUS_BASE_SELECT = """
    SELECT
        fs.*,
        t.title AS task_title,
        g.title AS goal_title
    FROM focus_sessions fs
    LEFT JOIN tasks t ON t.id = fs.task_id
    LEFT JOIN goals g ON g.id = fs.goal_id
"""


def _query_one(query: dict[str, list[str]], key: str) -> str | None:
    """Return the first query param string or None."""
    values = query.get(key)
    if not values:
        return None
    return values[0]


def _parse_int_query(query: dict[str, list[str]], key: str, min_val: int = 1, max_val: int = 10_000_000) -> int | None:
    """Parse an optional positive integer query parameter."""
    raw = _query_one(query, key)
    if raw is None or raw.strip() == "":
        return None
    try:
        val = int(raw.strip())
    except ValueError as exc:
        raise BadRequestError(
            "validation_error",
            f"Query parameter '{key}' must be an integer.",
        ) from exc
    if not (min_val <= val <= max_val):
        raise BadRequestError(
            "validation_error",
            f"Query parameter '{key}' must be between {min_val} and {max_val}.",
        )
    return val


def _serialize_goal(row: sqlite3.Row) -> dict[str, Any]:
    """Serialize a goals row (with joined pillar metadata)."""
    return {
        "id": int(row["id"]),
        "title": row["title"],
        "description": row["description"],
        "pillar_id": int(row["pillar_id"]) if row["pillar_id"] is not None else None,
        "pillar_name": row["pillar_name"],
        "pillar_color": row["pillar_color"],
        "status": row["status"],
        "target_date": row["target_date"],
        "estimated_minutes": (
            int(row["estimated_minutes"])
            if row["estimated_minutes"] is not None
            else None
        ),
        "timebox_minutes": (
            int(row["timebox_minutes"])
            if row["timebox_minutes"] is not None
            else None
        ),
        "beat_timebox": bool(row["beat_timebox"]),
        "completed_at": row["completed_at"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _serialize_task(row: sqlite3.Row) -> dict[str, Any]:
    """Serialize a tasks row with pillar/goal context and logged focus minutes."""
    timebox = (
        int(row["timebox_minutes"]) if row["timebox_minutes"] is not None else None
    )
    return {
        "id": int(row["id"]),
        "title": row["title"],
        "notes": row["notes"],
        "pillar_id": int(row["pillar_id"]) if row["pillar_id"] is not None else None,
        "pillar_name": row["pillar_name"],
        "pillar_color": row["pillar_color"],
        "goal_id": int(row["goal_id"]) if row["goal_id"] is not None else None,
        "goal_title": row["goal_title"],
        "priority": row["priority"],
        "due_date": row["due_date"],
        "scheduled_date": row["scheduled_date"],
        "estimated_minutes": (
            int(row["estimated_minutes"])
            if row["estimated_minutes"] is not None
            else None
        ),
        "timebox_minutes": timebox,
        "is_sprint_50": timebox == 50,
        "beat_timebox": bool(row["beat_timebox"]),
        "is_completed": bool(row["is_completed"]),
        "completed_date": row["completed_date"],
        "completed_at": row["completed_at"],
        "focus_minutes_logged": int(row["focus_minutes_logged"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _serialize_habit(row: sqlite3.Row, stats: dict[str, Any]) -> dict[str, Any]:
    """Serialize a habits row merged with computed forgiving streak statistics."""
    return {
        "id": int(row["id"]),
        "title": row["title"],
        "description": row["description"],
        "pillar_id": int(row["pillar_id"]) if row["pillar_id"] is not None else None,
        "pillar_name": row["pillar_name"],
        "pillar_color": row["pillar_color"],
        "time_of_day": row["time_of_day"],
        "weekly_target": int(row["weekly_target"]),
        "streak_freezes": int(row["streak_freezes"]),
        "is_grooming": bool(row["is_grooming"]),
        "is_active": bool(row["is_active"]),
        "sort_order": int(row["sort_order"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        **stats,
    }


def _serialize_focus_session(row: sqlite3.Row) -> dict[str, Any]:
    """Serialize a focus_sessions row with optional linked task/goal titles."""
    return {
        "id": int(row["id"]),
        "mode": row["mode"],
        "label": row["label"],
        "task_id": int(row["task_id"]) if row["task_id"] is not None else None,
        "task_title": row["task_title"],
        "goal_id": int(row["goal_id"]) if row["goal_id"] is not None else None,
        "goal_title": row["goal_title"],
        "planned_minutes": int(row["planned_minutes"]),
        "actual_minutes": int(row["actual_minutes"]),
        "actual_seconds": int(row["actual_seconds"]),
        "is_office_cycle": bool(row["is_office_cycle"]),
        "office_cycle_number": (
            int(row["office_cycle_number"])
            if row["office_cycle_number"] is not None
            else None
        ),
        "beat_timebox": bool(row["beat_timebox"]),
        "status": row["status"],
        "session_date": row["session_date"],
        "started_at": row["started_at"],
        "ended_at": row["ended_at"],
        "notes": row["notes"],
        "break_minutes": int(row["break_minutes"]),
    }


def _serialize_checkin(row: sqlite3.Row) -> dict[str, Any]:
    """Serialize a daily_checkins row."""
    return {
        "id": int(row["id"]),
        "checkin_date": row["checkin_date"],
        "mood_score": int(row["mood_score"]),
        "energy_score": int(row["energy_score"]),
        "reflection": row["reflection"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _fetch_task(conn: sqlite3.Connection, task_id: int) -> dict[str, Any] | None:
    """Fetch and serialize a single task by id."""
    row = conn.execute(f"{_TASK_BASE_SELECT} WHERE t.id = ?", (task_id,)).fetchone()
    return _serialize_task(row) if row is not None else None


def _fetch_focus_session(
    conn: sqlite3.Connection, session_id: int
) -> dict[str, Any] | None:
    """Fetch and serialize a single focus session by id."""
    row = conn.execute(
        f"{_FOCUS_BASE_SELECT} WHERE fs.id = ?", (session_id,)
    ).fetchone()
    return _serialize_focus_session(row) if row is not None else None


def _fetch_habits_with_stats(
    conn: sqlite3.Connection,
    target_date: str,
    include_inactive: bool = False,
    time_of_day: str | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Fetch matching habits, batch-load logs, compute stats and daily summary."""
    conditions: list[str] = []
    params: list[Any] = []
    if not include_inactive:
        conditions.append("h.is_active = 1")
    if time_of_day is not None:
        conditions.append("h.time_of_day = ?")
        params.append(time_of_day)

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    habit_rows = conn.execute(
        f"""
        SELECT h.*, p.name AS pillar_name, p.color AS pillar_color
        FROM habits h
        LEFT JOIN pillars p ON p.id = h.pillar_id
        {where_sql}
        ORDER BY
            CASE h.time_of_day
                WHEN 'morning' THEN 0
                WHEN 'afternoon' THEN 1
                WHEN 'evening' THEN 2
                ELSE 3
            END ASC,
            h.sort_order ASC,
            h.id ASC
        """,
        params,
    ).fetchall()

    logs_by_habit: dict[int, list[sqlite3.Row]] = {}
    if habit_rows:
        habit_ids = [int(r["id"]) for r in habit_rows]
        placeholders = ",".join("?" for _ in habit_ids)
        log_rows = conn.execute(
            f"""
            SELECT * FROM habit_logs
            WHERE habit_id IN ({placeholders})
            ORDER BY log_date ASC
            """,
            habit_ids,
        ).fetchall()
        for log_row in log_rows:
            logs_by_habit.setdefault(int(log_row["habit_id"]), []).append(log_row)

    habits_out: list[dict[str, Any]] = []
    by_tod: dict[str, dict[str, int]] = {
        tod: {"total": 0, "completed": 0, "frozen": 0}
        for tod in _TIME_OF_DAY_OPTIONS
    }
    active_total = 0
    completed_today = 0
    frozen_today = 0

    for row in habit_rows:
        hid = int(row["id"])
        stats = compute_habit_stats(row, logs_by_habit.get(hid, []), target_date)
        item = _serialize_habit(row, stats)
        habits_out.append(item)

        if item["is_active"]:
            active_total += 1
            tod = item["time_of_day"]
            by_tod[tod]["total"] += 1
            if item["today_status"] == "completed":
                completed_today += 1
                by_tod[tod]["completed"] += 1
            elif item["today_status"] == "freeze":
                frozen_today += 1
                by_tod[tod]["frozen"] += 1

    done_today = completed_today + frozen_today
    completion_pct = round((done_today / active_total) * 100) if active_total > 0 else 0
    summary = {
        "total": active_total,
        "completed_today": completed_today,
        "frozen_today": frozen_today,
        "done_today": done_today,
        "completion_pct": completion_pct,
        "by_time_of_day": by_tod,
    }
    return habits_out, summary


def _fetch_habit_with_stats(
    conn: sqlite3.Connection, habit_id: int, target_date: str
) -> dict[str, Any] | None:
    """Fetch a single habit with computed forgiving streak stats."""
    row = conn.execute(
        """
        SELECT h.*, p.name AS pillar_name, p.color AS pillar_color
        FROM habits h
        LEFT JOIN pillars p ON p.id = h.pillar_id
        WHERE h.id = ?
        """,
        (habit_id,),
    ).fetchone()
    if row is None:
        return None
    logs = conn.execute(
        "SELECT * FROM habit_logs WHERE habit_id = ? ORDER BY log_date ASC",
        (habit_id,),
    ).fetchall()
    return _serialize_habit(row, compute_habit_stats(row, logs, target_date))


def compute_office_summary(
    conn: sqlite3.Connection, target_date: str
) -> dict[str, Any]:
    """Compute Office 50-10 cycle and 5-hour target metrics for target_date."""
    cfg_row = conn.execute(
        """
        SELECT office_target_hours, office_work_minutes, office_break_minutes,
               office_notifications_enabled
        FROM settings
        WHERE id = 1
        """
    ).fetchone()

    target_hours = int(cfg_row["office_target_hours"]) if cfg_row else 5
    work_minutes = int(cfg_row["office_work_minutes"]) if cfg_row else 50
    break_minutes = int(cfg_row["office_break_minutes"]) if cfg_row else 10
    notifications_enabled = (
        bool(cfg_row["office_notifications_enabled"]) if cfg_row else False
    )

    agg = conn.execute(
        """
        SELECT
            COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_cycles,
            COALESCE(SUM(actual_seconds), 0) AS logged_work_seconds
        FROM focus_sessions
        WHERE session_date = ?
          AND is_office_cycle = 1
          AND status IN ('completed', 'interrupted')
        """,
        (target_date,),
    ).fetchone()

    completed_cycles = int(agg["completed_cycles"]) if agg else 0
    logged_work_seconds = int(agg["logged_work_seconds"]) if agg else 0
    logged_work_minutes = round(logged_work_seconds / 60)

    target_cycles = target_hours
    target_work_minutes = target_hours * work_minutes
    equivalent_office_hours = round(
        logged_work_seconds / max(work_minutes * 60, 1), 2
    )
    remaining_cycles = max(0, target_cycles - completed_cycles)
    remaining_work_minutes = max(0, target_work_minutes - logged_work_minutes)
    progress_pct = min(
        100,
        round((logged_work_seconds / max(target_work_minutes * 60, 1)) * 100),
    )
    is_target_met = (
        completed_cycles >= target_cycles
        or logged_work_minutes >= target_work_minutes
    )

    today = today_local_date()
    local_hour = datetime.now().hour
    if is_target_met:
        reminder_level = "complete"
        reminder_message = (
            f"Daily {target_hours}h Office 50-10 target complete "
            f"({completed_cycles}/{target_cycles} cycles · {logged_work_minutes}m logged)."
        )
    elif target_date < today or (
        target_date == today
        and (
            (local_hour >= 15 and completed_cycles == 0)
            or (local_hour >= 14 and max(0, 19 - local_hour) < remaining_cycles)
        )
    ):
        reminder_level = "behind"
        reminder_message = (
            f"Behind on {target_hours}h Office 50-10 target: "
            f"{completed_cycles}/{target_cycles} cycles done — "
            f"{remaining_cycles} cycle(s) ({remaining_work_minutes}m work) remaining."
        )
    else:
        reminder_level = "active"
        reminder_message = (
            f"{completed_cycles}/{target_cycles} Office 50-10 cycles logged — "
            f"{remaining_cycles} cycle(s) ({remaining_work_minutes}m work) left "
            f"for your {target_hours}h goal."
        )

    return {
        "date": target_date,
        "target_hours": target_hours,
        "work_minutes": work_minutes,
        "break_minutes": break_minutes,
        "notifications_enabled": notifications_enabled,
        "completed_cycles": completed_cycles,
        "target_cycles": target_cycles,
        "target_work_minutes": target_work_minutes,
        "logged_work_seconds": logged_work_seconds,
        "logged_work_minutes": logged_work_minutes,
        "equivalent_office_hours": equivalent_office_hours,
        "remaining_cycles": remaining_cycles,
        "remaining_work_minutes": remaining_work_minutes,
        "progress_pct": progress_pct,
        "is_target_met": is_target_met,
        "reminder_level": reminder_level,
        "reminder_message": reminder_message,
    }


def _handle_get_goals(
    handler: Any, conn: sqlite3.Connection, query: dict[str, list[str]]
) -> None:
    """Handle GET /api/goals."""
    raw_status = _query_one(query, "status")
    where_sql = ""
    params: list[Any] = []
    if raw_status is not None and raw_status.strip() != "":
        cleaned = raw_status.strip()
        if cleaned != "all":
            status = validate_enum(cleaned, "status", _GOAL_STATUSES)
            where_sql = "WHERE g.status = ?"
            params.append(status)

    rows = conn.execute(
        f"""
        SELECT g.*, p.name AS pillar_name, p.color AS pillar_color
        FROM goals g
        LEFT JOIN pillars p ON p.id = g.pillar_id
        {where_sql}
        ORDER BY g.created_at DESC, g.id DESC
        """,
        params,
    ).fetchall()
    handler._send_json(200, {"goals": [_serialize_goal(r) for r in rows]})


def _handle_get_tasks(
    handler: Any, conn: sqlite3.Connection, query: dict[str, list[str]]
) -> None:
    """Handle GET /api/tasks with filtering and smart sorting."""
    status_raw = (_query_one(query, "status") or "all").strip()
    status_filter = validate_enum(status_raw, "status", _TASK_STATUS_FILTERS)
    sort_raw = (_query_one(query, "sort") or "smart").strip()
    sort_key = validate_enum(sort_raw, "sort", _TASK_SORTS)

    conditions: list[str] = []
    params: list[Any] = []

    if status_filter == "open":
        conditions.append("t.is_completed = 0")
    elif status_filter == "completed":
        conditions.append("t.is_completed = 1")

    pillar_id = _parse_int_query(query, "pillar_id")
    if pillar_id is not None:
        conditions.append("t.pillar_id = ?")
        params.append(pillar_id)

    raw_priority = _query_one(query, "priority")
    if raw_priority is not None and raw_priority.strip() != "":
        priority = validate_enum(raw_priority, "priority", _TASK_PRIORITIES)
        conditions.append("t.priority = ?")
        params.append(priority)

    raw_due = _query_one(query, "due_date")
    if raw_due is not None and raw_due.strip() != "":
        due_date = validate_iso_date(raw_due, "due_date")
        conditions.append("t.due_date = ?")
        params.append(due_date)

    sprint_only = parse_bool_query(_query_one(query, "sprint_only"), "sprint_only")
    if sprint_only:
        conditions.append("t.timebox_minutes = 50")

    raw_q = _query_one(query, "q")
    if raw_q is not None and raw_q.strip() != "":
        needle = raw_q.strip().lower()
        conditions.append(
            "(INSTR(LOWER(t.title), ?) > 0 OR INSTR(LOWER(t.notes), ?) > 0)"
        )
        params.extend([needle, needle])

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    priority_case = (
        "CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 "
        "WHEN 'medium' THEN 2 ELSE 3 END ASC"
    )
    due_case = "CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END ASC, t.due_date ASC"

    order_map = {
        "smart": f"t.is_completed ASC, {priority_case}, {due_case}, t.created_at DESC, t.id DESC",
        "priority": f"{priority_case}, t.is_completed ASC, t.id DESC",
        "due_date": f"{due_case}, t.is_completed ASC, t.id DESC",
        "created_at": "t.created_at DESC, t.id DESC",
    }

    rows = conn.execute(
        f"{_TASK_BASE_SELECT} {where_sql} ORDER BY {order_map[sort_key]}",
        params,
    ).fetchall()
    handler._send_json(200, {"tasks": [_serialize_task(r) for r in rows]})


def _handle_create_task(handler: Any, conn: sqlite3.Connection) -> None:
    """Handle POST /api/tasks."""
    payload = handler._read_json_body()
    validate_allowed_keys(payload, _TASK_CREATE_KEYS, entity="task")

    title = validate_str(payload.get("title"), "title", min_len=1, max_len=200)
    notes = (
        validate_str(payload.get("notes"), "notes", min_len=0, max_len=2000)
        if payload.get("notes") is not None
        else ""
    )
    pillar_id = validate_optional_fk(
        conn, "pillars", payload.get("pillar_id"), "pillar_id"
    )
    goal_id = validate_optional_fk(conn, "goals", payload.get("goal_id"), "goal_id")
    raw_priority = payload.get("priority")
    priority = (
        validate_enum(raw_priority, "priority", _TASK_PRIORITIES)
        if raw_priority is not None
        else "medium"
    )
    due_date = validate_iso_date(payload.get("due_date"), "due_date", allow_none=True)
    scheduled_date = validate_iso_date(
        payload.get("scheduled_date"), "scheduled_date", allow_none=True
    )

    is_sprint_50 = (
        validate_bool(payload["is_sprint_50"], "is_sprint_50")
        if payload.get("is_sprint_50") is not None
        else False
    )
    estimated_minutes = validate_int_range(
        payload.get("estimated_minutes"),
        "estimated_minutes",
        1,
        1440,
        allow_none=True,
    )
    timebox_minutes = validate_int_range(
        payload.get("timebox_minutes"),
        "timebox_minutes",
        1,
        1440,
        allow_none=True,
    )
    if is_sprint_50:
        if estimated_minutes is None:
            estimated_minutes = 60
        if timebox_minutes is None:
            timebox_minutes = 50

    now = utc_now_iso()
    with conn:
        cur = conn.execute(
            """
            INSERT INTO tasks (
                title, notes, pillar_id, goal_id, priority,
                due_date, scheduled_date, estimated_minutes, timebox_minutes,
                beat_timebox, is_completed, completed_date, completed_at,
                created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, NULL, NULL, ?, ?)
            """,
            (
                title,
                notes,
                pillar_id,
                goal_id,
                priority,
                due_date,
                scheduled_date,
                estimated_minutes,
                timebox_minutes,
                now,
                now,
            ),
        )
        task_id = int(cur.lastrowid)

    task = _fetch_task(conn, task_id)
    assert task is not None
    handler._send_json(201, {"task": task})


def _handle_patch_task(
    handler: Any, conn: sqlite3.Connection, task_id: int
) -> None:
    """Handle PATCH /api/tasks/<id>."""
    existing = conn.execute(
        "SELECT * FROM tasks WHERE id = ?", (task_id,)
    ).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", "Task not found.")
        return

    payload = handler._read_json_body()
    validate_allowed_keys(payload, _TASK_PATCH_KEYS, entity="task")

    updates: dict[str, Any] = {}
    if "title" in payload:
        updates["title"] = validate_str(
            payload["title"], "title", min_len=1, max_len=200
        )
    if "notes" in payload:
        updates["notes"] = (
            validate_str(payload["notes"], "notes", min_len=0, max_len=2000)
            if payload["notes"] is not None
            else ""
        )
    if "pillar_id" in payload:
        updates["pillar_id"] = validate_optional_fk(
            conn, "pillars", payload["pillar_id"], "pillar_id"
        )
    if "goal_id" in payload:
        updates["goal_id"] = validate_optional_fk(
            conn, "goals", payload["goal_id"], "goal_id"
        )
    if "priority" in payload:
        updates["priority"] = validate_enum(
            payload["priority"], "priority", _TASK_PRIORITIES
        )
    if "due_date" in payload:
        updates["due_date"] = validate_iso_date(
            payload["due_date"], "due_date", allow_none=True
        )
    if "scheduled_date" in payload:
        updates["scheduled_date"] = validate_iso_date(
            payload["scheduled_date"], "scheduled_date", allow_none=True
        )
    if "estimated_minutes" in payload:
        updates["estimated_minutes"] = validate_int_range(
            payload["estimated_minutes"],
            "estimated_minutes",
            1,
            1440,
            allow_none=True,
        )
    if "timebox_minutes" in payload:
        updates["timebox_minutes"] = validate_int_range(
            payload["timebox_minutes"],
            "timebox_minutes",
            1,
            1440,
            allow_none=True,
        )
    if "is_sprint_50" in payload:
        is_sprint = validate_bool(payload["is_sprint_50"], "is_sprint_50")
        if is_sprint:
            if "timebox_minutes" not in updates:
                updates["timebox_minutes"] = 50
            if (
                "estimated_minutes" not in updates
                and existing["estimated_minutes"] is None
            ):
                updates["estimated_minutes"] = 60
        elif "timebox_minutes" not in updates:
            updates["timebox_minutes"] = None

    was_completed = bool(existing["is_completed"])
    new_completed = was_completed
    if "is_completed" in payload:
        new_completed = validate_bool(payload["is_completed"], "is_completed")
        updates["is_completed"] = 1 if new_completed else 0
        if not was_completed and new_completed:
            provided_date = (
                validate_iso_date(
                    payload.get("completed_date"), "completed_date", allow_none=True
                )
                if "completed_date" in payload
                else None
            )
            updates["completed_date"] = provided_date or today_local_date()
            updates["completed_at"] = utc_now_iso()
        elif was_completed and not new_completed:
            updates["completed_date"] = None
            updates["completed_at"] = None
            updates["beat_timebox"] = 0
    elif "completed_date" in payload and was_completed:
        updates["completed_date"] = validate_iso_date(
            payload["completed_date"], "completed_date", allow_none=True
        )

    if "beat_timebox" in payload and new_completed:
        updates["beat_timebox"] = (
            1 if validate_bool(payload["beat_timebox"], "beat_timebox") else 0
        )

    if not updates:
        raise BadRequestError(
            "validation_error", "Provide at least one task field to update."
        )

    updates["updated_at"] = utc_now_iso()
    assignments = ", ".join(f"{col} = ?" for col in updates.keys())
    with conn:
        conn.execute(
            f"UPDATE tasks SET {assignments} WHERE id = ?",
            [*updates.values(), task_id],
        )

    task = _fetch_task(conn, task_id)
    assert task is not None
    handler._send_json(200, {"task": task})


def _handle_toggle_task(
    handler: Any, conn: sqlite3.Connection, task_id: int
) -> None:
    """Handle POST /api/tasks/<id>/toggle."""
    existing = conn.execute(
        "SELECT * FROM tasks WHERE id = ?", (task_id,)
    ).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", "Task not found.")
        return

    payload = handler._read_json_body(allow_empty=True)
    validate_allowed_keys(payload, frozenset({"date"}), entity="task toggle")
    toggle_date = (
        validate_iso_date(payload["date"], "date")
        if payload.get("date") is not None
        else today_local_date()
    )

    now = utc_now_iso()
    with conn:
        if int(existing["is_completed"]) == 0:
            conn.execute(
                """
                UPDATE tasks
                SET is_completed = 1,
                    completed_date = ?,
                    completed_at = ?,
                    updated_at = ?
                WHERE id = ?
                """,
                (toggle_date, now, now, task_id),
            )
        else:
            conn.execute(
                """
                UPDATE tasks
                SET is_completed = 0,
                    completed_date = NULL,
                    completed_at = NULL,
                    beat_timebox = 0,
                    updated_at = ?
                WHERE id = ?
                """,
                (now, task_id),
            )

    task = _fetch_task(conn, task_id)
    assert task is not None
    handler._send_json(200, {"task": task})


def _handle_delete_task(
    handler: Any, conn: sqlite3.Connection, task_id: int
) -> None:
    """Handle DELETE /api/tasks/<id>."""
    existing = conn.execute(
        "SELECT id FROM tasks WHERE id = ?", (task_id,)
    ).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", "Task not found.")
        return

    with conn:
        conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
    handler._send_json(200, {"deleted": True, "id": task_id})


def _handle_get_habits(
    handler: Any, conn: sqlite3.Connection, query: dict[str, list[str]]
) -> None:
    """Handle GET /api/habits."""
    target_date = (
        validate_iso_date(_query_one(query, "date"), "date", allow_none=True)
        or today_local_date()
    )
    include_inactive = (
        parse_bool_query(_query_one(query, "include_inactive"), "include_inactive")
        or False
    )
    raw_tod = _query_one(query, "time_of_day")
    time_of_day = (
        validate_enum(raw_tod, "time_of_day", _TIME_OF_DAY_OPTIONS)
        if raw_tod is not None and raw_tod.strip() != ""
        else None
    )

    habits, summary = _fetch_habits_with_stats(
        conn, target_date, include_inactive=include_inactive, time_of_day=time_of_day
    )
    handler._send_json(
        200, {"date": target_date, "habits": habits, "summary": summary}
    )


def _handle_create_habit(handler: Any, conn: sqlite3.Connection) -> None:
    """Handle POST /api/habits."""
    payload = handler._read_json_body()
    validate_allowed_keys(payload, _HABIT_KEYS, entity="habit")

    title = validate_str(payload.get("title"), "title", min_len=1, max_len=120)
    description = (
        validate_str(
            payload.get("description"), "description", min_len=0, max_len=500
        )
        if payload.get("description") is not None
        else ""
    )
    pillar_id = validate_optional_fk(
        conn, "pillars", payload.get("pillar_id"), "pillar_id"
    )
    time_of_day = (
        validate_enum(payload["time_of_day"], "time_of_day", _TIME_OF_DAY_OPTIONS)
        if payload.get("time_of_day") is not None
        else "morning"
    )
    weekly_target = (
        validate_int_range(payload["weekly_target"], "weekly_target", 1, 7)
        if payload.get("weekly_target") is not None
        else 5
    )
    streak_freezes = (
        validate_int_range(payload["streak_freezes"], "streak_freezes", 0, 10)
        if payload.get("streak_freezes") is not None
        else 1
    )
    is_grooming = (
        validate_bool(payload["is_grooming"], "is_grooming")
        if payload.get("is_grooming") is not None
        else True
    )
    is_active = (
        validate_bool(payload["is_active"], "is_active")
        if payload.get("is_active") is not None
        else True
    )
    if payload.get("sort_order") is not None:
        sort_order = validate_int_range(
            payload["sort_order"], "sort_order", 0, 10000
        )
    else:
        max_row = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM habits"
        ).fetchone()
        sort_order = int(max_row["max_order"]) + 1 if max_row else 1

    now = utc_now_iso()
    with conn:
        cur = conn.execute(
            """
            INSERT INTO habits (
                title, description, pillar_id, time_of_day, weekly_target,
                streak_freezes, is_grooming, is_active, sort_order,
                created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                title,
                description,
                pillar_id,
                time_of_day,
                weekly_target,
                streak_freezes,
                1 if is_grooming else 0,
                1 if is_active else 0,
                sort_order,
                now,
                now,
            ),
        )
        habit_id = int(cur.lastrowid)

    habit = _fetch_habit_with_stats(conn, habit_id, today_local_date())
    assert habit is not None
    handler._send_json(201, {"habit": habit})


def _handle_patch_habit(
    handler: Any, conn: sqlite3.Connection, habit_id: int
) -> None:
    """Handle PATCH /api/habits/<id>."""
    existing = conn.execute(
        "SELECT * FROM habits WHERE id = ?", (habit_id,)
    ).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", "Habit not found.")
        return

    payload = handler._read_json_body()
    validate_allowed_keys(payload, _HABIT_KEYS, entity="habit")

    updates: dict[str, Any] = {}
    if "title" in payload:
        updates["title"] = validate_str(
            payload["title"], "title", min_len=1, max_len=120
        )
    if "description" in payload:
        updates["description"] = (
            validate_str(
                payload["description"], "description", min_len=0, max_len=500
            )
            if payload["description"] is not None
            else ""
        )
    if "pillar_id" in payload:
        updates["pillar_id"] = validate_optional_fk(
            conn, "pillars", payload["pillar_id"], "pillar_id"
        )
    if "time_of_day" in payload:
        updates["time_of_day"] = validate_enum(
            payload["time_of_day"], "time_of_day", _TIME_OF_DAY_OPTIONS
        )
    if "weekly_target" in payload:
        updates["weekly_target"] = validate_int_range(
            payload["weekly_target"], "weekly_target", 1, 7
        )
    if "streak_freezes" in payload:
        updates["streak_freezes"] = validate_int_range(
            payload["streak_freezes"], "streak_freezes", 0, 100
        )
    if "is_grooming" in payload:
        updates["is_grooming"] = (
            1 if validate_bool(payload["is_grooming"], "is_grooming") else 0
        )
    if "is_active" in payload:
        updates["is_active"] = (
            1 if validate_bool(payload["is_active"], "is_active") else 0
        )
    if "sort_order" in payload:
        updates["sort_order"] = validate_int_range(
            payload["sort_order"], "sort_order", 0, 10000
        )

    if not updates:
        raise BadRequestError(
            "validation_error", "Provide at least one habit field to update."
        )

    updates["updated_at"] = utc_now_iso()
    assignments = ", ".join(f"{col} = ?" for col in updates.keys())
    with conn:
        conn.execute(
            f"UPDATE habits SET {assignments} WHERE id = ?",
            [*updates.values(), habit_id],
        )

    habit = _fetch_habit_with_stats(conn, habit_id, today_local_date())
    assert habit is not None
    handler._send_json(200, {"habit": habit})


def _handle_delete_habit(
    handler: Any, conn: sqlite3.Connection, habit_id: int
) -> None:
    """Handle DELETE /api/habits/<id>."""
    existing = conn.execute(
        "SELECT id FROM habits WHERE id = ?", (habit_id,)
    ).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", "Habit not found.")
        return

    with conn:
        conn.execute("DELETE FROM habits WHERE id = ?", (habit_id,))
    handler._send_json(200, {"deleted": True, "id": habit_id})


def _handle_log_habit(
    handler: Any, conn: sqlite3.Connection, habit_id: int
) -> None:
    """Handle POST /api/habits/<id>/log with atomic toggle and freeze balance."""
    habit_row = conn.execute(
        "SELECT * FROM habits WHERE id = ?", (habit_id,)
    ).fetchone()
    if habit_row is None:
        handler._send_error_json(404, "not_found", "Habit not found.")
        return

    payload = handler._read_json_body(allow_empty=True)
    validate_allowed_keys(
        payload, frozenset({"date", "status", "note", "toggle"}), entity="habit log"
    )

    log_date = (
        validate_iso_date(payload["date"], "date")
        if payload.get("date") is not None
        else today_local_date()
    )
    if "status" in payload:
        target_status = (
            None
            if payload["status"] is None
            else validate_enum(payload["status"], "status", _HABIT_LOG_STATUSES)
        )
    else:
        target_status = "completed"

    note = (
        validate_str(payload["note"], "note", min_len=0, max_len=500)
        if payload.get("note") is not None
        else ""
    )
    toggle = (
        validate_bool(payload["toggle"], "toggle")
        if payload.get("toggle") is not None
        else True
    )

    now = utc_now_iso()
    with conn:
        existing_log = conn.execute(
            "SELECT * FROM habit_logs WHERE habit_id = ? AND log_date = ?",
            (habit_id, log_date),
        ).fetchone()
        existing_status = (
            str(existing_log["status"]) if existing_log is not None else None
        )
        freeze_delta = 0

        if target_status is None or (toggle and existing_status == target_status):
            if existing_log is not None:
                conn.execute(
                    "DELETE FROM habit_logs WHERE id = ?", (existing_log["id"],)
                )
                if existing_status == "freeze":
                    freeze_delta = 1
        else:
            if existing_status == "freeze" and target_status != "freeze":
                freeze_delta += 1
            elif target_status == "freeze" and existing_status != "freeze":
                if int(habit_row["streak_freezes"]) < 1:
                    raise BadRequestError(
                        "validation_error",
                        "No streak freezes remaining for this habit.",
                    )
                freeze_delta -= 1

            conn.execute(
                """
                INSERT INTO habit_logs (habit_id, log_date, status, note, created_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(habit_id, log_date) DO UPDATE SET
                    status = excluded.status,
                    note = excluded.note
                """,
                (habit_id, log_date, target_status, note, now),
            )

        if freeze_delta != 0:
            conn.execute(
                """
                UPDATE habits
                SET streak_freezes = streak_freezes + ?, updated_at = ?
                WHERE id = ?
                """,
                (freeze_delta, now, habit_id),
            )

    habit = _fetch_habit_with_stats(conn, habit_id, log_date)
    assert habit is not None
    handler._send_json(200, {"habit": habit})


def _handle_get_focus_sessions(
    handler: Any, conn: sqlite3.Connection, query: dict[str, list[str]]
) -> None:
    """Handle GET /api/focus-sessions."""
    date_filter = validate_iso_date(
        _query_one(query, "date"), "date", allow_none=True
    )
    raw_mode = _query_one(query, "mode")
    mode_filter = (
        validate_enum(raw_mode, "mode", _FOCUS_MODES)
        if raw_mode is not None and raw_mode.strip() != ""
        else None
    )
    task_id = _parse_int_query(query, "task_id")
    limit = _parse_int_query(query, "limit", min_val=1, max_val=200) or 50

    conditions: list[str] = []
    params: list[Any] = []
    if date_filter is not None:
        conditions.append("fs.session_date = ?")
        params.append(date_filter)
    if mode_filter is not None:
        conditions.append("fs.mode = ?")
        params.append(mode_filter)
    if task_id is not None:
        conditions.append("fs.task_id = ?")
        params.append(task_id)

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    rows = conn.execute(
        f"""
        {_FOCUS_BASE_SELECT}
        {where_sql}
        ORDER BY fs.session_date DESC, fs.id DESC
        LIMIT ?
        """,
        [*params, limit],
    ).fetchall()

    summary_date = date_filter or today_local_date()
    handler._send_json(
        200,
        {
            "sessions": [_serialize_focus_session(r) for r in rows],
            "office_summary": compute_office_summary(conn, summary_date),
        },
    )


def _apply_goal_focus_outcome(
    conn: sqlite3.Connection,
    goal_id: int | None,
    mode: str,
    status: str,
    beat_timebox: bool,
    mark_goal_completed: bool,
    now: str,
) -> bool:
    """Propagate sprint_50 beat_timebox and optional goal completion inside a transaction."""
    if goal_id is None or status != "completed":
        return False
    if mark_goal_completed:
        conn.execute(
            """
            UPDATE goals
            SET status = 'completed',
                completed_at = COALESCE(completed_at, ?),
                beat_timebox = CASE WHEN ? THEN ? ELSE beat_timebox END,
                updated_at = ?
            WHERE id = ?
            """,
            (
                now,
                1 if mode == "sprint_50" else 0,
                1 if beat_timebox else 0,
                now,
                goal_id,
            ),
        )
    elif mode == "sprint_50" and beat_timebox:
        conn.execute(
            """
            UPDATE goals
            SET beat_timebox = 1,
                updated_at = ?
            WHERE id = ?
            """,
            (now, goal_id),
        )
    return mode == "sprint_50" or mark_goal_completed


def _handle_create_focus_session(
    handler: Any, conn: sqlite3.Connection
) -> None:
    """Handle POST /api/focus-sessions with Office 50-10 & Sprint 50 automation."""
    payload = handler._read_json_body()
    validate_allowed_keys(payload, _FOCUS_CREATE_KEYS, entity="focus session")

    mode = (
        validate_enum(payload["mode"], "mode", _FOCUS_MODES)
        if payload.get("mode") is not None
        else "pomodoro"
    )
    label = (
        validate_str(payload["label"], "label", min_len=0, max_len=200)
        if payload.get("label") is not None
        else ""
    )
    task_id = validate_optional_fk(
        conn, "tasks", payload.get("task_id"), "task_id"
    )
    goal_id = validate_optional_fk(
        conn, "goals", payload.get("goal_id"), "goal_id"
    )

    default_planned = (
        50 if mode in ("office_50_10", "sprint_50") else (0 if mode == "stopwatch" else 25)
    )
    planned_minutes = (
        validate_int_range(
            payload["planned_minutes"], "planned_minutes", 0, 480
        )
        if payload.get("planned_minutes") is not None
        else default_planned
    )

    has_seconds = payload.get("actual_seconds") is not None
    has_minutes = payload.get("actual_minutes") is not None
    if has_seconds:
        actual_seconds = validate_int_range(
            payload["actual_seconds"], "actual_seconds", 0, 86400
        )
        assert actual_seconds is not None
        actual_minutes = (
            validate_int_range(
                payload["actual_minutes"], "actual_minutes", 0, 1440
            )
            if has_minutes
            else round(actual_seconds / 60)
        )
    elif has_minutes:
        actual_minutes = validate_int_range(
            payload["actual_minutes"], "actual_minutes", 0, 1440
        )
        assert actual_minutes is not None
        actual_seconds = actual_minutes * 60
    else:
        actual_seconds = 0
        actual_minutes = 0

    status = (
        validate_enum(payload["status"], "status", _FOCUS_STATUSES)
        if payload.get("status") is not None
        else "completed"
    )
    session_date = (
        validate_iso_date(payload["session_date"], "session_date")
        if payload.get("session_date") is not None
        else today_local_date()
    )
    notes = (
        validate_str(payload["notes"], "notes", min_len=0, max_len=1000)
        if payload.get("notes") is not None
        else ""
    )
    break_minutes = (
        validate_int_range(payload["break_minutes"], "break_minutes", 0, 120)
        if payload.get("break_minutes") is not None
        else 0
    )
    mark_task_completed = (
        validate_bool(payload["mark_task_completed"], "mark_task_completed")
        if payload.get("mark_task_completed") is not None
        else False
    )
    mark_goal_completed = (
        validate_bool(payload["mark_goal_completed"], "mark_goal_completed")
        if payload.get("mark_goal_completed") is not None
        else False
    )

    is_office_cycle = (
        validate_bool(payload["is_office_cycle"], "is_office_cycle")
        if payload.get("is_office_cycle") is not None
        else (mode == "office_50_10")
    )
    if payload.get("office_cycle_number") is not None:
        office_cycle_number: int | None = validate_int_range(
            payload["office_cycle_number"], "office_cycle_number", 1, 100
        )
    elif is_office_cycle:
        prior = int(
            conn.execute(
                """
                SELECT COUNT(*) FROM focus_sessions
                WHERE session_date = ? AND is_office_cycle = 1
                """,
                (session_date,),
            ).fetchone()[0]
        )
        office_cycle_number = prior + 1
    else:
        office_cycle_number = None

    if payload.get("beat_timebox") is not None:
        beat_timebox = validate_bool(payload["beat_timebox"], "beat_timebox")
    elif mode == "sprint_50" and status == "completed":
        beat_timebox = (
            actual_seconds > 0 and actual_seconds <= (planned_minutes * 60)
        )
    else:
        beat_timebox = False

    now = utc_now_iso()
    started_at = (
        validate_str(payload["started_at"], "started_at", min_len=1, max_len=40)
        if payload.get("started_at") is not None
        else now
    )
    if "ended_at" in payload:
        ended_at = validate_str(
            payload["ended_at"],
            "ended_at",
            min_len=1,
            max_len=40,
            allow_none=True,
        )
    else:
        ended_at = now if status in ("completed", "interrupted") else None

    updated_task: dict[str, Any] | None = None
    should_fetch_goal = False
    with conn:
        cur = conn.execute(
            """
            INSERT INTO focus_sessions (
                mode, label, task_id, goal_id, planned_minutes,
                actual_minutes, actual_seconds, is_office_cycle,
                office_cycle_number, beat_timebox, status, session_date,
                started_at, ended_at, notes, break_minutes
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                mode,
                label,
                task_id,
                goal_id,
                planned_minutes,
                actual_minutes,
                actual_seconds,
                1 if is_office_cycle else 0,
                office_cycle_number,
                1 if beat_timebox else 0,
                status,
                session_date,
                started_at,
                ended_at,
                notes,
                break_minutes,
            ),
        )
        session_id = int(cur.lastrowid)

        if mark_task_completed and task_id is not None and status == "completed":
            conn.execute(
                """
                UPDATE tasks
                SET is_completed = 1,
                    completed_date = ?,
                    completed_at = ?,
                    beat_timebox = CASE WHEN ? THEN ? ELSE beat_timebox END,
                    updated_at = ?
                WHERE id = ?
                """,
                (
                    session_date,
                    now,
                    1 if mode == "sprint_50" else 0,
                    1 if beat_timebox else 0,
                    now,
                    task_id,
                ),
            )

        should_fetch_goal = _apply_goal_focus_outcome(
            conn=conn,
            goal_id=goal_id,
            mode=mode,
            status=status,
            beat_timebox=beat_timebox,
            mark_goal_completed=mark_goal_completed,
            now=now,
        )

    if mark_task_completed and task_id is not None and status == "completed":
        updated_task = _fetch_task(conn, task_id)

    updated_goal = (
        fetch_goal_by_id(conn, goal_id, session_date)
        if should_fetch_goal and goal_id is not None
        else None
    )

    session = _fetch_focus_session(conn, session_id)
    assert session is not None
    handler._send_json(
        201,
        {
            "session": session,
            "office_summary": compute_office_summary(conn, session_date),
            "updated_task": updated_task,
            "updated_goal": updated_goal,
        },
    )


def _handle_patch_focus_session(
    handler: Any, conn: sqlite3.Connection, session_id: int
) -> None:
    """Handle PATCH /api/focus-sessions/<id>."""
    existing = conn.execute(
        "SELECT * FROM focus_sessions WHERE id = ?", (session_id,)
    ).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", "Focus session not found.")
        return

    payload = handler._read_json_body()
    validate_allowed_keys(payload, _FOCUS_PATCH_KEYS, entity="focus session")

    updates: dict[str, Any] = {}
    if "label" in payload:
        updates["label"] = (
            validate_str(payload["label"], "label", min_len=0, max_len=200)
            if payload["label"] is not None
            else ""
        )
    if "task_id" in payload:
        updates["task_id"] = validate_optional_fk(
            conn, "tasks", payload["task_id"], "task_id"
        )
    if "goal_id" in payload:
        updates["goal_id"] = validate_optional_fk(
            conn, "goals", payload["goal_id"], "goal_id"
        )
    if "planned_minutes" in payload:
        updates["planned_minutes"] = validate_int_range(
            payload["planned_minutes"], "planned_minutes", 0, 480
        )
    if "actual_seconds" in payload:
        secs = validate_int_range(
            payload["actual_seconds"], "actual_seconds", 0, 86400
        )
        assert secs is not None
        updates["actual_seconds"] = secs
        if "actual_minutes" not in payload:
            updates["actual_minutes"] = round(secs / 60)
    if "actual_minutes" in payload:
        mins = validate_int_range(
            payload["actual_minutes"], "actual_minutes", 0, 1440
        )
        assert mins is not None
        updates["actual_minutes"] = mins
        if "actual_seconds" not in payload:
            updates["actual_seconds"] = mins * 60
    if "status" in payload:
        updates["status"] = validate_enum(
            payload["status"], "status", _FOCUS_STATUSES
        )
    if "notes" in payload:
        updates["notes"] = (
            validate_str(payload["notes"], "notes", min_len=0, max_len=1000)
            if payload["notes"] is not None
            else ""
        )
    if "break_minutes" in payload:
        updates["break_minutes"] = validate_int_range(
            payload["break_minutes"], "break_minutes", 0, 120
        )
    if "ended_at" in payload:
        updates["ended_at"] = validate_str(
            payload["ended_at"],
            "ended_at",
            min_len=1,
            max_len=40,
            allow_none=True,
        )

    mark_task_completed = (
        validate_bool(payload["mark_task_completed"], "mark_task_completed")
        if payload.get("mark_task_completed") is not None
        else False
    )
    mark_goal_completed = (
        validate_bool(payload["mark_goal_completed"], "mark_goal_completed")
        if payload.get("mark_goal_completed") is not None
        else False
    )

    final_status = updates.get("status", existing["status"])
    final_planned = int(
        updates.get("planned_minutes", existing["planned_minutes"])
    )
    final_seconds = int(updates.get("actual_seconds", existing["actual_seconds"]))
    final_task_id = updates.get("task_id", existing["task_id"])
    final_goal_id = updates.get("goal_id", existing["goal_id"])

    if "beat_timebox" in payload:
        updates["beat_timebox"] = (
            1 if validate_bool(payload["beat_timebox"], "beat_timebox") else 0
        )
    elif (
        existing["mode"] == "sprint_50"
        and final_status == "completed"
        and ("status" in updates or "actual_seconds" in updates or "actual_minutes" in updates)
    ):
        updates["beat_timebox"] = (
            1 if (0 < final_seconds <= final_planned * 60) else 0
        )

    now = utc_now_iso()
    if (
        final_status in ("completed", "interrupted")
        and "ended_at" not in updates
        and existing["ended_at"] is None
    ):
        updates["ended_at"] = now

    if not updates and not mark_task_completed and not mark_goal_completed:
        raise BadRequestError(
            "validation_error",
            "Provide at least one focus session field to update.",
        )

    final_beat = int(updates.get("beat_timebox", existing["beat_timebox"]))
    final_goal_id_int = int(final_goal_id) if final_goal_id is not None else None
    updated_task: dict[str, Any] | None = None
    should_fetch_goal = False
    with conn:
        if updates:
            assignments = ", ".join(f"{col} = ?" for col in updates.keys())
            conn.execute(
                f"UPDATE focus_sessions SET {assignments} WHERE id = ?",
                [*updates.values(), session_id],
            )
        if (
            mark_task_completed
            and final_task_id is not None
            and final_status == "completed"
        ):
            conn.execute(
                """
                UPDATE tasks
                SET is_completed = 1,
                    completed_date = ?,
                    completed_at = ?,
                    beat_timebox = CASE WHEN ? THEN ? ELSE beat_timebox END,
                    updated_at = ?
                WHERE id = ?
                """,
                (
                    existing["session_date"],
                    now,
                    1 if existing["mode"] == "sprint_50" else 0,
                    final_beat,
                    now,
                    final_task_id,
                ),
            )

        should_fetch_goal = _apply_goal_focus_outcome(
            conn=conn,
            goal_id=final_goal_id_int,
            mode=str(existing["mode"]),
            status=str(final_status),
            beat_timebox=bool(final_beat),
            mark_goal_completed=mark_goal_completed,
            now=now,
        )

    if mark_task_completed and final_task_id is not None and final_status == "completed":
        updated_task = _fetch_task(conn, int(final_task_id))

    updated_goal = (
        fetch_goal_by_id(conn, final_goal_id_int, str(existing["session_date"]))
        if should_fetch_goal and final_goal_id_int is not None
        else None
    )

    session = _fetch_focus_session(conn, session_id)
    assert session is not None
    handler._send_json(
        200,
        {
            "session": session,
            "office_summary": compute_office_summary(
                conn, str(existing["session_date"])
            ),
            "updated_task": updated_task,
            "updated_goal": updated_goal,
        },
    )


def _handle_delete_focus_session(
    handler: Any, conn: sqlite3.Connection, session_id: int
) -> None:
    """Handle DELETE /api/focus-sessions/<id>."""
    existing = conn.execute(
        "SELECT id FROM focus_sessions WHERE id = ?", (session_id,)
    ).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", "Focus session not found.")
        return

    with conn:
        conn.execute("DELETE FROM focus_sessions WHERE id = ?", (session_id,))
    handler._send_json(200, {"deleted": True, "id": session_id})


def _handle_get_checkins(
    handler: Any, conn: sqlite3.Connection, query: dict[str, list[str]]
) -> None:
    """Handle GET /api/checkins."""
    target_date = (
        validate_iso_date(_query_one(query, "date"), "date", allow_none=True)
        or today_local_date()
    )
    row = conn.execute(
        "SELECT * FROM daily_checkins WHERE checkin_date = ?", (target_date,)
    ).fetchone()
    recent_rows = conn.execute(
        "SELECT * FROM daily_checkins ORDER BY checkin_date DESC LIMIT 7"
    ).fetchall()
    handler._send_json(
        200,
        {
            "date": target_date,
            "checkin": _serialize_checkin(row) if row is not None else None,
            "recent": [_serialize_checkin(r) for r in recent_rows],
        },
    )


def _upsert_checkin(
    handler: Any,
    conn: sqlite3.Connection,
    checkin_date: str,
    payload: dict[str, Any],
) -> None:
    """Validate and upsert a daily check-in for checkin_date."""
    has_mood = "mood_score" in payload and payload["mood_score"] is not None
    has_energy = "energy_score" in payload and payload["energy_score"] is not None
    has_reflection = "reflection" in payload
    if not (has_mood or has_energy or has_reflection):
        raise BadRequestError(
            "validation_error",
            "Provide at least one of mood_score, energy_score, or reflection.",
        )

    mood_score = (
        validate_int_range(payload["mood_score"], "mood_score", 1, 5)
        if has_mood
        else None
    )
    energy_score = (
        validate_int_range(payload["energy_score"], "energy_score", 1, 5)
        if has_energy
        else None
    )
    reflection = (
        (
            validate_str(
                payload["reflection"], "reflection", min_len=0, max_len=1000
            )
            if payload["reflection"] is not None
            else ""
        )
        if has_reflection
        else None
    )

    now = utc_now_iso()
    with conn:
        existing = conn.execute(
            "SELECT * FROM daily_checkins WHERE checkin_date = ?",
            (checkin_date,),
        ).fetchone()
        if existing is None:
            conn.execute(
                """
                INSERT INTO daily_checkins (
                    checkin_date, mood_score, energy_score, reflection,
                    created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    checkin_date,
                    mood_score if mood_score is not None else 3,
                    energy_score if energy_score is not None else 3,
                    reflection if reflection is not None else "",
                    now,
                    now,
                ),
            )
        else:
            updates: dict[str, Any] = {"updated_at": now}
            if mood_score is not None:
                updates["mood_score"] = mood_score
            if energy_score is not None:
                updates["energy_score"] = energy_score
            if reflection is not None:
                updates["reflection"] = reflection
            assignments = ", ".join(f"{col} = ?" for col in updates.keys())
            conn.execute(
                f"UPDATE daily_checkins SET {assignments} WHERE checkin_date = ?",
                [*updates.values(), checkin_date],
            )

    saved = conn.execute(
        "SELECT * FROM daily_checkins WHERE checkin_date = ?", (checkin_date,)
    ).fetchone()
    assert saved is not None
    handler._send_json(200, {"checkin": _serialize_checkin(saved)})


def _handle_get_cockpit(
    handler: Any, conn: sqlite3.Connection, query: dict[str, list[str]]
) -> None:
    """Handle GET /api/cockpit?date=YYYY-MM-DD with unified daily payload."""
    target_date = (
        validate_iso_date(_query_one(query, "date"), "date", allow_none=True)
        or today_local_date()
    )

    task_rows = conn.execute(
        f"""
        {_TASK_BASE_SELECT}
        WHERE t.is_completed = 0 OR t.completed_date = ?
        ORDER BY
            t.is_completed ASC,
            CASE t.priority
                WHEN 'urgent' THEN 0
                WHEN 'high' THEN 1
                WHEN 'medium' THEN 2
                ELSE 3
            END ASC,
            CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END ASC,
            t.due_date ASC,
            t.created_at DESC,
            t.id DESC
        """,
        (target_date,),
    ).fetchall()
    tasks = [_serialize_task(r) for r in task_rows]

    habits, habits_summary = _fetch_habits_with_stats(conn, target_date)

    checkin_row = conn.execute(
        "SELECT * FROM daily_checkins WHERE checkin_date = ?", (target_date,)
    ).fetchone()
    checkin = _serialize_checkin(checkin_row) if checkin_row is not None else None

    office_summary = compute_office_summary(conn, target_date)

    session_rows = conn.execute(
        f"""
        {_FOCUS_BASE_SELECT}
        WHERE fs.session_date = ?
        ORDER BY fs.id DESC
        LIMIT 20
        """,
        (target_date,),
    ).fetchall()
    recent_sessions = [_serialize_focus_session(r) for r in session_rows]

    tasks_completed_today = int(
        conn.execute(
            "SELECT COUNT(*) FROM tasks WHERE is_completed = 1 AND completed_date = ?",
            (target_date,),
        ).fetchone()[0]
    )
    tasks_open = int(
        conn.execute("SELECT COUNT(*) FROM tasks WHERE is_completed = 0").fetchone()[0]
    )
    sprints_beaten_today = int(
        conn.execute(
            """
            SELECT COUNT(*) FROM focus_sessions
            WHERE session_date = ?
              AND mode = 'sprint_50'
              AND beat_timebox = 1
              AND status = 'completed'
            """,
            (target_date,),
        ).fetchone()[0]
    )
    focus_minutes_today = int(
        conn.execute(
            """
            SELECT COALESCE(ROUND(SUM(actual_seconds) / 60.0), 0)
            FROM focus_sessions
            WHERE session_date = ? AND status IN ('completed', 'interrupted')
            """,
            (target_date,),
        ).fetchone()[0]
    )

    habits_completed_today = habits_summary["completed_today"]
    habits_total = habits_summary["total"]
    completed_items = (
        tasks_completed_today
        + habits_completed_today
        + habits_summary["frozen_today"]
    )
    total_items = tasks_open + tasks_completed_today + habits_total
    score_pct = (
        round((completed_items / total_items) * 100) if total_items > 0 else 0
    )

    handler._send_json(
        200,
        {
            "date": target_date,
            "tasks": tasks,
            "habits": habits,
            "habits_summary": habits_summary,
            "checkin": checkin,
            "office_summary": office_summary,
            "recent_sessions": recent_sessions,
            "score": {
                "tasks_completed_today": tasks_completed_today,
                "tasks_open": tasks_open,
                "habits_completed_today": habits_completed_today,
                "habits_total": habits_total,
                "sprints_beaten_today": sprints_beaten_today,
                "focus_minutes_today": focus_minutes_today,
                "completed_items": completed_items,
                "total_items": total_items,
                "score_pct": score_pct,
            },
        },
    )


def dispatch_cockpit_route(
    handler: Any,
    conn: sqlite3.Connection,
    method: str,
    path: str,
    query: dict[str, list[str]],
) -> bool:
    """Dispatch Phase 2 cockpit routes; return True if handled, False otherwise."""
    if path == "/api/cockpit" and method == "GET":
        _handle_get_cockpit(handler, conn, query)
        return True

    if path == "/api/goals" and method == "GET":
        _handle_get_goals(handler, conn, query)
        return True

    if path == "/api/tasks":
        if method == "GET":
            _handle_get_tasks(handler, conn, query)
            return True
        if method == "POST":
            _handle_create_task(handler, conn)
            return True

    task_match = _TASK_ID_RE.match(path)
    if task_match:
        task_id = int(task_match.group(1))
        if method == "PATCH":
            _handle_patch_task(handler, conn, task_id)
            return True
        if method == "DELETE":
            _handle_delete_task(handler, conn, task_id)
            return True

    task_toggle_match = _TASK_TOGGLE_RE.match(path)
    if task_toggle_match and method == "POST":
        _handle_toggle_task(handler, conn, int(task_toggle_match.group(1)))
        return True

    if path == "/api/habits":
        if method == "GET":
            _handle_get_habits(handler, conn, query)
            return True
        if method == "POST":
            _handle_create_habit(handler, conn)
            return True

    habit_match = _HABIT_ID_RE.match(path)
    if habit_match:
        habit_id = int(habit_match.group(1))
        if method == "PATCH":
            _handle_patch_habit(handler, conn, habit_id)
            return True
        if method == "DELETE":
            _handle_delete_habit(handler, conn, habit_id)
            return True

    habit_log_match = _HABIT_LOG_RE.match(path)
    if habit_log_match and method == "POST":
        _handle_log_habit(handler, conn, int(habit_log_match.group(1)))
        return True

    if path == "/api/focus/office-summary" and method == "GET":
        target_date = (
            validate_iso_date(_query_one(query, "date"), "date", allow_none=True)
            or today_local_date()
        )
        handler._send_json(
            200, {"office_summary": compute_office_summary(conn, target_date)}
        )
        return True

    if path == "/api/focus-sessions":
        if method == "GET":
            _handle_get_focus_sessions(handler, conn, query)
            return True
        if method == "POST":
            _handle_create_focus_session(handler, conn)
            return True

    focus_match = _FOCUS_ID_RE.match(path)
    if focus_match:
        session_id = int(focus_match.group(1))
        if method == "PATCH":
            _handle_patch_focus_session(handler, conn, session_id)
            return True
        if method == "DELETE":
            _handle_delete_focus_session(handler, conn, session_id)
            return True

    if path == "/api/checkins":
        if method == "GET":
            _handle_get_checkins(handler, conn, query)
            return True
        if method == "POST":
            payload = handler._read_json_body()
            validate_allowed_keys(
                payload,
                frozenset(
                    {"date", "checkin_date", "mood_score", "energy_score", "reflection"}
                ),
                entity="check-in",
            )
            raw_date = (
                payload["date"]
                if payload.get("date") is not None
                else payload.get("checkin_date")
            )
            checkin_date = (
                validate_iso_date(raw_date, "date")
                if raw_date is not None
                else today_local_date()
            )
            _upsert_checkin(handler, conn, checkin_date, payload)
            return True

    checkin_match = _CHECKIN_DATE_RE.match(path)
    if checkin_match and method == "PUT":
        checkin_date = validate_iso_date(checkin_match.group(1), "date")
        assert checkin_date is not None
        payload = handler._read_json_body()
        validate_allowed_keys(
            payload,
            frozenset({"mood_score", "energy_score", "reflection"}),
            entity="check-in",
        )
        _upsert_checkin(handler, conn, checkin_date, payload)
        return True

    return False
