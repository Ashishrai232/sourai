"""Optional, curated, idempotent starter templates engine for SOURAI (REQ-15)."""

from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from backend.db import utc_now_iso
from backend.validation import (
    BadRequestError,
    today_local_date,
    validate_iso_date,
)

_ALLOWED_TITLE_TABLES = frozenset({"habits", "goals", "tasks", "wants"})


@dataclass(frozen=True)
class HabitTemplate:
    title: str
    time_of_day: str
    weekly_target: int
    streak_freezes: int
    is_grooming: int
    description: str
    pillar_slug: str | None = None


@dataclass(frozen=True)
class GoalTemplate:
    ref: str
    title: str
    description: str = ""
    status: str = "active"
    target_date_offset_days: int | None = None
    estimated_minutes: int | None = None
    timebox_minutes: int | None = None
    metric_current: float | None = None
    metric_target: float | None = None
    metric_unit: str = ""
    milestones: tuple[str, ...] = ()
    pillar_slug: str | None = None


@dataclass(frozen=True)
class TaskTemplate:
    title: str
    priority: str = "medium"
    due_offset_days: int | None = None
    scheduled_offset_days: int | None = None
    estimated_minutes: int | None = None
    timebox_minutes: int | None = None
    notes: str = ""
    goal_ref: str | None = None
    pillar_slug: str | None = None


@dataclass(frozen=True)
class BookTemplate:
    title: str
    author: str
    total_pages: int
    cover_color: str
    status: str = "to_read"
    pillar_slug: str | None = None


@dataclass(frozen=True)
class WantTemplate:
    title: str
    category: str
    priority: str = "medium"
    status: str = "waiting"
    cooling_off_offset_days: int | None = None
    why_note: str = ""
    reward_goal_ref: str | None = None
    pillar_slug: str | None = None


@dataclass(frozen=True)
class StarterPack:
    id: str
    title: str
    description: str
    category: str
    pillar_slug: str
    icon: str
    habits: tuple[HabitTemplate, ...] = ()
    goals: tuple[GoalTemplate, ...] = ()
    tasks: tuple[TaskTemplate, ...] = ()
    books: tuple[BookTemplate, ...] = ()
    wants: tuple[WantTemplate, ...] = ()


STARTER_PACKS: tuple[StarterPack, ...] = (
    StarterPack(
        id="grooming_daily",
        title="Morning & Evening Self-Grooming Routine",
        description=(
            "Six daily morning, afternoon, and evening skincare, oral care, "
            "hydration, and prep habits."
        ),
        category="self-grooming",
        pillar_slug="self-grooming-style",
        icon="sparkles",
        habits=(
            HabitTemplate(
                title="Cleanse, Vitamin C & SPF 50",
                time_of_day="morning",
                weekly_target=6,
                streak_freezes=1,
                is_grooming=1,
                description="Quick morning skincare shield before starting the day",
            ),
            HabitTemplate(
                title="Oral care & cold water rinse",
                time_of_day="morning",
                weekly_target=7,
                streak_freezes=1,
                is_grooming=1,
                description="Brush, floss/rinse, and refresh face",
            ),
            HabitTemplate(
                title="Hydrate 500ml water & posture check",
                time_of_day="morning",
                weekly_target=6,
                streak_freezes=1,
                is_grooming=0,
                description="Start hydrated with shoulders relaxed",
                pillar_slug="health-fitness",
            ),
            HabitTemplate(
                title="Midday freshen-up, lip balm & posture reset",
                time_of_day="afternoon",
                weekly_target=5,
                streak_freezes=1,
                is_grooming=1,
                description="5-minute grooming and screen break between focus blocks",
            ),
            HabitTemplate(
                title="Night cleanse & moisturizer",
                time_of_day="evening",
                weekly_target=6,
                streak_freezes=1,
                is_grooming=1,
                description="Wash off the day and lock in hydration before sleep",
            ),
            HabitTemplate(
                title="Outfit & grooming prep for tomorrow",
                time_of_day="evening",
                weekly_target=5,
                streak_freezes=1,
                is_grooming=1,
                description="Lay out clothes and essentials to remove morning friction",
            ),
        ),
    ),
    StarterPack(
        id="office_sprint_starter",
        title="Office 50-10 Starter Sprint + Daily Tasks",
        description=(
            "One 5-hour Office 50-10 deep-work goal with 3 milestones and "
            "3 daily priority tasks."
        ),
        category="focus",
        pillar_slug="work-focus",
        icon="timer",
        goals=(
            GoalTemplate(
                ref="office_50_10_goal",
                title="Build a 5-hour Office 50-10 deep work streak",
                description=(
                    "Hit five 50-minute focus / 10-minute break cycles per workday."
                ),
                status="active",
                target_date_offset_days=14,
                estimated_minutes=60,
                timebox_minutes=50,
                milestones=(
                    "Complete first 3 Office 50-10 cycles in one day",
                    "Hit a full 5/5 Office 50-10 day",
                    "Log 3 consecutive weekday target-met days",
                ),
            ),
        ),
        tasks=(
            TaskTemplate(
                title="Clear top priority deep-work block",
                priority="urgent",
                due_offset_days=0,
                scheduled_offset_days=0,
                estimated_minutes=60,
                timebox_minutes=50,
                goal_ref="office_50_10_goal",
            ),
            TaskTemplate(
                title="Inbox & weekly plan triage",
                priority="high",
                due_offset_days=0,
                scheduled_offset_days=0,
                estimated_minutes=60,
                timebox_minutes=50,
                notes="Batch process messages and lock next actions in 50 mins",
            ),
            TaskTemplate(
                title="Review tomorrow's top 3 priorities",
                priority="medium",
                due_offset_days=0,
                scheduled_offset_days=0,
                notes="End-of-day shutdown review so tomorrow starts focused",
            ),
        ),
    ),
    StarterPack(
        id="mind_reading_starter",
        title="Mind & Reading Starter Pack",
        description=(
            "An evening reading habit, a 12-book annual goal with milestones, "
            "2 classic books, and a linked reward want."
        ),
        category="growth",
        pillar_slug="mind-reading",
        icon="book-open",
        habits=(
            HabitTemplate(
                title="Read 15 pages before sleep",
                time_of_day="evening",
                weekly_target=5,
                streak_freezes=1,
                is_grooming=0,
                description="Phone-free evening wind-down reading block",
            ),
        ),
        goals=(
            GoalTemplate(
                ref="mind_reading_goal",
                title="Read 12 high-impact books this year",
                description=(
                    "Build a consistent reading cadence and capture actionable takeaways."
                ),
                status="active",
                metric_current=0.0,
                metric_target=12.0,
                metric_unit="books",
                milestones=(
                    "Finish first book with 3 key takeaways",
                    "Build a 7-day daily reading streak",
                    "Complete 3 books across 3 pillars",
                ),
            ),
        ),
        books=(
            BookTemplate(
                title="Atomic Habits",
                author="James Clear",
                total_pages=320,
                cover_color="#6366f1",
                status="to_read",
            ),
            BookTemplate(
                title="Deep Work",
                author="Cal Newport",
                total_pages=304,
                cover_color="#06b6d4",
                status="to_read",
            ),
        ),
        wants=(
            WantTemplate(
                title="Minimalist desk reading lamp",
                category="lifestyle",
                priority="medium",
                status="waiting",
                cooling_off_offset_days=14,
                why_note="Warm focused evening light for phone-free reading",
                reward_goal_ref="mind_reading_goal",
            ),
        ),
    ),
)

STARTER_PACK_IDS: tuple[str, ...] = tuple(pack.id for pack in STARTER_PACKS)
_STARTER_PACK_BY_ID: dict[str, StarterPack] = {pack.id: pack for pack in STARTER_PACKS}


def _resolve_pillar_id(conn: sqlite3.Connection, preferred_slug: str) -> int | None:
    """Resolve an active pillar by slug, falling back cleanly if renamed or deleted."""
    row = conn.execute(
        "SELECT id FROM pillars WHERE slug = ? AND is_active = 1 LIMIT 1",
        (preferred_slug,),
    ).fetchone()
    if row is not None:
        return int(row["id"])

    row = conn.execute(
        "SELECT id FROM pillars WHERE is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT 1"
    ).fetchone()
    if row is not None:
        return int(row["id"])

    row = conn.execute(
        "SELECT id FROM pillars ORDER BY sort_order ASC, id ASC LIMIT 1"
    ).fetchone()
    return int(row["id"]) if row is not None else None


def _find_by_title(
    conn: sqlite3.Connection, table: str, title: str
) -> int | None:
    """Find an existing row ID by case-insensitive trimmed title."""
    if table not in _ALLOWED_TITLE_TABLES:
        raise ValueError(f"Unsupported starter template table: {table}")
    row = conn.execute(
        f"SELECT id FROM {table} WHERE LOWER(TRIM(title)) = LOWER(TRIM(?)) ORDER BY id ASC LIMIT 1",
        (title,),
    ).fetchone()
    return int(row["id"]) if row is not None else None


def _find_book_id(
    conn: sqlite3.Connection, title: str, author: str
) -> int | None:
    """Find an existing book ID by case-insensitive trimmed title and author."""
    row = conn.execute(
        """
        SELECT id FROM books
        WHERE LOWER(TRIM(title)) = LOWER(TRIM(?))
          AND LOWER(TRIM(author)) = LOWER(TRIM(?))
        ORDER BY id ASC LIMIT 1
        """,
        (title, author),
    ).fetchone()
    return int(row["id"]) if row is not None else None


def _find_milestone_id(
    conn: sqlite3.Connection, goal_id: int, title: str
) -> int | None:
    """Find an existing milestone ID for a goal by case-insensitive trimmed title."""
    row = conn.execute(
        """
        SELECT id FROM milestones
        WHERE goal_id = ?
          AND LOWER(TRIM(title)) = LOWER(TRIM(?))
        ORDER BY id ASC LIMIT 1
        """,
        (goal_id, title),
    ).fetchone()
    return int(row["id"]) if row is not None else None


def _inspect_pack_state(conn: sqlite3.Connection, pack: StarterPack) -> dict[str, Any]:
    """Return read-only metadata, item breakdowns, and existing/applied status for a pack."""
    milestone_total = sum(len(goal.milestones) for goal in pack.goals)
    item_counts = {
        "habits": len(pack.habits),
        "goals": len(pack.goals),
        "milestones": milestone_total,
        "tasks": len(pack.tasks),
        "books": len(pack.books),
        "wants": len(pack.wants),
    }

    existing_count = 0

    for habit in pack.habits:
        if _find_by_title(conn, "habits", habit.title) is not None:
            existing_count += 1

    for goal in pack.goals:
        goal_id = _find_by_title(conn, "goals", goal.title)
        if goal_id is not None:
            existing_count += 1
            for milestone_title in goal.milestones:
                if _find_milestone_id(conn, goal_id, milestone_title) is not None:
                    existing_count += 1

    for task in pack.tasks:
        if _find_by_title(conn, "tasks", task.title) is not None:
            existing_count += 1

    for book in pack.books:
        if _find_book_id(conn, book.title, book.author) is not None:
            existing_count += 1

    for want in pack.wants:
        if _find_by_title(conn, "wants", want.title) is not None:
            existing_count += 1

    preview_items: list[str] = []
    preview_items.extend(habit.title for habit in pack.habits)
    preview_items.extend(goal.title for goal in pack.goals)
    preview_items.extend(task.title for task in pack.tasks)
    preview_items.extend(f"{book.title} — {book.author}" for book in pack.books)
    preview_items.extend(want.title for want in pack.wants)

    items_total = sum(item_counts.values())
    return {
        "id": pack.id,
        "title": pack.title,
        "description": pack.description,
        "category": pack.category,
        "icon": pack.icon,
        "pillar_slug": pack.pillar_slug,
        "item_counts": item_counts,
        "preview_items": preview_items,
        "items_total": items_total,
        "items_existing": existing_count,
        "is_applied": items_total > 0 and existing_count >= items_total,
    }


def list_templates(
    conn: sqlite3.Connection, target_date: str | None = None
) -> dict[str, Any]:
    """List all optional starter packs with read-only applied status."""
    resolved_date = (
        today_local_date()
        if target_date is None
        else validate_iso_date(target_date, "date")
    )
    assert resolved_date is not None

    packs = [_inspect_pack_state(conn, pack) for pack in STARTER_PACKS]
    applied_packs = sum(1 for item in packs if item["is_applied"])
    return {
        "date": resolved_date,
        "packs": packs,
        "total_packs": len(packs),
        "applied_packs": applied_packs,
    }


def _offset_date(base_dt: date, offset_days: int | None) -> str | None:
    """Return an ISO calendar date offset from base_dt, or None."""
    if offset_days is None:
        return None
    return (base_dt + timedelta(days=offset_days)).isoformat()


def _validate_pack_ids(pack_ids: list[str] | None) -> list[str]:
    """Validate and deduplicate requested starter pack IDs while preserving order."""
    if pack_ids is None:
        raise BadRequestError(
            "validation_error", "Specify pack_ids or apply_all=true."
        )
    if not isinstance(pack_ids, (list, tuple)) or len(pack_ids) == 0:
        raise BadRequestError(
            "validation_error",
            "Field 'pack_ids' must be a non-empty list of starter pack IDs.",
        )

    selected: list[str] = []
    seen: set[str] = set()
    for raw_id in pack_ids:
        if not isinstance(raw_id, str):
            raise BadRequestError(
                "validation_error",
                "Each entry in 'pack_ids' must be a string starter pack ID.",
            )
        cleaned = raw_id.strip()
        if not cleaned or cleaned not in _STARTER_PACK_BY_ID:
            raise BadRequestError(
                "validation_error",
                f"Unknown starter pack id '{cleaned}'. Valid IDs: {', '.join(STARTER_PACK_IDS)}.",
            )
        if cleaned not in seen:
            seen.add(cleaned)
            selected.append(cleaned)
    return selected


def apply_templates(
    conn: sqlite3.Connection,
    pack_ids: list[str] | None = None,
    target_date: str | None = None,
) -> dict[str, Any]:
    """Idempotently install selected starter packs inside a single transaction."""
    resolved_date = (
        today_local_date()
        if target_date is None
        else validate_iso_date(target_date, "date")
    )
    assert resolved_date is not None

    selected_ids = _validate_pack_ids(pack_ids)
    base_dt = date.fromisoformat(resolved_date)
    now = utc_now_iso()

    created: dict[str, int] = {
        "habits": 0,
        "goals": 0,
        "milestones": 0,
        "tasks": 0,
        "books": 0,
        "wants": 0,
    }
    skipped: dict[str, int] = {
        "habits": 0,
        "goals": 0,
        "milestones": 0,
        "tasks": 0,
        "books": 0,
        "wants": 0,
    }

    with conn:
        next_habit_sort = (
            int(
                conn.execute(
                    "SELECT COALESCE(MAX(sort_order), 0) AS max_sort FROM habits"
                ).fetchone()["max_sort"]
            )
            + 1
        )
        goal_ids_by_ref: dict[str, int] = {}

        for pack_id in selected_ids:
            pack = _STARTER_PACK_BY_ID[pack_id]

            for habit in pack.habits:
                if _find_by_title(conn, "habits", habit.title) is not None:
                    skipped["habits"] += 1
                    continue
                pillar_id = _resolve_pillar_id(
                    conn, habit.pillar_slug or pack.pillar_slug
                )
                conn.execute(
                    """
                    INSERT INTO habits (
                        title, description, pillar_id, time_of_day, weekly_target,
                        streak_freezes, is_grooming, is_active, sort_order,
                        created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
                    """,
                    (
                        habit.title,
                        habit.description,
                        pillar_id,
                        habit.time_of_day,
                        habit.weekly_target,
                        habit.streak_freezes,
                        habit.is_grooming,
                        next_habit_sort,
                        now,
                        now,
                    ),
                )
                next_habit_sort += 1
                created["habits"] += 1

            for goal in pack.goals:
                goal_id = _find_by_title(conn, "goals", goal.title)
                if goal_id is not None:
                    skipped["goals"] += 1
                else:
                    pillar_id = _resolve_pillar_id(
                        conn, goal.pillar_slug or pack.pillar_slug
                    )
                    cursor = conn.execute(
                        """
                        INSERT INTO goals (
                            title, description, pillar_id, status, target_date,
                            estimated_minutes, timebox_minutes, beat_timebox,
                            progress_override, metric_current, metric_target,
                            metric_unit, completed_at, created_at, updated_at
                        )
                        VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?, ?, NULL, ?, ?)
                        """,
                        (
                            goal.title,
                            goal.description,
                            pillar_id,
                            goal.status,
                            _offset_date(base_dt, goal.target_date_offset_days),
                            goal.estimated_minutes,
                            goal.timebox_minutes,
                            goal.metric_current,
                            goal.metric_target,
                            goal.metric_unit,
                            now,
                            now,
                        ),
                    )
                    goal_id = int(cursor.lastrowid)
                    created["goals"] += 1

                goal_ids_by_ref[goal.ref] = goal_id

                next_milestone_sort = (
                    int(
                        conn.execute(
                            "SELECT COALESCE(MAX(sort_order), 0) AS max_sort FROM milestones WHERE goal_id = ?",
                            (goal_id,),
                        ).fetchone()["max_sort"]
                    )
                    + 1
                )
                for milestone_title in goal.milestones:
                    if _find_milestone_id(conn, goal_id, milestone_title) is not None:
                        skipped["milestones"] += 1
                        continue
                    conn.execute(
                        """
                        INSERT INTO milestones (
                            goal_id, title, is_completed, sort_order,
                            completed_at, created_at, updated_at
                        )
                        VALUES (?, ?, 0, ?, NULL, ?, ?)
                        """,
                        (goal_id, milestone_title, next_milestone_sort, now, now),
                    )
                    next_milestone_sort += 1
                    created["milestones"] += 1

            for task in pack.tasks:
                if _find_by_title(conn, "tasks", task.title) is not None:
                    skipped["tasks"] += 1
                    continue
                pillar_id = _resolve_pillar_id(
                    conn, task.pillar_slug or pack.pillar_slug
                )
                linked_goal_id = (
                    goal_ids_by_ref.get(task.goal_ref) if task.goal_ref else None
                )
                conn.execute(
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
                        task.title,
                        task.notes,
                        pillar_id,
                        linked_goal_id,
                        task.priority,
                        _offset_date(base_dt, task.due_offset_days),
                        _offset_date(base_dt, task.scheduled_offset_days),
                        task.estimated_minutes,
                        task.timebox_minutes,
                        now,
                        now,
                    ),
                )
                created["tasks"] += 1

            for book in pack.books:
                if _find_book_id(conn, book.title, book.author) is not None:
                    skipped["books"] += 1
                    continue
                pillar_id = _resolve_pillar_id(
                    conn, book.pillar_slug or pack.pillar_slug
                )
                conn.execute(
                    """
                    INSERT INTO books (
                        title, author, status, total_pages, current_page,
                        pillar_id, rating, takeaways, cover_color,
                        started_date, completed_date, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, 0, ?, NULL, '', ?, NULL, NULL, ?, ?)
                    """,
                    (
                        book.title,
                        book.author,
                        book.status,
                        book.total_pages,
                        pillar_id,
                        book.cover_color,
                        now,
                        now,
                    ),
                )
                created["books"] += 1

            for want in pack.wants:
                if _find_by_title(conn, "wants", want.title) is not None:
                    skipped["wants"] += 1
                    continue
                pillar_id = _resolve_pillar_id(
                    conn, want.pillar_slug or pack.pillar_slug
                )
                reward_goal_id = (
                    goal_ids_by_ref.get(want.reward_goal_ref)
                    if want.reward_goal_ref
                    else None
                )
                conn.execute(
                    """
                    INSERT INTO wants (
                        title, category, pillar_id, estimated_cost, currency,
                        priority, why_note, cooling_off_date, status,
                        reward_goal_id, purchased_date, created_at, updated_at
                    )
                    VALUES (?, ?, ?, NULL, 'USD', ?, ?, ?, ?, ?, NULL, ?, ?)
                    """,
                    (
                        want.title,
                        want.category,
                        pillar_id,
                        want.priority,
                        want.why_note,
                        _offset_date(base_dt, want.cooling_off_offset_days),
                        want.status,
                        reward_goal_id,
                        now,
                        now,
                    ),
                )
                created["wants"] += 1

    return {
        "date": resolved_date,
        "applied_pack_ids": selected_ids,
        "created": created,
        "skipped": skipped,
        "created_total": sum(created.values()),
        "skipped_total": sum(skipped.values()),
        "packs": list_templates(conn, resolved_date)["packs"],
    }
