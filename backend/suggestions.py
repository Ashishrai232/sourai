"""Deterministic live date-aware Suggestion Bar engine powered purely by SQLite state."""

from __future__ import annotations

import sqlite3
from datetime import date
from typing import Any

from backend.routes_cockpit import compute_office_summary
from backend.streaks import week_bounds
from backend.validation import today_local_date, validate_iso_date

VALID_SECTIONS: tuple[str, ...] = (
    "today",
    "habits",
    "goals",
    "bookshelf",
    "wants",
    "progress",
    "settings",
)


def _scalar(conn: sqlite3.Connection, sql: str, params: tuple[Any, ...] = ()) -> int:
    """Execute a scalar COUNT/SUM query and return an integer result."""
    row = conn.execute(sql, params).fetchone()
    if row is None or row[0] is None:
        return 0
    return int(row[0])


def _item(
    item_id: str,
    section: str,
    title: str,
    description: str,
    badge: str,
    priority: str,
    action_label: str,
    action_section: str,
    action_intent: str = "navigate",
    action_target_id: int | None = None,
) -> dict[str, Any]:
    """Construct a normalized SuggestionItem dictionary preserving Phase 1 keys."""
    return {
        "id": item_id,
        "section": section,
        "title": title,
        "description": description,
        "badge": badge,
        "priority": priority,
        "action_label": action_label,
        "action_section": action_section,
        "action_intent": action_intent,
        "action_target_id": action_target_id,
    }


def _collect_context(conn: sqlite3.Connection, target_date: str) -> dict[str, Any]:
    """Gather live date-aware SQLite state for rule-based local suggestions."""
    settings_row = conn.execute(
        """
        SELECT theme, accent_color, office_target_hours,
               office_work_minutes, office_break_minutes,
               office_notifications_enabled
        FROM settings
        WHERE id = 1
        """
    ).fetchone()

    settings = (
        dict(settings_row)
        if settings_row is not None
        else {
            "theme": "dark",
            "accent_color": "#6366f1",
            "office_target_hours": 5,
            "office_work_minutes": 50,
            "office_break_minutes": 10,
            "office_notifications_enabled": 0,
        }
    )

    next_sprint_row = conn.execute(
        """
        SELECT id, title
        FROM tasks
        WHERE is_completed = 0 AND timebox_minutes = 50
        ORDER BY
            CASE priority
                WHEN 'urgent' THEN 0
                WHEN 'high' THEN 1
                WHEN 'medium' THEN 2
                ELSE 3
            END ASC,
            CASE WHEN due_date IS NULL THEN 1 ELSE 0 END ASC,
            due_date ASC,
            id ASC
        LIMIT 1
        """
    ).fetchone()

    tod_rows = conn.execute(
        """
        SELECT h.time_of_day, COUNT(*) AS cnt
        FROM habits h
        LEFT JOIN habit_logs hl
            ON hl.habit_id = h.id AND hl.log_date = ?
        WHERE h.is_active = 1
          AND COALESCE(hl.status, '') NOT IN ('completed', 'freeze')
        GROUP BY h.time_of_day
        """,
        (target_date,),
    ).fetchall()
    habits_remaining_by_tod: dict[str, int] = {
        "morning": 0,
        "afternoon": 0,
        "evening": 0,
        "anytime": 0,
    }
    for row in tod_rows:
        habits_remaining_by_tod[str(row["time_of_day"])] = int(row["cnt"])

    week_start, week_end = week_bounds(date.fromisoformat(target_date))
    closest_row = conn.execute(
        """
        SELECT
            h.id,
            h.title,
            h.weekly_target,
            COUNT(hl.id) AS week_effective
        FROM habits h
        LEFT JOIN habit_logs hl
            ON hl.habit_id = h.id
           AND hl.log_date BETWEEN ? AND ?
           AND hl.status IN ('completed', 'freeze')
        WHERE h.is_active = 1
        GROUP BY h.id
        HAVING (h.weekly_target - COUNT(hl.id)) BETWEEN 1 AND 2
        ORDER BY (h.weekly_target - COUNT(hl.id)) ASC, h.sort_order ASC, h.id ASC
        LIMIT 1
        """,
        (week_start.isoformat(), week_end.isoformat()),
    ).fetchone()
    closest_habit_to_target = (
        {
            "id": int(closest_row["id"]),
            "title": closest_row["title"],
            "weekly_target": int(closest_row["weekly_target"]),
            "remaining": int(closest_row["weekly_target"])
            - int(closest_row["week_effective"]),
        }
        if closest_row is not None
        else None
    )

    today_checkin = conn.execute(
        "SELECT mood_score, energy_score FROM daily_checkins WHERE checkin_date = ?",
        (target_date,),
    ).fetchone()

    return {
        "target_date": target_date,
        "settings": settings,
        "office_summary": compute_office_summary(conn, target_date),
        "active_pillars": _scalar(
            conn, "SELECT COUNT(*) FROM pillars WHERE is_active = 1"
        ),
        "total_pillars": _scalar(conn, "SELECT COUNT(*) FROM pillars"),
        "open_tasks": _scalar(
            conn, "SELECT COUNT(*) FROM tasks WHERE is_completed = 0"
        ),
        "overdue_tasks": _scalar(
            conn,
            "SELECT COUNT(*) FROM tasks WHERE is_completed = 0 AND due_date IS NOT NULL AND due_date < ?",
            (target_date,),
        ),
        "urgent_high_tasks": _scalar(
            conn,
            "SELECT COUNT(*) FROM tasks WHERE is_completed = 0 AND priority IN ('urgent', 'high')",
        ),
        "next_sprint_task": dict(next_sprint_row)
        if next_sprint_row is not None
        else None,
        "active_habits": _scalar(
            conn, "SELECT COUNT(*) FROM habits WHERE is_active = 1"
        ),
        "habits_remaining_by_tod": habits_remaining_by_tod,
        "total_streak_freezes": _scalar(
            conn,
            "SELECT COALESCE(SUM(streak_freezes), 0) FROM habits WHERE is_active = 1",
        ),
        "closest_habit_to_target": closest_habit_to_target,
        "today_checkin": dict(today_checkin) if today_checkin is not None else None,
        "active_goals": _scalar(
            conn, "SELECT COUNT(*) FROM goals WHERE status = 'active'"
        ),
        "reading_books": _scalar(
            conn, "SELECT COUNT(*) FROM books WHERE status = 'reading'"
        ),
        "to_read_books": _scalar(
            conn, "SELECT COUNT(*) FROM books WHERE status = 'to_read'"
        ),
        "waiting_wants": _scalar(
            conn, "SELECT COUNT(*) FROM wants WHERE status = 'waiting'"
        ),
        "focus_sessions": _scalar(conn, "SELECT COUNT(*) FROM focus_sessions"),
        "focus_minutes_today": _scalar(
            conn,
            "SELECT COALESCE(ROUND(SUM(actual_seconds) / 60.0), 0) FROM focus_sessions WHERE session_date = ? AND status IN ('completed', 'interrupted')",
            (target_date,),
        ),
    }


def _today_suggestions(ctx: dict[str, Any]) -> list[dict[str, Any]]:
    """Build live date-aware suggestions for the Today Cockpit section."""
    cfg = ctx["settings"]
    office = ctx["office_summary"]
    target_date = ctx["target_date"]
    rem_by_tod = ctx["habits_remaining_by_tod"]
    total_rem_habits = sum(rem_by_tod.values())
    items: list[dict[str, Any]] = []

    if not office["is_target_met"]:
        completed = office["completed_cycles"]
        target = office["target_cycles"]
        rem_cycles = office["remaining_cycles"]
        rem_mins = office["remaining_work_minutes"]
        items.append(
            _item(
                "today-office-50-10",
                "today",
                f"{completed}/{target} Office cycles logged today — {rem_cycles} cycle{'s' if rem_cycles != 1 else ''} ({rem_mins}m) left",
                f"Run {cfg['office_work_minutes']}/{cfg['office_break_minutes']} Office blocks toward your {cfg['office_target_hours']}h target on {target_date}.",
                "Office 50-10",
                "high" if rem_cycles > 0 else "medium",
                "Start Office 50-10",
                "today",
                action_intent="start_office",
            )
        )
    else:
        items.append(
            _item(
                "today-office-complete",
                "today",
                f"{office['completed_cycles']}/{office['target_cycles']} Office 50-10 target hit today!",
                f"{office['logged_work_minutes']}m of deep office focus logged for {target_date}. Review your daily visual summary anytime.",
                "Office 50-10",
                "low",
                "View Progress",
                "progress",
                action_intent="navigate",
            )
        )

    if ctx["overdue_tasks"] > 0:
        overdue = ctx["overdue_tasks"]
        items.append(
            _item(
                "today-overdue-triage",
                "today",
                f"{overdue} overdue task{'s' if overdue != 1 else ''} need triage",
                "Clear or reschedule past-due tasks before picking up new work, or launch a 50-min sprint on the top item.",
                "Overdue",
                "high",
                "Triage Tasks",
                "today",
                action_intent="navigate",
            )
        )
    elif ctx["next_sprint_task"] is not None:
        sprint_task = ctx["next_sprint_task"]
        items.append(
            _item(
                "today-launch-sprint-50",
                "today",
                f'Launch 50m sprint: "{sprint_task["title"]}"',
                "Time-box this 1-hour goal at 50 minutes to beat the clock and mark it done in one flow.",
                "50-Min Sprint",
                "high",
                "Start 50m Sprint",
                "today",
                action_intent="start_sprint",
                action_target_id=int(sprint_task["id"]),
            )
        )
    elif ctx["open_tasks"] > 0:
        open_tasks = ctx["open_tasks"]
        items.append(
            _item(
                "today-open-tasks",
                "today",
                f"Clear {open_tasks} open task{'s' if open_tasks != 1 else ''} in your cockpit",
                f"{ctx['urgent_high_tasks']} high/urgent item(s) waiting. Time-box your highest-leverage task at 50 minutes.",
                "Execution",
                "medium",
                "Open Goals",
                "goals",
                action_intent="navigate",
            )
        )

    if total_rem_habits > 0:
        parts = [
            f"{label}: {rem_by_tod[key]} left"
            for key, label in (
                ("morning", "Morning"),
                ("afternoon", "Afternoon"),
                ("evening", "Evening"),
                ("anytime", "Anytime"),
            )
            if rem_by_tod[key] > 0
        ]
        items.append(
            _item(
                "today-grooming-remaining",
                "today",
                f"{total_rem_habits} grooming/habit checkoff{'s' if total_rem_habits != 1 else ''} remaining today",
                f"Remaining ({target_date}): {' · '.join(parts)}. One tap keeps your forgiving weekly streak alive.",
                "Self-Grooming",
                "medium",
                "Open Routines",
                "habits",
                action_intent="navigate",
            )
        )

    if ctx["today_checkin"] is None:
        items.append(
            _item(
                "today-missing-checkin",
                "today",
                "Log today's Mood & Energy check-in",
                "Capture a 1-tap mood/energy score and quick reflection note so your daily timeline stays complete.",
                "Check-In",
                "medium",
                "Check In Now",
                "today",
                action_intent="focus_checkin",
            )
        )

    if len(items) < 2:
        items.append(
            _item(
                "today-50m-sprint-fallback",
                "today",
                "Turn a 1-hour goal into a 50-min sprint",
                f"With {ctx['active_pillars']} active Life Pillars configured, tag any 60-minute task as a 50m sprint to track beat-the-clock wins.",
                "50-Min Sprint",
                "medium",
                "Customize Settings",
                "settings",
                action_intent="navigate",
            )
        )

    return items


def _habits_suggestions(ctx: dict[str, Any]) -> list[dict[str, Any]]:
    """Build live date-aware suggestions for Habits & Self-Grooming."""
    active_habits = ctx["active_habits"]
    rem_by_tod = ctx["habits_remaining_by_tod"]
    target_date = ctx["target_date"]

    if active_habits == 0:
        return [
            _item(
                "habits-create-routines",
                "habits",
                "Create your Morning & Evening self-grooming routines",
                f"Anchor skincare, hygiene, hydration, and reset habits across your {ctx['active_pillars']} active Life Pillars.",
                "Self-Grooming",
                "high",
                "Go to Today",
                "today",
            ),
            _item(
                "habits-forgiving-targets",
                "habits",
                "Use forgiving 5/7 weekly targets & streak freezes",
                "Weekly targets reward consistency over perfection so one busy day never breaks your momentum.",
                "Consistency",
                "medium",
                "Review Pillars",
                "settings",
            ),
        ]

    total_rem = sum(rem_by_tod.values())
    tod_summary = (
        f"Morning: {rem_by_tod['morning']} left · "
        f"Afternoon: {rem_by_tod['afternoon']} left · "
        f"Evening: {rem_by_tod['evening']} left"
    )
    items = [
        _item(
            "habits-tod-progress",
            "habits",
            (
                f"{tod_summary} ({target_date})"
                if total_rem > 0
                else f"All {active_habits} active routines completed for {target_date}!"
            ),
            (
                "Check off your next time-of-day block in 1 tap from Today or right here."
                if total_rem > 0
                else "Every Morning, Afternoon, Evening, and Anytime habit is covered today."
            ),
            "Self-Grooming",
            "high" if total_rem > 0 else "low",
            "Open Today",
            "today",
        )
    ]

    closest = ctx["closest_habit_to_target"]
    if closest is not None:
        rem_days = closest["remaining"]
        items.append(
            _item(
                "habits-weekly-close",
                "habits",
                f'"{closest["title"]}" needs {rem_days} more day{"s" if rem_days != 1 else ""} this week',
                f"Hit {closest['weekly_target']}/7 this week to extend your forgiving weekly streak—or spend one of your {ctx['total_streak_freezes']} streak freeze(s).",
                "Weekly Target",
                "high",
                "Check Progress",
                "progress",
            )
        )
    else:
        items.append(
            _item(
                "habits-freeze-pool",
                "habits",
                f"{ctx['total_streak_freezes']} streak freeze(s) available across {active_habits} routines",
                "Life happens—use a streak freeze when sick or traveling instead of losing weeks of consistency.",
                "Consistency",
                "medium",
                "View Progress",
                "progress",
            )
        )

    return items


def get_suggestions(
    conn: sqlite3.Connection, section: str, target_date: str | None = None
) -> list[dict[str, Any]]:
    """Compute live deterministic local suggestions for the requested UI section."""
    if section not in VALID_SECTIONS:
        raise ValueError(f"Unsupported section: {section}")

    resolved_date = (
        validate_iso_date(target_date, "date")
        if target_date is not None
        else today_local_date()
    )
    assert resolved_date is not None

    ctx = _collect_context(conn, resolved_date)
    cfg = ctx["settings"]
    office = ctx["office_summary"]
    active_pillars = ctx["active_pillars"]
    total_pillars = ctx["total_pillars"]
    open_tasks = ctx["open_tasks"]
    active_habits = ctx["active_habits"]
    active_goals = ctx["active_goals"]
    reading_books = ctx["reading_books"]
    to_read_books = ctx["to_read_books"]
    waiting_wants = ctx["waiting_wants"]
    focus_sessions = ctx["focus_sessions"]
    focus_minutes_today = ctx["focus_minutes_today"]

    target_hours = cfg["office_target_hours"]
    work_mins = cfg["office_work_minutes"]
    break_mins = cfg["office_break_minutes"]

    if section == "today":
        return _today_suggestions(ctx)

    if section == "habits":
        return _habits_suggestions(ctx)

    if section == "goals":
        return [
            _item(
                "goals-sprint-50",
                "goals",
                'Use 50-minute "1-hour goal" sprints',
                f"{open_tasks} open task(s) in queue. Tag a 60-minute task with a 50-minute time-box and launch it straight from Today.",
                "50-Min Challenge",
                "high",
                "Go to Today",
                "today",
                action_intent="start_sprint"
                if ctx["next_sprint_task"] is not None
                else "navigate",
                action_target_id=(
                    int(ctx["next_sprint_task"]["id"])
                    if ctx["next_sprint_task"] is not None
                    else None
                ),
            ),
            _item(
                "goals-milestones",
                "goals",
                (
                    "Break long-term ambitions into small milestones"
                    if active_goals == 0
                    else f"Keep {active_goals} active goal{'s' if active_goals != 1 else ''} moving via milestones"
                ),
                f"{focus_minutes_today}m focused today ({office['completed_cycles']}/{office['target_cycles']} Office cycles). Pair milestones with a Life Pillar.",
                "Milestones",
                "medium",
                "Check Wants Rewards",
                "wants",
            ),
        ]

    if section == "bookshelf":
        return [
            _item(
                "bookshelf-active-read",
                "bookshelf",
                (
                    "Pick one active book to read now"
                    if reading_books == 0
                    else f"Stay steady on {reading_books} active book{'s' if reading_books != 1 else ''}"
                ),
                (
                    f"You have {to_read_books} book(s) queued. Moving one into Reading Now unlocks daily page-pace tracking."
                    if reading_books == 0
                    else "Log quick +pages updates after each reading session and capture 1-sentence takeaways while fresh."
                ),
                "Mind & Reading",
                "high",
                "Start Reading Block",
                "today",
            ),
            _item(
                "bookshelf-takeaways",
                "bookshelf",
                "Pair reading blocks with your Mind & Reading pillar",
                f"You logged {focus_minutes_today}m of focus today. Even one {work_mins}-minute focus block builds steady reading velocity.",
                "Reading Pace",
                "medium",
                "View Progress",
                "progress",
            ),
        ]

    if section == "wants":
        return [
            _item(
                "wants-cooling-off",
                "wants",
                "Protect intentional spending with cooling-off dates",
                (
                    "Assign a cooling-off date to every new want so impulse urges settle before you commit."
                    if waiting_wants == 0
                    else f"{waiting_wants} wishlist item{'s are' if waiting_wants != 1 else ' is'} currently in waiting/cooling-off review."
                ),
                "Cooling-Off",
                "high",
                "Link to Goals",
                "goals",
            ),
            _item(
                "wants-goal-rewards",
                "wants",
                "Turn meaningful wants into milestone rewards",
                f"Complete {open_tasks} open task(s) or {office['remaining_cycles']} remaining Office cycle(s) before approving big upgrades.",
                "Reward Loop",
                "medium",
                "Open Today",
                "today",
            ),
        ]

    if section == "progress":
        checkin_status = (
            f"Mood {ctx['today_checkin']['mood_score']}/5 · Energy {ctx['today_checkin']['energy_score']}/5"
            if ctx["today_checkin"] is not None
            else "No check-in logged yet"
        )
        return [
            _item(
                "progress-four-horizons",
                "progress",
                f"Today ({resolved_date}): {focus_minutes_today}m focus · {checkin_status}",
                f"{active_habits} active routine(s) and {open_tasks} open task(s) feed your Daily, Weekly, Monthly & Yearly rollups.",
                "4 Horizons",
                "high",
                "Open Today Cockpit",
                "today",
            ),
            _item(
                "progress-office-cadence",
                "progress",
                f"{office['completed_cycles']}/{office['target_cycles']} Office cycles today ({focus_sessions} total logged)",
                f"Consistent {work_mins}/{break_mins} Office cycles toward your {target_hours}h daily target accumulate cleanly in SQLite.",
                "Local SQLite",
                "medium",
                "Check Habits",
                "habits",
            ),
        ]

    # section == "settings"
    notif_state = (
        "enabled" if bool(cfg.get("office_notifications_enabled", 0)) else "off"
    )
    return [
        _item(
            "settings-pillars-count",
            "settings",
            f"{active_pillars} active Life Pillars configured ({total_pillars} total)",
            "Rename, recolor, add, or deactivate pillars to reflect your personal focus areas. At least one active pillar always stays protected.",
            "Pillars",
            "high",
            "Open Today",
            "today",
        ),
        _item(
            "settings-office-cadence",
            "settings",
            f"Office 50-10 target: {target_hours}h/day ({work_mins}m/{break_mins}m · reminders {notif_state})",
            f"Theme is {cfg['theme'].capitalize()} with accent {cfg['accent_color']}. Today's Office progress: {office['progress_pct']}%.",
            "Configuration",
            "medium",
            "View Progress",
            "progress",
        ),
    ]
