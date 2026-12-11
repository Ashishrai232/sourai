"""SQLite-backed multi-horizon analytics engine for SOURAI (Daily/Weekly/Monthly/Yearly)."""

from __future__ import annotations

import calendar
import math
import sqlite3
import time
from datetime import date, timedelta
from typing import Any

from backend.routes_cockpit import compute_office_summary
from backend.streaks import week_bounds
from backend.validation import today_local_date, validate_enum, validate_iso_date

VALID_ANALYTICS_RANGES: tuple[str, ...] = ("daily", "weekly", "monthly", "yearly")

_DAY_LABELS: tuple[str, ...] = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
_MONTH_LABELS: tuple[str, ...] = (
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
)
_TIME_OF_DAY_OPTIONS: tuple[str, ...] = ("morning", "afternoon", "evening", "anytime")
_FOCUS_MODES_ORDER: tuple[str, ...] = (
    "office_50_10",
    "sprint_50",
    "pomodoro",
    "custom",
    "stopwatch",
)
_FOCUS_MODE_LABELS: dict[str, str] = {
    "office_50_10": "Office 50-10",
    "sprint_50": "50-Min Sprint",
    "pomodoro": "Pomodoro",
    "custom": "Custom",
    "stopwatch": "Stopwatch",
}


def _next_day_iso(day_iso: str) -> str:
    """Return the ISO date string immediately following day_iso."""
    return (date.fromisoformat(day_iso) + timedelta(days=1)).isoformat()


def _format_day_label(day_iso: str) -> str:
    """Format YYYY-MM-DD into a human-friendly daily label (e.g. Wed, Dec 9, 2026)."""
    dt = date.fromisoformat(day_iso)
    return f"{dt.strftime('%a, %b')} {dt.day}, {dt.year}"


def _format_week_label(start_date: date, end_date: date) -> str:
    """Format Mon-Sun week bounds into a readable period label."""
    if start_date.year == end_date.year:
        return (
            f"{start_date.strftime('%b')} {start_date.day} – "
            f"{end_date.strftime('%b')} {end_date.day}, {end_date.year}"
        )
    return (
        f"{start_date.strftime('%b')} {start_date.day}, {start_date.year} – "
        f"{end_date.strftime('%b')} {end_date.day}, {end_date.year}"
    )


def _fetch_office_config(conn: sqlite3.Connection) -> tuple[int, int]:
    """Return (target_cycles, work_minutes) configured in settings."""
    row = conn.execute(
        "SELECT office_target_hours, office_work_minutes FROM settings WHERE id = 1"
    ).fetchone()
    if row is None:
        return 5, 50
    return int(row["office_target_hours"]), int(row["office_work_minutes"])


def _fetch_range_daily_maps(
    conn: sqlite3.Connection, start_date: str, end_date: str
) -> dict[str, Any]:
    """Run bounded GROUP BY queries across [start_date, end_date] with zero N+1 loops."""
    tasks_done_rows = conn.execute(
        """
        SELECT
            completed_date AS day,
            COUNT(*) AS tasks_completed,
            COALESCE(
                SUM(CASE WHEN timebox_minutes = 50 AND beat_timebox = 1 THEN 1 ELSE 0 END),
                0
            ) AS task_sprints_beaten
        FROM tasks
        WHERE is_completed = 1
          AND completed_date BETWEEN ? AND ?
        GROUP BY completed_date
        """,
        (start_date, end_date),
    ).fetchall()
    tasks_completed_by_day: dict[str, int] = {}
    task_sprints_beaten_by_day: dict[str, int] = {}
    for row in tasks_done_rows:
        day = str(row["day"])
        tasks_completed_by_day[day] = int(row["tasks_completed"])
        task_sprints_beaten_by_day[day] = int(row["task_sprints_beaten"])

    open_planned_rows = conn.execute(
        """
        SELECT
            COALESCE(scheduled_date, due_date) AS day,
            COUNT(*) AS open_planned
        FROM tasks
        WHERE is_completed = 0
          AND COALESCE(scheduled_date, due_date) BETWEEN ? AND ?
        GROUP BY COALESCE(scheduled_date, due_date)
        """,
        (start_date, end_date),
    ).fetchall()
    open_planned_by_day: dict[str, int] = {
        str(row["day"]): int(row["open_planned"]) for row in open_planned_rows
    }

    habit_rows = conn.execute(
        """
        SELECT
            hl.log_date AS day,
            COALESCE(SUM(CASE WHEN hl.status = 'completed' THEN 1 ELSE 0 END), 0) AS completed,
            COALESCE(SUM(CASE WHEN hl.status = 'freeze' THEN 1 ELSE 0 END), 0) AS frozen,
            COALESCE(
                SUM(
                    CASE
                        WHEN h.is_grooming = 1 AND hl.status IN ('completed', 'freeze')
                        THEN 1
                        ELSE 0
                    END
                ),
                0
            ) AS grooming_done
        FROM habit_logs hl
        JOIN habits h ON h.id = hl.habit_id
        WHERE h.is_active = 1
          AND hl.log_date BETWEEN ? AND ?
        GROUP BY hl.log_date
        """,
        (start_date, end_date),
    ).fetchall()
    habits_by_day: dict[str, dict[str, int]] = {}
    for row in habit_rows:
        habits_by_day[str(row["day"])] = {
            "completed": int(row["completed"]),
            "frozen": int(row["frozen"]),
            "grooming_done": int(row["grooming_done"]),
        }

    focus_rows = conn.execute(
        """
        SELECT
            session_date AS day,
            COUNT(*) AS sessions_count,
            COALESCE(
                SUM(CASE WHEN actual_seconds > 0 THEN actual_seconds ELSE actual_minutes * 60 END),
                0
            ) AS total_seconds,
            COALESCE(
                SUM(CASE WHEN is_office_cycle = 1 AND status = 'completed' THEN 1 ELSE 0 END),
                0
            ) AS office_cycles,
            COALESCE(
                SUM(
                    CASE
                        WHEN is_office_cycle = 1
                        THEN (CASE WHEN actual_seconds > 0 THEN actual_seconds ELSE actual_minutes * 60 END)
                        ELSE 0
                    END
                ),
                0
            ) AS office_seconds,
            COALESCE(
                SUM(
                    CASE
                        WHEN mode = 'sprint_50' AND beat_timebox = 1 AND status = 'completed'
                        THEN 1
                        ELSE 0
                    END
                ),
                0
            ) AS sprints_beaten,
            COALESCE(
                SUM(CASE WHEN mode = 'sprint_50' THEN 1 ELSE 0 END),
                0
            ) AS sprints_total
        FROM focus_sessions
        WHERE session_date BETWEEN ? AND ?
          AND status IN ('completed', 'interrupted')
        GROUP BY session_date
        """,
        (start_date, end_date),
    ).fetchall()
    focus_by_day: dict[str, dict[str, int]] = {}
    for row in focus_rows:
        focus_by_day[str(row["day"])] = {
            "sessions_count": int(row["sessions_count"]),
            "total_seconds": int(row["total_seconds"]),
            "office_cycles": int(row["office_cycles"]),
            "office_seconds": int(row["office_seconds"]),
            "sprints_beaten": int(row["sprints_beaten"]),
            "sprints_total": int(row["sprints_total"]),
        }

    book_rows = conn.execute(
        """
        SELECT
            log_date AS day,
            COALESCE(SUM(pages_read), 0) AS pages_read,
            COUNT(DISTINCT book_id) AS books_touched
        FROM book_logs
        WHERE log_date BETWEEN ? AND ?
        GROUP BY log_date
        """,
        (start_date, end_date),
    ).fetchall()
    reading_by_day: dict[str, dict[str, int]] = {
        str(row["day"]): {
            "pages_read": int(row["pages_read"]),
            "books_touched": int(row["books_touched"]),
        }
        for row in book_rows
    }

    checkin_rows = conn.execute(
        """
        SELECT checkin_date AS day, mood_score, energy_score
        FROM daily_checkins
        WHERE checkin_date BETWEEN ? AND ?
        """,
        (start_date, end_date),
    ).fetchall()
    checkins_by_day: dict[str, dict[str, int]] = {
        str(row["day"]): {
            "mood_score": int(row["mood_score"]),
            "energy_score": int(row["energy_score"]),
        }
        for row in checkin_rows
    }

    active_habits_total = int(
        conn.execute("SELECT COUNT(*) FROM habits WHERE is_active = 1").fetchone()[0]
    )
    total_open_tasks = int(
        conn.execute("SELECT COUNT(*) FROM tasks WHERE is_completed = 0").fetchone()[0]
    )

    return {
        "tasks_completed_by_day": tasks_completed_by_day,
        "task_sprints_beaten_by_day": task_sprints_beaten_by_day,
        "open_planned_by_day": open_planned_by_day,
        "habits_by_day": habits_by_day,
        "focus_by_day": focus_by_day,
        "reading_by_day": reading_by_day,
        "checkins_by_day": checkins_by_day,
        "active_habits_total": active_habits_total,
        "total_open_tasks": total_open_tasks,
    }


def _compute_day_score_pct(
    day_iso: str,
    today_iso: str,
    tasks_completed: int,
    habits_done: int,
    active_habits_total: int,
    total_open_tasks: int,
    open_planned_on_day: int,
) -> tuple[int, int, int, int]:
    """Compute (score_pct, completed_items, total_items, tasks_open) matching Cockpit for today."""
    tasks_open = total_open_tasks if day_iso == today_iso else open_planned_on_day
    completed_items = tasks_completed + habits_done
    total_items = tasks_open + tasks_completed + active_habits_total
    score_pct = round((completed_items / total_items) * 100) if total_items > 0 else 0
    return score_pct, completed_items, total_items, tasks_open


def _compute_heatmap_level(
    tasks_completed: int,
    habits_done: int,
    focus_minutes: int,
    pages_read: int,
    has_checkin: bool,
) -> tuple[int, int]:
    """Compute (level, activity_score) in range 0..4 for a calendar day."""
    focus_points = (
        focus_minutes // 25
        if focus_minutes >= 25
        else (1 if focus_minutes > 0 else 0)
    )
    activity_score = (
        tasks_completed
        + habits_done
        + focus_points
        + (1 if pages_read > 0 else 0)
        + (1 if has_checkin else 0)
    )
    if activity_score <= 0:
        return 0, 0
    if activity_score <= 2:
        return 1, activity_score
    if activity_score <= 5:
        return 2, activity_score
    if activity_score <= 9:
        return 3, activity_score
    return 4, activity_score


def _build_daily_series_from_maps(
    maps: dict[str, Any],
    start_date: str,
    end_date: str,
    today_iso: str,
) -> list[dict[str, Any]]:
    """Expand pre-fetched range maps into a contiguous per-day analytics series."""
    start_dt = date.fromisoformat(start_date)
    end_dt = date.fromisoformat(end_date)
    if end_dt < start_dt:
        return []

    active_habits_total = int(maps["active_habits_total"])
    total_open_tasks = int(maps["total_open_tasks"])
    tasks_completed_map = maps["tasks_completed_by_day"]
    open_planned_map = maps["open_planned_by_day"]
    habits_map = maps["habits_by_day"]
    focus_map = maps["focus_by_day"]
    reading_map = maps["reading_by_day"]
    checkins_map = maps["checkins_by_day"]

    series: list[dict[str, Any]] = []
    cur = start_dt
    while cur <= end_dt:
        day_iso = cur.isoformat()
        tasks_completed = tasks_completed_map.get(day_iso, 0)
        open_planned = open_planned_map.get(day_iso, 0)

        h_info = habits_map.get(day_iso)
        habits_completed = h_info["completed"] if h_info else 0
        habits_frozen = h_info["frozen"] if h_info else 0
        habits_done = habits_completed + habits_frozen
        grooming_completed = h_info["grooming_done"] if h_info else 0

        f_info = focus_map.get(day_iso)
        focus_minutes = round(f_info["total_seconds"] / 60) if f_info else 0
        office_cycles = f_info["office_cycles"] if f_info else 0
        sprints_beaten = f_info["sprints_beaten"] if f_info else 0

        r_info = reading_map.get(day_iso)
        pages_read = r_info["pages_read"] if r_info else 0

        c_info = checkins_map.get(day_iso)
        mood_score = c_info["mood_score"] if c_info else None
        energy_score = c_info["energy_score"] if c_info else None

        score_pct, _, _, _ = _compute_day_score_pct(
            day_iso=day_iso,
            today_iso=today_iso,
            tasks_completed=tasks_completed,
            habits_done=habits_done,
            active_habits_total=active_habits_total,
            total_open_tasks=total_open_tasks,
            open_planned_on_day=open_planned,
        )

        series.append(
            {
                "date": day_iso,
                "tasks_completed": tasks_completed,
                "habits_completed": habits_completed,
                "habits_frozen": habits_frozen,
                "habits_done": habits_done,
                "grooming_completed": grooming_completed,
                "focus_minutes": focus_minutes,
                "office_cycles": office_cycles,
                "pages_read": pages_read,
                "sprints_beaten": sprints_beaten,
                "score_pct": score_pct,
                "mood_score": mood_score,
                "energy_score": energy_score,
            }
        )
        cur += timedelta(days=1)

    return series


def compute_daily_series(
    conn: sqlite3.Connection, start_date: str, end_date: str
) -> list[dict[str, Any]]:
    """Compute normalized daily metrics across any [start_date, end_date] date window."""
    maps = _fetch_range_daily_maps(conn, start_date, end_date)
    return _build_daily_series_from_maps(
        maps, start_date, end_date, today_local_date()
    )


def compute_pillar_balance(
    conn: sqlite3.Connection, start_date: str, end_date: str
) -> list[dict[str, Any]]:
    """Aggregate activity points and share_pct across active Life Pillars for [start_date, end_date]."""
    pillar_rows = conn.execute(
        """
        SELECT id, name, slug, color, icon
        FROM pillars
        WHERE is_active = 1
        ORDER BY sort_order ASC, id ASC
        """
    ).fetchall()
    if not pillar_rows:
        return []

    next_day = _next_day_iso(end_date)

    tasks_by_pillar = {
        int(r["pillar_id"]): int(r["cnt"])
        for r in conn.execute(
            """
            SELECT pillar_id, COUNT(*) AS cnt
            FROM tasks
            WHERE is_completed = 1
              AND pillar_id IS NOT NULL
              AND completed_date BETWEEN ? AND ?
            GROUP BY pillar_id
            """,
            (start_date, end_date),
        ).fetchall()
    }

    habits_by_pillar = {
        int(r["pillar_id"]): int(r["cnt"])
        for r in conn.execute(
            """
            SELECT h.pillar_id AS pillar_id, COUNT(*) AS cnt
            FROM habit_logs hl
            JOIN habits h ON h.id = hl.habit_id
            WHERE h.is_active = 1
              AND h.pillar_id IS NOT NULL
              AND hl.status IN ('completed', 'freeze')
              AND hl.log_date BETWEEN ? AND ?
            GROUP BY h.pillar_id
            """,
            (start_date, end_date),
        ).fetchall()
    }

    focus_by_pillar = {
        int(r["pillar_id"]): round(int(r["total_seconds"]) / 60)
        for r in conn.execute(
            """
            SELECT
                COALESCE(t.pillar_id, g.pillar_id) AS pillar_id,
                COALESCE(
                    SUM(CASE WHEN fs.actual_seconds > 0 THEN fs.actual_seconds ELSE fs.actual_minutes * 60 END),
                    0
                ) AS total_seconds
            FROM focus_sessions fs
            LEFT JOIN tasks t ON t.id = fs.task_id
            LEFT JOIN goals g ON g.id = fs.goal_id
            WHERE fs.session_date BETWEEN ? AND ?
              AND fs.status IN ('completed', 'interrupted')
              AND COALESCE(t.pillar_id, g.pillar_id) IS NOT NULL
            GROUP BY COALESCE(t.pillar_id, g.pillar_id)
            """,
            (start_date, end_date),
        ).fetchall()
    }

    pages_by_pillar = {
        int(r["pillar_id"]): int(r["pages_read"])
        for r in conn.execute(
            """
            SELECT b.pillar_id AS pillar_id, COALESCE(SUM(bl.pages_read), 0) AS pages_read
            FROM book_logs bl
            JOIN books b ON b.id = bl.book_id
            WHERE b.pillar_id IS NOT NULL
              AND bl.log_date BETWEEN ? AND ?
            GROUP BY b.pillar_id
            """,
            (start_date, end_date),
        ).fetchall()
    }

    goals_active_by_pillar = {
        int(r["pillar_id"]): int(r["cnt"])
        for r in conn.execute(
            """
            SELECT pillar_id, COUNT(*) AS cnt
            FROM goals
            WHERE status = 'active'
              AND pillar_id IS NOT NULL
            GROUP BY pillar_id
            """
        ).fetchall()
    }

    goals_completed_by_pillar = {
        int(r["pillar_id"]): int(r["cnt"])
        for r in conn.execute(
            """
            SELECT pillar_id, COUNT(*) AS cnt
            FROM goals
            WHERE status = 'completed'
              AND completed_at >= ?
              AND completed_at < ?
              AND pillar_id IS NOT NULL
            GROUP BY pillar_id
            """,
            (start_date, next_day),
        ).fetchall()
    }

    items: list[dict[str, Any]] = []
    total_points = 0
    for row in pillar_rows:
        pid = int(row["id"])
        tasks_completed = tasks_by_pillar.get(pid, 0)
        habits_done = habits_by_pillar.get(pid, 0)
        focus_minutes = focus_by_pillar.get(pid, 0)
        pages_read = pages_by_pillar.get(pid, 0)
        goals_active = goals_active_by_pillar.get(pid, 0)
        goals_completed = goals_completed_by_pillar.get(pid, 0)

        activity_points = (
            tasks_completed * 2
            + habits_done
            + round(focus_minutes / 25)
            + round(pages_read / 20)
        )
        total_points += activity_points
        items.append(
            {
                "pillar_id": pid,
                "pillar_name": row["name"],
                "slug": row["slug"],
                "color": row["color"],
                "icon": row["icon"],
                "tasks_completed": tasks_completed,
                "habits_done": habits_done,
                "focus_minutes": focus_minutes,
                "pages_read": pages_read,
                "goals_active": goals_active,
                "goals_completed": goals_completed,
                "activity_points": activity_points,
                "share_pct": 0,
            }
        )

    if total_points > 0:
        for item in items:
            item["share_pct"] = round((item["activity_points"] / total_points) * 100)

    return items


def _pearson_r(xs: list[float], ys: list[float]) -> float | None:
    """Compute Pearson correlation coefficient safely, returning None when undefined."""
    if len(xs) < 3 or len(xs) != len(ys):
        return None
    n = len(xs)
    mean_x = sum(xs) / n
    mean_y = sum(ys) / n
    dx = [x - mean_x for x in xs]
    dy = [y - mean_y for y in ys]
    ss_x = sum(v * v for v in dx)
    ss_y = sum(v * v for v in dy)
    denom = math.sqrt(ss_x * ss_y)
    if denom <= 0.0:
        return None
    r = sum(a * b for a, b in zip(dx, dy)) / denom
    return round(max(-1.0, min(1.0, r)), 3)


def _mean_or_none(values: list[float]) -> float | None:
    """Return rounded mean for a non-empty list, or None if empty."""
    if not values:
        return None
    return round(sum(values) / len(values), 1)


def compute_mood_focus_correlation(
    day_points: list[dict[str, Any]],
) -> dict[str, Any]:
    """Summarize Mood & Energy vs Focus correlation across logged check-in days."""
    logged = [
        p
        for p in day_points
        if p.get("mood_score") is not None and p.get("energy_score") is not None
    ]
    logged_days = len(logged)
    if logged_days == 0:
        return {
            "logged_days": 0,
            "avg_mood": None,
            "avg_energy": None,
            "avg_focus_high_mood": None,
            "avg_focus_low_mood": None,
            "avg_focus_high_energy": None,
            "avg_focus_low_energy": None,
            "pearson_mood_focus": None,
            "pearson_energy_focus": None,
            "insight": (
                "Log daily Mood & Energy check-ins in Today to unlock "
                "mood-vs-focus insights this month."
            ),
        }

    moods = [float(p["mood_score"]) for p in logged]
    energies = [float(p["energy_score"]) for p in logged]
    focuses = [float(p.get("focus_minutes") or 0) for p in logged]

    avg_mood = round(sum(moods) / logged_days, 2)
    avg_energy = round(sum(energies) / logged_days, 2)

    avg_focus_high_mood = _mean_or_none(
        [float(p.get("focus_minutes") or 0) for p in logged if int(p["mood_score"]) >= 4]
    )
    avg_focus_low_mood = _mean_or_none(
        [float(p.get("focus_minutes") or 0) for p in logged if int(p["mood_score"]) <= 3]
    )
    avg_focus_high_energy = _mean_or_none(
        [float(p.get("focus_minutes") or 0) for p in logged if int(p["energy_score"]) >= 4]
    )
    avg_focus_low_energy = _mean_or_none(
        [float(p.get("focus_minutes") or 0) for p in logged if int(p["energy_score"]) <= 3]
    )

    pearson_mood_focus = _pearson_r(moods, focuses)
    pearson_energy_focus = _pearson_r(energies, focuses)

    if logged_days < 3:
        insight = (
            f"{logged_days} check-in(s) logged so far — log at least 3 days "
            "to compute mood-vs-focus correlation."
        )
    elif pearson_mood_focus is not None and pearson_mood_focus >= 0.4:
        if avg_focus_high_mood is not None and avg_focus_low_mood is not None:
            insight = (
                f"Positive mood-focus link (r={pearson_mood_focus}): high-mood days "
                f"average {avg_focus_high_mood}m focus vs {avg_focus_low_mood}m on lower-mood days."
            )
        else:
            insight = (
                f"Positive mood-focus trend (r={pearson_mood_focus}) across "
                f"{logged_days} check-in days."
            )
    elif pearson_energy_focus is not None and pearson_energy_focus >= 0.4:
        if avg_focus_high_energy is not None and avg_focus_low_energy is not None:
            insight = (
                f"Higher energy boosts focus (r={pearson_energy_focus}): "
                f"{avg_focus_high_energy}m on 4–5 energy days vs "
                f"{avg_focus_low_energy}m on lower-energy days."
            )
        else:
            insight = (
                f"Positive energy-focus trend (r={pearson_energy_focus}) across "
                f"{logged_days} check-in days."
            )
    elif pearson_mood_focus is not None and pearson_mood_focus <= -0.4:
        low_avg = avg_focus_low_mood if avg_focus_low_mood is not None else 0.0
        insight = (
            f"Resilient focus pattern (r={pearson_mood_focus}): you still logged "
            f"{low_avg}m average focus even on lower-mood days."
        )
    elif pearson_mood_focus is None and pearson_energy_focus is None:
        insight = (
            f"Across {logged_days} check-in days, mood/energy or focus stayed constant — "
            "log varied days to spot deeper trends."
        )
    else:
        r_disp = pearson_mood_focus if pearson_mood_focus is not None else pearson_energy_focus
        insight = (
            f"Focus stays steady across moods (r={r_disp}) over {logged_days} check-in days."
        )

    return {
        "logged_days": logged_days,
        "avg_mood": avg_mood,
        "avg_energy": avg_energy,
        "avg_focus_high_mood": avg_focus_high_mood,
        "avg_focus_low_mood": avg_focus_low_mood,
        "avg_focus_high_energy": avg_focus_high_energy,
        "avg_focus_low_energy": avg_focus_low_energy,
        "pearson_mood_focus": pearson_mood_focus,
        "pearson_energy_focus": pearson_energy_focus,
        "insight": insight,
    }


def _fetch_daily_focus_blocks(
    conn: sqlite3.Connection, target_date: str
) -> dict[str, Any]:
    """Fetch daily focus sessions and mode-level minutes summary."""
    rows = conn.execute(
        """
        SELECT
            fs.*,
            t.title AS task_title,
            g.title AS goal_title
        FROM focus_sessions fs
        LEFT JOIN tasks t ON t.id = fs.task_id
        LEFT JOIN goals g ON g.id = fs.goal_id
        WHERE fs.session_date = ?
          AND fs.status IN ('completed', 'interrupted')
        ORDER BY fs.id DESC
        """,
        (target_date,),
    ).fetchall()

    mode_stats: dict[str, dict[str, int]] = {
        mode: {"sessions": 0, "seconds": 0} for mode in _FOCUS_MODES_ORDER
    }
    total_seconds = 0
    sprints_total = 0
    sprints_beaten = 0
    sessions_out: list[dict[str, Any]] = []

    for row in rows:
        mode = str(row["mode"])
        sec = (
            int(row["actual_seconds"])
            if int(row["actual_seconds"]) > 0
            else int(row["actual_minutes"]) * 60
        )
        total_seconds += sec
        if mode in mode_stats:
            mode_stats[mode]["sessions"] += 1
            mode_stats[mode]["seconds"] += sec
        if mode == "sprint_50":
            sprints_total += 1
            if bool(row["beat_timebox"]) and row["status"] == "completed":
                sprints_beaten += 1

        sessions_out.append(
            {
                "id": int(row["id"]),
                "mode": mode,
                "mode_label": _FOCUS_MODE_LABELS.get(mode, mode),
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
            }
        )

    by_mode = [
        {
            "mode": mode,
            "label": _FOCUS_MODE_LABELS[mode],
            "sessions": mode_stats[mode]["sessions"],
            "minutes": round(mode_stats[mode]["seconds"] / 60),
        }
        for mode in _FOCUS_MODES_ORDER
    ]

    return {
        "total_minutes": round(total_seconds / 60),
        "total_sessions": len(sessions_out),
        "sprints_total": sprints_total,
        "sprints_beaten": sprints_beaten,
        "by_mode": by_mode,
        "sessions": sessions_out,
    }


def _fetch_daily_habits_breakdown(
    conn: sqlite3.Connection, target_date: str
) -> dict[str, Any]:
    """Fetch active habits and their target_date log status grouped by time of day."""
    rows = conn.execute(
        """
        SELECT
            h.id,
            h.title,
            h.time_of_day,
            h.is_grooming,
            p.name AS pillar_name,
            p.color AS pillar_color,
            hl.status AS log_status
        FROM habits h
        LEFT JOIN pillars p ON p.id = h.pillar_id
        LEFT JOIN habit_logs hl ON hl.habit_id = h.id AND hl.log_date = ?
        WHERE h.is_active = 1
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
        (target_date,),
    ).fetchall()

    by_tod: dict[str, dict[str, int]] = {
        tod: {"total": 0, "completed": 0, "frozen": 0, "done": 0, "completion_pct": 0}
        for tod in _TIME_OF_DAY_OPTIONS
    }
    total = 0
    completed = 0
    frozen = 0
    grooming_total = 0
    grooming_done = 0
    other_total = 0
    other_done = 0
    items: list[dict[str, Any]] = []

    for row in rows:
        total += 1
        tod = str(row["time_of_day"])
        is_grooming = bool(row["is_grooming"])
        status = str(row["log_status"]) if row["log_status"] is not None else None
        is_done = status in ("completed", "freeze")

        by_tod[tod]["total"] += 1
        if status == "completed":
            completed += 1
            by_tod[tod]["completed"] += 1
        elif status == "freeze":
            frozen += 1
            by_tod[tod]["frozen"] += 1

        if is_grooming:
            grooming_total += 1
            if is_done:
                grooming_done += 1
        else:
            other_total += 1
            if is_done:
                other_done += 1

        items.append(
            {
                "id": int(row["id"]),
                "title": row["title"],
                "time_of_day": tod,
                "is_grooming": is_grooming,
                "pillar_name": row["pillar_name"],
                "pillar_color": row["pillar_color"],
                "status": status,
            }
        )

    for bucket in by_tod.values():
        bucket["done"] = bucket["completed"] + bucket["frozen"]
        bucket["completion_pct"] = (
            round((bucket["done"] / bucket["total"]) * 100) if bucket["total"] > 0 else 0
        )

    done = completed + frozen
    completion_pct = round((done / total) * 100) if total > 0 else 0

    return {
        "total": total,
        "completed": completed,
        "frozen": frozen,
        "done": done,
        "completion_pct": completion_pct,
        "grooming_total": grooming_total,
        "grooming_done": grooming_done,
        "other_total": other_total,
        "other_done": other_done,
        "by_time_of_day": by_tod,
        "items": items,
    }


def _fetch_daily_reading(
    conn: sqlite3.Connection, target_date: str
) -> dict[str, Any]:
    """Fetch reading log entries and completed books for target_date."""
    log_rows = conn.execute(
        """
        SELECT
            bl.id,
            bl.book_id,
            bl.pages_read,
            bl.page_after,
            bl.note,
            b.title AS book_title,
            b.author,
            b.cover_color
        FROM book_logs bl
        JOIN books b ON b.id = bl.book_id
        WHERE bl.log_date = ?
        ORDER BY bl.id DESC
        """,
        (target_date,),
    ).fetchall()

    entries = [
        {
            "id": int(r["id"]),
            "book_id": int(r["book_id"]),
            "book_title": r["book_title"],
            "author": r["author"],
            "cover_color": r["cover_color"],
            "pages_read": int(r["pages_read"]),
            "page_after": int(r["page_after"]),
            "note": r["note"],
        }
        for r in log_rows
    ]
    pages_read = sum(entry["pages_read"] for entry in entries)
    books_touched = len({entry["book_id"] for entry in entries})
    books_completed = int(
        conn.execute(
            """
            SELECT COUNT(*) FROM books
            WHERE status = 'completed' AND completed_date = ?
            """,
            (target_date,),
        ).fetchone()[0]
    )

    return {
        "pages_read": pages_read,
        "books_touched": books_touched,
        "books_completed": books_completed,
        "entries": entries,
    }


def get_daily_analytics(
    conn: sqlite3.Connection, target_date: str
) -> dict[str, Any]:
    """Build Daily analytics payload preserving 1:1 score parity with Today Cockpit."""
    today_iso = today_local_date()
    maps = _fetch_range_daily_maps(conn, target_date, target_date)

    tasks_completed = maps["tasks_completed_by_day"].get(target_date, 0)
    open_planned = maps["open_planned_by_day"].get(target_date, 0)
    active_habits_total = int(maps["active_habits_total"])
    total_open_tasks = int(maps["total_open_tasks"])

    habits_breakdown = _fetch_daily_habits_breakdown(conn, target_date)
    focus_blocks = _fetch_daily_focus_blocks(conn, target_date)
    reading = _fetch_daily_reading(conn, target_date)
    office_summary = compute_office_summary(conn, target_date)

    score_pct, completed_items, total_items, tasks_open = _compute_day_score_pct(
        day_iso=target_date,
        today_iso=today_iso,
        tasks_completed=tasks_completed,
        habits_done=habits_breakdown["done"],
        active_habits_total=active_habits_total,
        total_open_tasks=total_open_tasks,
        open_planned_on_day=open_planned,
    )

    task_rows = conn.execute(
        """
        SELECT
            t.id,
            t.title,
            t.priority,
            t.pillar_id,
            p.name AS pillar_name,
            p.color AS pillar_color,
            t.goal_id,
            g.title AS goal_title,
            t.estimated_minutes,
            t.timebox_minutes,
            t.beat_timebox,
            t.completed_date,
            t.completed_at
        FROM tasks t
        LEFT JOIN pillars p ON p.id = t.pillar_id
        LEFT JOIN goals g ON g.id = t.goal_id
        WHERE t.is_completed = 1
          AND t.completed_date = ?
        ORDER BY t.completed_at DESC, t.id DESC
        """,
        (target_date,),
    ).fetchall()
    tasks_completed_list = [
        {
            "id": int(r["id"]),
            "title": r["title"],
            "priority": r["priority"],
            "pillar_id": int(r["pillar_id"]) if r["pillar_id"] is not None else None,
            "pillar_name": r["pillar_name"],
            "pillar_color": r["pillar_color"],
            "goal_id": int(r["goal_id"]) if r["goal_id"] is not None else None,
            "goal_title": r["goal_title"],
            "estimated_minutes": (
                int(r["estimated_minutes"])
                if r["estimated_minutes"] is not None
                else None
            ),
            "timebox_minutes": (
                int(r["timebox_minutes"]) if r["timebox_minutes"] is not None else None
            ),
            "is_sprint_50": r["timebox_minutes"] == 50,
            "beat_timebox": bool(r["beat_timebox"]),
            "completed_date": r["completed_date"],
            "completed_at": r["completed_at"],
        }
        for r in task_rows
    ]

    checkin_row = conn.execute(
        """
        SELECT checkin_date, mood_score, energy_score, reflection, updated_at
        FROM daily_checkins
        WHERE checkin_date = ?
        """,
        (target_date,),
    ).fetchone()
    checkin = (
        {
            "checkin_date": checkin_row["checkin_date"],
            "mood_score": int(checkin_row["mood_score"]),
            "energy_score": int(checkin_row["energy_score"]),
            "reflection": checkin_row["reflection"],
            "updated_at": checkin_row["updated_at"],
        }
        if checkin_row is not None
        else None
    )

    return {
        "range": "daily",
        "date": target_date,
        "period": {
            "start_date": target_date,
            "end_date": target_date,
            "label": _format_day_label(target_date),
        },
        "score": {
            "score_pct": score_pct,
            "completed_items": completed_items,
            "total_items": total_items,
            "tasks_completed": tasks_completed,
            "tasks_open": tasks_open,
            "habits_done": habits_breakdown["done"],
            "habits_completed": habits_breakdown["completed"],
            "habits_frozen": habits_breakdown["frozen"],
            "habits_total": habits_breakdown["total"],
            "sprints_beaten": focus_blocks["sprints_beaten"],
            "sprints_total": focus_blocks["sprints_total"],
            "focus_minutes": focus_blocks["total_minutes"],
            "pages_read": reading["pages_read"],
        },
        "office_summary": office_summary,
        "focus_blocks": focus_blocks,
        "habits_breakdown": habits_breakdown,
        "reading": reading,
        "tasks_completed_list": tasks_completed_list,
        "checkin": checkin,
    }


def _summarize_week_slice(
    series: list[dict[str, Any]],
    focus_by_day: dict[str, dict[str, int]],
    active_habits_total: int,
    target_cycles: int,
    work_minutes: int,
) -> dict[str, Any]:
    """Compute aggregate summary metrics over a 7-day slice."""
    target_work_minutes = target_cycles * work_minutes
    tasks_completed = sum(d["tasks_completed"] for d in series)
    habits_completed = sum(d["habits_completed"] for d in series)
    habits_frozen = sum(d["habits_frozen"] for d in series)
    habits_done = sum(d["habits_done"] for d in series)
    grooming_completed = sum(d["grooming_completed"] for d in series)
    focus_minutes = sum(d["focus_minutes"] for d in series)
    office_cycles = sum(d["office_cycles"] for d in series)
    pages_read = sum(d["pages_read"] for d in series)
    sprints_beaten = sum(d["sprints_beaten"] for d in series)
    avg_score_pct = (
        round(sum(d["score_pct"] for d in series) / len(series)) if series else 0
    )

    office_days_target_met = 0
    active_days = 0
    moods: list[float] = []
    energies: list[float] = []

    for d in series:
        day_iso = d["date"]
        f_info = focus_by_day.get(day_iso)
        day_office_minutes = round(f_info["office_seconds"] / 60) if f_info else 0
        if d["office_cycles"] >= target_cycles or day_office_minutes >= target_work_minutes:
            office_days_target_met += 1
        if (
            d["tasks_completed"] > 0
            or d["habits_done"] > 0
            or d["focus_minutes"] > 0
            or d["pages_read"] > 0
            or d["mood_score"] is not None
        ):
            active_days += 1
        if d["mood_score"] is not None:
            moods.append(float(d["mood_score"]))
        if d["energy_score"] is not None:
            energies.append(float(d["energy_score"]))

    habit_consistency_pct = (
        round((habits_done / (active_habits_total * 7)) * 100)
        if active_habits_total > 0
        else 0
    )

    return {
        "tasks_completed": tasks_completed,
        "habits_completed": habits_completed,
        "habits_frozen": habits_frozen,
        "habits_done": habits_done,
        "grooming_completed": grooming_completed,
        "habits_total": active_habits_total,
        "habit_consistency_pct": habit_consistency_pct,
        "focus_minutes": focus_minutes,
        "focus_hours": round(focus_minutes / 60, 1),
        "office_cycles": office_cycles,
        "office_days_target_met": office_days_target_met,
        "sprints_beaten": sprints_beaten,
        "pages_read": pages_read,
        "avg_score_pct": avg_score_pct,
        "avg_mood": round(sum(moods) / len(moods), 2) if moods else None,
        "avg_energy": round(sum(energies) / len(energies), 2) if energies else None,
        "active_days": active_days,
    }


def get_weekly_analytics(
    conn: sqlite3.Connection, target_date: str
) -> dict[str, Any]:
    """Build Mon-Sun Weekly analytics payload with 7-day series and prior-week deltas."""
    ref_date = date.fromisoformat(target_date)
    week_start, week_end = week_bounds(ref_date)
    prev_start = week_start - timedelta(days=7)
    prev_end = week_end - timedelta(days=7)

    week_start_iso = week_start.isoformat()
    week_end_iso = week_end.isoformat()
    prev_start_iso = prev_start.isoformat()
    prev_end_iso = prev_end.isoformat()

    today_iso = today_local_date()
    maps = _fetch_range_daily_maps(conn, prev_start_iso, week_end_iso)
    current_series = _build_daily_series_from_maps(
        maps, week_start_iso, week_end_iso, today_iso
    )
    prev_series = _build_daily_series_from_maps(
        maps, prev_start_iso, prev_end_iso, today_iso
    )

    days = [
        {"day_label": _DAY_LABELS[idx], **day_item}
        for idx, day_item in enumerate(current_series)
    ]

    target_rows = conn.execute(
        """
        SELECT
            h.id,
            h.weekly_target,
            COALESCE(
                SUM(CASE WHEN hl.status IN ('completed', 'freeze') THEN 1 ELSE 0 END),
                0
            ) AS effective_logs
        FROM habits h
        LEFT JOIN habit_logs hl
            ON hl.habit_id = h.id
           AND hl.log_date BETWEEN ? AND ?
        WHERE h.is_active = 1
        GROUP BY h.id, h.weekly_target
        """,
        (week_start_iso, week_end_iso),
    ).fetchall()
    weekly_targets_met = sum(
        1 for r in target_rows if int(r["effective_logs"]) >= int(r["weekly_target"])
    )

    active_habits_total = int(maps["active_habits_total"])
    target_cycles, work_minutes = _fetch_office_config(conn)
    curr_summary = _summarize_week_slice(
        current_series,
        maps["focus_by_day"],
        active_habits_total,
        target_cycles,
        work_minutes,
    )
    curr_summary["weekly_targets_met"] = weekly_targets_met

    prev_summary = _summarize_week_slice(
        prev_series,
        maps["focus_by_day"],
        active_habits_total,
        target_cycles,
        work_minutes,
    )

    delta_vs_prev_week = {
        "tasks_completed": curr_summary["tasks_completed"] - prev_summary["tasks_completed"],
        "habits_done": curr_summary["habits_done"] - prev_summary["habits_done"],
        "focus_minutes": curr_summary["focus_minutes"] - prev_summary["focus_minutes"],
        "office_cycles": curr_summary["office_cycles"] - prev_summary["office_cycles"],
        "pages_read": curr_summary["pages_read"] - prev_summary["pages_read"],
        "sprints_beaten": curr_summary["sprints_beaten"] - prev_summary["sprints_beaten"],
        "avg_score_pct": curr_summary["avg_score_pct"] - prev_summary["avg_score_pct"],
        "active_days": curr_summary["active_days"] - prev_summary["active_days"],
    }

    return {
        "range": "weekly",
        "date": target_date,
        "period": {
            "start_date": week_start_iso,
            "end_date": week_end_iso,
            "label": _format_week_label(week_start, week_end),
        },
        "prev_period": {
            "start_date": prev_start_iso,
            "end_date": prev_end_iso,
        },
        "days": days,
        "summary": curr_summary,
        "delta_vs_prev_week": delta_vs_prev_week,
    }


def get_monthly_analytics(
    conn: sqlite3.Connection, target_date: str
) -> dict[str, Any]:
    """Build Monthly analytics payload with daily trends, pillar balance, and mood correlation."""
    ref_date = date.fromisoformat(target_date)
    year = ref_date.year
    month = ref_date.month
    _, days_in_month = calendar.monthrange(year, month)

    month_start = f"{year:04d}-{month:02d}-01"
    month_end = f"{year:04d}-{month:02d}-{days_in_month:02d}"
    next_month_start = _next_day_iso(month_end)

    series = compute_daily_series(conn, month_start, month_end)
    daily_trend: list[dict[str, Any]] = []
    active_days = 0
    best_candidate: dict[str, Any] | None = None

    for idx, d in enumerate(series, start=1):
        point = {
            "date": d["date"],
            "day": idx,
            "label": str(idx),
            "score_pct": d["score_pct"],
            "focus_minutes": d["focus_minutes"],
            "tasks_completed": d["tasks_completed"],
            "habits_done": d["habits_done"],
            "office_cycles": d["office_cycles"],
            "pages_read": d["pages_read"],
            "sprints_beaten": d["sprints_beaten"],
            "mood_score": d["mood_score"],
            "energy_score": d["energy_score"],
        }
        daily_trend.append(point)

        has_activity = (
            d["tasks_completed"] > 0
            or d["habits_done"] > 0
            or d["focus_minutes"] > 0
            or d["pages_read"] > 0
            or d["mood_score"] is not None
        )
        if has_activity:
            active_days += 1
            rank = (
                d["score_pct"],
                d["focus_minutes"],
                d["tasks_completed"] + d["habits_done"],
                d["pages_read"],
            )
            if best_candidate is None or rank > best_candidate["_rank"]:
                best_candidate = {
                    "_rank": rank,
                    "date": d["date"],
                    "score_pct": d["score_pct"],
                    "focus_minutes": d["focus_minutes"],
                    "tasks_completed": d["tasks_completed"],
                    "habits_done": d["habits_done"],
                }

    best_day = (
        {k: v for k, v in best_candidate.items() if k != "_rank"}
        if best_candidate is not None
        else None
    )

    books_completed = int(
        conn.execute(
            """
            SELECT COUNT(*) FROM books
            WHERE status = 'completed'
              AND completed_date BETWEEN ? AND ?
            """,
            (month_start, month_end),
        ).fetchone()[0]
    )
    goals_completed = int(
        conn.execute(
            """
            SELECT COUNT(*) FROM goals
            WHERE status = 'completed'
              AND completed_at >= ?
              AND completed_at < ?
            """,
            (month_start, next_month_start),
        ).fetchone()[0]
    )

    total_tasks_completed = sum(d["tasks_completed"] for d in daily_trend)
    total_habits_done = sum(d["habits_done"] for d in daily_trend)
    total_focus_minutes = sum(d["focus_minutes"] for d in daily_trend)
    total_office_cycles = sum(d["office_cycles"] for d in daily_trend)
    total_sprints_beaten = sum(d["sprints_beaten"] for d in daily_trend)
    total_pages_read = sum(d["pages_read"] for d in daily_trend)
    avg_score_pct = (
        round(sum(d["score_pct"] for d in daily_trend) / days_in_month)
        if days_in_month > 0
        else 0
    )

    pillar_balance = compute_pillar_balance(conn, month_start, month_end)
    mood_focus_correlation = compute_mood_focus_correlation(daily_trend)

    return {
        "range": "monthly",
        "date": target_date,
        "period": {
            "start_date": month_start,
            "end_date": month_end,
            "label": date(year, month, 1).strftime("%B %Y"),
            "year": year,
            "month": month,
        },
        "daily_trend": daily_trend,
        "pillar_balance": pillar_balance,
        "mood_focus_correlation": mood_focus_correlation,
        "summary": {
            "days_in_month": days_in_month,
            "active_days": active_days,
            "avg_score_pct": avg_score_pct,
            "total_tasks_completed": total_tasks_completed,
            "total_habits_done": total_habits_done,
            "total_focus_minutes": total_focus_minutes,
            "total_focus_hours": round(total_focus_minutes / 60, 1),
            "total_office_cycles": total_office_cycles,
            "total_sprints_beaten": total_sprints_beaten,
            "total_pages_read": total_pages_read,
            "books_completed": books_completed,
            "goals_completed": goals_completed,
            "best_day": best_day,
        },
    }


def get_yearly_analytics(
    conn: sqlite3.Connection, target_date: str
) -> dict[str, Any]:
    """Build Yearly analytics payload with 365/366-day heatmap, 12-month rollup, and totals."""
    year = int(target_date[:4])
    year_start = f"{year:04d}-01-01"
    year_end = f"{year:04d}-12-31"
    next_year_start = f"{year + 1:04d}-01-01"

    today_iso = today_local_date()
    maps = _fetch_range_daily_maps(conn, year_start, year_end)
    series = _build_daily_series_from_maps(maps, year_start, year_end, today_iso)
    focus_by_day = maps["focus_by_day"]
    _, work_minutes = _fetch_office_config(conn)

    books_by_month = {
        str(r["month_key"]): int(r["cnt"])
        for r in conn.execute(
            """
            SELECT SUBSTR(completed_date, 1, 7) AS month_key, COUNT(*) AS cnt
            FROM books
            WHERE status = 'completed'
              AND completed_date BETWEEN ? AND ?
            GROUP BY SUBSTR(completed_date, 1, 7)
            """,
            (year_start, year_end),
        ).fetchall()
    }
    goals_by_month = {
        str(r["month_key"]): int(r["cnt"])
        for r in conn.execute(
            """
            SELECT SUBSTR(completed_at, 1, 7) AS month_key, COUNT(*) AS cnt
            FROM goals
            WHERE status = 'completed'
              AND completed_at >= ?
              AND completed_at < ?
            GROUP BY SUBSTR(completed_at, 1, 7)
            """,
            (year_start, next_year_start),
        ).fetchall()
    }

    jan1_monday, _ = week_bounds(date(year, 1, 1))
    month_buckets: list[dict[str, Any]] = [
        {
            "month": m,
            "month_key": f"{year:04d}-{m:02d}",
            "month_label": _MONTH_LABELS[m - 1],
            "tasks_completed": 0,
            "habits_done": 0,
            "focus_minutes": 0,
            "focus_hours": 0.0,
            "office_cycles": 0,
            "office_seconds": 0,
            "office_hours": 0.0,
            "sprints_beaten": 0,
            "pages_read": 0,
            "books_finished": books_by_month.get(f"{year:04d}-{m:02d}", 0),
            "goals_completed": goals_by_month.get(f"{year:04d}-{m:02d}", 0),
            "active_days": 0,
        }
        for m in range(1, 13)
    ]

    heatmap: list[dict[str, Any]] = []
    active_days = 0
    current_streak = 0
    longest_active_streak_days = 0
    total_office_seconds = 0
    moods: list[float] = []
    energies: list[float] = []

    for d in series:
        dt = date.fromisoformat(d["date"])
        month_idx = dt.month - 1
        weekday = dt.weekday()
        week_index = (dt - jan1_monday).days // 7
        has_checkin = d["mood_score"] is not None

        level, activity_score = _compute_heatmap_level(
            tasks_completed=d["tasks_completed"],
            habits_done=d["habits_done"],
            focus_minutes=d["focus_minutes"],
            pages_read=d["pages_read"],
            has_checkin=has_checkin,
        )

        if level > 0:
            active_days += 1
            current_streak += 1
            if current_streak > longest_active_streak_days:
                longest_active_streak_days = current_streak
        else:
            current_streak = 0

        f_info = focus_by_day.get(d["date"])
        day_office_seconds = f_info["office_seconds"] if f_info else 0
        total_office_seconds += day_office_seconds

        if d["mood_score"] is not None:
            moods.append(float(d["mood_score"]))
        if d["energy_score"] is not None:
            energies.append(float(d["energy_score"]))

        bucket = month_buckets[month_idx]
        bucket["tasks_completed"] += d["tasks_completed"]
        bucket["habits_done"] += d["habits_done"]
        bucket["focus_minutes"] += d["focus_minutes"]
        bucket["office_cycles"] += d["office_cycles"]
        bucket["office_seconds"] += day_office_seconds
        bucket["sprints_beaten"] += d["sprints_beaten"]
        bucket["pages_read"] += d["pages_read"]
        if level > 0:
            bucket["active_days"] += 1

        heatmap.append(
            {
                "date": d["date"],
                "month": dt.month,
                "weekday": weekday,
                "week_index": week_index,
                "tasks_completed": d["tasks_completed"],
                "habits_done": d["habits_done"],
                "focus_minutes": d["focus_minutes"],
                "office_cycles": d["office_cycles"],
                "pages_read": d["pages_read"],
                "score_pct": d["score_pct"],
                "mood_score": d["mood_score"],
                "activity_score": activity_score,
                "level": level,
            }
        )

    office_cycle_secs = max(work_minutes * 60, 1)
    months_out: list[dict[str, Any]] = []
    for bucket in month_buckets:
        office_secs = int(bucket.pop("office_seconds"))
        bucket["focus_hours"] = round(bucket["focus_minutes"] / 60, 1)
        bucket["office_hours"] = round(office_secs / office_cycle_secs, 1)
        months_out.append(bucket)

    total_focus_minutes = sum(m["focus_minutes"] for m in months_out)
    office_cycles = sum(m["office_cycles"] for m in months_out)
    office_work_minutes = round(total_office_seconds / 60)
    tasks_completed = sum(m["tasks_completed"] for m in months_out)
    habits_done = sum(m["habits_done"] for m in months_out)
    sprints_beaten = sum(m["sprints_beaten"] for m in months_out)
    books_finished = sum(m["books_finished"] for m in months_out)
    pages_read = sum(m["pages_read"] for m in months_out)
    goals_completed = sum(m["goals_completed"] for m in months_out)

    return {
        "range": "yearly",
        "date": target_date,
        "period": {
            "start_date": year_start,
            "end_date": year_end,
            "label": str(year),
            "year": year,
        },
        "heatmap": heatmap,
        "months": months_out,
        "summary": {
            "year": year,
            "total_days": len(series),
            "active_days": active_days,
            "longest_active_streak_days": longest_active_streak_days,
            "total_focus_minutes": total_focus_minutes,
            "total_focus_hours": round(total_focus_minutes / 60, 1),
            "office_cycles": office_cycles,
            "office_work_minutes": office_work_minutes,
            "office_hours": round(total_office_seconds / office_cycle_secs, 1),
            "tasks_completed": tasks_completed,
            "habits_done": habits_done,
            "sprints_beaten": sprints_beaten,
            "books_finished": books_finished,
            "pages_read": pages_read,
            "goals_completed": goals_completed,
            "avg_mood": round(sum(moods) / len(moods), 2) if moods else None,
            "avg_energy": round(sum(energies) / len(energies), 2) if energies else None,
        },
    }


def get_analytics(
    conn: sqlite3.Connection,
    range_name: str = "daily",
    target_date: str | None = None,
) -> dict[str, Any]:
    """Validate inputs and dispatch analytics computation for daily/weekly/monthly/yearly."""
    validated_range = validate_enum(range_name, "range", VALID_ANALYTICS_RANGES)
    resolved_date = (
        validate_iso_date(target_date, "date", allow_none=True)
        or today_local_date()
    )

    started = time.perf_counter()
    if validated_range == "daily":
        payload = get_daily_analytics(conn, resolved_date)
    elif validated_range == "weekly":
        payload = get_weekly_analytics(conn, resolved_date)
    elif validated_range == "monthly":
        payload = get_monthly_analytics(conn, resolved_date)
    else:
        payload = get_yearly_analytics(conn, resolved_date)

    payload["query_ms"] = round((time.perf_counter() - started) * 1000, 2)
    return payload
