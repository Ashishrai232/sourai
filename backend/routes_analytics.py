"""Phase 4 Analytics REST API handler (GET /api/analytics)."""

from __future__ import annotations

import sqlite3
from typing import Any

from backend.analytics import VALID_ANALYTICS_RANGES, get_analytics
from backend.validation import today_local_date, validate_enum, validate_iso_date


def _handle_get_analytics(
    handler: Any, conn: sqlite3.Connection, query: dict[str, list[str]]
) -> None:
    """Handle GET /api/analytics?range=daily|weekly|monthly|yearly&date=YYYY-MM-DD."""
    range_values = query.get("range")
    if range_values:
        raw_range = (range_values[0] or "").strip().lower()
    else:
        raw_range = "daily"
    range_name = validate_enum(raw_range, "range", VALID_ANALYTICS_RANGES)

    date_values = query.get("date")
    raw_date = date_values[0] if date_values else None
    if raw_date is not None and raw_date.strip() != "":
        target_date = validate_iso_date(raw_date, "date")
        assert target_date is not None
    else:
        target_date = today_local_date()

    payload = get_analytics(conn, range_name, target_date)
    handler._send_json(200, payload)


def dispatch_analytics_route(
    handler: Any,
    conn: sqlite3.Connection,
    method: str,
    path: str,
    query: dict[str, list[str]],
) -> bool:
    """Dispatch Phase 4 analytics routes; return True if handled."""
    if path == "/api/analytics" and method == "GET":
        _handle_get_analytics(handler, conn, query)
        return True
    return False
