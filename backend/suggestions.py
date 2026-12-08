"""Deterministic local Suggestion Bar engine powered purely by SQLite state."""

from __future__ import annotations

import sqlite3
from typing import Any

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


def _collect_context(conn: sqlite3.Connection) -> dict[str, Any]:
    """Gather local entity counts and settings for rule-based suggestions."""
    settings_row = conn.execute(
        """
        SELECT theme, accent_color, office_target_hours,
               office_work_minutes, office_break_minutes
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
        }
    )

    return {
        "settings": settings,
        "active_pillars": _scalar(
            conn, "SELECT COUNT(*) FROM pillars WHERE is_active = 1"
        ),
        "total_pillars": _scalar(conn, "SELECT COUNT(*) FROM pillars"),
        "open_tasks": _scalar(
            conn, "SELECT COUNT(*) FROM tasks WHERE is_completed = 0"
        ),
        "active_habits": _scalar(
            conn, "SELECT COUNT(*) FROM habits WHERE is_active = 1"
        ),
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
    }


def _item(
    item_id: str,
    section: str,
    title: str,
    description: str,
    badge: str,
    priority: str,
    action_label: str,
    action_section: str,
) -> dict[str, Any]:
    """Construct a normalized SuggestionItem dictionary."""
    return {
        "id": item_id,
        "section": section,
        "title": title,
        "description": description,
        "badge": badge,
        "priority": priority,
        "action_label": action_label,
        "action_section": action_section,
    }


def get_suggestions(conn: sqlite3.Connection, section: str) -> list[dict[str, Any]]:
    """Compute 2-3 deterministic local suggestions for the requested UI section."""
    if section not in VALID_SECTIONS:
        raise ValueError(f"Unsupported section: {section}")

    ctx = _collect_context(conn)
    cfg = ctx["settings"]
    active_pillars = ctx["active_pillars"]
    total_pillars = ctx["total_pillars"]
    open_tasks = ctx["open_tasks"]
    active_habits = ctx["active_habits"]
    active_goals = ctx["active_goals"]
    reading_books = ctx["reading_books"]
    to_read_books = ctx["to_read_books"]
    waiting_wants = ctx["waiting_wants"]
    focus_sessions = ctx["focus_sessions"]

    target_hours = cfg["office_target_hours"]
    work_mins = cfg["office_work_minutes"]
    break_mins = cfg["office_break_minutes"]

    if section == "today":
        items = [
            _item(
                "today-office-50-10",
                "today",
                f"Plan your {target_hours}h Office {work_mins}-{break_mins} cadence",
                f"Run focused {work_mins}-minute work blocks with {break_mins}-minute resets toward your {target_hours}-hour daily office target.",
                "Office 50-10",
                "high",
                "Tune Office Target",
                "settings",
            ),
            _item(
                "today-pillars-personalize",
                "today",
                "Personalize your Life Pillars & Accent",
                f"You currently have {active_pillars} active Life Pillars in SOURAI. Tailor their colors or add custom focus areas anytime.",
                "Workspace",
                "medium",
                "Customize Settings",
                "settings",
            ),
        ]
        if open_tasks == 0:
            items.append(
                _item(
                    "today-50m-sprint",
                    "today",
                    "Turn a 1-hour goal into a 50-min sprint",
                    "Time-box your highest-leverage task at 50 minutes to beat the clock and build daily momentum.",
                    "50-Min Sprint",
                    "medium",
                    "Explore Goals",
                    "goals",
                )
            )
        else:
            items.append(
                _item(
                    "today-open-tasks",
                    "today",
                    f"Clear {open_tasks} open task{'s' if open_tasks != 1 else ''} in your cockpit",
                    "Start with one high-leverage item in a 50-minute sprint block before checking low-priority work.",
                    "Execution",
                    "high",
                    "Review Habits",
                    "habits",
                )
            )
        return items

    if section == "habits":
        items = [
            _item(
                "habits-time-blocks",
                "habits",
                "Structure Morning, Afternoon & Evening routines",
                f"Anchor self-grooming and daily habits across your {active_pillars} active Life Pillars for effortless 1-tap checkoffs.",
                "Self-Grooming",
                "high",
                "View Pillars",
                "settings",
            ),
            _item(
                "habits-forgiving-streaks",
                "habits",
                "Use forgiving weekly targets instead of zero-tolerance streaks",
                (
                    "Set 5/7 weekly targets with streak freezes so one busy day never erases weeks of consistency."
                    if active_habits == 0
                    else f"Tracking {active_habits} active routine{'s' if active_habits != 1 else ''} with flexible weekly targets keeps momentum durable."
                ),
                "Consistency",
                "medium",
                "Check Progress",
                "progress",
            ),
        ]
        return items

    if section == "goals":
        items = [
            _item(
                "goals-sprint-50",
                "goals",
                'Use 50-minute "1-hour goal" sprints',
                "Estimate work at 60 minutes, challenge yourself with a 50-minute time-box, and track every beat-the-clock win.",
                "50-Min Challenge",
                "high",
                "Go to Today",
                "today",
            ),
            _item(
                "goals-milestones",
                "goals",
                (
                    "Break long-term ambitions into small milestones"
                    if active_goals == 0
                    else f"Keep {active_goals} active goal{'s' if active_goals != 1 else ''} moving via milestones"
                ),
                "Pairing clear milestones with a Life Pillar makes weekly execution measurable without dashboard clutter.",
                "Milestones",
                "medium",
                "Check Wants Rewards",
                "wants",
            ),
        ]
        return items

    if section == "bookshelf":
        items = [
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
                f"Even a single {work_mins}-minute focus block builds steady monthly and yearly reading velocity.",
                "Reading Pace",
                "medium",
                "View Progress",
                "progress",
            ),
        ]
        return items

    if section == "wants":
        items = [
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
                "Linking a desired purchase or upgrade to a completed goal turns discipline into tangible self-investment.",
                "Reward Loop",
                "medium",
                "Review Pillars",
                "settings",
            ),
        ]
        return items

    if section == "progress":
        return [
            _item(
                "progress-four-horizons",
                "progress",
                "Review Daily, Weekly, Monthly & Yearly rollups",
                "Every SQLite completion and YYYY-MM-DD log feeds completion rings, 7-day bars, pillar balance, and your 365-day heatmap.",
                "4 Horizons",
                "high",
                "Open Today Cockpit",
                "today",
            ),
            _item(
                "progress-office-cadence",
                "progress",
                f"{focus_sessions} focus session{'s' if focus_sessions != 1 else ''} logged on local disk",
                f"Consistent {work_mins}/{break_mins} Office cycles toward your {target_hours}h daily target accumulate cleanly in SQLite.",
                "Local SQLite",
                "medium",
                "Check Habits",
                "habits",
            ),
        ]

    # section == "settings"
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
            f"Office 50-10 target: {target_hours}h/day ({work_mins}m work / {break_mins}m break)",
            f"Theme is {cfg['theme'].capitalize()} with accent {cfg['accent_color']}. All changes persist immediately to local SQLite.",
            "Configuration",
            "medium",
            "View Progress",
            "progress",
        ),
    ]
