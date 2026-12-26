"""Phase 5 Backup & Starter Templates REST API dispatcher."""

from __future__ import annotations

import sqlite3
from typing import Any

from backend.backup import BackupValidationError, export_backup, import_backup
from backend.templates import STARTER_PACK_IDS, apply_templates, list_templates
from backend.validation import (
    BadRequestError,
    parse_bool_query,
    today_local_date,
    validate_allowed_keys,
    validate_iso_date,
)

MAX_BACKUP_BODY_BYTES = 26_214_400  # 25 MB limit exclusively for backup imports

_APPLY_TEMPLATES_ALLOWED_KEYS = frozenset(
    {"pack_id", "pack_ids", "apply_all", "date"}
)


def _resolve_date_query(query: dict[str, list[str]]) -> str:
    """Parse optional ?date=YYYY-MM-DD query param, defaulting to today local date."""
    date_values = query.get("date")
    raw_date = date_values[0] if date_values else None
    if raw_date is not None and raw_date.strip() != "":
        target_date = validate_iso_date(raw_date, "date")
        assert target_date is not None
        return target_date
    return today_local_date()


def _handle_export_backup(handler: Any, conn: sqlite3.Connection) -> None:
    """Handle GET /api/backup/export returning a downloadable JSON snapshot."""
    snapshot = export_backup(conn)
    filename = f"sourai-backup-{today_local_date()}.json"
    handler._send_json(
        200,
        snapshot,
        content_disposition=f'attachment; filename="{filename}"',
    )


def _handle_import_backup(
    handler: Any, conn: sqlite3.Connection, query: dict[str, list[str]]
) -> None:
    """Handle POST /api/backup/import with optional ?dry_run=1 preview."""
    dry_run_values = query.get("dry_run")
    raw_dry_run = dry_run_values[0] if dry_run_values else None
    dry_run = parse_bool_query(raw_dry_run, "dry_run") or False

    payload = handler._read_json_body(max_bytes=MAX_BACKUP_BODY_BYTES)
    try:
        result = import_backup(conn, payload, dry_run=dry_run)
    except BackupValidationError as exc:
        handler._send_json(
            400,
            {
                "error": exc.error,
                "message": exc.message,
                "valid": False,
                "dry_run": dry_run,
                "errors": exc.errors,
            },
        )
        return

    handler._send_json(200, result)


def _handle_get_templates(
    handler: Any, conn: sqlite3.Connection, query: dict[str, list[str]]
) -> None:
    """Handle GET /api/templates returning available optional starter packs."""
    target_date = _resolve_date_query(query)
    handler._send_json(200, list_templates(conn, target_date))


def _handle_apply_templates(handler: Any, conn: sqlite3.Connection) -> None:
    """Handle POST /api/templates/apply to idempotently install starter packs."""
    payload = handler._read_json_body(allow_empty=False)
    validate_allowed_keys(
        payload, _APPLY_TEMPLATES_ALLOWED_KEYS, entity="template apply"
    )

    raw_apply_all = payload.get("apply_all")
    if raw_apply_all is not None and not isinstance(raw_apply_all, bool):
        raise BadRequestError(
            "validation_error", "Field 'apply_all' must be a boolean."
        )

    if raw_apply_all is True:
        selected_ids = list(STARTER_PACK_IDS)
    elif "pack_ids" in payload and payload["pack_ids"] is not None:
        raw_pack_ids = payload["pack_ids"]
        if not isinstance(raw_pack_ids, list) or not all(
            isinstance(item, str) for item in raw_pack_ids
        ):
            raise BadRequestError(
                "validation_error",
                "Field 'pack_ids' must be a list of starter pack ID strings.",
            )
        selected_ids = raw_pack_ids
    elif "pack_id" in payload and payload["pack_id"] is not None:
        raw_pack_id = payload["pack_id"]
        if not isinstance(raw_pack_id, str):
            raise BadRequestError(
                "validation_error", "Field 'pack_id' must be a string."
            )
        selected_ids = [raw_pack_id]
    else:
        raise BadRequestError(
            "validation_error",
            "Provide pack_id, pack_ids, or apply_all=true.",
        )

    if "date" in payload and payload["date"] is not None:
        target_date = validate_iso_date(payload["date"], "date")
        assert target_date is not None
    else:
        target_date = today_local_date()

    result = apply_templates(conn, selected_ids, target_date)
    handler._send_json(200, result)


def dispatch_backup_route(
    handler: Any,
    conn: sqlite3.Connection,
    method: str,
    path: str,
    query: dict[str, list[str]],
) -> bool:
    """Dispatch Phase 5 backup and starter template routes; return True if handled."""
    if path == "/api/backup/export" and method == "GET":
        _handle_export_backup(handler, conn)
        return True
    if path == "/api/backup/import" and method == "POST":
        _handle_import_backup(handler, conn, query)
        return True
    if path == "/api/templates" and method == "GET":
        _handle_get_templates(handler, conn, query)
        return True
    if path == "/api/templates/apply" and method == "POST":
        _handle_apply_templates(handler, conn)
        return True
    return False
