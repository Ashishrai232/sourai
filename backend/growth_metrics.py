"""Deterministic calculators, batch loaders, and serializers for Goals, Books, and Wants."""

from __future__ import annotations

import math
import sqlite3
from datetime import date, timedelta
from typing import Any

from backend.validation import today_local_date


def serialize_milestone(row: sqlite3.Row) -> dict[str, Any]:
    """Serialize a milestones row into a JSON-ready dictionary."""
    return {
        "id": int(row["id"]),
        "goal_id": int(row["goal_id"]),
        "title": row["title"],
        "is_completed": bool(row["is_completed"]),
        "sort_order": int(row["sort_order"]),
        "completed_at": row["completed_at"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _serialize_linked_task_summary(row: sqlite3.Row) -> dict[str, Any]:
    """Serialize a linked task summary row embedded on a goal payload."""
    return {
        "id": int(row["id"]),
        "title": row["title"],
        "priority": row["priority"],
        "is_completed": bool(row["is_completed"]),
        "due_date": row["due_date"],
        "timebox_minutes": (
            int(row["timebox_minutes"])
            if row["timebox_minutes"] is not None
            else None
        ),
        "beat_timebox": bool(row["beat_timebox"]),
    }


def _compute_goal_progress(
    status: str,
    progress_override: int | None,
    milestones_total: int,
    milestones_completed: int,
    linked_tasks_total: int,
    linked_tasks_completed: int,
    metric_current: float | None,
    metric_target: float | None,
) -> tuple[int, str]:
    """Compute deterministic goal progress_pct and progress_source."""
    if status == "completed":
        return 100, "status"
    if progress_override is not None:
        return max(0, min(100, int(progress_override))), "manual"
    if milestones_total > 0:
        return round((milestones_completed / milestones_total) * 100), "milestones"
    if linked_tasks_total > 0:
        return round((linked_tasks_completed / linked_tasks_total) * 100), "tasks"
    if metric_target is not None and metric_target > 0:
        pct = round(((metric_current or 0.0) / metric_target) * 100)
        return max(0, min(100, pct)), "metric"
    return 0, "none"


def _assemble_goals(
    conn: sqlite3.Connection, goal_rows: list[sqlite3.Row], ref_date: str
) -> list[dict[str, Any]]:
    """Batch-load goal rollups (milestones, tasks, focus sessions, reward wants) without N+1 queries."""
    if not goal_rows:
        return []

    goal_ids = [int(row["id"]) for row in goal_rows]
    placeholders = ",".join("?" for _ in goal_ids)

    milestones_by_goal: dict[int, list[dict[str, Any]]] = {gid: [] for gid in goal_ids}
    milestone_rows = conn.execute(
        f"""
        SELECT * FROM milestones
        WHERE goal_id IN ({placeholders})
        ORDER BY sort_order ASC, id ASC
        """,
        goal_ids,
    ).fetchall()
    for m_row in milestone_rows:
        milestones_by_goal[int(m_row["goal_id"])].append(serialize_milestone(m_row))

    tasks_by_goal: dict[int, list[dict[str, Any]]] = {gid: [] for gid in goal_ids}
    task_rows = conn.execute(
        f"""
        SELECT id, goal_id, title, priority, is_completed, due_date, timebox_minutes, beat_timebox
        FROM tasks
        WHERE goal_id IN ({placeholders})
        ORDER BY is_completed ASC, id DESC
        """,
        goal_ids,
    ).fetchall()
    for t_row in task_rows:
        tasks_by_goal[int(t_row["goal_id"])].append(
            _serialize_linked_task_summary(t_row)
        )

    focus_by_goal: dict[int, tuple[int, int, int]] = {}
    focus_rows = conn.execute(
        f"""
        SELECT
            goal_id,
            COALESCE(SUM(actual_seconds), 0) AS total_seconds,
            COUNT(*) AS sessions_count,
            SUM(
                CASE
                    WHEN mode = 'sprint_50' AND beat_timebox = 1 AND status = 'completed'
                    THEN 1
                    ELSE 0
                END
            ) AS sprints_beaten_count
        FROM focus_sessions
        WHERE goal_id IN ({placeholders})
        GROUP BY goal_id
        """,
        goal_ids,
    ).fetchall()
    for f_row in focus_rows:
        focus_by_goal[int(f_row["goal_id"])] = (
            round(int(f_row["total_seconds"]) / 60),
            int(f_row["sessions_count"]),
            int(f_row["sprints_beaten_count"] or 0),
        )

    wants_count_by_goal: dict[int, int] = {}
    want_rows = conn.execute(
        f"""
        SELECT reward_goal_id, COUNT(*) AS cnt
        FROM wants
        WHERE reward_goal_id IN ({placeholders})
        GROUP BY reward_goal_id
        """,
        goal_ids,
    ).fetchall()
    for w_row in want_rows:
        wants_count_by_goal[int(w_row["reward_goal_id"])] = int(w_row["cnt"])

    assembled: list[dict[str, Any]] = []
    for row in goal_rows:
        gid = int(row["id"])
        milestones = milestones_by_goal[gid]
        milestones_total = len(milestones)
        milestones_completed = sum(1 for m in milestones if m["is_completed"])

        linked_tasks = tasks_by_goal[gid]
        linked_tasks_total = len(linked_tasks)
        linked_tasks_completed = sum(1 for t in linked_tasks if t["is_completed"])

        focus_minutes_logged, focus_sessions_count, sprints_beaten_count = (
            focus_by_goal.get(gid, (0, 0, 0))
        )

        progress_override = (
            int(row["progress_override"])
            if row["progress_override"] is not None
            else None
        )
        metric_current = (
            float(row["metric_current"])
            if row["metric_current"] is not None
            else None
        )
        metric_target = (
            float(row["metric_target"])
            if row["metric_target"] is not None
            else None
        )
        progress_pct, progress_source = _compute_goal_progress(
            status=row["status"],
            progress_override=progress_override,
            milestones_total=milestones_total,
            milestones_completed=milestones_completed,
            linked_tasks_total=linked_tasks_total,
            linked_tasks_completed=linked_tasks_completed,
            metric_current=metric_current,
            metric_target=metric_target,
        )

        timebox_minutes = (
            int(row["timebox_minutes"])
            if row["timebox_minutes"] is not None
            else None
        )
        goal_target_date = row["target_date"]

        assembled.append(
            {
                "id": gid,
                "title": row["title"],
                "description": row["description"],
                "pillar_id": (
                    int(row["pillar_id"]) if row["pillar_id"] is not None else None
                ),
                "pillar_name": row["pillar_name"],
                "pillar_color": row["pillar_color"],
                "status": row["status"],
                "target_date": goal_target_date,
                "estimated_minutes": (
                    int(row["estimated_minutes"])
                    if row["estimated_minutes"] is not None
                    else None
                ),
                "timebox_minutes": timebox_minutes,
                "is_sprint_50": timebox_minutes == 50,
                "beat_timebox": bool(row["beat_timebox"]),
                "progress_override": progress_override,
                "metric_current": metric_current,
                "metric_target": metric_target,
                "metric_unit": row["metric_unit"],
                "progress_pct": progress_pct,
                "progress_source": progress_source,
                "milestones_total": milestones_total,
                "milestones_completed": milestones_completed,
                "linked_tasks_total": linked_tasks_total,
                "linked_tasks_completed": linked_tasks_completed,
                "focus_minutes_logged": focus_minutes_logged,
                "focus_sessions_count": focus_sessions_count,
                "sprints_beaten_count": sprints_beaten_count,
                "milestones": milestones,
                "linked_tasks": linked_tasks,
                "reward_wants_count": wants_count_by_goal.get(gid, 0),
                "is_overdue": (
                    row["status"] == "active"
                    and goal_target_date is not None
                    and goal_target_date < ref_date
                ),
                "completed_at": row["completed_at"],
                "created_at": row["created_at"],
                "updated_at": row["updated_at"],
            }
        )
    return assembled


def fetch_goals(
    conn: sqlite3.Connection,
    target_date: str | None = None,
    status: str | None = None,
    pillar_id: int | None = None,
    sprint_only: bool = False,
    q: str | None = None,
) -> list[dict[str, Any]]:
    """Fetch filtered goals with milestones, linked tasks, focus rollups, and progress."""
    ref_date = target_date or today_local_date()
    conditions: list[str] = []
    params: list[Any] = []

    if status is not None and status.strip() != "" and status.strip() != "all":
        conditions.append("g.status = ?")
        params.append(status.strip())
    if pillar_id is not None:
        conditions.append("g.pillar_id = ?")
        params.append(pillar_id)
    if sprint_only:
        conditions.append("g.timebox_minutes = 50")
    if q is not None and q.strip() != "":
        needle = q.strip().lower()
        conditions.append(
            "(INSTR(LOWER(g.title), ?) > 0 OR INSTR(LOWER(g.description), ?) > 0)"
        )
        params.extend([needle, needle])

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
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
    return _assemble_goals(conn, rows, ref_date)


def fetch_goal_by_id(
    conn: sqlite3.Connection,
    goal_id: int,
    target_date: str | None = None,
) -> dict[str, Any] | None:
    """Fetch a single enriched goal payload by ID, or None if not found."""
    ref_date = target_date or today_local_date()
    rows = conn.execute(
        """
        SELECT g.*, p.name AS pillar_name, p.color AS pillar_color
        FROM goals g
        LEFT JOIN pillars p ON p.id = g.pillar_id
        WHERE g.id = ?
        """,
        (goal_id,),
    ).fetchall()
    if not rows:
        return None
    return _assemble_goals(conn, rows, ref_date)[0]


def serialize_book_log(row: sqlite3.Row) -> dict[str, Any]:
    """Serialize a book_logs row into a JSON-ready dictionary."""
    return {
        "id": int(row["id"]),
        "book_id": int(row["book_id"]),
        "log_date": row["log_date"],
        "pages_read": int(row["pages_read"]),
        "page_after": int(row["page_after"]),
        "note": row["note"],
        "created_at": row["created_at"],
    }


def _assemble_books(
    conn: sqlite3.Connection, book_rows: list[sqlite3.Row], ref_date: str
) -> list[dict[str, Any]]:
    """Batch-load reading logs and compute pace/ETA metrics for books."""
    if not book_rows:
        return []

    book_ids = [int(row["id"]) for row in book_rows]
    placeholders = ",".join("?" for _ in book_ids)

    logs_by_book: dict[int, list[dict[str, Any]]] = {bid: [] for bid in book_ids}
    log_rows = conn.execute(
        f"""
        SELECT * FROM book_logs
        WHERE book_id IN ({placeholders})
        ORDER BY log_date DESC, id DESC
        """,
        book_ids,
    ).fetchall()
    for l_row in log_rows:
        logs_by_book[int(l_row["book_id"])].append(serialize_book_log(l_row))

    ref_date_obj = date.fromisoformat(ref_date)
    assembled: list[dict[str, Any]] = []
    for row in book_rows:
        bid = int(row["id"])
        book_logs = logs_by_book[bid]
        pages_read_today = sum(
            entry["pages_read"] for entry in book_logs if entry["log_date"] == ref_date
        )
        recent_logs = book_logs[:10]
        earliest_log_date = (
            min(entry["log_date"] for entry in book_logs) if book_logs else None
        )

        status_val = row["status"]
        total_pages = int(row["total_pages"])
        current_page = int(row["current_page"])
        started_date = row["started_date"]
        completed_date = row["completed_date"]

        if status_val == "completed":
            progress_pct = 100
            remaining_pages = 0
        else:
            progress_pct = (
                min(100, round((current_page / total_pages) * 100))
                if total_pages > 0
                else 0
            )
            remaining_pages = (
                max(0, total_pages - current_page) if total_pages > 0 else 0
            )

        if current_page > 0:
            start_d = started_date or earliest_log_date or str(row["created_at"])[:10]
            end_d = (
                completed_date
                if (status_val == "completed" and completed_date)
                else ref_date
            )
            days = max(
                1,
                (date.fromisoformat(end_d) - date.fromisoformat(start_d)).days + 1,
            )
            pages_per_day = round(current_page / days, 1)
        else:
            pages_per_day = 0.0

        if remaining_pages == 0:
            estimated_days_left: int | None = 0
            estimated_finish_date: str | None = completed_date
        elif pages_per_day > 0 and total_pages > 0:
            est_days = math.ceil(remaining_pages / pages_per_day)
            estimated_days_left = est_days
            estimated_finish_date = (
                ref_date_obj + timedelta(days=est_days)
            ).isoformat()
        else:
            estimated_days_left = None
            estimated_finish_date = None

        assembled.append(
            {
                "id": bid,
                "title": row["title"],
                "author": row["author"],
                "status": status_val,
                "total_pages": total_pages,
                "current_page": current_page,
                "pillar_id": (
                    int(row["pillar_id"]) if row["pillar_id"] is not None else None
                ),
                "pillar_name": row["pillar_name"],
                "pillar_color": row["pillar_color"],
                "rating": int(row["rating"]) if row["rating"] is not None else None,
                "takeaways": row["takeaways"],
                "started_date": started_date,
                "completed_date": completed_date,
                "cover_color": row["cover_color"],
                "progress_pct": progress_pct,
                "remaining_pages": remaining_pages,
                "pages_read_today": pages_read_today,
                "pages_per_day": pages_per_day,
                "estimated_days_left": estimated_days_left,
                "estimated_finish_date": estimated_finish_date,
                "logs_count": len(book_logs),
                "recent_logs": recent_logs,
                "created_at": row["created_at"],
                "updated_at": row["updated_at"],
            }
        )
    return assembled


def fetch_books(
    conn: sqlite3.Connection,
    target_date: str | None = None,
    status: str | None = None,
    pillar_id: int | None = None,
    q: str | None = None,
) -> list[dict[str, Any]]:
    """Fetch filtered books with reading pace, ETA, and recent reading logs."""
    ref_date = target_date or today_local_date()
    conditions: list[str] = []
    params: list[Any] = []

    if status is not None and status.strip() != "" and status.strip() != "all":
        conditions.append("b.status = ?")
        params.append(status.strip())
    if pillar_id is not None:
        conditions.append("b.pillar_id = ?")
        params.append(pillar_id)
    if q is not None and q.strip() != "":
        needle = q.strip().lower()
        conditions.append(
            "(INSTR(LOWER(b.title), ?) > 0 OR INSTR(LOWER(b.author), ?) > 0 OR INSTR(LOWER(b.takeaways), ?) > 0)"
        )
        params.extend([needle, needle, needle])

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    rows = conn.execute(
        f"""
        SELECT b.*, p.name AS pillar_name, p.color AS pillar_color
        FROM books b
        LEFT JOIN pillars p ON p.id = b.pillar_id
        {where_sql}
        ORDER BY
            CASE b.status
                WHEN 'reading' THEN 0
                WHEN 'to_read' THEN 1
                WHEN 'paused' THEN 2
                ELSE 3
            END,
            b.updated_at DESC,
            b.id DESC
        """,
        params,
    ).fetchall()
    return _assemble_books(conn, rows, ref_date)


def fetch_book_by_id(
    conn: sqlite3.Connection,
    book_id: int,
    target_date: str | None = None,
) -> dict[str, Any] | None:
    """Fetch a single enriched book payload by ID, or None if not found."""
    ref_date = target_date or today_local_date()
    rows = conn.execute(
        """
        SELECT b.*, p.name AS pillar_name, p.color AS pillar_color
        FROM books b
        LEFT JOIN pillars p ON p.id = b.pillar_id
        WHERE b.id = ?
        """,
        (book_id,),
    ).fetchall()
    if not rows:
        return None
    return _assemble_books(conn, rows, ref_date)[0]


def summarize_books(books: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute bookshelf overview counts and reading totals."""
    ratings = [b["rating"] for b in books if b["rating"] is not None]
    return {
        "total": len(books),
        "to_read": sum(1 for b in books if b["status"] == "to_read"),
        "reading": sum(1 for b in books if b["status"] == "reading"),
        "completed": sum(1 for b in books if b["status"] == "completed"),
        "paused": sum(1 for b in books if b["status"] == "paused"),
        "pages_read_today": sum(int(b["pages_read_today"]) for b in books),
        "total_pages_read": sum(int(b["current_page"]) for b in books),
        "avg_rating": (
            round(sum(ratings) / len(ratings), 2) if ratings else None
        ),
    }


def _serialize_want(row: sqlite3.Row, ref_date: str) -> dict[str, Any]:
    """Serialize a wants row with cooling-off countdown and reward goal status."""
    cooling_off_date = row["cooling_off_date"]
    reward_goal_id = (
        int(row["reward_goal_id"]) if row["reward_goal_id"] is not None else None
    )
    reward_goal_status = row["reward_goal_status"]
    status_val = row["status"]

    if cooling_off_date is not None:
        cooling_off_days_left: int | None = (
            date.fromisoformat(cooling_off_date) - date.fromisoformat(ref_date)
        ).days
    else:
        cooling_off_days_left = None

    is_cooling_off_complete = (
        cooling_off_date is not None and cooling_off_date <= ref_date
    )
    is_reward_unlocked = (
        reward_goal_id is not None and reward_goal_status == "completed"
    )
    is_ready_to_buy = (
        status_val in ("waiting", "approved")
        and (cooling_off_date is None or cooling_off_date <= ref_date)
        and (reward_goal_id is None or reward_goal_status == "completed")
    )

    return {
        "id": int(row["id"]),
        "title": row["title"],
        "category": row["category"],
        "pillar_id": (
            int(row["pillar_id"]) if row["pillar_id"] is not None else None
        ),
        "pillar_name": row["pillar_name"],
        "pillar_color": row["pillar_color"],
        "estimated_cost": (
            float(row["estimated_cost"])
            if row["estimated_cost"] is not None
            else None
        ),
        "currency": row["currency"],
        "priority": row["priority"],
        "why_note": row["why_note"],
        "cooling_off_date": cooling_off_date,
        "cooling_off_days_left": cooling_off_days_left,
        "is_cooling_off_complete": is_cooling_off_complete,
        "reward_goal_id": reward_goal_id,
        "reward_goal_title": row["reward_goal_title"],
        "reward_goal_status": reward_goal_status,
        "is_reward_unlocked": is_reward_unlocked,
        "is_ready_to_buy": is_ready_to_buy,
        "status": status_val,
        "purchased_date": row["purchased_date"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def fetch_wants(
    conn: sqlite3.Connection,
    target_date: str | None = None,
    status: str | None = None,
    category: str | None = None,
    priority: str | None = None,
    pillar_id: int | None = None,
    ready_only: bool = False,
    q: str | None = None,
) -> list[dict[str, Any]]:
    """Fetch filtered wants with cooling-off countdowns and reward unlock states."""
    ref_date = target_date or today_local_date()
    conditions: list[str] = []
    params: list[Any] = []

    if status is not None and status.strip() != "" and status.strip() != "all":
        conditions.append("w.status = ?")
        params.append(status.strip())
    if category is not None and category.strip() != "" and category.strip() != "all":
        conditions.append("LOWER(w.category) = ?")
        params.append(category.strip().lower())
    if priority is not None and priority.strip() != "" and priority.strip() != "all":
        conditions.append("w.priority = ?")
        params.append(priority.strip())
    if pillar_id is not None:
        conditions.append("w.pillar_id = ?")
        params.append(pillar_id)
    if q is not None and q.strip() != "":
        needle = q.strip().lower()
        conditions.append(
            "(INSTR(LOWER(w.title), ?) > 0 OR INSTR(LOWER(w.why_note), ?) > 0 OR INSTR(LOWER(w.category), ?) > 0)"
        )
        params.extend([needle, needle, needle])

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    rows = conn.execute(
        f"""
        SELECT
            w.*,
            p.name AS pillar_name,
            p.color AS pillar_color,
            g.title AS reward_goal_title,
            g.status AS reward_goal_status
        FROM wants w
        LEFT JOIN pillars p ON p.id = w.pillar_id
        LEFT JOIN goals g ON g.id = w.reward_goal_id
        {where_sql}
        ORDER BY
            CASE w.status
                WHEN 'approved' THEN 0
                WHEN 'waiting' THEN 1
                WHEN 'purchased' THEN 2
                ELSE 3
            END,
            CASE w.priority
                WHEN 'high' THEN 0
                WHEN 'medium' THEN 1
                ELSE 2
            END,
            w.created_at DESC,
            w.id DESC
        """,
        params,
    ).fetchall()

    items = [_serialize_want(row, ref_date) for row in rows]
    if ready_only:
        return [item for item in items if item["is_ready_to_buy"]]
    return items


def fetch_want_by_id(
    conn: sqlite3.Connection,
    want_id: int,
    target_date: str | None = None,
) -> dict[str, Any] | None:
    """Fetch a single enriched want payload by ID, or None if not found."""
    ref_date = target_date or today_local_date()
    row = conn.execute(
        """
        SELECT
            w.*,
            p.name AS pillar_name,
            p.color AS pillar_color,
            g.title AS reward_goal_title,
            g.status AS reward_goal_status
        FROM wants w
        LEFT JOIN pillars p ON p.id = w.pillar_id
        LEFT JOIN goals g ON g.id = w.reward_goal_id
        WHERE w.id = ?
        """,
        (want_id,),
    ).fetchone()
    if row is None:
        return None
    return _serialize_want(row, ref_date)


def summarize_wants(wants: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute wishlist summary counts and estimated/purchased costs."""
    return {
        "total": len(wants),
        "waiting": sum(1 for w in wants if w["status"] == "waiting"),
        "approved": sum(1 for w in wants if w["status"] == "approved"),
        "purchased": sum(1 for w in wants if w["status"] == "purchased"),
        "archived": sum(1 for w in wants if w["status"] == "archived"),
        "ready_count": sum(1 for w in wants if w["is_ready_to_buy"]),
        "active_estimated_cost": round(
            sum(
                w["estimated_cost"] or 0.0
                for w in wants
                if w["status"] in ("waiting", "approved")
            ),
            2,
        ),
        "purchased_cost": round(
            sum(
                w["estimated_cost"] or 0.0
                for w in wants
                if w["status"] == "purchased"
            ),
            2,
        ),
    }
