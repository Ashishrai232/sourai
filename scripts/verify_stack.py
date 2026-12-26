"""End-to-end verification of SOURAI unified launcher, Vite proxy, and SQLite persistence."""

from __future__ import annotations

import copy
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
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Iterator

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.backup import CORE_TABLES  # noqa: E402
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


def http_json_allow_error(
    method: str, url: str, payload: dict[str, Any] | None = None
) -> tuple[int, dict[str, Any], Any]:
    """Send an HTTP JSON request and return (status_code, parsed_json, headers)."""
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=5.0) as resp:
            body = resp.read().decode("utf-8")
            return resp.status, json.loads(body), resp.headers
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8")
        try:
            parsed = json.loads(body)
        except json.JSONDecodeError as exc:
            raise AssertionError(
                f"{method} {url} returned non-JSON HTTP {err.code}: {body}"
            ) from exc
        return err.code, parsed, err.headers


def http_json(
    method: str, url: str, payload: dict[str, Any] | None = None
) -> tuple[int, dict[str, Any]]:
    """Send an HTTP JSON request and return (status_code, parsed_json)."""
    status, body, _ = http_json_allow_error(method, url, payload)
    if status >= 400:
        raise AssertionError(f"{method} {url} returned HTTP {status}: {json.dumps(body)}")
    return status, body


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
    """Ensure default ./data/organizer.db initializes cleanly at schema version >= 4."""
    version = init_db()
    default_path = get_db_path()
    assert version >= 4, f"Expected default schema version >= 4, got {version}"
    assert default_path.is_file(), f"Expected default DB file at {default_path}"
    print(f"[PASS] Default DB initialized at {default_path} (schema v{version})")


def _strip_query_ms(payload: dict[str, Any]) -> dict[str, Any]:
    """Return a shallow copy of an analytics payload without transient query_ms timing."""
    return {k: v for k, v in payload.items() if k != "query_ms"}


def verify_phase4_analytics(ui_base: str, today_str: str) -> dict[str, Any]:
    """Verify Daily, Weekly, Monthly, Yearly /api/analytics and progress suggestions."""
    d_status, daily = http_json(
        "GET", f"{ui_base}/api/analytics?range=daily&date={today_str}"
    )
    assert d_status == 200
    assert daily["range"] == "daily"
    assert daily["date"] == today_str
    assert daily["query_ms"] < 150, f"Daily analytics too slow: {daily['query_ms']}ms"
    assert daily["score"]["tasks_completed"] == 2
    assert daily["score"]["sprints_beaten"] == 2
    assert daily["office_summary"]["completed_cycles"] == 2
    assert daily["score"]["habits_done"] == 1
    assert daily["reading"]["pages_read"] == 100
    assert daily["checkin"]["mood_score"] == 4
    assert daily["checkin"]["energy_score"] == 5

    w_status, weekly = http_json(
        "GET", f"{ui_base}/api/analytics?range=weekly&date={today_str}"
    )
    assert w_status == 200
    assert weekly["range"] == "weekly"
    assert weekly["query_ms"] < 150, f"Weekly analytics too slow: {weekly['query_ms']}ms"
    assert len(weekly["days"]) == 7
    assert weekly["summary"]["tasks_completed"] >= 2
    assert weekly["summary"]["tasks_completed"] == 2
    assert weekly["summary"]["office_cycles"] >= 2
    assert weekly["summary"]["office_cycles"] == 2
    assert weekly["summary"]["pages_read"] >= 100
    assert weekly["summary"]["sprints_beaten"] == 2

    m_status, monthly = http_json(
        "GET", f"{ui_base}/api/analytics?range=monthly&date={today_str}"
    )
    assert m_status == 200
    assert monthly["range"] == "monthly"
    assert monthly["query_ms"] < 150, f"Monthly analytics too slow: {monthly['query_ms']}ms"
    assert len(monthly["daily_trend"]) >= 28
    assert len(monthly["pillar_balance"]) >= 1
    assert monthly["summary"]["total_tasks_completed"] >= 2
    assert monthly["summary"]["total_tasks_completed"] == 2
    assert monthly["summary"]["total_office_cycles"] == 2
    assert monthly["summary"]["total_pages_read"] >= 100
    assert monthly["summary"]["books_completed"] >= 1
    assert monthly["summary"]["goals_completed"] >= 1

    y_status, yearly = http_json(
        "GET", f"{ui_base}/api/analytics?range=yearly&date={today_str}"
    )
    assert y_status == 200
    assert yearly["range"] == "yearly"
    assert yearly["query_ms"] < 150, f"Yearly analytics too slow: {yearly['query_ms']}ms"
    assert len(yearly["heatmap"]) in (365, 366)
    assert len(yearly["months"]) == 12
    today_cells = [cell for cell in yearly["heatmap"] if cell["date"] == today_str]
    assert len(today_cells) == 1
    assert today_cells[0]["level"] >= 1
    assert today_cells[0]["tasks_completed"] == 2
    assert yearly["summary"]["tasks_completed"] == 2
    assert yearly["summary"]["office_cycles"] == 2
    assert yearly["summary"]["books_finished"] >= 1
    assert yearly["summary"]["pages_read"] >= 100
    assert yearly["summary"]["goals_completed"] >= 1
    assert yearly["summary"]["sprints_beaten"] >= 2

    psug_status, psug = http_json(
        "GET", f"{ui_base}/api/suggestions?section=progress&date={today_str}"
    )
    assert psug_status == 200
    assert psug["section"] == "progress"
    assert len(psug["suggestions"]) >= 2
    psug_ids = {item["id"] for item in psug["suggestions"]}
    assert {
        "progress-weekly-consistency",
        "progress-office-pace",
        "progress-reading-pace",
        "progress-pillar-balance",
    }.issubset(psug_ids), f"Unexpected progress suggestions: {psug}"

    return {
        "daily": _strip_query_ms(daily),
        "weekly": _strip_query_ms(weekly),
        "monthly": _strip_query_ms(monthly),
        "yearly": _strip_query_ms(yearly),
        "progress_suggestions": psug,
    }


def verify_phase5_templates(templates_db: Path, today_str: str) -> None:
    """Verify Phase 5 starter templates zero-state suggestions, apply, and idempotency."""
    with running_stack(templates_db) as ui_base:
        tpl_status, tpl_body = http_json(
            "GET", f"{ui_base}/api/templates?date={today_str}"
        )
        assert tpl_status == 200
        assert tpl_body["total_packs"] == 3
        assert len(tpl_body["packs"]) == 3
        assert tpl_body["applied_packs"] == 0
        assert all(pack["is_applied"] is False for pack in tpl_body["packs"])

        _, today_sugs_pre = http_json(
            "GET", f"{ui_base}/api/suggestions?section=today&date={today_str}"
        )
        assert any(
            item["id"] == "today-starter-templates"
            for item in today_sugs_pre["suggestions"]
        ), f"Expected today-starter-templates on empty DB, got {today_sugs_pre}"

        _, habits_sugs_pre = http_json(
            "GET", f"{ui_base}/api/suggestions?section=habits&date={today_str}"
        )
        assert any(
            item["id"] == "habits-starter-templates"
            for item in habits_sugs_pre["suggestions"]
        ), f"Expected habits-starter-templates on empty DB, got {habits_sugs_pre}"

        _, settings_sugs_pre = http_json(
            "GET", f"{ui_base}/api/suggestions?section=settings&date={today_str}"
        )
        settings_pre_ids = {item["id"] for item in settings_sugs_pre["suggestions"]}
        assert {
            "settings-json-backup",
            "settings-starter-templates",
        }.issubset(settings_pre_ids), (
            f"Expected settings template/backup suggestions, got {settings_sugs_pre}"
        )

        # Apply grooming_daily once -> 6 habits created, 0 skipped
        apply1_status, apply1 = http_json(
            "POST",
            f"{ui_base}/api/templates/apply",
            {"pack_id": "grooming_daily", "date": today_str},
        )
        assert apply1_status == 200
        assert apply1["created_total"] == 6
        assert apply1["skipped_total"] == 0
        assert apply1["created"]["habits"] == 6

        # Re-apply grooming_daily -> idempotent 0 created, 6 skipped
        apply2_status, apply2 = http_json(
            "POST",
            f"{ui_base}/api/templates/apply",
            {"pack_id": "grooming_daily", "date": today_str},
        )
        assert apply2_status == 200
        assert apply2["created_total"] == 0
        assert apply2["skipped_total"] == 6
        assert apply2["skipped"]["habits"] == 6

        # Apply all remaining packs -> 2 remaining packs installed, 6 grooming habits skipped
        apply_all_status, apply_all = http_json(
            "POST",
            f"{ui_base}/api/templates/apply",
            {"apply_all": True, "date": today_str},
        )
        assert apply_all_status == 200
        assert apply_all["created_total"] > 0
        assert apply_all["skipped_total"] == 6
        assert apply_all["skipped"]["habits"] == 6
        assert len(apply_all["packs"]) == 3
        assert all(pack["is_applied"] is True for pack in apply_all["packs"])

        _, tpl_after = http_json("GET", f"{ui_base}/api/templates?date={today_str}")
        assert tpl_after["total_packs"] == 3
        assert tpl_after["applied_packs"] == 3
        assert all(pack["is_applied"] is True for pack in tpl_after["packs"])

        _, today_sugs_post = http_json(
            "GET", f"{ui_base}/api/suggestions?section=today&date={today_str}"
        )
        assert not any(
            item["id"] == "today-starter-templates"
            for item in today_sugs_post["suggestions"]
        ), f"Expected today-starter-templates gone after apply, got {today_sugs_post}"

        _, habits_sugs_post = http_json(
            "GET", f"{ui_base}/api/suggestions?section=habits&date={today_str}"
        )
        assert not any(
            item["id"] == "habits-starter-templates"
            for item in habits_sugs_post["suggestions"]
        ), f"Expected habits-starter-templates gone after apply, got {habits_sugs_post}"

        _, settings_sugs_post = http_json(
            "GET", f"{ui_base}/api/suggestions?section=settings&date={today_str}"
        )
        settings_post_ids = {item["id"] for item in settings_sugs_post["suggestions"]}
        assert "settings-json-backup" in settings_post_ids
        assert "settings-starter-templates" not in settings_post_ids

        print(
            "[PASS] Phase 5 Templates: zero-state suggestions, apply, idempotent re-apply, and apply_all verified."
        )

    print("[PASS] Phase 5 Templates teardown: API & UI ports closed cleanly.")


def verify_phase5_backup_export_and_mutate(
    ui_base: str,
    today_str: str,
    session2_analytics: dict[str, Any],
) -> dict[str, Any]:
    """Verify backup export, dry-run, malformed rollback, and full restore on e2e DB."""
    exp_status, original_snapshot, exp_headers = http_json_allow_error(
        "GET", f"{ui_base}/api/backup/export"
    )
    assert exp_status == 200
    disposition = exp_headers.get("Content-Disposition") or ""
    assert 'attachment; filename="sourai-backup-' in disposition, (
        f"Unexpected Content-Disposition header: {disposition!r}"
    )
    expose = exp_headers.get("Access-Control-Expose-Headers") or ""
    assert "Content-Disposition" in expose, (
        f"Expected Content-Disposition in Access-Control-Expose-Headers, got {expose!r}"
    )
    assert original_snapshot["app"] == "SOURAI"
    assert original_snapshot["schema_version"] == 4
    assert set(original_snapshot["data"].keys()) == set(CORE_TABLES)
    assert len(CORE_TABLES) == 12
    for table in CORE_TABLES:
        assert original_snapshot["counts"][table] == len(original_snapshot["data"][table])

    # Dry-run preview against valid snapshot
    dry_status, dry_body, _ = http_json_allow_error(
        "POST", f"{ui_base}/api/backup/import?dry_run=1", original_snapshot
    )
    assert dry_status == 200
    assert dry_body["valid"] is True
    assert dry_body["dry_run"] is True
    assert dry_body["counts"] == original_snapshot["counts"]

    # Destructive mutations to prove restore completely replaces state
    http_json(
        "PATCH",
        f"{ui_base}/api/settings",
        {"theme": "dark", "accent_color": "#f43f5e"},
    )
    _, junk_res = http_json(
        "POST",
        f"{ui_base}/api/tasks",
        {"title": "SHOULD BE WIPED BY RESTORE", "priority": "low"},
    )
    junk_task_id = junk_res["task"]["id"]

    _, habits_before = http_json("GET", f"{ui_base}/api/habits?date={today_str}")
    assert len(habits_before["habits"]) >= 1
    deleted_habit_id = habits_before["habits"][0]["id"]
    http_json("DELETE", f"{ui_base}/api/habits/{deleted_habit_id}")

    mut_status, mutated_snapshot, _ = http_json_allow_error(
        "GET", f"{ui_base}/api/backup/export"
    )
    assert mut_status == 200
    assert mutated_snapshot["data"]["settings"][0]["theme"] == "dark"
    assert mutated_snapshot["data"]["settings"][0]["accent_color"] == "#f43f5e"
    assert any(
        row["id"] == junk_task_id and row["title"] == "SHOULD BE WIPED BY RESTORE"
        for row in mutated_snapshot["data"]["tasks"]
    )
    assert all(
        row["id"] != deleted_habit_id for row in mutated_snapshot["data"]["habits"]
    )
    assert mutated_snapshot["data"] != original_snapshot["data"]

    # Malformed import must return 400 and leave DB completely untouched
    bad_snapshot = copy.deepcopy(original_snapshot)
    bad_snapshot["data"]["settings"][0]["theme"] = "neon"
    assert len(bad_snapshot["data"]["tasks"]) >= 1
    bad_snapshot["data"]["tasks"][0]["pillar_id"] = 9999

    bad_status, bad_body, _ = http_json_allow_error(
        "POST", f"{ui_base}/api/backup/import", bad_snapshot
    )
    assert bad_status == 400, f"Expected HTTP 400 for malformed backup, got {bad_status}"
    assert bad_body["valid"] is False
    assert isinstance(bad_body.get("errors"), list) and len(bad_body["errors"]) >= 2

    after_bad_status, after_bad_snapshot, _ = http_json_allow_error(
        "GET", f"{ui_base}/api/backup/export"
    )
    assert after_bad_status == 200
    assert after_bad_snapshot["counts"] == mutated_snapshot["counts"]
    assert json.dumps(after_bad_snapshot["data"], sort_keys=True) == json.dumps(
        mutated_snapshot["data"], sort_keys=True
    ), "Malformed backup import modified database state!"

    # Restore original pre-mutation snapshot atomically
    res_status, res_body, _ = http_json_allow_error(
        "POST", f"{ui_base}/api/backup/import", original_snapshot
    )
    assert res_status == 200
    assert res_body["valid"] is True
    assert res_body["dry_run"] is False
    assert res_body["restored"] is True
    assert res_body["counts"] == original_snapshot["counts"]

    print(
        "[PASS] Phase 5 Backup: export headers, dry-run preview, destructive mutate, malformed 400 rollback, and full restore verified."
    )
    return {
        "snapshot": original_snapshot,
        "session2_analytics": session2_analytics,
    }


def main() -> None:
    verify_default_db_ready()

    today_date = date.today()
    today_str = today_date.isoformat()
    # Keep freeze inside the same Mon-Sun ISO week even when run on a Monday.
    freeze_date = (
        today_date - timedelta(days=1)
        if today_date.weekday() > 0
        else today_date + timedelta(days=1)
    )
    freeze_str = freeze_date.isoformat()

    with tempfile.TemporaryDirectory(prefix="sourai_e2e_") as tmpdir:
        e2e_db = Path(tmpdir) / "e2e.db"
        templates_db = Path(tmpdir) / "templates.db"

        # Session 1: boot stack, verify Phase 1-4 round-trips via Vite /api proxy
        with running_stack(e2e_db) as ui_base:
            ui_status, ui_html = http_get_text(f"{ui_base}/")
            assert ui_status == 200 and "SOURAI" in ui_html

            health_status, health = http_json("GET", f"{ui_base}/api/health")
            assert health_status == 200
            assert health["status"] == "ok"
            assert health["schema_version"] == 4
            assert "book_logs" in health["tables"]
            assert Path(health["db_path"]).resolve() == e2e_db.resolve()

            patch_status, updated_settings = http_json(
                "PATCH",
                f"{ui_base}/api/settings",
                {
                    "theme": "light",
                    "accent_color": "#10b981",
                    "office_target_hours": 6,
                    "office_notifications_enabled": True,
                },
            )
            assert patch_status == 200
            assert updated_settings["theme"] == "light"
            assert updated_settings["accent_color"] == "#10b981"
            assert updated_settings["office_target_hours"] == 6
            assert updated_settings["office_notifications_enabled"] is True

            post_status, created_res = http_json(
                "POST",
                f"{ui_base}/api/pillars",
                {"name": "Creative Arts", "color": "#8b5cf6"},
            )
            assert post_status == 201
            assert created_res["pillar"]["name"] == "Creative Arts"
            assert created_res["pillar"]["color"] == "#8b5cf6"

            # Tasks & 50-minute sprints
            sp_status, sp_body = http_json(
                "POST",
                f"{ui_base}/api/tasks",
                {
                    "title": "E2E 50m Architecture Sprint",
                    "priority": "urgent",
                    "is_sprint_50": True,
                },
            )
            assert sp_status == 201
            sprint_task_id = sp_body["task"]["id"]
            assert sp_body["task"]["is_sprint_50"] is True
            assert sp_body["task"]["timebox_minutes"] == 50

            reg_status, reg_body = http_json(
                "POST",
                f"{ui_base}/api/tasks",
                {"title": "E2E Regular Errand", "priority": "medium"},
            )
            assert reg_status == 201
            regular_task_id = reg_body["task"]["id"]

            tog_status, tog_body = http_json(
                "POST",
                f"{ui_base}/api/tasks/{regular_task_id}/toggle",
                {"date": today_str},
            )
            assert tog_status == 200
            assert tog_body["task"]["is_completed"] is True
            assert tog_body["task"]["completed_date"] == today_str

            _, sprint_only = http_json("GET", f"{ui_base}/api/tasks?sprint_only=1")
            sprint_ids = [item["id"] for item in sprint_only["tasks"]]
            assert sprint_task_id in sprint_ids
            assert regular_task_id not in sprint_ids

            # Beat-the-clock sprint_50 focus session (40m <= 50m)
            fs_status, fs_body = http_json(
                "POST",
                f"{ui_base}/api/focus-sessions",
                {
                    "mode": "sprint_50",
                    "label": "E2E 50m Architecture Sprint",
                    "task_id": sprint_task_id,
                    "planned_minutes": 50,
                    "actual_seconds": 2400,
                    "session_date": today_str,
                    "mark_task_completed": True,
                },
            )
            assert fs_status == 201
            assert fs_body["session"]["beat_timebox"] is True
            assert fs_body["updated_task"]["is_completed"] is True
            assert fs_body["updated_task"]["beat_timebox"] is True

            # Office 50-10 cycles (2 cycles * 50m = 100m)
            for idx in range(1, 3):
                off_post_status, off_post_body = http_json(
                    "POST",
                    f"{ui_base}/api/focus-sessions",
                    {
                        "mode": "office_50_10",
                        "label": f"E2E Office Cycle {idx}",
                        "planned_minutes": 50,
                        "actual_seconds": 3000,
                        "break_minutes": 10,
                        "session_date": today_str,
                    },
                )
                assert off_post_status == 201
                assert off_post_body["session"]["is_office_cycle"] is True

            off_sum_status, off_sum_body = http_json(
                "GET", f"{ui_base}/api/focus/office-summary"
            )
            assert off_sum_status == 200
            assert off_sum_body["office_summary"]["completed_cycles"] == 2
            assert off_sum_body["office_summary"]["logged_work_minutes"] == 100

            # Morning self-grooming habit + completion + Streak Freeze
            hab_status, hab_body = http_json(
                "POST",
                f"{ui_base}/api/habits",
                {
                    "title": "E2E Morning Skincare",
                    "time_of_day": "morning",
                    "weekly_target": 5,
                    "streak_freezes": 1,
                    "is_grooming": True,
                },
            )
            assert hab_status == 201
            habit_id = hab_body["habit"]["id"]
            assert hab_body["habit"]["streak_freezes"] == 1

            hlog1_status, hlog1_body = http_json(
                "POST",
                f"{ui_base}/api/habits/{habit_id}/log",
                {"date": today_str, "status": "completed"},
            )
            assert hlog1_status == 200
            assert hlog1_body["habit"]["today_status"] == "completed"

            hlog2_status, hlog2_body = http_json(
                "POST",
                f"{ui_base}/api/habits/{habit_id}/log",
                {"date": freeze_str, "status": "freeze"},
            )
            assert hlog2_status == 200
            assert hlog2_body["habit"]["streak_freezes"] == 0
            assert hlog2_body["habit"]["week_effective"] == 2

            # Daily Mood & Energy check-in
            chk_status, chk_body = http_json(
                "PUT",
                f"{ui_base}/api/checkins/{today_str}",
                {
                    "mood_score": 4,
                    "energy_score": 5,
                    "reflection": "E2E verified",
                },
            )
            assert chk_status == 200
            assert chk_body["checkin"]["mood_score"] == 4
            assert chk_body["checkin"]["energy_score"] == 5
            assert chk_body["checkin"]["reflection"] == "E2E verified"

            # Phase 3: Goals & Milestones + 50m Goal Sprint (REQ-07, REQ-18)
            goal_status, goal_body = http_json(
                "POST",
                f"{ui_base}/api/goals",
                {
                    "title": "E2E 50m Systems Sprint Goal",
                    "pillar_id": created_res["pillar"]["id"],
                    "is_sprint_50": True,
                    "target_date": "2026-12-31",
                    "milestones": ["Outline", "Draft"],
                },
            )
            assert goal_status == 201
            sprint_goal = goal_body["goal"]
            sprint_goal_id = sprint_goal["id"]
            assert sprint_goal["progress_pct"] == 0
            assert sprint_goal["is_sprint_50"] is True
            assert sprint_goal["milestones_total"] == 2

            first_milestone_id = sprint_goal["milestones"][0]["id"]
            ms_tog_status, ms_tog_body = http_json(
                "POST",
                f"{ui_base}/api/milestones/{first_milestone_id}/toggle",
                {},
            )
            assert ms_tog_status == 200
            assert ms_tog_body["milestone"]["is_completed"] is True
            assert ms_tog_body["goal"]["progress_pct"] == 50

            # Live Goals suggestion should target our un-beaten 50m sprint goal
            gsug_pre_status, gsug_pre = http_json(
                "GET",
                f"{ui_base}/api/suggestions?section=goals&date={today_str}",
            )
            assert gsug_pre_status == 200
            assert any(
                item["id"] == "goals-sprint-50-ready"
                and item.get("action_target_id") == sprint_goal_id
                and "E2E 50m Systems Sprint Goal" in item["title"]
                for item in gsug_pre["suggestions"]
            ), f"Expected goals-sprint-50-ready suggestion, got {gsug_pre}"

            # Beat-the-clock sprint_50 focus session linked to goal_id (2500s <= 3000s)
            gfs_status, gfs_body = http_json(
                "POST",
                f"{ui_base}/api/focus-sessions",
                {
                    "mode": "sprint_50",
                    "label": "E2E 50m Goal Sprint Block",
                    "goal_id": sprint_goal_id,
                    "planned_minutes": 50,
                    "actual_seconds": 2500,
                    "session_date": today_str,
                    "mark_goal_completed": False,
                },
            )
            assert gfs_status == 201
            assert gfs_body["session"]["beat_timebox"] is True
            assert gfs_body["updated_goal"]["id"] == sprint_goal_id
            assert gfs_body["updated_goal"]["beat_timebox"] is True
            assert gfs_body["updated_goal"]["status"] == "active"

            rgoal_status, rgoal_body = http_json(
                "POST",
                f"{ui_base}/api/goals",
                {
                    "title": "E2E Reward Trigger Goal",
                    "pillar_id": created_res["pillar"]["id"],
                },
            )
            assert rgoal_status == 201
            reward_goal_id = rgoal_body["goal"]["id"]

            # Phase 3: Bookshelf + +pages Pace + Auto-Completion (REQ-08)
            book1_status, book1_body = http_json(
                "POST",
                f"{ui_base}/api/books",
                {
                    "title": "E2E Systems Book",
                    "author": "SOURAI Author",
                    "total_pages": 100,
                    "status": "to_read",
                    "cover_color": "#10b981",
                },
            )
            assert book1_status == 201
            completed_book_id = book1_body["book"]["id"]

            bprog1_status, bprog1_body = http_json(
                "POST",
                f"{ui_base}/api/books/{completed_book_id}/progress",
                {"delta_pages": 25, "date": today_str},
            )
            assert bprog1_status == 200
            assert bprog1_body["book"]["status"] == "reading"
            assert bprog1_body["book"]["current_page"] == 25
            assert bprog1_body["book"]["pages_per_day"] > 0
            assert bprog1_body["book"]["estimated_days_left"] == 3

            bprog2_status, bprog2_body = http_json(
                "POST",
                f"{ui_base}/api/books/{completed_book_id}/progress",
                {"delta_pages": 75, "date": today_str},
            )
            assert bprog2_status == 200
            assert bprog2_body["book"]["status"] == "completed"
            assert bprog2_body["book"]["current_page"] == 100
            assert bprog2_body["book"]["progress_pct"] == 100

            book2_status, book2_body = http_json(
                "POST",
                f"{ui_base}/api/books",
                {
                    "title": "E2E Active Reading Book",
                    "author": "Second Author",
                    "status": "reading",
                    "current_page": 20,
                    "total_pages": 200,
                },
            )
            assert book2_status == 201
            reading_book_id = book2_body["book"]["id"]

            reading_takeaway = "E2E takeaway: measure progress locally."
            bpatch_status, bpatch_body = http_json(
                "PATCH",
                f"{ui_base}/api/books/{reading_book_id}",
                {"rating": 5, "takeaways": reading_takeaway},
            )
            assert bpatch_status == 200
            assert bpatch_body["book"]["rating"] == 5
            assert bpatch_body["book"]["takeaways"] == reading_takeaway

            # Phase 3: Wants + Cooling-Off + Reward Goal Unlock (REQ-09)
            want_status, want_body = http_json(
                "POST",
                f"{ui_base}/api/wants",
                {
                    "title": "E2E Ergonomic Split Keyboard",
                    "category": "Tech & Gear",
                    "estimated_cost": 120,
                    "priority": "high",
                    "why_note": "Ergonomic upgrade",
                    "cooling_off_date": today_str,
                    "reward_goal_id": reward_goal_id,
                },
            )
            assert want_status == 201
            want_id = want_body["want"]["id"]
            assert want_body["want"]["is_cooling_off_complete"] is True
            assert want_body["want"]["is_reward_unlocked"] is False
            assert want_body["want"]["is_ready_to_buy"] is False

            rgoal_done_status, rgoal_done_body = http_json(
                "PATCH",
                f"{ui_base}/api/goals/{reward_goal_id}",
                {"status": "completed"},
            )
            assert rgoal_done_status == 200
            assert rgoal_done_body["goal"]["status"] == "completed"
            assert rgoal_done_body["goal"]["progress_pct"] == 100

            wants_list_status, wants_list_body = http_json(
                "GET", f"{ui_base}/api/wants?date={today_str}"
            )
            assert wants_list_status == 200
            unlocked_wants = [
                item for item in wants_list_body["wants"] if item["id"] == want_id
            ]
            assert len(unlocked_wants) == 1
            assert unlocked_wants[0]["is_reward_unlocked"] is True
            assert unlocked_wants[0]["is_ready_to_buy"] is True

            # Live Phase 3 Suggestions (REQ-16)
            gsug_post_status, gsug_post = http_json(
                "GET", f"{ui_base}/api/suggestions?section=goals&date={today_str}"
            )
            assert gsug_post_status == 200
            assert any(
                item["id"] == "goals-reward-unlocked"
                and item.get("action_target_id") == want_id
                and "E2E Ergonomic Split Keyboard" in item["title"]
                for item in gsug_post["suggestions"]
            ), f"Expected goals-reward-unlocked suggestion, got {gsug_post}"

            bsug_status, bsug = http_json(
                "GET", f"{ui_base}/api/suggestions?section=bookshelf&date={today_str}"
            )
            assert bsug_status == 200
            assert any(
                item["id"] == "bookshelf-log-today"
                and item.get("action_target_id") == reading_book_id
                and "E2E Active Reading Book" in item["title"]
                for item in bsug["suggestions"]
            ), f"Expected bookshelf-log-today suggestion, got {bsug}"

            wsug_status, wsug = http_json(
                "GET", f"{ui_base}/api/suggestions?section=wants&date={today_str}"
            )
            assert wsug_status == 200
            assert any(
                item["id"] == "wants-reward-unlocked"
                and item.get("action_target_id") == want_id
                and "E2E Ergonomic Split Keyboard" in item["title"]
                for item in wsug["suggestions"]
            ), f"Expected wants-reward-unlocked suggestion, got {wsug}"

            # Unified Today Cockpit + live Suggestions
            cockpit_status, cockpit = http_json(
                "GET", f"{ui_base}/api/cockpit?date={today_str}"
            )
            assert cockpit_status == 200
            assert cockpit["score"]["score_pct"] > 0
            assert cockpit["score"]["sprints_beaten_today"] == 2
            assert cockpit["office_summary"]["completed_cycles"] == 2
            assert cockpit["checkin"]["mood_score"] == 4

            today_sug_status, today_sug = http_json(
                "GET",
                f"{ui_base}/api/suggestions?section=today&date={today_str}",
            )
            assert today_sug_status == 200
            assert len(today_sug["suggestions"]) >= 1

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
                    "GET",
                    f"{ui_base}/api/suggestions?section={section}&date={today_str}",
                )
                assert s_status == 200
                assert s_body["section"] == section
                assert len(s_body["suggestions"]) >= 1

            session1_analytics = verify_phase4_analytics(ui_base, today_str)

            print(
                "[PASS] Session 1: Vite UI, /api proxy, Phase 2-4 endpoints, multi-horizon analytics, and 7-section live suggestions verified."
            )

        print("[PASS] Session 1 teardown: API & UI ports closed with zero orphans.")

        # Session 2: restart against same e2e.db and assert full Phase 2-4 persistence
        with running_stack(e2e_db) as ui_base:
            s2_health_status, s2_health = http_json("GET", f"{ui_base}/api/health")
            assert s2_health_status == 200
            assert s2_health["schema_version"] == 4

            _, persisted_settings = http_json("GET", f"{ui_base}/api/settings")
            assert persisted_settings["theme"] == "light"
            assert persisted_settings["accent_color"] == "#10b981"
            assert persisted_settings["office_target_hours"] == 6
            assert persisted_settings["office_notifications_enabled"] is True

            _, pillars_payload = http_json("GET", f"{ui_base}/api/pillars")
            pillar_names = [item["name"] for item in pillars_payload["pillars"]]
            assert "Creative Arts" in pillar_names

            _, persisted_sprints = http_json(
                "GET", f"{ui_base}/api/tasks?sprint_only=1"
            )
            sprint_matches = [
                item
                for item in persisted_sprints["tasks"]
                if item["id"] == sprint_task_id
            ]
            assert len(sprint_matches) == 1
            assert sprint_matches[0]["is_completed"] is True
            assert sprint_matches[0]["beat_timebox"] is True

            _, persisted_habits = http_json(
                "GET", f"{ui_base}/api/habits?date={today_str}"
            )
            habit_matches = [
                item
                for item in persisted_habits["habits"]
                if item["id"] == habit_id
            ]
            assert len(habit_matches) == 1
            assert habit_matches[0]["streak_freezes"] == 0
            assert habit_matches[0]["today_status"] == "completed"
            assert habit_matches[0]["week_effective"] == 2

            _, persisted_office = http_json(
                "GET", f"{ui_base}/api/focus/office-summary?date={today_str}"
            )
            assert persisted_office["office_summary"]["completed_cycles"] == 2
            assert persisted_office["office_summary"]["logged_work_minutes"] == 100

            _, persisted_cockpit = http_json(
                "GET", f"{ui_base}/api/cockpit?date={today_str}"
            )
            assert persisted_cockpit["checkin"]["mood_score"] == 4
            assert persisted_cockpit["checkin"]["energy_score"] == 5
            assert persisted_cockpit["checkin"]["reflection"] == "E2E verified"
            assert persisted_cockpit["score"]["sprints_beaten_today"] == 2
            assert persisted_cockpit["office_summary"]["completed_cycles"] == 2

            _, persisted_goals = http_json(
                "GET", f"{ui_base}/api/goals?date={today_str}"
            )
            goal_by_id = {item["id"]: item for item in persisted_goals["goals"]}
            assert sprint_goal_id in goal_by_id
            assert goal_by_id[sprint_goal_id]["progress_pct"] == 50
            assert goal_by_id[sprint_goal_id]["milestones_completed"] == 1
            assert goal_by_id[sprint_goal_id]["milestones_total"] == 2
            assert goal_by_id[sprint_goal_id]["is_sprint_50"] is True
            assert goal_by_id[sprint_goal_id]["beat_timebox"] is True
            assert goal_by_id[sprint_goal_id]["sprints_beaten_count"] == 1
            assert reward_goal_id in goal_by_id
            assert goal_by_id[reward_goal_id]["status"] == "completed"
            assert goal_by_id[reward_goal_id]["progress_pct"] == 100

            _, persisted_books = http_json(
                "GET", f"{ui_base}/api/books?date={today_str}"
            )
            book_by_id = {item["id"]: item for item in persisted_books["books"]}
            assert completed_book_id in book_by_id
            assert book_by_id[completed_book_id]["status"] == "completed"
            assert book_by_id[completed_book_id]["current_page"] == 100
            assert book_by_id[completed_book_id]["total_pages"] == 100
            assert book_by_id[completed_book_id]["progress_pct"] == 100
            assert book_by_id[completed_book_id]["logs_count"] == 2
            assert reading_book_id in book_by_id
            assert book_by_id[reading_book_id]["status"] == "reading"
            assert book_by_id[reading_book_id]["current_page"] == 20
            assert book_by_id[reading_book_id]["total_pages"] == 200
            assert book_by_id[reading_book_id]["rating"] == 5
            assert book_by_id[reading_book_id]["takeaways"] == reading_takeaway

            _, persisted_wants = http_json(
                "GET", f"{ui_base}/api/wants?date={today_str}"
            )
            want_by_id = {item["id"]: item for item in persisted_wants["wants"]}
            assert want_id in want_by_id
            assert want_by_id[want_id]["status"] == "waiting"
            assert want_by_id[want_id]["is_cooling_off_complete"] is True
            assert want_by_id[want_id]["is_reward_unlocked"] is True
            assert want_by_id[want_id]["is_ready_to_buy"] is True
            assert want_by_id[want_id]["reward_goal_id"] == reward_goal_id

            session2_analytics = verify_phase4_analytics(ui_base, today_str)
            for horizon in (
                "daily",
                "weekly",
                "monthly",
                "yearly",
                "progress_suggestions",
            ):
                assert session2_analytics[horizon] == session1_analytics[horizon], (
                    f"Phase 4 {horizon} analytics changed across restart."
                )

            print(
                "[PASS] Session 2: Settings, Pillars, Sprints, Habits/Freezes, Office 50-10, Check-ins, Goals, Bookshelf, Wants, and Phase 4 Analytics persisted identically across restart."
            )

            backup_bundle = verify_phase5_backup_export_and_mutate(
                ui_base, today_str, session2_analytics
            )

        print("[PASS] Session 2 teardown: API & UI ports closed cleanly.")

        # Session 3: restart against same e2e.db and assert full backup restore parity
        with running_stack(e2e_db) as ui_base:
            s3_health_status, s3_health = http_json("GET", f"{ui_base}/api/health")
            assert s3_health_status == 200
            assert s3_health["schema_version"] == 4

            s3_exp_status, s3_snapshot, _ = http_json_allow_error(
                "GET", f"{ui_base}/api/backup/export"
            )
            assert s3_exp_status == 200
            original_snapshot = backup_bundle["snapshot"]
            assert s3_snapshot["app"] == "SOURAI"
            assert s3_snapshot["schema_version"] == 4
            assert set(s3_snapshot["data"].keys()) == set(CORE_TABLES)
            assert s3_snapshot["counts"] == original_snapshot["counts"], (
                f"Backup counts changed after restore+restart: "
                f"{s3_snapshot['counts']} != {original_snapshot['counts']}"
            )
            assert json.dumps(s3_snapshot["data"], sort_keys=True) == json.dumps(
                original_snapshot["data"], sort_keys=True
            ), "Restored backup data drifted across Session 3 restart."

            session3_analytics = verify_phase4_analytics(ui_base, today_str)
            expected_analytics = backup_bundle["session2_analytics"]
            for horizon in (
                "daily",
                "weekly",
                "monthly",
                "yearly",
                "progress_suggestions",
            ):
                assert session3_analytics[horizon] == expected_analytics[horizon], (
                    f"Phase 4 {horizon} analytics changed after restore+restart."
                )

            print(
                "[PASS] Session 3: Restored backup matched all 12 tables and all 4 analytics horizons across restart."
            )

        print("[PASS] Session 3 teardown: API & UI ports closed cleanly.")

        verify_phase5_templates(templates_db, today_str)

    print("[PASS] Full-stack SOURAI verification succeeded.")


if __name__ == "__main__":
    main()
