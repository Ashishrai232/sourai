"""Phase 3 Growth REST API handlers (Goals, Milestones, Bookshelf, and Wants)."""

from __future__ import annotations

import re
import sqlite3
from typing import Any

from backend.db import utc_now_iso
from backend.growth_metrics import (
    fetch_book_by_id,
    fetch_books,
    fetch_goal_by_id,
    fetch_goals,
    fetch_want_by_id,
    fetch_wants,
    serialize_book_log,
    serialize_milestone,
    summarize_books,
    summarize_wants,
)
from backend.validation import (
    BadRequestError,
    parse_bool_query,
    today_local_date,
    validate_allowed_keys,
    validate_bool,
    validate_enum,
    validate_float_range,
    validate_hex_color,
    validate_int_range,
    validate_iso_date,
    validate_optional_fk,
    validate_str,
)

_GOAL_ID_RE = re.compile(r"^/api/goals/(\d+)$")
_GOAL_MILESTONES_RE = re.compile(r"^/api/goals/(\d+)/milestones$")
_MILESTONE_ID_RE = re.compile(r"^/api/milestones/(\d+)$")
_MILESTONE_TOGGLE_RE = re.compile(r"^/api/milestones/(\d+)/toggle$")
_BOOK_ID_RE = re.compile(r"^/api/books/(\d+)$")
_BOOK_PROGRESS_RE = re.compile(r"^/api/books/(\d+)/progress$")
_WANT_ID_RE = re.compile(r"^/api/wants/(\d+)$")

_GOAL_STATUSES: tuple[str, ...] = ("active", "completed", "paused", "archived")
_GOAL_STATUS_FILTERS: tuple[str, ...] = ("all", *_GOAL_STATUSES)
_BOOK_STATUSES: tuple[str, ...] = ("to_read", "reading", "completed", "paused")
_BOOK_STATUS_FILTERS: tuple[str, ...] = ("all", *_BOOK_STATUSES)
_WANT_PRIORITIES: tuple[str, ...] = ("low", "medium", "high")
_WANT_PRIORITY_FILTERS: tuple[str, ...] = ("all", *_WANT_PRIORITIES)
_WANT_STATUSES: tuple[str, ...] = ("waiting", "approved", "purchased", "archived")
_WANT_STATUS_FILTERS: tuple[str, ...] = ("all", *_WANT_STATUSES)

_GOAL_PATCH_KEYS = frozenset(
    {
        "title",
        "description",
        "pillar_id",
        "status",
        "target_date",
        "estimated_minutes",
        "timebox_minutes",
        "is_sprint_50",
        "beat_timebox",
        "progress_override",
        "metric_current",
        "metric_target",
        "metric_unit",
    }
)
_GOAL_CREATE_KEYS = (_GOAL_PATCH_KEYS - {"beat_timebox"}) | frozenset({"milestones"})
_MILESTONE_KEYS = frozenset({"title", "is_completed", "sort_order"})
_BOOK_KEYS = frozenset(
    {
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
    }
)
_BOOK_PROGRESS_KEYS = frozenset({"delta_pages", "current_page", "date", "note"})
_WANT_KEYS = frozenset(
    {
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
    }
)


def _query_one(query: dict[str, list[str]], key: str) -> str | None:
    """Return the first value for a query parameter or None."""
    values = query.get(key)
    return values[0] if values else None


def _parse_int_query(
    query: dict[str, list[str]],
    key: str,
    min_val: int = 1,
    max_val: int = 10_000_000,
) -> int | None:
    """Parse an optional bounded integer query parameter."""
    raw = _query_one(query, key)
    if raw is None or raw.strip() == "":
        return None
    try:
        val = int(raw.strip())
    except ValueError as exc:
        raise BadRequestError(
            "validation_error", f"Query parameter '{key}' must be an integer."
        ) from exc
    if not (min_val <= val <= max_val):
        raise BadRequestError(
            "validation_error",
            f"Query parameter '{key}' must be between {min_val} and {max_val}.",
        )
    return val


def _parse_enum_query(
    query: dict[str, list[str]], key: str, allowed: tuple[str, ...]
) -> str | None:
    """Parse an optional enum query parameter, returning None when omitted/blank."""
    raw = _query_one(query, key)
    if raw is None or raw.strip() == "":
        return None
    return validate_enum(raw, key, allowed)


def _parse_date_query(query: dict[str, list[str]]) -> str:
    """Parse optional ?date=YYYY-MM-DD, defaulting to today's local date."""
    raw = _query_one(query, "date")
    if raw is None or raw.strip() == "":
        return today_local_date()
    parsed = validate_iso_date(raw, "date")
    assert parsed is not None
    return parsed


def _apply_updates(
    conn: sqlite3.Connection, table: str, row_id: int, updates: dict[str, Any]
) -> None:
    """Persist validated partial column updates for a row inside a transaction."""
    updates["updated_at"] = utc_now_iso()
    assignments = ", ".join(f"{col} = ?" for col in updates.keys())
    with conn:
        conn.execute(
            f"UPDATE {table} SET {assignments} WHERE id = ?",
            [*updates.values(), row_id],
        )


def _delete_simple_row(
    handler: Any, conn: sqlite3.Connection, table: str, row_id: int, label: str
) -> None:
    """Delete a record by id or emit 404 if missing."""
    existing = conn.execute(f"SELECT id FROM {table} WHERE id = ?", (row_id,)).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", f"{label} not found.")
        return
    with conn:
        conn.execute(f"DELETE FROM {table} WHERE id = ?", (row_id,))
    handler._send_json(200, {"deleted": True, "id": row_id})


def _parse_initial_milestones(raw_value: Any) -> list[tuple[str, bool, int]]:
    """Validate optional initial milestones list passed to POST /api/goals."""
    if raw_value is None:
        return []
    if not isinstance(raw_value, list):
        raise BadRequestError(
            "validation_error", "Field 'milestones' must be a list."
        )
    if len(raw_value) > 50:
        raise BadRequestError(
            "validation_error", "Field 'milestones' may contain at most 50 items."
        )

    parsed: list[tuple[str, bool, int]] = []
    for idx, entry in enumerate(raw_value):
        if isinstance(entry, str):
            title = validate_str(entry, f"milestones[{idx}]", min_len=1, max_len=200)
            assert title is not None
            parsed.append((title, False, idx + 1))
        elif isinstance(entry, dict):
            validate_allowed_keys(entry, _MILESTONE_KEYS, entity="milestone")
            title = validate_str(
                entry.get("title"), f"milestones[{idx}].title", min_len=1, max_len=200
            )
            assert title is not None
            is_completed = (
                validate_bool(entry["is_completed"], f"milestones[{idx}].is_completed")
                if entry.get("is_completed") is not None
                else False
            )
            sort_order = (
                validate_int_range(
                    entry["sort_order"], f"milestones[{idx}].sort_order", 0, 10000
                )
                if entry.get("sort_order") is not None
                else idx + 1
            )
            assert sort_order is not None
            parsed.append((title, is_completed, sort_order))
        else:
            raise BadRequestError(
                "validation_error",
                f"Milestone at index {idx} must be a non-empty string or object.",
            )
    return parsed


def _handle_get_goals(
    handler: Any, conn: sqlite3.Connection, query: dict[str, list[str]]
) -> None:
    """Handle GET /api/goals."""
    status_filter = _parse_enum_query(query, "status", _GOAL_STATUS_FILTERS)
    pillar_id = _parse_int_query(query, "pillar_id")
    sprint_only = (
        parse_bool_query(_query_one(query, "sprint_only"), "sprint_only") or False
    )
    target_date = _parse_date_query(query)
    goals = fetch_goals(
        conn,
        target_date=target_date,
        status=status_filter,
        pillar_id=pillar_id,
        sprint_only=sprint_only,
        q=_query_one(query, "q"),
    )
    handler._send_json(200, {"goals": goals})


def _handle_get_goal(
    handler: Any, conn: sqlite3.Connection, goal_id: int, query: dict[str, list[str]]
) -> None:
    """Handle GET /api/goals/<id>."""
    target_date = _parse_date_query(query)
    goal = fetch_goal_by_id(conn, goal_id, target_date=target_date)
    if goal is None:
        handler._send_error_json(404, "not_found", "Goal not found.")
        return
    handler._send_json(200, {"goal": goal})


def _handle_create_goal(handler: Any, conn: sqlite3.Connection) -> None:
    """Handle POST /api/goals with optional initial milestones in one transaction."""
    payload = handler._read_json_body()
    validate_allowed_keys(payload, _GOAL_CREATE_KEYS, entity="goal")

    title = validate_str(payload.get("title"), "title", min_len=1, max_len=200)
    description = (
        validate_str(payload.get("description"), "description", min_len=0, max_len=2000)
        if payload.get("description") is not None
        else ""
    )
    pillar_id = validate_optional_fk(
        conn, "pillars", payload.get("pillar_id"), "pillar_id"
    )
    status = (
        validate_enum(payload["status"], "status", _GOAL_STATUSES)
        if payload.get("status") is not None
        else "active"
    )
    target_date = validate_iso_date(
        payload.get("target_date"), "target_date", allow_none=True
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

    progress_override = validate_int_range(
        payload.get("progress_override"),
        "progress_override",
        0,
        100,
        allow_none=True,
    )
    metric_current = validate_float_range(
        payload.get("metric_current"), "metric_current", 0.0, 1e9, allow_none=True
    )
    metric_target = validate_float_range(
        payload.get("metric_target"), "metric_target", 0.001, 1e9, allow_none=True
    )
    metric_unit = (
        validate_str(payload.get("metric_unit"), "metric_unit", min_len=0, max_len=40)
        if payload.get("metric_unit") is not None
        else ""
    )
    initial_milestones = _parse_initial_milestones(payload.get("milestones"))

    now = utc_now_iso()
    completed_at = now if status == "completed" else None

    with conn:
        cur = conn.execute(
            """
            INSERT INTO goals (
                title, description, pillar_id, status, target_date,
                estimated_minutes, timebox_minutes, beat_timebox,
                progress_override, metric_current, metric_target, metric_unit,
                completed_at, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                title,
                description,
                pillar_id,
                status,
                target_date,
                estimated_minutes,
                timebox_minutes,
                progress_override,
                metric_current,
                metric_target,
                metric_unit,
                completed_at,
                now,
                now,
            ),
        )
        goal_id = int(cur.lastrowid)
        for m_title, m_completed, m_sort in initial_milestones:
            conn.execute(
                """
                INSERT INTO milestones (
                    goal_id, title, is_completed, sort_order,
                    completed_at, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    goal_id,
                    m_title,
                    1 if m_completed else 0,
                    m_sort,
                    now if m_completed else None,
                    now,
                    now,
                ),
            )

    goal = fetch_goal_by_id(conn, goal_id)
    assert goal is not None
    handler._send_json(201, {"goal": goal})


def _handle_patch_goal(
    handler: Any, conn: sqlite3.Connection, goal_id: int
) -> None:
    """Handle PATCH /api/goals/<id>."""
    existing = conn.execute("SELECT * FROM goals WHERE id = ?", (goal_id,)).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", "Goal not found.")
        return

    payload = handler._read_json_body()
    validate_allowed_keys(payload, _GOAL_PATCH_KEYS, entity="goal")

    updates: dict[str, Any] = {}
    if "title" in payload:
        updates["title"] = validate_str(
            payload["title"], "title", min_len=1, max_len=200
        )
    if "description" in payload:
        updates["description"] = (
            validate_str(payload["description"], "description", min_len=0, max_len=2000)
            if payload["description"] is not None
            else ""
        )
    if "pillar_id" in payload:
        updates["pillar_id"] = validate_optional_fk(
            conn, "pillars", payload["pillar_id"], "pillar_id"
        )
    if "status" in payload:
        new_status = validate_enum(payload["status"], "status", _GOAL_STATUSES)
        updates["status"] = new_status
        old_status = existing["status"]
        if new_status == "completed" and old_status != "completed":
            updates["completed_at"] = utc_now_iso()
        elif new_status != "completed" and old_status == "completed":
            updates["completed_at"] = None
    if "target_date" in payload:
        updates["target_date"] = validate_iso_date(
            payload["target_date"], "target_date", allow_none=True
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
    if "beat_timebox" in payload:
        updates["beat_timebox"] = (
            1 if validate_bool(payload["beat_timebox"], "beat_timebox") else 0
        )
    if "progress_override" in payload:
        updates["progress_override"] = validate_int_range(
            payload["progress_override"],
            "progress_override",
            0,
            100,
            allow_none=True,
        )
    if "metric_current" in payload:
        updates["metric_current"] = validate_float_range(
            payload["metric_current"], "metric_current", 0.0, 1e9, allow_none=True
        )
    if "metric_target" in payload:
        updates["metric_target"] = validate_float_range(
            payload["metric_target"], "metric_target", 0.001, 1e9, allow_none=True
        )
    if "metric_unit" in payload:
        updates["metric_unit"] = (
            validate_str(payload["metric_unit"], "metric_unit", min_len=0, max_len=40)
            if payload["metric_unit"] is not None
            else ""
        )

    if not updates:
        raise BadRequestError(
            "validation_error", "Provide at least one goal field to update."
        )

    _apply_updates(conn, "goals", goal_id, updates)
    goal = fetch_goal_by_id(conn, goal_id)
    assert goal is not None
    handler._send_json(200, {"goal": goal})


def _handle_create_milestone(
    handler: Any, conn: sqlite3.Connection, goal_id: int
) -> None:
    """Handle POST /api/goals/<id>/milestones."""
    goal_exists = conn.execute(
        "SELECT id FROM goals WHERE id = ?", (goal_id,)
    ).fetchone()
    if goal_exists is None:
        handler._send_error_json(404, "not_found", "Goal not found.")
        return

    payload = handler._read_json_body()
    validate_allowed_keys(payload, _MILESTONE_KEYS, entity="milestone")

    title = validate_str(payload.get("title"), "title", min_len=1, max_len=200)
    is_completed = (
        validate_bool(payload["is_completed"], "is_completed")
        if payload.get("is_completed") is not None
        else False
    )
    if payload.get("sort_order") is not None:
        sort_order = validate_int_range(
            payload["sort_order"], "sort_order", 0, 10000
        )
    else:
        max_row = conn.execute(
            "SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM milestones WHERE goal_id = ?",
            (goal_id,),
        ).fetchone()
        sort_order = (int(max_row["max_order"]) + 1) if max_row else 1

    now = utc_now_iso()
    with conn:
        cur = conn.execute(
            """
            INSERT INTO milestones (
                goal_id, title, is_completed, sort_order,
                completed_at, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                goal_id,
                title,
                1 if is_completed else 0,
                sort_order,
                now if is_completed else None,
                now,
                now,
            ),
        )
        milestone_id = int(cur.lastrowid)

    m_row = conn.execute(
        "SELECT * FROM milestones WHERE id = ?", (milestone_id,)
    ).fetchone()
    assert m_row is not None
    goal = fetch_goal_by_id(conn, goal_id)
    assert goal is not None
    handler._send_json(
        201, {"milestone": serialize_milestone(m_row), "goal": goal}
    )


def _handle_patch_milestone(
    handler: Any, conn: sqlite3.Connection, milestone_id: int
) -> None:
    """Handle PATCH /api/milestones/<id>."""
    existing = conn.execute(
        "SELECT * FROM milestones WHERE id = ?", (milestone_id,)
    ).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", "Milestone not found.")
        return

    payload = handler._read_json_body()
    validate_allowed_keys(payload, _MILESTONE_KEYS, entity="milestone")

    updates: dict[str, Any] = {}
    if "title" in payload:
        updates["title"] = validate_str(
            payload["title"], "title", min_len=1, max_len=200
        )
    if "is_completed" in payload:
        was_done = bool(existing["is_completed"])
        is_done = validate_bool(payload["is_completed"], "is_completed")
        updates["is_completed"] = 1 if is_done else 0
        if not was_done and is_done:
            updates["completed_at"] = utc_now_iso()
        elif was_done and not is_done:
            updates["completed_at"] = None
    if "sort_order" in payload:
        updates["sort_order"] = validate_int_range(
            payload["sort_order"], "sort_order", 0, 10000
        )

    if not updates:
        raise BadRequestError(
            "validation_error", "Provide at least one milestone field to update."
        )

    _apply_updates(conn, "milestones", milestone_id, updates)
    m_row = conn.execute(
        "SELECT * FROM milestones WHERE id = ?", (milestone_id,)
    ).fetchone()
    assert m_row is not None
    goal = fetch_goal_by_id(conn, int(existing["goal_id"]))
    assert goal is not None
    handler._send_json(
        200, {"milestone": serialize_milestone(m_row), "goal": goal}
    )


def _handle_toggle_milestone(
    handler: Any, conn: sqlite3.Connection, milestone_id: int
) -> None:
    """Handle POST /api/milestones/<id>/toggle."""
    existing = conn.execute(
        "SELECT * FROM milestones WHERE id = ?", (milestone_id,)
    ).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", "Milestone not found.")
        return

    payload = handler._read_json_body(allow_empty=True)
    validate_allowed_keys(payload, frozenset(), entity="milestone toggle")

    new_done = 0 if int(existing["is_completed"]) == 1 else 1
    now = utc_now_iso()
    with conn:
        conn.execute(
            """
            UPDATE milestones
            SET is_completed = ?,
                completed_at = ?,
                updated_at = ?
            WHERE id = ?
            """,
            (new_done, now if new_done == 1 else None, now, milestone_id),
        )

    m_row = conn.execute(
        "SELECT * FROM milestones WHERE id = ?", (milestone_id,)
    ).fetchone()
    assert m_row is not None
    goal = fetch_goal_by_id(conn, int(existing["goal_id"]))
    assert goal is not None
    handler._send_json(
        200, {"milestone": serialize_milestone(m_row), "goal": goal}
    )


def _handle_delete_milestone(
    handler: Any, conn: sqlite3.Connection, milestone_id: int
) -> None:
    """Handle DELETE /api/milestones/<id>."""
    existing = conn.execute(
        "SELECT id, goal_id FROM milestones WHERE id = ?", (milestone_id,)
    ).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", "Milestone not found.")
        return
    goal_id = int(existing["goal_id"])
    with conn:
        conn.execute("DELETE FROM milestones WHERE id = ?", (milestone_id,))
    goal = fetch_goal_by_id(conn, goal_id)
    assert goal is not None
    handler._send_json(200, {"deleted": True, "id": milestone_id, "goal": goal})


def _handle_get_books(
    handler: Any, conn: sqlite3.Connection, query: dict[str, list[str]]
) -> None:
    """Handle GET /api/books."""
    status_filter = _parse_enum_query(query, "status", _BOOK_STATUS_FILTERS)
    pillar_id = _parse_int_query(query, "pillar_id")
    target_date = _parse_date_query(query)
    books = fetch_books(
        conn,
        target_date=target_date,
        status=status_filter,
        pillar_id=pillar_id,
        q=_query_one(query, "q"),
    )
    handler._send_json(200, {"books": books, "summary": summarize_books(books)})


def _handle_get_book(
    handler: Any, conn: sqlite3.Connection, book_id: int, query: dict[str, list[str]]
) -> None:
    """Handle GET /api/books/<id>."""
    target_date = _parse_date_query(query)
    book = fetch_book_by_id(conn, book_id, target_date=target_date)
    if book is None:
        handler._send_error_json(404, "not_found", "Book not found.")
        return
    handler._send_json(200, {"book": book})


def _handle_create_book(handler: Any, conn: sqlite3.Connection) -> None:
    """Handle POST /api/books."""
    payload = handler._read_json_body()
    validate_allowed_keys(payload, _BOOK_KEYS, entity="book")

    title = validate_str(payload.get("title"), "title", min_len=1, max_len=200)
    author = (
        validate_str(payload.get("author"), "author", min_len=0, max_len=150)
        if payload.get("author") is not None
        else ""
    )
    status = (
        validate_enum(payload["status"], "status", _BOOK_STATUSES)
        if payload.get("status") is not None
        else "to_read"
    )
    total_pages = (
        validate_int_range(payload.get("total_pages"), "total_pages", 0, 50000)
        if payload.get("total_pages") is not None
        else 0
    )
    current_page = (
        validate_int_range(payload.get("current_page"), "current_page", 0, 50000)
        if payload.get("current_page") is not None
        else 0
    )
    assert total_pages is not None and current_page is not None
    if total_pages > 0 and current_page > total_pages:
        raise BadRequestError(
            "validation_error",
            f"Field 'current_page' ({current_page}) cannot exceed 'total_pages' ({total_pages}).",
        )

    pillar_id = validate_optional_fk(
        conn, "pillars", payload.get("pillar_id"), "pillar_id"
    )
    cover_color = (
        validate_hex_color(payload["cover_color"], "cover_color")
        if payload.get("cover_color") is not None
        else "#6366f1"
    )
    rating = validate_int_range(
        payload.get("rating"), "rating", 1, 5, allow_none=True
    )
    takeaways = (
        validate_str(payload.get("takeaways"), "takeaways", min_len=0, max_len=5000)
        if payload.get("takeaways") is not None
        else ""
    )
    started_date = validate_iso_date(
        payload.get("started_date"), "started_date", allow_none=True
    )
    completed_date = validate_iso_date(
        payload.get("completed_date"), "completed_date", allow_none=True
    )

    today = today_local_date()
    if status == "reading" and started_date is None:
        started_date = today
    elif status == "completed":
        if completed_date is None:
            completed_date = today
        if started_date is None:
            started_date = completed_date
        if total_pages > 0 and current_page == 0:
            current_page = total_pages

    now = utc_now_iso()
    with conn:
        cur = conn.execute(
            """
            INSERT INTO books (
                title, author, status, total_pages, current_page,
                pillar_id, cover_color, rating, takeaways,
                started_date, completed_date, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                title,
                author,
                status,
                total_pages,
                current_page,
                pillar_id,
                cover_color,
                rating,
                takeaways,
                started_date,
                completed_date,
                now,
                now,
            ),
        )
        book_id = int(cur.lastrowid)

    book = fetch_book_by_id(conn, book_id)
    assert book is not None
    handler._send_json(201, {"book": book})


def _handle_patch_book(
    handler: Any, conn: sqlite3.Connection, book_id: int
) -> None:
    """Handle PATCH /api/books/<id>."""
    existing = conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", "Book not found.")
        return

    payload = handler._read_json_body()
    validate_allowed_keys(payload, _BOOK_KEYS, entity="book")

    updates: dict[str, Any] = {}
    if "title" in payload:
        updates["title"] = validate_str(
            payload["title"], "title", min_len=1, max_len=200
        )
    if "author" in payload:
        updates["author"] = (
            validate_str(payload["author"], "author", min_len=0, max_len=150)
            if payload["author"] is not None
            else ""
        )
    if "status" in payload:
        updates["status"] = validate_enum(payload["status"], "status", _BOOK_STATUSES)
    if "total_pages" in payload:
        updates["total_pages"] = validate_int_range(
            payload["total_pages"], "total_pages", 0, 50000
        )
    if "current_page" in payload:
        updates["current_page"] = validate_int_range(
            payload["current_page"], "current_page", 0, 50000
        )
    if "pillar_id" in payload:
        updates["pillar_id"] = validate_optional_fk(
            conn, "pillars", payload["pillar_id"], "pillar_id"
        )
    if "cover_color" in payload:
        updates["cover_color"] = validate_hex_color(
            payload["cover_color"], "cover_color"
        )
    if "rating" in payload:
        updates["rating"] = validate_int_range(
            payload["rating"], "rating", 1, 5, allow_none=True
        )
    if "takeaways" in payload:
        updates["takeaways"] = (
            validate_str(payload["takeaways"], "takeaways", min_len=0, max_len=5000)
            if payload["takeaways"] is not None
            else ""
        )
    if "started_date" in payload:
        updates["started_date"] = validate_iso_date(
            payload["started_date"], "started_date", allow_none=True
        )
    if "completed_date" in payload:
        updates["completed_date"] = validate_iso_date(
            payload["completed_date"], "completed_date", allow_none=True
        )

    effective_total = int(updates.get("total_pages", existing["total_pages"]))
    effective_current = int(updates.get("current_page", existing["current_page"]))
    if effective_total > 0 and effective_current > effective_total:
        raise BadRequestError(
            "validation_error",
            f"Field 'current_page' ({effective_current}) cannot exceed 'total_pages' ({effective_total}).",
        )

    if "status" in updates:
        old_status = existing["status"]
        new_status = updates["status"]
        today = today_local_date()
        if new_status == "reading":
            if "started_date" not in updates and existing["started_date"] is None:
                updates["started_date"] = today
            if old_status == "completed" and "completed_date" not in updates:
                updates["completed_date"] = None
        elif new_status == "completed":
            if "completed_date" not in updates and existing["completed_date"] is None:
                updates["completed_date"] = today
            if "started_date" not in updates and existing["started_date"] is None:
                updates["started_date"] = updates.get("completed_date") or today
            if "current_page" not in payload and effective_total > 0:
                updates["current_page"] = effective_total
        elif old_status == "completed" and "completed_date" not in updates:
            updates["completed_date"] = None

    if not updates:
        raise BadRequestError(
            "validation_error", "Provide at least one book field to update."
        )

    _apply_updates(conn, "books", book_id, updates)
    book = fetch_book_by_id(conn, book_id)
    assert book is not None
    handler._send_json(200, {"book": book})


def _handle_log_book_progress(
    handler: Any, conn: sqlite3.Connection, book_id: int
) -> None:
    """Handle POST /api/books/<id>/progress atomically with book_logs."""
    existing = conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", "Book not found.")
        return

    payload = handler._read_json_body()
    validate_allowed_keys(payload, _BOOK_PROGRESS_KEYS, entity="book progress")

    has_delta = "delta_pages" in payload and payload["delta_pages"] is not None
    has_current = "current_page" in payload and payload["current_page"] is not None
    if not (has_delta or has_current):
        raise BadRequestError(
            "validation_error",
            "Provide either 'delta_pages' or 'current_page'.",
        )
    if has_delta and has_current:
        raise BadRequestError(
            "validation_error",
            "Provide either 'delta_pages' or 'current_page', not both.",
        )

    log_date = (
        validate_iso_date(payload["date"], "date")
        if payload.get("date") is not None
        else today_local_date()
    )
    assert log_date is not None
    note = (
        validate_str(payload["note"], "note", min_len=0, max_len=1000)
        if payload.get("note") is not None
        else ""
    )

    old_page = int(existing["current_page"])
    total_pages = int(existing["total_pages"])

    if has_delta:
        delta = validate_int_range(payload["delta_pages"], "delta_pages", 1, 5000)
        assert delta is not None
        if total_pages > 0 and old_page >= total_pages:
            raise BadRequestError(
                "validation_error",
                f"Book is already at total_pages ({total_pages}/{total_pages}).",
            )
        new_page = min(total_pages, old_page + delta) if total_pages > 0 else old_page + delta
    else:
        parsed_page = validate_int_range(payload["current_page"], "current_page", 0, 50000)
        assert parsed_page is not None
        if total_pages > 0 and parsed_page > total_pages:
            raise BadRequestError(
                "validation_error",
                f"Field 'current_page' ({parsed_page}) cannot exceed total_pages ({total_pages}).",
            )
        new_page = parsed_page

    pages_added = max(0, new_page - old_page)
    new_status = existing["status"]
    if new_status == "to_read":
        new_status = "reading"
    started_date = existing["started_date"] or log_date
    completed_date = existing["completed_date"]
    if total_pages > 0 and new_page >= total_pages:
        new_status = "completed"
        if completed_date is None:
            completed_date = log_date

    now = utc_now_iso()
    serialized_log: dict[str, Any] | None = None
    with conn:
        conn.execute(
            """
            UPDATE books
            SET current_page = ?,
                status = ?,
                started_date = ?,
                completed_date = ?,
                updated_at = ?
            WHERE id = ?
            """,
            (new_page, new_status, started_date, completed_date, now, book_id),
        )
        if pages_added > 0:
            cur = conn.execute(
                """
                INSERT INTO book_logs (
                    book_id, log_date, pages_read, page_after, note, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (book_id, log_date, pages_added, new_page, note, now),
            )
            log_row = conn.execute(
                "SELECT * FROM book_logs WHERE id = ?", (int(cur.lastrowid),)
            ).fetchone()
            assert log_row is not None
            serialized_log = serialize_book_log(log_row)

    updated_book = fetch_book_by_id(conn, book_id, target_date=log_date)
    assert updated_book is not None
    handler._send_json(200, {"book": updated_book, "log": serialized_log})


def _handle_get_wants(
    handler: Any, conn: sqlite3.Connection, query: dict[str, list[str]]
) -> None:
    """Handle GET /api/wants."""
    status_filter = _parse_enum_query(query, "status", _WANT_STATUS_FILTERS)
    priority_filter = _parse_enum_query(query, "priority", _WANT_PRIORITY_FILTERS)
    pillar_id = _parse_int_query(query, "pillar_id")
    ready_only = (
        parse_bool_query(_query_one(query, "ready_only"), "ready_only") or False
    )
    target_date = _parse_date_query(query)
    wants = fetch_wants(
        conn,
        target_date=target_date,
        status=status_filter,
        category=_query_one(query, "category"),
        priority=priority_filter,
        pillar_id=pillar_id,
        ready_only=ready_only,
        q=_query_one(query, "q"),
    )
    handler._send_json(200, {"wants": wants, "summary": summarize_wants(wants)})


def _handle_get_want(
    handler: Any, conn: sqlite3.Connection, want_id: int, query: dict[str, list[str]]
) -> None:
    """Handle GET /api/wants/<id>."""
    target_date = _parse_date_query(query)
    want = fetch_want_by_id(conn, want_id, target_date=target_date)
    if want is None:
        handler._send_error_json(404, "not_found", "Want not found.")
        return
    handler._send_json(200, {"want": want})


def _handle_create_want(handler: Any, conn: sqlite3.Connection) -> None:
    """Handle POST /api/wants."""
    payload = handler._read_json_body()
    validate_allowed_keys(payload, _WANT_KEYS, entity="want")

    title = validate_str(payload.get("title"), "title", min_len=1, max_len=200)
    category = (
        validate_str(payload["category"], "category", min_len=1, max_len=60)
        if payload.get("category") is not None
        else "General"
    )
    pillar_id = validate_optional_fk(
        conn, "pillars", payload.get("pillar_id"), "pillar_id"
    )
    estimated_cost = validate_float_range(
        payload.get("estimated_cost"),
        "estimated_cost",
        0.0,
        10_000_000.0,
        allow_none=True,
    )
    currency = (
        validate_str(payload["currency"], "currency", min_len=1, max_len=10)
        if payload.get("currency") is not None
        else "USD"
    )
    priority = (
        validate_enum(payload["priority"], "priority", _WANT_PRIORITIES)
        if payload.get("priority") is not None
        else "medium"
    )
    why_note = (
        validate_str(payload["why_note"], "why_note", min_len=0, max_len=1000)
        if payload.get("why_note") is not None
        else ""
    )
    cooling_off_date = validate_iso_date(
        payload.get("cooling_off_date"), "cooling_off_date", allow_none=True
    )
    status = (
        validate_enum(payload["status"], "status", _WANT_STATUSES)
        if payload.get("status") is not None
        else "waiting"
    )
    reward_goal_id = validate_optional_fk(
        conn, "goals", payload.get("reward_goal_id"), "reward_goal_id"
    )
    purchased_date = validate_iso_date(
        payload.get("purchased_date"), "purchased_date", allow_none=True
    )
    if status == "purchased" and purchased_date is None:
        purchased_date = today_local_date()

    now = utc_now_iso()
    with conn:
        cur = conn.execute(
            """
            INSERT INTO wants (
                title, category, pillar_id, estimated_cost, currency,
                priority, why_note, cooling_off_date, status,
                reward_goal_id, purchased_date, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                title,
                category,
                pillar_id,
                estimated_cost,
                currency,
                priority,
                why_note,
                cooling_off_date,
                status,
                reward_goal_id,
                purchased_date,
                now,
                now,
            ),
        )
        want_id = int(cur.lastrowid)

    want = fetch_want_by_id(conn, want_id)
    assert want is not None
    handler._send_json(201, {"want": want})


def _handle_patch_want(
    handler: Any, conn: sqlite3.Connection, want_id: int
) -> None:
    """Handle PATCH /api/wants/<id>."""
    existing = conn.execute("SELECT * FROM wants WHERE id = ?", (want_id,)).fetchone()
    if existing is None:
        handler._send_error_json(404, "not_found", "Want not found.")
        return

    payload = handler._read_json_body()
    validate_allowed_keys(payload, _WANT_KEYS, entity="want")

    updates: dict[str, Any] = {}
    if "title" in payload:
        updates["title"] = validate_str(
            payload["title"], "title", min_len=1, max_len=200
        )
    if "category" in payload:
        updates["category"] = validate_str(
            payload["category"], "category", min_len=1, max_len=60
        )
    if "pillar_id" in payload:
        updates["pillar_id"] = validate_optional_fk(
            conn, "pillars", payload["pillar_id"], "pillar_id"
        )
    if "estimated_cost" in payload:
        updates["estimated_cost"] = validate_float_range(
            payload["estimated_cost"],
            "estimated_cost",
            0.0,
            10_000_000.0,
            allow_none=True,
        )
    if "currency" in payload:
        updates["currency"] = validate_str(
            payload["currency"], "currency", min_len=1, max_len=10
        )
    if "priority" in payload:
        updates["priority"] = validate_enum(
            payload["priority"], "priority", _WANT_PRIORITIES
        )
    if "why_note" in payload:
        updates["why_note"] = (
            validate_str(payload["why_note"], "why_note", min_len=0, max_len=1000)
            if payload["why_note"] is not None
            else ""
        )
    if "cooling_off_date" in payload:
        updates["cooling_off_date"] = validate_iso_date(
            payload["cooling_off_date"], "cooling_off_date", allow_none=True
        )
    if "status" in payload:
        updates["status"] = validate_enum(payload["status"], "status", _WANT_STATUSES)
    if "reward_goal_id" in payload:
        updates["reward_goal_id"] = validate_optional_fk(
            conn, "goals", payload["reward_goal_id"], "reward_goal_id"
        )
    if "purchased_date" in payload:
        updates["purchased_date"] = validate_iso_date(
            payload["purchased_date"], "purchased_date", allow_none=True
        )

    if "status" in updates:
        old_status = existing["status"]
        new_status = updates["status"]
        if new_status == "purchased":
            if "purchased_date" not in updates and existing["purchased_date"] is None:
                updates["purchased_date"] = today_local_date()
        elif old_status == "purchased" and "purchased_date" not in updates:
            updates["purchased_date"] = None

    if not updates:
        raise BadRequestError(
            "validation_error", "Provide at least one want field to update."
        )

    _apply_updates(conn, "wants", want_id, updates)
    want = fetch_want_by_id(conn, want_id)
    assert want is not None
    handler._send_json(200, {"want": want})


def dispatch_growth_route(
    handler: Any,
    conn: sqlite3.Connection,
    method: str,
    path: str,
    query: dict[str, list[str]],
) -> bool:
    """Dispatch Phase 3 Goals, Milestones, Bookshelf, and Wants routes."""
    if path == "/api/goals":
        if method == "GET":
            _handle_get_goals(handler, conn, query)
            return True
        if method == "POST":
            _handle_create_goal(handler, conn)
            return True

    goal_match = _GOAL_ID_RE.match(path)
    if goal_match:
        goal_id = int(goal_match.group(1))
        if method == "GET":
            _handle_get_goal(handler, conn, goal_id, query)
            return True
        if method == "PATCH":
            _handle_patch_goal(handler, conn, goal_id)
            return True
        if method == "DELETE":
            _delete_simple_row(handler, conn, "goals", goal_id, "Goal")
            return True

    goal_ms_match = _GOAL_MILESTONES_RE.match(path)
    if goal_ms_match and method == "POST":
        _handle_create_milestone(handler, conn, int(goal_ms_match.group(1)))
        return True

    ms_match = _MILESTONE_ID_RE.match(path)
    if ms_match:
        milestone_id = int(ms_match.group(1))
        if method == "PATCH":
            _handle_patch_milestone(handler, conn, milestone_id)
            return True
        if method == "DELETE":
            _handle_delete_milestone(handler, conn, milestone_id)
            return True

    ms_toggle_match = _MILESTONE_TOGGLE_RE.match(path)
    if ms_toggle_match and method == "POST":
        _handle_toggle_milestone(handler, conn, int(ms_toggle_match.group(1)))
        return True

    if path == "/api/books":
        if method == "GET":
            _handle_get_books(handler, conn, query)
            return True
        if method == "POST":
            _handle_create_book(handler, conn)
            return True

    book_match = _BOOK_ID_RE.match(path)
    if book_match:
        book_id = int(book_match.group(1))
        if method == "GET":
            _handle_get_book(handler, conn, book_id, query)
            return True
        if method == "PATCH":
            _handle_patch_book(handler, conn, book_id)
            return True
        if method == "DELETE":
            _delete_simple_row(handler, conn, "books", book_id, "Book")
            return True

    book_prog_match = _BOOK_PROGRESS_RE.match(path)
    if book_prog_match and method == "POST":
        _handle_log_book_progress(handler, conn, int(book_prog_match.group(1)))
        return True

    if path == "/api/wants":
        if method == "GET":
            _handle_get_wants(handler, conn, query)
            return True
        if method == "POST":
            _handle_create_want(handler, conn)
            return True

    want_match = _WANT_ID_RE.match(path)
    if want_match:
        want_id = int(want_match.group(1))
        if method == "GET":
            _handle_get_want(handler, conn, want_id, query)
            return True
        if method == "PATCH":
            _handle_patch_want(handler, conn, want_id)
            return True
        if method == "DELETE":
            _delete_simple_row(handler, conn, "wants", want_id, "Want")
            return True

    return False
