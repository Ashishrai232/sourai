"""Shared strict request, type, date, and foreign-key validators for SOURAI."""

from __future__ import annotations

import math
import re
import sqlite3
from datetime import date, datetime
from typing import Any

_HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_ALLOWED_FK_TABLES = frozenset(
    {"pillars", "goals", "tasks", "habits", "books", "wants", "milestones"}
)


class BadRequestError(Exception):
    """Raised when incoming JSON, query, or field validation fails."""

    def __init__(self, error: str, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.error = error
        self.message = message
        self.status = status


def today_local_date() -> str:
    """Return the local calendar date string in YYYY-MM-DD format."""
    return datetime.now().strftime("%Y-%m-%d")


def is_strict_int(value: Any) -> bool:
    """Return True if value is an integer and NOT a bool."""
    return isinstance(value, int) and not isinstance(value, bool)


def validate_hex_color(value: Any, field_name: str = "color") -> str:
    """Validate #RRGGBB string and return normalized lowercase hex."""
    if not isinstance(value, str):
        raise BadRequestError(
            "validation_error", f"Field '{field_name}' must be a #RRGGBB hex string."
        )
    cleaned = value.strip()
    if not _HEX_COLOR_RE.match(cleaned):
        raise BadRequestError(
            "validation_error",
            f"Field '{field_name}' must match #RRGGBB (e.g. #6366f1).",
        )
    return cleaned.lower()


def validate_iso_date(
    value: Any, field_name: str = "date", allow_none: bool = False
) -> str | None:
    """Validate an exact YYYY-MM-DD calendar date string."""
    if value is None:
        if allow_none:
            return None
        raise BadRequestError(
            "validation_error",
            f"Field '{field_name}' is required and must be a YYYY-MM-DD string.",
        )
    if not isinstance(value, str):
        raise BadRequestError(
            "validation_error",
            f"Field '{field_name}' must be a YYYY-MM-DD date string.",
        )
    cleaned = value.strip()
    if not _ISO_DATE_RE.match(cleaned):
        raise BadRequestError(
            "validation_error",
            f"Field '{field_name}' must match YYYY-MM-DD format.",
        )
    try:
        date.fromisoformat(cleaned)
    except ValueError as exc:
        raise BadRequestError(
            "validation_error",
            f"Field '{field_name}' is not a valid calendar date ({cleaned}).",
        ) from exc
    return cleaned


def validate_str(
    value: Any,
    field_name: str,
    min_len: int = 0,
    max_len: int = 200,
    allow_none: bool = False,
    strip: bool = True,
) -> str | None:
    """Validate a string field length with optional stripping and nullability."""
    if value is None:
        if allow_none:
            return None
        raise BadRequestError(
            "validation_error", f"Field '{field_name}' must be a string."
        )
    if not isinstance(value, str):
        raise BadRequestError(
            "validation_error", f"Field '{field_name}' must be a string."
        )
    cleaned = value.strip() if strip else value
    if not (min_len <= len(cleaned) <= max_len):
        if min_len == 0:
            raise BadRequestError(
                "validation_error",
                f"Field '{field_name}' must be at most {max_len} characters.",
            )
        raise BadRequestError(
            "validation_error",
            f"Field '{field_name}' must be between {min_len} and {max_len} characters.",
        )
    return cleaned


def validate_int_range(
    value: Any,
    field_name: str,
    min_val: int,
    max_val: int,
    allow_none: bool = False,
) -> int | None:
    """Validate a strict integer (rejecting bool) within [min_val, max_val]."""
    if value is None:
        if allow_none:
            return None
        raise BadRequestError(
            "validation_error",
            f"Field '{field_name}' must be an integer between {min_val} and {max_val}.",
        )
    if not is_strict_int(value) or not (min_val <= value <= max_val):
        raise BadRequestError(
            "validation_error",
            f"Field '{field_name}' must be an integer between {min_val} and {max_val}.",
        )
    return value


def validate_float_range(
    value: Any,
    field_name: str,
    min_val: float,
    max_val: float,
    allow_none: bool = False,
) -> float | None:
    """Validate a finite number (int/float, rejecting bool/NaN/Inf) within [min_val, max_val]."""
    if value is None:
        if allow_none:
            return None
        raise BadRequestError(
            "validation_error",
            f"Field '{field_name}' must be a finite number between {min_val} and {max_val}.",
        )
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise BadRequestError(
            "validation_error",
            f"Field '{field_name}' must be a finite number between {min_val} and {max_val}.",
        )
    num = float(value)
    if not math.isfinite(num) or not (min_val <= num <= max_val):
        raise BadRequestError(
            "validation_error",
            f"Field '{field_name}' must be a finite number between {min_val} and {max_val}.",
        )
    return num


def validate_bool(value: Any, field_name: str) -> bool:
    """Validate a strict boolean field."""
    if not isinstance(value, bool):
        raise BadRequestError(
            "validation_error", f"Field '{field_name}' must be a boolean."
        )
    return value


def validate_enum(value: Any, field_name: str, allowed: tuple[str, ...]) -> str:
    """Validate a string field against an allowlist of values."""
    if not isinstance(value, str):
        raise BadRequestError(
            "validation_error",
            f"Field '{field_name}' must be one of: {', '.join(allowed)}.",
        )
    cleaned = value.strip()
    if cleaned not in allowed:
        raise BadRequestError(
            "validation_error",
            f"Field '{field_name}' must be one of: {', '.join(allowed)}.",
        )
    return cleaned


def validate_optional_fk(
    conn: sqlite3.Connection, table: str, row_id: Any, field_name: str
) -> int | None:
    """Validate an optional positive integer FK and confirm the referenced row exists."""
    if table not in _ALLOWED_FK_TABLES:
        raise ValueError(f"Unsupported FK table: {table}")
    if row_id is None:
        return None
    if not is_strict_int(row_id) or row_id < 1:
        raise BadRequestError(
            "validation_error",
            f"Field '{field_name}' must be a positive integer or null.",
        )
    exists = conn.execute(
        f"SELECT 1 FROM {table} WHERE id = ?", (row_id,)
    ).fetchone()
    if exists is None:
        raise BadRequestError(
            "validation_error",
            f"Referenced {field_name} ({row_id}) does not exist.",
        )
    return row_id


def validate_allowed_keys(
    payload: dict[str, Any],
    allowed: frozenset[str],
    readonly: frozenset[str] = frozenset(),
    entity: str = "request",
) -> None:
    """Reject unknown keys in JSON request payloads."""
    unknown = set(payload.keys()) - allowed - readonly
    if unknown:
        raise BadRequestError(
            "validation_error",
            f"Unknown {entity} field(s): {', '.join(sorted(unknown))}.",
        )


def parse_bool_query(raw: str | None, field_name: str) -> bool | None:
    """Parse an optional boolean query parameter (1/true/yes vs 0/false/no)."""
    if raw is None or raw.strip() == "":
        return None
    normalized = raw.strip().lower()
    if normalized in ("1", "true", "yes"):
        return True
    if normalized in ("0", "false", "no"):
        return False
    raise BadRequestError(
        "validation_error",
        f"Query parameter '{field_name}' must be a boolean (true/false/1/0).",
    )
