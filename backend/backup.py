"""Pure-stdlib SQLite backup export, schema validator, and atomic restore engine."""

from __future__ import annotations

import math
import sqlite3
from dataclasses import dataclass
from typing import Any

from backend.config import APP_NAME
from backend.db import utc_now_iso
from backend.validation import (
    BadRequestError,
    is_strict_int,
    validate_hex_color,
    validate_iso_date,
)

MAX_REPORTED_ERRORS = 25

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


class BackupValidationError(BadRequestError):
    """Raised when a backup payload fails schema, type, constraint, or FK validation."""

    def __init__(
        self,
        errors: list[str],
        message: str | None = None,
        status: int = 400,
    ) -> None:
        cleaned = [str(err) for err in errors] if errors else ["Backup validation failed."]
        self.total_errors = len(cleaned)
        self.errors = cleaned[:MAX_REPORTED_ERRORS]
        if message is not None:
            summary = message
        elif self.total_errors == 1:
            summary = self.errors[0]
        else:
            summary = (
                f"Backup validation failed with {self.total_errors} error(s): "
                f"{self.errors[0]}"
            )
        super().__init__("validation_error", summary, status=status)


@dataclass(frozen=True)
class _ColSpec:
    kind: str  # id, flag, int, float, str, nonempty, hex, date, enum
    nullable: bool = False
    min_val: int | float | None = None
    max_val: int | float | None = None
    allowed: tuple[str, ...] = ()


_TABLE_SPECS: dict[str, dict[str, _ColSpec]] = {
    "settings": {
        "id": _ColSpec("id", min_val=1, max_val=1),
        "app_name": _ColSpec("nonempty"),
        "theme": _ColSpec("enum", allowed=("dark", "light")),
        "accent_color": _ColSpec("hex"),
        "sidebar_collapsed": _ColSpec("flag"),
        "office_target_hours": _ColSpec("int", min_val=1, max_val=16),
        "office_work_minutes": _ColSpec("int", min_val=5, max_val=120),
        "office_break_minutes": _ColSpec("int", min_val=1, max_val=60),
        "office_notifications_enabled": _ColSpec("flag"),
        "created_at": _ColSpec("nonempty"),
        "updated_at": _ColSpec("nonempty"),
    },
    "pillars": {
        "id": _ColSpec("id", min_val=1),
        "name": _ColSpec("nonempty"),
        "slug": _ColSpec("nonempty"),
        "color": _ColSpec("hex"),
        "icon": _ColSpec("str"),
        "sort_order": _ColSpec("int"),
        "is_active": _ColSpec("flag"),
        "created_at": _ColSpec("nonempty"),
        "updated_at": _ColSpec("nonempty"),
    },
    "goals": {
        "id": _ColSpec("id", min_val=1),
        "title": _ColSpec("nonempty"),
        "description": _ColSpec("str"),
        "pillar_id": _ColSpec("id", nullable=True, min_val=1),
        "status": _ColSpec("enum", allowed=("active", "completed", "paused", "archived")),
        "target_date": _ColSpec("date", nullable=True),
        "estimated_minutes": _ColSpec("int", nullable=True, min_val=1),
        "timebox_minutes": _ColSpec("int", nullable=True, min_val=1),
        "beat_timebox": _ColSpec("flag"),
        "progress_override": _ColSpec("int", nullable=True, min_val=0, max_val=100),
        "metric_current": _ColSpec("float", nullable=True, min_val=0.0),
        "metric_target": _ColSpec("float", nullable=True, min_val=0.0),
        "metric_unit": _ColSpec("str"),
        "completed_at": _ColSpec("nonempty", nullable=True),
        "created_at": _ColSpec("nonempty"),
        "updated_at": _ColSpec("nonempty"),
    },
    "milestones": {
        "id": _ColSpec("id", min_val=1),
        "goal_id": _ColSpec("id", min_val=1),
        "title": _ColSpec("nonempty"),
        "is_completed": _ColSpec("flag"),
        "sort_order": _ColSpec("int"),
        "completed_at": _ColSpec("nonempty", nullable=True),
        "created_at": _ColSpec("nonempty"),
        "updated_at": _ColSpec("nonempty"),
    },
    "tasks": {
        "id": _ColSpec("id", min_val=1),
        "title": _ColSpec("nonempty"),
        "notes": _ColSpec("str"),
        "pillar_id": _ColSpec("id", nullable=True, min_val=1),
        "goal_id": _ColSpec("id", nullable=True, min_val=1),
        "priority": _ColSpec("enum", allowed=("low", "medium", "high", "urgent")),
        "due_date": _ColSpec("date", nullable=True),
        "scheduled_date": _ColSpec("date", nullable=True),
        "estimated_minutes": _ColSpec("int", nullable=True, min_val=1),
        "timebox_minutes": _ColSpec("int", nullable=True, min_val=1),
        "beat_timebox": _ColSpec("flag"),
        "is_completed": _ColSpec("flag"),
        "completed_date": _ColSpec("date", nullable=True),
        "completed_at": _ColSpec("nonempty", nullable=True),
        "created_at": _ColSpec("nonempty"),
        "updated_at": _ColSpec("nonempty"),
    },
    "habits": {
        "id": _ColSpec("id", min_val=1),
        "title": _ColSpec("nonempty"),
        "description": _ColSpec("str"),
        "pillar_id": _ColSpec("id", nullable=True, min_val=1),
        "time_of_day": _ColSpec("enum", allowed=("morning", "afternoon", "evening", "anytime")),
        "weekly_target": _ColSpec("int", min_val=1, max_val=7),
        "streak_freezes": _ColSpec("int", min_val=0),
        "is_grooming": _ColSpec("flag"),
        "is_active": _ColSpec("flag"),
        "sort_order": _ColSpec("int"),
        "created_at": _ColSpec("nonempty"),
        "updated_at": _ColSpec("nonempty"),
    },
    "habit_logs": {
        "id": _ColSpec("id", min_val=1),
        "habit_id": _ColSpec("id", min_val=1),
        "log_date": _ColSpec("date"),
        "status": _ColSpec("enum", allowed=("completed", "freeze", "skipped")),
        "note": _ColSpec("str"),
        "created_at": _ColSpec("nonempty"),
    },
    "focus_sessions": {
        "id": _ColSpec("id", min_val=1),
        "mode": _ColSpec(
            "enum", allowed=("pomodoro", "office_50_10", "sprint_50", "custom", "stopwatch")
        ),
        "label": _ColSpec("str"),
        "task_id": _ColSpec("id", nullable=True, min_val=1),
        "goal_id": _ColSpec("id", nullable=True, min_val=1),
        "planned_minutes": _ColSpec("int", min_val=0),
        "actual_minutes": _ColSpec("int", min_val=0),
        "actual_seconds": _ColSpec("int", min_val=0),
        "is_office_cycle": _ColSpec("flag"),
        "office_cycle_number": _ColSpec("int", nullable=True, min_val=1),
        "beat_timebox": _ColSpec("flag"),
        "status": _ColSpec("enum", allowed=("completed", "interrupted", "active")),
        "session_date": _ColSpec("date"),
        "started_at": _ColSpec("nonempty"),
        "ended_at": _ColSpec("nonempty", nullable=True),
        "notes": _ColSpec("str"),
        "break_minutes": _ColSpec("int", min_val=0),
    },
    "books": {
        "id": _ColSpec("id", min_val=1),
        "title": _ColSpec("nonempty"),
        "author": _ColSpec("str"),
        "status": _ColSpec("enum", allowed=("to_read", "reading", "completed", "paused")),
        "total_pages": _ColSpec("int", min_val=0),
        "current_page": _ColSpec("int", min_val=0),
        "pillar_id": _ColSpec("id", nullable=True, min_val=1),
        "cover_color": _ColSpec("hex"),
        "rating": _ColSpec("int", nullable=True, min_val=1, max_val=5),
        "takeaways": _ColSpec("str"),
        "started_date": _ColSpec("date", nullable=True),
        "completed_date": _ColSpec("date", nullable=True),
        "created_at": _ColSpec("nonempty"),
        "updated_at": _ColSpec("nonempty"),
    },
    "book_logs": {
        "id": _ColSpec("id", min_val=1),
        "book_id": _ColSpec("id", min_val=1),
        "log_date": _ColSpec("date"),
        "pages_read": _ColSpec("int", min_val=1),
        "page_after": _ColSpec("int", min_val=0),
        "note": _ColSpec("str"),
        "created_at": _ColSpec("nonempty"),
    },
    "wants": {
        "id": _ColSpec("id", min_val=1),
        "title": _ColSpec("nonempty"),
        "category": _ColSpec("str"),
        "pillar_id": _ColSpec("id", nullable=True, min_val=1),
        "estimated_cost": _ColSpec("float", nullable=True, min_val=0.0),
        "currency": _ColSpec("str"),
        "priority": _ColSpec("enum", allowed=("low", "medium", "high")),
        "why_note": _ColSpec("str"),
        "cooling_off_date": _ColSpec("date", nullable=True),
        "status": _ColSpec("enum", allowed=("waiting", "approved", "purchased", "archived")),
        "reward_goal_id": _ColSpec("id", nullable=True, min_val=1),
        "purchased_date": _ColSpec("date", nullable=True),
        "created_at": _ColSpec("nonempty"),
        "updated_at": _ColSpec("nonempty"),
    },
    "daily_checkins": {
        "id": _ColSpec("id", min_val=1),
        "checkin_date": _ColSpec("date"),
        "mood_score": _ColSpec("int", min_val=1, max_val=5),
        "energy_score": _ColSpec("int", min_val=1, max_val=5),
        "reflection": _ColSpec("str"),
        "created_at": _ColSpec("nonempty"),
        "updated_at": _ColSpec("nonempty"),
    },
}

# Strictly positive (> 0) float columns (SQLite CHECK col > 0)
_STRICTLY_POSITIVE_FLOATS: frozenset[tuple[str, str]] = frozenset(
    {("goals", "metric_target")}
)

# Additive column defaults introduced in v2 and v3 migrations.
_V1_DEFAULTS: dict[str, dict[str, Any]] = {
    "settings": {"office_notifications_enabled": 0},
    "focus_sessions": {"notes": "", "break_minutes": 0},
}

_V2_DEFAULTS: dict[str, dict[str, Any]] = {
    "goals": {
        "progress_override": None,
        "metric_current": None,
        "metric_target": None,
        "metric_unit": "",
    },
    "books": {"cover_color": "#6366f1"},
}

# (child_table, child_col, parent_table)
_FOREIGN_KEYS: tuple[tuple[str, str, str], ...] = (
    ("goals", "pillar_id", "pillars"),
    ("milestones", "goal_id", "goals"),
    ("tasks", "pillar_id", "pillars"),
    ("tasks", "goal_id", "goals"),
    ("habits", "pillar_id", "pillars"),
    ("habit_logs", "habit_id", "habits"),
    ("focus_sessions", "task_id", "tasks"),
    ("focus_sessions", "goal_id", "goals"),
    ("books", "pillar_id", "pillars"),
    ("book_logs", "book_id", "books"),
    ("wants", "pillar_id", "pillars"),
    ("wants", "reward_goal_id", "goals"),
)


def _validate_cell(
    table: str,
    row_idx: int,
    col: str,
    value: Any,
    spec: _ColSpec,
    errors: list[str],
) -> tuple[bool, Any]:
    """Validate and normalize a single cell value; returns (ok, normalized_value)."""
    field = f"{table}[{row_idx}].{col}"
    if value is None:
        if spec.nullable:
            return True, None
        errors.append(f"'{field}' must not be null.")
        return False, None

    kind = spec.kind
    if kind == "flag":
        if isinstance(value, bool):
            return True, 1 if value else 0
        if is_strict_int(value) and value in (0, 1):
            return True, value
        errors.append(f"'{field}' must be 0, 1, or a boolean.")
        return False, None

    if kind in ("id", "int"):
        if not is_strict_int(value):
            errors.append(f"'{field}' must be an integer.")
            return False, None
        if spec.min_val is not None and value < spec.min_val:
            errors.append(f"'{field}' must be >= {spec.min_val}.")
            return False, None
        if spec.max_val is not None and value > spec.max_val:
            errors.append(f"'{field}' must be <= {spec.max_val}.")
            return False, None
        return True, value

    if kind == "float":
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            errors.append(f"'{field}' must be a finite number.")
            return False, None
        num = float(value)
        if not math.isfinite(num):
            errors.append(f"'{field}' must be a finite number.")
            return False, None
        if (table, col) in _STRICTLY_POSITIVE_FLOATS:
            if num <= 0.0:
                errors.append(f"'{field}' must be > 0.")
                return False, None
        elif spec.min_val is not None and num < spec.min_val:
            errors.append(f"'{field}' must be >= {spec.min_val}.")
            return False, None
        if spec.max_val is not None and num > spec.max_val:
            errors.append(f"'{field}' must be <= {spec.max_val}.")
            return False, None
        return True, num

    if kind == "str":
        if not isinstance(value, str):
            errors.append(f"'{field}' must be a string.")
            return False, None
        return True, value

    if kind == "nonempty":
        if not isinstance(value, str) or value.strip() == "":
            errors.append(f"'{field}' must be a non-empty string.")
            return False, None
        return True, value

    if kind == "enum":
        if not isinstance(value, str) or value not in spec.allowed:
            allowed_str = ", ".join(spec.allowed)
            errors.append(f"'{field}' must be one of: {allowed_str}.")
            return False, None
        return True, value

    if kind == "hex":
        try:
            normalized = validate_hex_color(value, field_name=field)
            return True, normalized
        except BadRequestError as exc:
            errors.append(exc.message)
            return False, None

    if kind == "date":
        try:
            normalized = validate_iso_date(value, field_name=field, allow_none=False)
            return True, normalized
        except BadRequestError as exc:
            errors.append(exc.message)
            return False, None

    raise ValueError(f"Unsupported column spec kind: {kind}")


def validate_backup_payload(
    payload: Any, current_schema_version: int = 4
) -> dict[str, Any]:
    """Strictly validate a backup payload and normalize v1-v4 rows before touching SQLite."""
    errors: list[str] = []
    warnings: list[str] = []

    if not isinstance(payload, dict):
        raise BackupValidationError(["Backup payload must be a JSON object."])

    if payload.get("app") != APP_NAME:
        errors.append(f"Backup 'app' must equal '{APP_NAME}'.")

    schema_version = payload.get("schema_version")
    if not is_strict_int(schema_version):
        errors.append("Backup 'schema_version' must be a strict integer.")
        raise BackupValidationError(errors)

    if schema_version < 1 or schema_version > current_schema_version:
        errors.append(
            f"Backup 'schema_version' ({schema_version}) must be between 1 and {current_schema_version}."
        )
        raise BackupValidationError(errors)

    exported_at = payload.get("exported_at")
    if exported_at is not None and (
        not isinstance(exported_at, str) or exported_at.strip() == ""
    ):
        errors.append("Backup 'exported_at' must be a non-empty string or null.")

    raw_data = payload.get("data")
    if not isinstance(raw_data, dict):
        errors.append("Backup 'data' must be a JSON object mapping table names to row lists.")
        raise BackupValidationError(errors)

    if schema_version < current_schema_version:
        warnings.append(
            f"Backup schema version v{schema_version} is older than current v{current_schema_version}; "
            "missing additive fields will use schema defaults."
        )

    expected_tables = set(CORE_TABLES)
    unknown_tables = sorted(set(raw_data.keys()) - expected_tables)
    if unknown_tables:
        errors.append(f"Unknown table(s) in backup data: {', '.join(unknown_tables)}.")

    required_tables = (
        expected_tables if schema_version >= 3 else expected_tables - {"book_logs"}
    )
    missing_tables = sorted(required_tables - set(raw_data.keys()))
    if missing_tables:
        errors.append(f"Missing required table(s) in backup data: {', '.join(missing_tables)}.")

    normalized_data: dict[str, list[dict[str, Any]]] = {}
    id_sets: dict[str, set[int]] = {table: set() for table in CORE_TABLES}
    defaulted_fields: set[str] = set()

    for table in INSERT_ORDER:
        if table not in raw_data:
            if table == "book_logs" and schema_version < 3:
                normalized_data[table] = []
                warnings.append(
                    f"Table 'book_logs' omitted in v{schema_version} backup; defaulted to empty list."
                )
            else:
                normalized_data[table] = []
            continue

        raw_rows = raw_data[table]
        if not isinstance(raw_rows, list):
            errors.append(f"Table '{table}' must be a list of row objects.")
            normalized_data[table] = []
            continue

        columns = _TABLE_COLUMNS[table]
        allowed_cols = set(columns)
        specs = _TABLE_SPECS[table]
        defaults: dict[str, Any] = {}
        if schema_version < 2:
            defaults.update(_V1_DEFAULTS.get(table, {}))
        if schema_version < 3:
            defaults.update(_V2_DEFAULTS.get(table, {}))

        parsed_rows: list[dict[str, Any]] = []
        seen_ids: set[int] = id_sets[table]
        seen_pillar_names: set[str] = set()
        seen_pillar_slugs: set[str] = set()
        seen_pillar_names_lower: set[str] = set()
        seen_pillar_slugs_lower: set[str] = set()
        seen_habit_dates: set[tuple[int, str]] = set()
        seen_checkin_dates: set[str] = set()

        for row_idx, raw_row in enumerate(raw_rows):
            if not isinstance(raw_row, dict):
                errors.append(f"'{table}[{row_idx}]' must be a JSON object.")
                continue

            unknown_cols = sorted(set(raw_row.keys()) - allowed_cols)
            if unknown_cols:
                errors.append(
                    f"'{table}[{row_idx}]' has unknown column(s): {', '.join(unknown_cols)}."
                )

            candidate = dict(raw_row)
            for def_col, def_val in defaults.items():
                if def_col not in candidate:
                    candidate[def_col] = def_val
                    defaulted_fields.add(f"{table}.{def_col}")

            missing_cols = [col for col in columns if col not in candidate]
            if missing_cols:
                errors.append(
                    f"'{table}[{row_idx}]' is missing required column(s): {', '.join(missing_cols)}."
                )

            normalized_row: dict[str, Any] = {}
            for col in columns:
                if col not in candidate:
                    continue
                ok, norm_val = _validate_cell(
                    table, row_idx, col, candidate[col], specs[col], errors
                )
                if ok:
                    normalized_row[col] = norm_val

            row_id = normalized_row.get("id")
            if isinstance(row_id, int):
                if row_id in seen_ids:
                    errors.append(f"Duplicate id {row_id} in table '{table}'.")
                else:
                    seen_ids.add(row_id)

            if table == "pillars":
                name = normalized_row.get("name")
                slug = normalized_row.get("slug")
                if isinstance(name, str):
                    if name in seen_pillar_names:
                        errors.append(f"Duplicate pillar name '{name}'.")
                    else:
                        seen_pillar_names.add(name)
                        name_lower = name.lower()
                        if name_lower in seen_pillar_names_lower:
                            warnings.append(
                                f"Case-insensitive duplicate pillar name detected: '{name}'."
                            )
                        seen_pillar_names_lower.add(name_lower)
                if isinstance(slug, str):
                    if slug in seen_pillar_slugs:
                        errors.append(f"Duplicate pillar slug '{slug}'.")
                    else:
                        seen_pillar_slugs.add(slug)
                        slug_lower = slug.lower()
                        if slug_lower in seen_pillar_slugs_lower:
                            warnings.append(
                                f"Case-insensitive duplicate pillar slug detected: '{slug}'."
                            )
                        seen_pillar_slugs_lower.add(slug_lower)

            elif table == "habit_logs":
                habit_id = normalized_row.get("habit_id")
                log_date = normalized_row.get("log_date")
                if isinstance(habit_id, int) and isinstance(log_date, str):
                    key = (habit_id, log_date)
                    if key in seen_habit_dates:
                        errors.append(
                            f"Duplicate habit_logs entry for habit_id={habit_id}, log_date='{log_date}'."
                        )
                    else:
                        seen_habit_dates.add(key)

            elif table == "daily_checkins":
                checkin_date = normalized_row.get("checkin_date")
                if isinstance(checkin_date, str):
                    if checkin_date in seen_checkin_dates:
                        errors.append(
                            f"Duplicate daily_checkins entry for checkin_date='{checkin_date}'."
                        )
                    else:
                        seen_checkin_dates.add(checkin_date)

            parsed_rows.append(normalized_row)

        normalized_data[table] = parsed_rows

    if defaulted_fields:
        warnings.append(
            f"Applied schema defaults for missing column(s): {', '.join(sorted(defaulted_fields))}."
        )

    # Table-level invariants.
    if "settings" in raw_data and isinstance(raw_data["settings"], list):
        settings_rows = normalized_data["settings"]
        if len(raw_data["settings"]) != 1:
            errors.append(
                f"Table 'settings' must contain exactly 1 row (found {len(raw_data['settings'])})."
            )
        elif settings_rows and settings_rows[0].get("id") not in (None, 1):
            errors.append("'settings[0].id' must equal 1.")

    if "pillars" in raw_data and isinstance(raw_data["pillars"], list):
        pillar_rows = normalized_data["pillars"]
        if len(raw_data["pillars"]) < 1:
            errors.append("Table 'pillars' must contain at least 1 row.")
        elif pillar_rows and not any(row.get("is_active") == 1 for row in pillar_rows):
            errors.append("Table 'pillars' must contain at least 1 active pillar (is_active = 1).")

    # In-memory foreign key integrity check.
    for child_table, child_col, parent_table in _FOREIGN_KEYS:
        parent_ids = id_sets[parent_table]
        for row_idx, row in enumerate(normalized_data.get(child_table, [])):
            fk_val = row.get(child_col)
            if fk_val is not None and fk_val not in parent_ids:
                errors.append(
                    f"'{child_table}[{row_idx}].{child_col}' references missing {parent_table}.id={fk_val}."
                )

    if errors:
        raise BackupValidationError(errors)

    counts = {table: len(normalized_data[table]) for table in INSERT_ORDER}
    return {
        "schema_version": schema_version,
        "exported_at": exported_at,
        "counts": counts,
        "warnings": warnings,
        "normalized_data": normalized_data,
    }


def import_backup(
    conn: sqlite3.Connection, payload: Any, dry_run: bool = False
) -> dict[str, Any]:
    """Validate and atomically replace all 12 core tables inside a single transaction."""
    current_version = get_current_schema_version(conn)
    validated = validate_backup_payload(payload, current_schema_version=current_version)

    if dry_run:
        return {
            "valid": True,
            "dry_run": True,
            "mode": "replace",
            "schema_version": validated["schema_version"],
            "exported_at": validated["exported_at"],
            "counts": validated["counts"],
            "warnings": validated["warnings"],
            "errors": [],
        }

    if conn.in_transaction:
        raise RuntimeError(
            "Cannot import backup while another transaction is active on this connection."
        )

    conn.execute("PRAGMA foreign_keys = ON;")
    started_tx = False
    try:
        conn.execute("BEGIN IMMEDIATE")
        started_tx = True

        for table in DELETE_ORDER:
            conn.execute(f"DELETE FROM {table}")

        normalized_data = validated["normalized_data"]
        for table in INSERT_ORDER:
            rows = normalized_data[table]
            if not rows:
                continue
            columns = _TABLE_COLUMNS[table]
            col_sql = ", ".join(columns)
            placeholders = ", ".join("?" for _ in columns)
            sql = f"INSERT INTO {table} ({col_sql}) VALUES ({placeholders})"
            values = [tuple(row[col] for col in columns) for row in rows]
            conn.executemany(sql, values)

        fk_issues = conn.execute("PRAGMA foreign_key_check").fetchall()
        if fk_issues:
            raise BackupValidationError(
                ["Foreign key integrity check failed after restore."]
            )

        conn.execute("COMMIT")
        started_tx = False
    except sqlite3.IntegrityError as exc:
        if started_tx and conn.in_transaction:
            conn.execute("ROLLBACK")
        raise BackupValidationError(
            [f"Database integrity error during restore: {exc}"]
        ) from exc
    except Exception:
        if started_tx and conn.in_transaction:
            conn.execute("ROLLBACK")
        raise

    return {
        "valid": True,
        "dry_run": False,
        "restored": True,
        "mode": "replace",
        "schema_version": validated["schema_version"],
        "current_schema_version": current_version,
        "exported_at": validated["exported_at"],
        "counts": validated["counts"],
        "total_rows": sum(validated["counts"].values()),
        "warnings": validated["warnings"],
        "restored_at": utc_now_iso(),
    }
