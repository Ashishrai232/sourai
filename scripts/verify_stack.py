"""End-to-end verification of SOURAI unified launcher, Vite proxy, and SQLite persistence."""

from __future__ import annotations

import json
import os
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.config import get_db_path  # noqa: E402
from backend.db import init_db  # noqa: E402

API_HOST = "127.0.0.1"


def find_free_port(host: str) -> int:
    """Bind an ephemeral localhost port and return it."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind((host, 0))
        return int(sock.getsockname()[1])


def is_port_open(host: str, port: int) -> bool:
    """Return True if a TCP listener accepts connections on host:port."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.3)
        return sock.connect_ex((host, port)) == 0


def wait_for_port_closed(host: str, port: int, timeout: float = 8.0) -> None:
    """Poll until a TCP port stops accepting connections or raise AssertionError."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if not is_port_open(host, port):
            return
        time.sleep(0.15)
    raise AssertionError(f"Port {host}:{port} remained open after shutdown.")


def http_get_text(url: str) -> tuple[int, str]:
    """Perform an HTTP GET returning (status_code, utf8_body)."""
    with urllib.request.urlopen(url, timeout=3.0) as resp:
        return resp.status, resp.read().decode("utf-8")


def http_json(
    method: str, url: str, payload: dict[str, Any] | None = None
) -> tuple[int, dict[str, Any]]:
    """Send an HTTP JSON request and return (status_code, parsed_json)."""
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=3.0) as resp:
            body = resp.read().decode("utf-8")
            return resp.status, json.loads(body)
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8")
        raise AssertionError(f"{method} {url} returned HTTP {err.code}: {body}") from err


def wait_for_stack_ready(proc: subprocess.Popen[str], ui_base: str) -> None:
    """Wait for both Vite UI and proxied /api/health endpoint to respond 200."""
    deadline = time.monotonic() + 25.0
    last_error = ""
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            stdout_tail = proc.stdout.read() if proc.stdout else ""
            raise AssertionError(
                f"./start.sh exited unexpectedly with code {proc.returncode}.\n{stdout_tail}"
            )
        try:
            ui_status, ui_html = http_get_text(f"{ui_base}/")
            health_status, health = http_json("GET", f"{ui_base}/api/health")
            if (
                ui_status == 200
                and "SOURAI" in ui_html
                and health_status == 200
                and health.get("status") == "ok"
            ):
                return
        except Exception as exc:
            last_error = str(exc)
        time.sleep(0.25)
    raise AssertionError(f"Timed out waiting for SOURAI stack readiness: {last_error}")


@contextmanager
def running_stack(db_path: Path) -> Iterator[str]:
    """Start ./start.sh against db_path on free ports and guarantee clean teardown."""
    api_port = find_free_port(API_HOST)
    ui_port = find_free_port(API_HOST)
    ui_base = f"http://{API_HOST}:{ui_port}"

    env = os.environ.copy()
    env["SOURAI_DB_PATH"] = str(db_path)
    env["SOURAI_API_HOST"] = API_HOST
    env["SOURAI_API_PORT"] = str(api_port)
    env["SOURAI_UI_PORT"] = str(ui_port)

    proc = subprocess.Popen(
        ["bash", "./start.sh"],
        cwd=str(ROOT_DIR),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        start_new_session=True,
    )
    try:
        wait_for_stack_ready(proc, ui_base)
        yield ui_base
    finally:
        if proc.poll() is None:
            os.killpg(proc.pid, signal.SIGTERM)
            try:
                proc.wait(timeout=10.0)
            except subprocess.TimeoutExpired:
                os.killpg(proc.pid, signal.SIGKILL)
                proc.wait(timeout=5.0)
        if proc.stdout is not None:
            proc.stdout.close()
        wait_for_port_closed(API_HOST, api_port)
        wait_for_port_closed(API_HOST, ui_port)


def verify_default_db_ready() -> None:
    """Ensure default ./data/organizer.db initializes cleanly at schema version 1."""
    version = init_db()
    default_path = get_db_path()
    assert version >= 1, f"Expected default schema version >= 1, got {version}"
    assert default_path.is_file(), f"Expected default DB file at {default_path}"
    print(f"[PASS] Default DB initialized at {default_path} (schema v{version})")


def main() -> None:
    verify_default_db_ready()

    with tempfile.TemporaryDirectory(prefix="sourai_e2e_") as tmpdir:
        e2e_db = Path(tmpdir) / "e2e.db"

        # Session 1: boot stack, mutate settings & pillars via Vite /api proxy, check suggestions
        with running_stack(e2e_db) as ui_base:
            ui_status, ui_html = http_get_text(f"{ui_base}/")
            assert ui_status == 200 and "SOURAI" in ui_html

            health_status, health = http_json("GET", f"{ui_base}/api/health")
            assert health_status == 200
            assert health["status"] == "ok"
            assert health["schema_version"] == 1
            assert Path(health["db_path"]).resolve() == e2e_db.resolve()

            patch_status, updated_settings = http_json(
                "PATCH",
                f"{ui_base}/api/settings",
                {
                    "theme": "light",
                    "accent_color": "#10b981",
                    "office_target_hours": 6,
                },
            )
            assert patch_status == 200
            assert updated_settings["theme"] == "light"
            assert updated_settings["accent_color"] == "#10b981"
            assert updated_settings["office_target_hours"] == 6

            post_status, created_res = http_json(
                "POST",
                f"{ui_base}/api/pillars",
                {"name": "Creative Arts", "color": "#8b5cf6"},
            )
            assert post_status == 201
            assert created_res["pillar"]["name"] == "Creative Arts"
            assert created_res["pillar"]["color"] == "#8b5cf6"

            for section in (
                "today",
                "habits",
                "goals",
                "bookshelf",
                "wants",
                "progress",
                "settings",
            ):
                s_status, s_body = http_json(
                    "GET", f"{ui_base}/api/suggestions?section={section}"
                )
                assert s_status == 200
                assert s_body["section"] == section
                assert len(s_body["suggestions"]) >= 1

            print("[PASS] Session 1: Vite UI, /api proxy, mutations, and 7-section suggestions verified.")

        print("[PASS] Session 1 teardown: API & UI ports closed with zero orphans.")

        # Session 2: restart against same e2e.db and assert SQLite persistence
        with running_stack(e2e_db) as ui_base:
            _, persisted_settings = http_json("GET", f"{ui_base}/api/settings")
            assert persisted_settings["theme"] == "light"
            assert persisted_settings["accent_color"] == "#10b981"
            assert persisted_settings["office_target_hours"] == 6

            _, pillars_payload = http_json("GET", f"{ui_base}/api/pillars")
            pillar_names = [item["name"] for item in pillars_payload["pillars"]]
            assert "Creative Arts" in pillar_names

            print("[PASS] Session 2: Settings and Life Pillars persisted across full stack restart.")

        print("[PASS] Session 2 teardown: API & UI ports closed cleanly.")

    print("[PASS] Full-stack SOURAI verification succeeded.")


if __name__ == "__main__":
    main()
