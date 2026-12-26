"""Local Python 3.12 stdlib ThreadingHTTPServer REST API for SOURAI."""

from __future__ import annotations

import json
import mimetypes
import os
import re
import sqlite3
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

from backend.config import (
    APP_NAME,
    FRONTEND_DIST_DIR,
    get_host,
    get_port,
)
from backend.db import (
    get_connection,
    init_db,
    resolve_db_path,
    utc_now_iso,
)
from backend.routes_analytics import dispatch_analytics_route
from backend.routes_backup import dispatch_backup_route
from backend.routes_cockpit import dispatch_cockpit_route
from backend.routes_growth import dispatch_growth_route
from backend.suggestions import VALID_SECTIONS, get_suggestions
from backend.validation import (
    BadRequestError as _BadRequestError,
    is_strict_int as _is_strict_int,
    today_local_date,
    validate_hex_color as _validate_hex_color,
    validate_iso_date,
)

_PILLAR_ID_RE = re.compile(r"^/api/pillars/(\d+)$")
_SLUG_CLEAN_RE = re.compile(r"[^a-z0-9]+")

_SETTINGS_EDITABLE_FIELDS = frozenset(
    {
        "theme",
        "accent_color",
        "sidebar_collapsed",
        "office_target_hours",
        "office_work_minutes",
        "office_break_minutes",
        "office_notifications_enabled",
    }
)
_SETTINGS_READONLY_FIELDS = frozenset({"id", "app_name", "created_at", "updated_at"})
_MAX_BODY_BYTES = 1_048_576


def _serialize_settings(row: sqlite3.Row) -> dict[str, Any]:
    """Serialize a SQLite settings row into an API JSON dictionary."""
    return {
        "id": int(row["id"]),
        "app_name": row["app_name"],
        "theme": row["theme"],
        "accent_color": row["accent_color"],
        "sidebar_collapsed": bool(row["sidebar_collapsed"]),
        "office_target_hours": int(row["office_target_hours"]),
        "office_work_minutes": int(row["office_work_minutes"]),
        "office_break_minutes": int(row["office_break_minutes"]),
        "office_notifications_enabled": bool(row["office_notifications_enabled"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _serialize_pillar(row: sqlite3.Row) -> dict[str, Any]:
    """Serialize a SQLite pillars row into an API JSON dictionary."""
    return {
        "id": int(row["id"]),
        "name": row["name"],
        "slug": row["slug"],
        "color": row["color"],
        "icon": row["icon"],
        "sort_order": int(row["sort_order"]),
        "is_active": bool(row["is_active"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _make_unique_slug(conn: sqlite3.Connection, name: str) -> str:
    """Generate a unique URL-safe lowercase slug from a pillar name."""
    base = _SLUG_CLEAN_RE.sub("-", name.lower()).strip("-") or "pillar"
    candidate = base
    suffix = 2
    while (
        conn.execute(
            "SELECT 1 FROM pillars WHERE slug = ?", (candidate,)
        ).fetchone()
        is not None
    ):
        candidate = f"{base}-{suffix}"
        suffix += 1
    return candidate


def _validate_settings_patch(payload: dict[str, Any]) -> dict[str, Any]:
    """Validate and normalize a settings PATCH/PUT body."""
    unknown_keys = (
        set(payload.keys()) - _SETTINGS_EDITABLE_FIELDS - _SETTINGS_READONLY_FIELDS
    )
    if unknown_keys:
        raise _BadRequestError(
            "validation_error",
            f"Unknown settings field(s): {', '.join(sorted(unknown_keys))}.",
        )

    updates: dict[str, Any] = {}
    if "theme" in payload:
        theme = payload["theme"]
        if not isinstance(theme, str) or theme not in ("dark", "light"):
            raise _BadRequestError(
                "validation_error", "Field 'theme' must be 'dark' or 'light'."
            )
        updates["theme"] = theme

    if "accent_color" in payload:
        updates["accent_color"] = _validate_hex_color(
            payload["accent_color"], "accent_color"
        )

    if "sidebar_collapsed" in payload:
        val = payload["sidebar_collapsed"]
        if not isinstance(val, bool):
            raise _BadRequestError(
                "validation_error", "Field 'sidebar_collapsed' must be a boolean."
            )
        updates["sidebar_collapsed"] = 1 if val else 0

    if "office_notifications_enabled" in payload:
        val = payload["office_notifications_enabled"]
        if not isinstance(val, bool):
            raise _BadRequestError(
                "validation_error",
                "Field 'office_notifications_enabled' must be a boolean.",
            )
        updates["office_notifications_enabled"] = 1 if val else 0

    int_ranges = {
        "office_target_hours": (1, 16),
        "office_work_minutes": (5, 120),
        "office_break_minutes": (1, 60),
    }
    for field, (low, high) in int_ranges.items():
        if field in payload:
            val = payload[field]
            if not _is_strict_int(val) or not (low <= val <= high):
                raise _BadRequestError(
                    "validation_error",
                    f"Field '{field}' must be an integer between {low} and {high}.",
                )
            updates[field] = val

    if not updates:
        raise _BadRequestError(
            "validation_error",
            "Provide at least one editable settings field to update.",
        )
    return updates


class SouraiHTTPServer(ThreadingHTTPServer):
    """Threaded HTTP server carrying the target SQLite DB path and logging flag."""

    allow_reuse_address = True
    daemon_threads = True

    def __init__(
        self,
        server_address: tuple[str, int],
        RequestHandlerClass: type[BaseHTTPRequestHandler],
        db_path: Path,
        quiet: bool = False,
    ) -> None:
        self.db_path = db_path
        self.quiet = quiet
        super().__init__(server_address, RequestHandlerClass)


class SouraiRequestHandler(BaseHTTPRequestHandler):
    """HTTP request handler serving SOURAI's local SQLite-backed REST API."""

    server: SouraiHTTPServer

    def log_message(self, format: str, *args: Any) -> None:
        """Respect quiet test mode unless SOURAI_VERBOSE_LOGS=1 is set."""
        verbose = os.environ.get("SOURAI_VERBOSE_LOGS", "").strip() == "1"
        if self.server.quiet and not verbose:
            return
        super().log_message(format, *args)

    def _send_cors_headers(self) -> None:
        """Write local CORS headers onto the current response."""
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header(
            "Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS"
        )
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Expose-Headers", "Content-Disposition")

    def _send_bytes(
        self,
        status: int,
        content_type: str,
        body: bytes,
        no_store: bool = False,
        content_disposition: str | None = None,
    ) -> None:
        """Send a raw byte response with accurate Content-Length and CORS headers."""
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        if no_store:
            self.send_header("Cache-Control", "no-store")
        if content_disposition:
            self.send_header("Content-Disposition", content_disposition)
        self._send_cors_headers()
        self.end_headers()
        if body:
            self.wfile.write(body)

    def _send_json(
        self,
        status: int,
        payload: dict[str, Any],
        content_disposition: str | None = None,
    ) -> None:
        """Serialize a dict as UTF-8 JSON and send with 2xx/4xx/5xx status."""
        body = json.dumps(payload).encode("utf-8")
        self._send_bytes(
            status,
            "application/json; charset=utf-8",
            body,
            no_store=True,
            content_disposition=content_disposition,
        )

    def _send_error_json(self, status: int, error: str, message: str) -> None:
        """Send a structured JSON error response."""
        self._send_json(status, {"error": error, "message": message})

    def _read_json_body(
        self, allow_empty: bool = False, max_bytes: int = _MAX_BODY_BYTES
    ) -> dict[str, Any]:
        """Read and validate a UTF-8 JSON object request body."""
        raw_length = self.headers.get("Content-Length")
        if raw_length is None:
            if allow_empty:
                return {}
            raise _BadRequestError(
                "invalid_json", "Request body is required with Content-Length."
            )
        try:
            length = int(raw_length)
        except ValueError as exc:
            raise _BadRequestError(
                "invalid_json", "Invalid Content-Length header."
            ) from exc

        if length == 0 and allow_empty:
            return {}

        if length <= 0:
            raise _BadRequestError(
                "invalid_json",
                f"Request body length must be between 1 and {max_bytes} bytes.",
            )

        if length > max_bytes:
            raise _BadRequestError(
                "payload_too_large",
                f"Request body exceeds maximum size of {max_bytes} bytes.",
                status=413,
            )

        raw_bytes = self.rfile.read(length)
        try:
            decoded = raw_bytes.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise _BadRequestError(
                "invalid_json", "Request body must be valid UTF-8."
            ) from exc

        try:
            parsed = json.loads(decoded)
        except json.JSONDecodeError as exc:
            raise _BadRequestError(
                "invalid_json", "Malformed JSON request body."
            ) from exc

        if not isinstance(parsed, dict):
            raise _BadRequestError(
                "invalid_json", "JSON request body must be an object."
            )
        return parsed

    def do_OPTIONS(self) -> None:
        """Respond to CORS preflight requests."""
        self.send_response(204)
        self._send_cors_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:
        self._dispatch("GET")

    def do_POST(self) -> None:
        self._dispatch("POST")

    def do_PATCH(self) -> None:
        self._dispatch("PATCH")

    def do_PUT(self) -> None:
        self._dispatch("PUT")

    def do_DELETE(self) -> None:
        self._dispatch("DELETE")

    def _dispatch(self, method: str) -> None:
        """Route incoming requests and guarantee clean JSON error responses."""
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        query = parse_qs(parsed.query)

        try:
            if not path.startswith("/api/") and path != "/api":
                if method == "GET" and self._try_serve_static(path):
                    return
                self._send_error_json(404, "not_found", "Endpoint not found.")
                return

            with closing(get_connection(self.server.db_path)) as conn:
                if path == "/api/health" and method == "GET":
                    self._handle_health(conn)
                    return

                if path == "/api/settings":
                    if method == "GET":
                        self._handle_get_settings(conn)
                        return
                    if method in ("PATCH", "PUT"):
                        self._handle_patch_settings(conn)
                        return

                if path == "/api/pillars":
                    if method == "GET":
                        self._handle_get_pillars(conn, query)
                        return
                    if method == "POST":
                        self._handle_create_pillar(conn)
                        return

                pillar_match = _PILLAR_ID_RE.match(path)
                if pillar_match:
                    pillar_id = int(pillar_match.group(1))
                    if method == "PATCH":
                        self._handle_patch_pillar(conn, pillar_id)
                        return
                    if method == "DELETE":
                        self._handle_delete_pillar(conn, pillar_id)
                        return

                if path == "/api/suggestions" and method == "GET":
                    self._handle_get_suggestions(conn, query)
                    return

                if dispatch_cockpit_route(self, conn, method, path, query):
                    return

                if dispatch_growth_route(self, conn, method, path, query):
                    return

                if dispatch_analytics_route(self, conn, method, path, query):
                    return

                if dispatch_backup_route(self, conn, method, path, query):
                    return

            self._send_error_json(404, "not_found", "Endpoint not found.")
        except _BadRequestError as exc:
            self._send_error_json(exc.status, exc.error, exc.message)
        except Exception:
            self._send_error_json(
                500, "internal_error", "An unexpected internal error occurred."
            )

    def _try_serve_static(self, path: str) -> bool:
        """Optionally serve built frontend assets when SOURAI_SERVE_STATIC=1."""
        if os.environ.get("SOURAI_SERVE_STATIC", "").strip() != "1":
            return False
        index_file = FRONTEND_DIST_DIR / "index.html"
        if not index_file.is_file():
            return False

        dist_root = FRONTEND_DIST_DIR.resolve()
        rel = unquote(path.lstrip("/"))
        target = (dist_root / rel).resolve() if rel else index_file.resolve()
        if not target.is_relative_to(dist_root) or not target.is_file():
            target = index_file.resolve()

        mime, _ = mimetypes.guess_type(str(target))
        content_type = mime or "application/octet-stream"
        if content_type.startswith("text/") or content_type in (
            "application/javascript",
            "application/json",
            "image/svg+xml",
        ):
            content_type = f"{content_type}; charset=utf-8"

        self._send_bytes(200, content_type, target.read_bytes())
        return True

    def _handle_health(self, conn: sqlite3.Connection) -> None:
        """Handle GET /api/health."""
        ver_row = conn.execute(
            "SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations"
        ).fetchone()
        version = int(ver_row["version"]) if ver_row is not None else 0
        table_rows = conn.execute(
            """
            SELECT name FROM sqlite_master
            WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
            ORDER BY name ASC
            """
        ).fetchall()
        self._send_json(
            200,
            {
                "status": "ok",
                "app": APP_NAME,
                "db_path": str(self.server.db_path),
                "schema_version": version,
                "tables": [str(row["name"]) for row in table_rows],
                "timestamp": utc_now_iso(),
            },
        )

    def _handle_get_settings(self, conn: sqlite3.Connection) -> None:
        """Handle GET /api/settings."""
        row = conn.execute("SELECT * FROM settings WHERE id = 1").fetchone()
        if row is None:
            self._send_error_json(404, "not_found", "Settings record not found.")
            return
        self._send_json(200, _serialize_settings(row))

    def _handle_patch_settings(self, conn: sqlite3.Connection) -> None:
        """Handle PATCH and PUT /api/settings."""
        payload = self._read_json_body()
        updates = _validate_settings_patch(payload)
        updates["updated_at"] = utc_now_iso()

        assignments = ", ".join(f"{col} = ?" for col in updates.keys())
        values = list(updates.values())
        with conn:
            conn.execute(f"UPDATE settings SET {assignments} WHERE id = 1", values)

        row = conn.execute("SELECT * FROM settings WHERE id = 1").fetchone()
        assert row is not None
        self._send_json(200, _serialize_settings(row))

    def _handle_get_pillars(
        self, conn: sqlite3.Connection, query: dict[str, list[str]]
    ) -> None:
        """Handle GET /api/pillars."""
        include_raw = (query.get("include_inactive", [""])[0] or "").strip().lower()
        include_inactive = include_raw in ("1", "true", "yes")
        if include_inactive:
            rows = conn.execute(
                "SELECT * FROM pillars ORDER BY sort_order ASC, id ASC"
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM pillars WHERE is_active = 1 ORDER BY sort_order ASC, id ASC"
            ).fetchall()
        self._send_json(200, {"pillars": [_serialize_pillar(row) for row in rows]})

    def _handle_create_pillar(self, conn: sqlite3.Connection) -> None:
        """Handle POST /api/pillars."""
        payload = self._read_json_body()
        raw_name = payload.get("name")
        if not isinstance(raw_name, str):
            raise _BadRequestError(
                "validation_error", "Field 'name' must be a non-empty string."
            )
        name = raw_name.strip()
        if not (1 <= len(name) <= 60):
            raise _BadRequestError(
                "validation_error", "Field 'name' must be between 1 and 60 characters."
            )

        color = (
            _validate_hex_color(payload["color"], "color")
            if "color" in payload and payload["color"] is not None
            else "#6366f1"
        )

        raw_icon = payload.get("icon", "sparkles")
        if raw_icon is None:
            icon = "sparkles"
        elif isinstance(raw_icon, str) and 1 <= len(raw_icon.strip()) <= 40:
            icon = raw_icon.strip()
        else:
            raise _BadRequestError(
                "validation_error",
                "Field 'icon' must be a string between 1 and 40 characters.",
            )

        if "sort_order" in payload and payload["sort_order"] is not None:
            sort_order = payload["sort_order"]
            if not _is_strict_int(sort_order):
                raise _BadRequestError(
                    "validation_error", "Field 'sort_order' must be an integer."
                )
        else:
            max_row = conn.execute(
                "SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM pillars"
            ).fetchone()
            sort_order = int(max_row["max_order"]) + 1 if max_row else 1

        if "is_active" in payload and payload["is_active"] is not None:
            if not isinstance(payload["is_active"], bool):
                raise _BadRequestError(
                    "validation_error", "Field 'is_active' must be a boolean."
                )
            is_active = 1 if payload["is_active"] else 0
        else:
            is_active = 1

        existing = conn.execute(
            "SELECT id FROM pillars WHERE LOWER(name) = LOWER(?)", (name,)
        ).fetchone()
        if existing is not None:
            self._send_error_json(
                409, "conflict", "A pillar with this name already exists."
            )
            return

        slug = _make_unique_slug(conn, name)
        now = utc_now_iso()
        try:
            with conn:
                cursor = conn.execute(
                    """
                    INSERT INTO pillars (
                        name, slug, color, icon, sort_order, is_active, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (name, slug, color, icon, sort_order, is_active, now, now),
                )
        except sqlite3.IntegrityError:
            self._send_error_json(
                409, "conflict", "A pillar with this name already exists."
            )
            return

        created = conn.execute(
            "SELECT * FROM pillars WHERE id = ?", (cursor.lastrowid,)
        ).fetchone()
        assert created is not None
        self._send_json(201, {"pillar": _serialize_pillar(created)})

    def _handle_patch_pillar(self, conn: sqlite3.Connection, pillar_id: int) -> None:
        """Handle PATCH /api/pillars/<id>."""
        existing = conn.execute(
            "SELECT * FROM pillars WHERE id = ?", (pillar_id,)
        ).fetchone()
        if existing is None:
            self._send_error_json(404, "not_found", "Pillar not found.")
            return

        payload = self._read_json_body()
        allowed = {"name", "color", "icon", "sort_order", "is_active"}
        unknown = set(payload.keys()) - allowed
        if unknown:
            raise _BadRequestError(
                "validation_error",
                f"Unknown pillar field(s): {', '.join(sorted(unknown))}.",
            )

        updates: dict[str, Any] = {}
        if "name" in payload:
            raw_name = payload["name"]
            if not isinstance(raw_name, str) or not (1 <= len(raw_name.strip()) <= 60):
                raise _BadRequestError(
                    "validation_error",
                    "Field 'name' must be a string between 1 and 60 characters.",
                )
            new_name = raw_name.strip()
            conflict = conn.execute(
                "SELECT id FROM pillars WHERE LOWER(name) = LOWER(?) AND id != ?",
                (new_name, pillar_id),
            ).fetchone()
            if conflict is not None:
                self._send_error_json(
                    409, "conflict", "A pillar with this name already exists."
                )
                return
            updates["name"] = new_name

        if "color" in payload:
            updates["color"] = _validate_hex_color(payload["color"], "color")

        if "icon" in payload:
            raw_icon = payload["icon"]
            if not isinstance(raw_icon, str) or not (1 <= len(raw_icon.strip()) <= 40):
                raise _BadRequestError(
                    "validation_error",
                    "Field 'icon' must be a string between 1 and 40 characters.",
                )
            updates["icon"] = raw_icon.strip()

        if "sort_order" in payload:
            sort_order = payload["sort_order"]
            if not _is_strict_int(sort_order):
                raise _BadRequestError(
                    "validation_error", "Field 'sort_order' must be an integer."
                )
            updates["sort_order"] = sort_order

        if "is_active" in payload:
            is_active = payload["is_active"]
            if not isinstance(is_active, bool):
                raise _BadRequestError(
                    "validation_error", "Field 'is_active' must be a boolean."
                )
            if not is_active and int(existing["is_active"]) == 1:
                other_active = int(
                    conn.execute(
                        "SELECT COUNT(*) FROM pillars WHERE is_active = 1 AND id != ?",
                        (pillar_id,),
                    ).fetchone()[0]
                )
                if other_active < 1:
                    raise _BadRequestError(
                        "validation_error",
                        "At least one active life pillar is required.",
                    )
            updates["is_active"] = 1 if is_active else 0

        if not updates:
            raise _BadRequestError(
                "validation_error", "Provide at least one pillar field to update."
            )

        updates["updated_at"] = utc_now_iso()
        assignments = ", ".join(f"{col} = ?" for col in updates.keys())
        values = [*updates.values(), pillar_id]
        try:
            with conn:
                conn.execute(f"UPDATE pillars SET {assignments} WHERE id = ?", values)
        except sqlite3.IntegrityError:
            self._send_error_json(
                409, "conflict", "A pillar with this name already exists."
            )
            return

        updated = conn.execute(
            "SELECT * FROM pillars WHERE id = ?", (pillar_id,)
        ).fetchone()
        assert updated is not None
        self._send_json(200, {"pillar": _serialize_pillar(updated)})

    def _handle_delete_pillar(self, conn: sqlite3.Connection, pillar_id: int) -> None:
        """Handle DELETE /api/pillars/<id> with last-pillar protection."""
        existing = conn.execute(
            "SELECT * FROM pillars WHERE id = ?", (pillar_id,)
        ).fetchone()
        if existing is None:
            self._send_error_json(404, "not_found", "Pillar not found.")
            return

        total_count = int(conn.execute("SELECT COUNT(*) FROM pillars").fetchone()[0])
        if total_count <= 1:
            self._send_error_json(
                400, "validation_error", "At least one life pillar must remain."
            )
            return

        if int(existing["is_active"]) == 1:
            other_active = int(
                conn.execute(
                    "SELECT COUNT(*) FROM pillars WHERE is_active = 1 AND id != ?",
                    (pillar_id,),
                ).fetchone()[0]
            )
            if other_active < 1:
                self._send_error_json(
                    400,
                    "validation_error",
                    "At least one active life pillar must remain.",
                )
                return

        with conn:
            conn.execute("DELETE FROM pillars WHERE id = ?", (pillar_id,))

        self._send_json(200, {"deleted": True, "id": pillar_id})

    def _handle_get_suggestions(
        self, conn: sqlite3.Connection, query: dict[str, list[str]]
    ) -> None:
        """Handle GET /api/suggestions?section=...&date=YYYY-MM-DD."""
        section = (query.get("section", ["today"])[0] or "today").strip().lower()
        if section not in VALID_SECTIONS:
            self._send_error_json(
                400,
                "validation_error",
                f"Invalid section '{section}'. Expected one of: {', '.join(VALID_SECTIONS)}.",
            )
            return
        raw_date = query.get("date", [None])[0]
        target_date = (
            validate_iso_date(raw_date, "date", allow_none=True)
            if raw_date is not None and raw_date.strip() != ""
            else None
        )
        items = get_suggestions(conn, section, target_date)
        self._send_json(
            200,
            {
                "section": section,
                "date": target_date or today_local_date(),
                "suggestions": items,
            },
        )


def create_app_server(
    host: str | None = None,
    port: int | None = None,
    db_path: Path | str | None = None,
    quiet: bool = False,
) -> SouraiHTTPServer:
    """Initialize SQLite schema/seeds and bind a configured SouraiHTTPServer."""
    resolved_host = host if host is not None else get_host()
    resolved_port = port if port is not None else get_port()
    resolved_db_path = resolve_db_path(db_path)
    init_db(resolved_db_path)
    return SouraiHTTPServer(
        (resolved_host, resolved_port),
        SouraiRequestHandler,
        db_path=resolved_db_path,
        quiet=quiet,
    )


def main() -> None:
    """CLI entrypoint: python3 -m backend.server."""
    server = create_app_server()
    host, port = server.server_address[:2]
    print(f"SOURAI API listening on http://{host}:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
