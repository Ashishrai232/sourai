"""Forgiving Mon-Sun weekly habit streak and consistency calculations."""

from __future__ import annotations

import sqlite3
from collections import defaultdict
from datetime import date, timedelta
from typing import Any

_DAY_LABELS: tuple[str, ...] = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")


def week_bounds(ref_date: date) -> tuple[date, date]:
    """Return (monday, sunday) bounds for ref_date's ISO week."""
    monday = ref_date - timedelta(days=ref_date.weekday())
    sunday = monday + timedelta(days=6)
    return monday, sunday


def compute_habit_stats(
    habit_row: sqlite3.Row | dict[str, Any],
    logs: list[sqlite3.Row | dict[str, Any]],
    ref_date_str: str,
) -> dict[str, Any]:
    """Compute forgiving weekly progress, streak freezes, and day/week streaks."""
    ref_date = date.fromisoformat(ref_date_str)
    weekly_target = int(habit_row["weekly_target"])
    week_start, week_end = week_bounds(ref_date)

    log_map: dict[str, str] = {}
    note_map: dict[str, str] = {}
    for row in logs:
        d_str = str(row["log_date"])
        log_map[d_str] = str(row["status"])
        note_map[d_str] = str(row["note"] or "")

    today_status = log_map.get(ref_date_str)
    today_note = note_map.get(ref_date_str, "")

    week_completed = 0
    week_freezes = 0
    week_days: list[dict[str, Any]] = []
    for offset in range(7):
        day = week_start + timedelta(days=offset)
        day_iso = day.isoformat()
        status = log_map.get(day_iso)
        if status == "completed":
            week_completed += 1
        elif status == "freeze":
            week_freezes += 1
        week_days.append(
            {
                "date": day_iso,
                "day_label": _DAY_LABELS[offset],
                "status": status,
            }
        )

    week_effective = week_completed + week_freezes
    week_target_met = week_effective >= weekly_target
    week_remaining = max(0, weekly_target - week_effective)

    week_buckets: dict[date, int] = defaultdict(int)
    total_completed = 0
    total_freezes = 0
    for d_str, status in log_map.items():
        if status == "completed":
            total_completed += 1
        elif status == "freeze":
            total_freezes += 1
        if status in ("completed", "freeze"):
            monday, _ = week_bounds(date.fromisoformat(d_str))
            week_buckets[monday] += 1

    # Count consecutive full past weeks satisfying weekly_target; an in-progress
    # week never breaks a prior weekly streak.
    prior_weeks = 0
    cursor_monday = week_start - timedelta(days=7)
    while week_buckets.get(cursor_monday, 0) >= weekly_target:
        prior_weeks += 1
        cursor_monday -= timedelta(days=7)

    current_streak_weeks = prior_weeks + 1 if week_target_met else prior_weeks

    qualifying_weeks = sorted(
        w
        for w, count in week_buckets.items()
        if count >= weekly_target and w <= week_start
    )
    best_streak_weeks = 0
    run = 0
    prev_week: date | None = None
    for w in qualifying_weeks:
        if prev_week is not None and (w - prev_week).days == 7:
            run += 1
        else:
            run = 1
        if run > best_streak_weeks:
            best_streak_weeks = run
        prev_week = w
    if current_streak_weeks > best_streak_weeks:
        best_streak_weeks = current_streak_weeks

    # Forgiving same-day grace for consecutive day streak: if today has no log
    # yet, start counting backwards from yesterday; explicit 'skipped' resets.
    current_day_streak = 0
    if today_status in ("completed", "freeze"):
        cursor_day: date | None = ref_date
    elif today_status is None:
        cursor_day = ref_date - timedelta(days=1)
    else:
        cursor_day = None

    while cursor_day is not None:
        if log_map.get(cursor_day.isoformat()) in ("completed", "freeze"):
            current_day_streak += 1
            cursor_day -= timedelta(days=1)
        else:
            break

    return {
        "today_status": today_status,
        "today_note": today_note,
        "week_start": week_start.isoformat(),
        "week_end": week_end.isoformat(),
        "weekly_target": weekly_target,
        "week_completed": week_completed,
        "week_freezes": week_freezes,
        "week_effective": week_effective,
        "week_remaining": week_remaining,
        "week_target_met": week_target_met,
        "week_days": week_days,
        "current_streak_weeks": current_streak_weeks,
        "best_streak_weeks": best_streak_weeks,
        "current_day_streak": current_day_streak,
        "total_completed": total_completed,
        "total_freezes": total_freezes,
    }
