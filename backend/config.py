"""Configuration helpers and default constants for the SOURAI backend."""

from __future__ import annotations

import os
from pathlib import Path

APP_NAME = "SOURAI"
ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = Path(__file__).resolve().parent
MIGRATIONS_DIR = BACKEND_DIR / "migrations"
FRONTEND_DIST_DIR = ROOT_DIR / "frontend" / "dist"

DEFAULT_PILLARS: tuple[tuple[str, str, str, str, int], ...] = (
    ("Self-Grooming & Style", "self-grooming-style", "#10b981", "sparkles", 1),
    ("Health & Fitness", "health-fitness", "#f43f5e", "heart-pulse", 2),
    ("Mind & Reading", "mind-reading", "#6366f1", "book-open", 3),
    ("Work & Focus", "work-focus", "#f59e0b", "timer", 4),
    ("Environment & Lifestyle", "environment-lifestyle", "#06b6d4", "home", 5),
)


def get_db_path() -> Path:
    """Return the configured SQLite database path or ./data/organizer.db."""
    raw = os.environ.get("SOURAI_DB_PATH", "").strip()
    if raw:
        return Path(raw).expanduser()
    return ROOT_DIR / "data" / "organizer.db"


def get_host() -> str:
    """Return the HTTP bind host (defaults to localhost 127.0.0.1)."""
    raw = os.environ.get("SOURAI_API_HOST", "").strip()
    return raw or "127.0.0.1"


def get_port() -> int:
    """Return the HTTP bind port (defaults to 8000)."""
    raw = os.environ.get("SOURAI_API_PORT", "").strip()
    if not raw:
        return 8000
    try:
        port = int(raw)
    except ValueError:
        return 8000
    if 0 <= port <= 65535:
        return port
    return 8000
