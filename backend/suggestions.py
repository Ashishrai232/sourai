"""Deterministic live date-aware Suggestion Bar engine powered purely by SQLite state."""

from __future__ import annotations

import sqlite3
from datetime import date, timedelta
from typing import Any

from backend.analytics import (
    compute_daily_series,
    compute_mood_focus_correlation,
    compute_pillar_balance,
    get_weekly_analytics,
)
from backend.growth_metrics import fetch_books, fetch_goals, fetch_wants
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

    goals_active = fetch_goals(conn, target_date, status="active")
    soon_cutoff = (date.fromisoformat(target_date) + timedelta(days=7)).isoformat()
    behind_goal = next(
        (
            g
            for g in goals_active
            if g.get("is_overdue")
            or (
                g.get("target_date") is not None
                and str(g["target_date"]) <= soon_cutoff
                and int(g.get("progress_pct", 0)) < 100
            )
        ),
        None,
    )
    next_sprint_goal = next(
        (
            g
            for g in goals_active
            if g.get("is_sprint_50") and not g.get("beat_timebox")
        ),
        None,
    )

    reading_books_list = fetch_books(conn, target_date, status="reading")
    to_read_books_list = fetch_books(conn, target_date, status="to_read")
    all_wants = fetch_wants(conn, target_date)
    wants_active = [w for w in all_wants if w.get("status") in ("waiting", "approved")]
    ready_cooling_want = next(
        (
            w
            for w in wants_active
            if w.get("status") == "waiting" and w.get("is_cooling_off_complete")
        ),
        None,
    )
    unlocked_reward_want = next(
        (w for w in wants_active if w.get("is_reward_unlocked")),
        None,
    )
    cooling_candidates = [
        w
        for w in wants_active
        if w.get("status") == "waiting"
        and w.get("cooling_off_days_left") is not None
        and int(w["cooling_off_days_left"]) > 0
    ]
    cooling_candidates.sort(key=lambda w: int(w["cooling_off_days_left"]))
    next_cooling_want = cooling_candidates[0] if cooling_candidates else None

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
        "goals_active": goals_active,
        "behind_goal": behind_goal,
        "next_sprint_goal": next_sprint_goal,
        "active_goals": len(goals_active),
        "reading_books_list": reading_books_list,
        "to_read_books_list": to_read_books_list,
        "reading_books": len(reading_books_list),
        "to_read_books": len(to_read_books_list),
        "wants_active": wants_active,
        "ready_cooling_want": ready_cooling_want,
        "unlocked_reward_want": unlocked_reward_want,
        "next_cooling_want": next_cooling_want,
        "waiting_wants": sum(1 for w in wants_active if w.get("status") == "waiting"),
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
    elif ctx["next_sprint_goal"] is not None:
        sprint_goal = ctx["next_sprint_goal"]
        items.append(
            _item(
                "today-launch-goal-sprint-50",
                "today",
                f'Launch 50m sprint on goal: "{sprint_goal["title"]}"',
                "Time-box this 1-hour goal at 50 minutes to beat the clock and build momentum.",
                "50-Min Goal",
                "high",
                "Start 50m Sprint",
                "today",
                action_intent="start_goal_sprint",
                action_target_id=int(sprint_goal["id"]),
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

    if ctx["active_habits"] == 0 and ctx["open_tasks"] == 0:
        items.append(
            _item(
                "today-starter-templates",
                "today",
                "Skip the blank slate with optional starter routines",
                "Install curated Morning/Evening self-grooming, Office 50-10 sprint, or reading starter packs in one click—never auto-added.",
                "Starter Pack",
                "medium",
                "Browse Templates",
                "settings",
                action_intent="open_templates",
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
            _item(
                "habits-starter-templates",
                "habits",
                "Load the Morning & Evening Self-Grooming Starter Pack",
                "Jump-start 6 skincare, hygiene, hydration, and reset routines without duplicates—you can customize or delete any item.",
                "Starter Pack",
                "high",
                "Browse Templates",
                "settings",
                action_intent="open_templates",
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


def _goals_suggestions(ctx: dict[str, Any]) -> list[dict[str, Any]]:
    """Build live date-aware suggestions for the Goals & Milestones section."""
    items: list[dict[str, Any]] = []
    next_sprint_goal = ctx["next_sprint_goal"]
    behind_goal = ctx["behind_goal"]
    unlocked_reward = ctx["unlocked_reward_want"]
    active_goals = ctx["active_goals"]
    office = ctx["office_summary"]

    if next_sprint_goal is not None:
        items.append(
            _item(
                "goals-sprint-50-ready",
                "goals",
                f'Launch 50m sprint on goal: "{next_sprint_goal["title"]}"',
                f'Estimated {next_sprint_goal.get("estimated_minutes", 60)}m goal time-boxed to {next_sprint_goal.get("timebox_minutes", 50)}m. Beat the clock in one focused block.',
                "50-Min Sprint",
                "high",
                "Start 50m Sprint",
                "today",
                action_intent="start_goal_sprint",
                action_target_id=int(next_sprint_goal["id"]),
            )
        )

    if behind_goal is not None:
        due_str = behind_goal.get("target_date") or ctx["target_date"]
        label = "Overdue target" if behind_goal.get("is_overdue") else f"Due {due_str}"
        items.append(
            _item(
                "goals-behind-schedule",
                "goals",
                f'Check milestones for "{behind_goal["title"]}" ({behind_goal["progress_pct"]}%)',
                f"{label} — complete the next milestone or link a 50-min sprint to stay on pace.",
                "Due Soon",
                "high",
                "Review Milestones",
                "goals",
                action_intent="focus_goal",
                action_target_id=int(behind_goal["id"]),
            )
        )

    if unlocked_reward is not None:
        items.append(
            _item(
                "goals-reward-unlocked",
                "goals",
                f'Completed goal unlocked reward: "{unlocked_reward["title"]}"',
                "Your milestone discipline paid off—review or claim this wishlist reward in Wants.",
                "Reward Unlocked",
                "medium",
                "Open Wants",
                "wants",
                action_intent="focus_want",
                action_target_id=int(unlocked_reward["id"]),
            )
        )

    if len(items) < 2:
        items.append(
            _item(
                "goals-sprint-50",
                "goals",
                'Use 50-minute "1-hour goal" sprints',
                f"{ctx['open_tasks']} open task(s) in queue. Flag a 60-minute goal as a 50m sprint and launch it directly into the timer.",
                "50-Min Challenge",
                "high" if active_goals == 0 else "medium",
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
            )
        )

    if len(items) < 2:
        items.append(
            _item(
                "goals-milestones",
                "goals",
                (
                    "Break long-term ambitions into small milestones"
                    if active_goals == 0
                    else f"Keep {active_goals} active goal{'s' if active_goals != 1 else ''} moving via milestones"
                ),
                f"{ctx['focus_minutes_today']}m focused today ({office['completed_cycles']}/{office['target_cycles']} Office cycles). Pair milestones with a Life Pillar.",
                "Milestones",
                "medium",
                "Check Wants Rewards",
                "wants",
            )
        )

    return items


def _bookshelf_suggestions(ctx: dict[str, Any]) -> list[dict[str, Any]]:
    """Build live date-aware suggestions for the Bookshelf section."""
    items: list[dict[str, Any]] = []
    reading_books_list = ctx["reading_books_list"]
    to_read_books_list = ctx["to_read_books_list"]
    cfg = ctx["settings"]

    unlogged_reading = next(
        (b for b in reading_books_list if int(b.get("pages_read_today", 0)) == 0),
        None,
    )

    if unlogged_reading is not None:
        items.append(
            _item(
                "bookshelf-log-today",
                "bookshelf",
                f'Log today\'s pages for "{unlogged_reading["title"]}"',
                f"{unlogged_reading['current_page']}/{unlogged_reading['total_pages']} pages ({unlogged_reading['progress_pct']}%). A quick +10 pages keeps your reading pace alive.",
                "Reading Now",
                "high",
                "Log +Pages",
                "bookshelf",
                action_intent="focus_book",
                action_target_id=int(unlogged_reading["id"]),
            )
        )
    elif reading_books_list:
        lead_book = reading_books_list[0]
        eta = lead_book.get("estimated_finish_date")
        eta_text = f" · est. finish {eta}" if eta else ""
        items.append(
            _item(
                "bookshelf-pace-celebrate",
                "bookshelf",
                f'{lead_book["pages_read_today"]}p logged today on "{lead_book["title"]}"',
                f"Current pace: {lead_book.get('pages_per_day', 0)} pages/day{eta_text}. Capture a 1-line takeaway while fresh.",
                "On Pace",
                "low",
                "Open Book Notes",
                "bookshelf",
                action_intent="focus_book",
                action_target_id=int(lead_book["id"]),
            )
        )
    elif to_read_books_list:
        next_book = to_read_books_list[0]
        items.append(
            _item(
                "bookshelf-start-queued",
                "bookshelf",
                f'Move "{next_book["title"]}" into Reading Now',
                f"Queued by {next_book.get('author') or 'Unknown Author'} ({next_book['total_pages']} pages). Start tracking daily pace & ETA.",
                "To-Read Queue",
                "high",
                "Start Reading",
                "bookshelf",
                action_intent="focus_book",
                action_target_id=int(next_book["id"]),
            )
        )
    else:
        items.append(
            _item(
                "bookshelf-active-read",
                "bookshelf",
                "Add your first book to Reading Now",
                "Track pages read daily, automatic pace (pages/day), estimated finish date, and key takeaways locally in SQLite.",
                "Mind & Reading",
                "high",
                "Start Reading Block",
                "today",
            )
        )

    items.append(
        _item(
            "bookshelf-takeaways",
            "bookshelf",
            "Pair reading blocks with your Mind & Reading pillar",
            f"You logged {ctx['focus_minutes_today']}m of focus today. Even one {cfg['office_work_minutes']}-minute focus block builds steady reading velocity.",
            "Reading Pace",
            "medium",
            "View Progress",
            "progress",
        )
    )
    return items


def _wants_suggestions(ctx: dict[str, Any]) -> list[dict[str, Any]]:
    """Build live date-aware suggestions for the Wants / Wishlist section."""
    items: list[dict[str, Any]] = []
    unlocked_reward = ctx["unlocked_reward_want"]
    ready_cooling = ctx["ready_cooling_want"]
    next_cooling = ctx["next_cooling_want"]
    office = ctx["office_summary"]

    if unlocked_reward is not None:
        items.append(
            _item(
                "wants-reward-unlocked",
                "wants",
                f'Goal completed! Reward unlocked: "{unlocked_reward["title"]}"',
                f'Linked goal "{unlocked_reward.get("reward_goal_title") or "Goal"}" is complete—review or mark it acquired.',
                "Reward Unlocked",
                "high",
                "Review Reward",
                "wants",
                action_intent="focus_want",
                action_target_id=int(unlocked_reward["id"]),
            )
        )

    if ready_cooling is not None:
        items.append(
            _item(
                "wants-cooling-ready",
                "wants",
                f'Cooling-off complete for "{ready_cooling["title"]}"',
                f"Cooling-off period ended ({ready_cooling.get('cooling_off_date')}). Decide intentionally: approve, acquire, or skip.",
                "Ready to Decide",
                "high",
                "Review Want",
                "wants",
                action_intent="focus_want",
                action_target_id=int(ready_cooling["id"]),
            )
        )
    elif next_cooling is not None:
        days_left = int(next_cooling["cooling_off_days_left"])
        items.append(
            _item(
                "wants-cooling-countdown",
                "wants",
                f'{days_left}d left in cooling-off for "{next_cooling["title"]}"',
                f"Pause until {next_cooling.get('cooling_off_date')} before deciding—curbing impulse buys keeps upgrades intentional.",
                "Cooling-Off",
                "medium",
                "Inspect Want",
                "wants",
                action_intent="focus_want",
                action_target_id=int(next_cooling["id"]),
            )
        )

    if len(items) < 2:
        waiting = ctx["waiting_wants"]
        items.append(
            _item(
                "wants-cooling-off",
                "wants",
                "Protect intentional spending with cooling-off dates",
                (
                    "Assign a cooling-off date to every new want so impulse urges settle before you commit."
                    if waiting == 0
                    else f"{waiting} wishlist item{'s are' if waiting != 1 else ' is'} currently in cooling-off review."
                ),
                "Cooling-Off",
                "high" if waiting > 0 else "medium",
                "Link to Goals",
                "goals",
            )
        )

    if len(items) < 2:
        items.append(
            _item(
                "wants-goal-rewards",
                "wants",
                "Turn meaningful wants into milestone rewards",
                f"Complete {ctx['open_tasks']} open task(s) or {office['remaining_cycles']} remaining Office cycle(s) before approving upgrades.",
                "Reward Loop",
                "medium",
                "Open Today",
                "today",
            )
        )

    return items


def _progress_suggestions(
    conn: sqlite3.Connection, ctx: dict[str, Any]
) -> list[dict[str, Any]]:
    """Build live analytics-driven insights for the Progress & Analytics section."""
    target_date = ctx["target_date"]
    target_dt = date.fromisoformat(target_date)
    start_30d = (target_dt - timedelta(days=29)).isoformat()

    weekly = get_weekly_analytics(conn, target_date)
    weekly_summary = weekly["summary"]
    office = ctx["office_summary"]
    cfg = ctx["settings"]
    items: list[dict[str, Any]] = []

    # 1. Weekly habit consistency vs target
    active_habits = int(weekly_summary.get("habits_total", 0))
    weekly_targets_met = int(weekly_summary.get("weekly_targets_met", 0))
    consistency_pct = int(weekly_summary.get("habit_consistency_pct", 0))
    habits_done = int(weekly_summary.get("habits_done", 0))
    if active_habits > 0:
        if consistency_pct < 70:
            items.append(
                _item(
                    "progress-weekly-consistency",
                    "progress",
                    f"Weekly habit consistency at {consistency_pct}% ({weekly_targets_met}/{active_habits} targets met)",
                    f"{habits_done} routine checkoff(s) logged during {weekly['period']['label']}. Complete today's remaining habits to lift your weekly pace.",
                    "Consistency",
                    "high",
                    "Open Routines",
                    "habits",
                    action_intent="navigate",
                )
            )
        else:
            items.append(
                _item(
                    "progress-weekly-consistency",
                    "progress",
                    f"{consistency_pct}% weekly consistency · {weekly_targets_met}/{active_habits} targets met",
                    f"{habits_done} completed/frozen routine checkoff(s) across {weekly['period']['label']}. Inspect day-by-day momentum in Weekly view.",
                    "Consistency",
                    "low",
                    "Weekly View",
                    "progress",
                    action_intent="open_progress_weekly",
                )
            )

    # 2. Best & weakest Life Pillar (30-day rolling window)
    pillars = compute_pillar_balance(conn, start_30d, target_date)
    ranked_pillars = sorted(
        pillars, key=lambda p: (-int(p["activity_points"]), int(p["pillar_id"]))
    )
    if len(ranked_pillars) >= 2:
        best = ranked_pillars[0]
        weakest = ranked_pillars[-1]
        if (
            int(best["activity_points"]) > 0
            and int(weakest["pillar_id"]) != int(best["pillar_id"])
        ):
            items.append(
                _item(
                    "progress-pillar-balance",
                    "progress",
                    f'{best["pillar_name"]} leads ({best["share_pct"]}%) · {weakest["pillar_name"]} is quietest',
                    (
                        f'Last 30d in {best["pillar_name"]}: {best["tasks_completed"]} task(s), '
                        f'{best["habits_done"]} habit(s), {best["focus_minutes"]}m focus vs '
                        f'{weakest["activity_points"]} pt(s) in {weakest["pillar_name"]}.'
                    ),
                    "Pillar Balance",
                    "medium",
                    "Balance in Goals",
                    "goals",
                    action_intent="navigate",
                )
            )

    # 3. Office 50-10 pace
    weekly_office_cycles = int(weekly_summary.get("office_cycles", 0))
    weekly_office_days_met = int(weekly_summary.get("office_days_target_met", 0))
    if not office["is_target_met"] and int(office["remaining_cycles"]) > 0:
        items.append(
            _item(
                "progress-office-pace",
                "progress",
                f"Office 50-10 pace: {office['completed_cycles']}/{office['target_cycles']} cycles today ({weekly_office_cycles} this week)",
                (
                    f"{office['remaining_cycles']} cycle(s) ({office['remaining_work_minutes']}m) left toward your "
                    f"{cfg['office_target_hours']}h daily target ({weekly_office_days_met}/7 target day(s) this week)."
                ),
                "Office 50-10",
                "high" if int(office["completed_cycles"]) > 0 else "medium",
                "Start Office 50-10",
                "today",
                action_intent="start_office",
            )
        )
    else:
        items.append(
            _item(
                "progress-office-pace",
                "progress",
                f"Office 50-10 target hit today ({office['completed_cycles']}/{office['target_cycles']} · {weekly_office_cycles} this week)",
                (
                    f"{office['logged_work_minutes']}m of office focus logged on {target_date} "
                    f"across {weekly_office_days_met} target-met day(s) this week."
                ),
                "Office 50-10",
                "low",
                "Daily View",
                "progress",
                action_intent="open_progress_daily",
            )
        )

    # 4. Mood-Focus correlation (30-day rolling window)
    rolling_days = compute_daily_series(conn, start_30d, target_date)
    corr = compute_mood_focus_correlation(rolling_days)
    has_corr_signal = int(corr["logged_days"]) >= 3 and any(
        corr.get(key) is not None
        for key in (
            "avg_focus_high_energy",
            "avg_focus_low_energy",
            "avg_focus_high_mood",
            "avg_focus_low_mood",
            "pearson_energy_focus",
            "pearson_mood_focus",
        )
    )
    if has_corr_signal:
        if (
            corr["avg_focus_high_energy"] is not None
            and corr["avg_focus_low_energy"] is not None
        ):
            corr_title = (
                f"Energy-focus link: {corr['avg_focus_high_energy']}m focus on high-energy days "
                f"vs {corr['avg_focus_low_energy']}m on lower days"
            )
        elif (
            corr["avg_focus_high_mood"] is not None
            and corr["avg_focus_low_mood"] is not None
        ):
            corr_title = (
                f"Mood-focus link: {corr['avg_focus_high_mood']}m focus on high-mood days "
                f"vs {corr['avg_focus_low_mood']}m on lower days"
            )
        elif corr["pearson_energy_focus"] is not None:
            corr_title = f"Energy-focus correlation r={corr['pearson_energy_focus']} across {corr['logged_days']} days"
        elif corr["pearson_mood_focus"] is not None:
            corr_title = f"Mood-focus correlation r={corr['pearson_mood_focus']} across {corr['logged_days']} days"
        else:
            corr_title = (
                f"Mood & Energy trend ({corr['logged_days']}d logged · "
                f"avg mood {corr['avg_mood']}/5 · energy {corr['avg_energy']}/5)"
            )
        items.append(
            _item(
                "progress-mood-focus-correlation",
                "progress",
                corr_title,
                str(corr["insight"]),
                "Mood × Focus",
                "medium",
                "Monthly Trends",
                "progress",
                action_intent="open_progress_monthly",
            )
        )
    elif ctx["today_checkin"] is None:
        items.append(
            _item(
                "progress-mood-checkin-prompt",
                "progress",
                "Log today's Mood & Energy to unlock correlation trends",
                str(corr["insight"]),
                "Check-In",
                "medium",
                "Check In Now",
                "today",
                action_intent="focus_checkin",
            )
        )

    # 5. Reading streak & weekly velocity
    read_date_rows = conn.execute(
        """
        SELECT DISTINCT log_date
        FROM book_logs
        WHERE log_date <= ? AND pages_read > 0
        ORDER BY log_date DESC
        """,
        (target_date,),
    ).fetchall()
    read_dates = {str(r["log_date"]) for r in read_date_rows}
    reading_streak = 0
    cursor_day = (
        target_dt if target_date in read_dates else (target_dt - timedelta(days=1))
    )
    while cursor_day.isoformat() in read_dates:
        reading_streak += 1
        cursor_day -= timedelta(days=1)

    week_pages = int(weekly_summary.get("pages_read", 0))
    if reading_streak >= 2 or week_pages > 0:
        reading_books = ctx["reading_books_list"]
        lead_book = reading_books[0] if reading_books else None
        if reading_streak >= 2:
            read_title = f"{reading_streak}-day reading streak · {week_pages} pages this week"
        else:
            read_title = f"{week_pages} pages read this week ({weekly['period']['label']})"
        if lead_book is not None:
            read_desc = (
                f'Active book "{lead_book["title"]}" is at {lead_book["current_page"]}/{lead_book["total_pages"]} '
                f'pages ({lead_book["progress_pct"]}%). Keep your daily reading momentum going.'
            )
            read_action_label = "Log +Pages"
            read_intent = "focus_book"
            read_target_id: int | None = int(lead_book["id"])
        else:
            read_desc = "Steady reading blocks roll up across your Weekly, Monthly, and Yearly reading graphs."
            read_action_label = "Open Bookshelf"
            read_intent = "navigate"
            read_target_id = None
        items.append(
            _item(
                "progress-reading-pace",
                "progress",
                read_title,
                read_desc,
                "Reading Pace",
                "low" if reading_streak >= 2 else "medium",
                read_action_label,
                "bookshelf",
                action_intent=read_intent,
                action_target_id=read_target_id,
            )
        )

    # Clean empty-DB fallback ensuring >= 2 items always hold
    if len(items) < 2:
        existing_ids = {item["id"] for item in items}
        if "progress-four-horizons" not in existing_ids:
            items.append(
                _item(
                    "progress-four-horizons",
                    "progress",
                    f"Today ({target_date}): {ctx['focus_minutes_today']}m focus · {ctx['open_tasks']} open task(s)",
                    f"{ctx['active_habits']} active routine(s) and {ctx['open_tasks']} open task(s) feed your Daily, Weekly, Monthly & Yearly rollups.",
                    "4 Horizons",
                    "high",
                    "Open Today Cockpit",
                    "today",
                    action_intent="navigate",
                )
            )
    if len(items) < 2:
        existing_ids = {item["id"] for item in items}
        if "progress-start-cadence" not in existing_ids:
            items.append(
                _item(
                    "progress-start-cadence",
                    "progress",
                    "Build daily streaks to populate Weekly & Yearly graphs",
                    "Complete tasks, morning/evening routines, focus sessions, and reading logs to unlock all 4 analytics horizons.",
                    "Getting Started",
                    "medium",
                    "Check Habits",
                    "habits",
                    action_intent="navigate",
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

    target_hours = cfg["office_target_hours"]
    work_mins = cfg["office_work_minutes"]
    break_mins = cfg["office_break_minutes"]

    if section == "today":
        return _today_suggestions(ctx)

    if section == "habits":
        return _habits_suggestions(ctx)

    if section == "goals":
        return _goals_suggestions(ctx)

    if section == "bookshelf":
        return _bookshelf_suggestions(ctx)

    if section == "wants":
        return _wants_suggestions(ctx)

    if section == "progress":
        return _progress_suggestions(conn, ctx)

    # section == "settings"
    notif_state = (
        "enabled" if bool(cfg.get("office_notifications_enabled", 0)) else "off"
    )
    items = [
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
        _item(
            "settings-json-backup",
            "settings",
            "Back up your local SQLite history as JSON",
            "Download a portable 1-click JSON snapshot of all 12 tables and restore anytime with strict schema validation.",
            "Backup",
            "medium",
            "Export Backup",
            "settings",
            action_intent="open_backup",
        ),
    ]
    if ctx["active_habits"] == 0 and ctx["open_tasks"] == 0:
        items.append(
            _item(
                "settings-starter-templates",
                "settings",
                "Optional starter packs are ready to install",
                "Populate Morning/Evening self-grooming, Office 50-10 sprint tasks, or reading goals idempotently in one click.",
                "Starter Pack",
                "low",
                "Browse Templates",
                "settings",
                action_intent="open_templates",
            )
        )
    return items
