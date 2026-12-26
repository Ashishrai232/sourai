"""Integration tests for Phase 5 Backup/Restore, Rollback, Templates & Suggestions."""

from __future__ import annotations

import copy
import http.client
import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any
from unittest import mock

from backend.backup import CORE_TABLES
from backend.db import get_connection
from backend.server import SouraiHTTPServer, create_app_server


class _HTTPTestClient:
    """Thin urllib wrapper against a live ephemeral SouraiHTTPServer."""

    def __init__(self, base_url: str) -> None:
        self.base_url = base_url

    def request_raw(
        self,
        method: str,
        path: str,
        data: bytes | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, http.client.HTTPMessage, bytes]:
        """Send an HTTP request and return (status_code, headers, raw_body_bytes)."""
        req = urllib.request.Request(
            f"{self.base_url}{path}",
            data=data,
            headers=headers or {},
            method=method,
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, resp.headers, resp.read()
        except urllib.error.HTTPError as err:
            return err.code, err.headers, err.read()

    def request_json(
        self,
        method: str,
        path: str,
        body: Any = None,
    ) -> tuple[int, http.client.HTTPMessage, dict[str, Any]]:
        """Send an HTTP JSON request and return (status_code, headers, parsed_json)."""
        data: bytes | None = None
        headers: dict[str, str] = {}
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        status, resp_headers, raw = self.request_raw(
            method, path, data=data, headers=headers
        )
        parsed = json.loads(raw.decode("utf-8")) if raw else {}
        return status, resp_headers, parsed

    def request(
        self,
        method: str,
        path: str,
        body: Any = None,
    ) -> tuple[int, dict[str, Any]]:
        """Send an HTTP JSON request and return (status_code, parsed_json_body)."""
        status, _, parsed = self.request_json(method, path, body=body)
        return status, parsed

    def request_text(
        self,
        method: str,
        path: str,
        raw_body: str,
        content_type: str = "application/json",
    ) -> tuple[int, dict[str, Any]]:
        """Send a raw UTF-8 text body and return (status_code, parsed_json_body)."""
        data = raw_body.encode("utf-8")
        headers = {"Content-Type": content_type}
        status, _, raw = self.request_raw(method, path, data=data, headers=headers)
        parsed = json.loads(raw.decode("utf-8")) if raw else {}
        return status, parsed


def _start_test_server(
    db_path: Path,
) -> tuple[SouraiHTTPServer, threading.Thread, _HTTPTestClient]:
    """Start an ephemeral SouraiHTTPServer on localhost:0 bound to db_path."""
    server = create_app_server("127.0.0.1", 0, db_path=db_path, quiet=True)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    port = server.server_address[1]
    return server, thread, _HTTPTestClient(f"http://127.0.0.1:{port}")


class Phase5TestBase(unittest.TestCase):
    """Base test case managing a fresh on-disk SQLite DB and live HTTP server."""

    TEST_DATE = "2026-12-26"

    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp_dir.cleanup)
        self.db_path = Path(self.tmp_dir.name) / "phase5_backup_templates.db"
        self.server, self.thread, self.client = _start_test_server(self.db_path)
        self.addCleanup(self._stop_server)

    def _stop_server(self) -> None:
        if self.server is not None:
            self.server.shutdown()
            self.server.server_close()
            self.thread.join(timeout=2)
            self.server = None  # type: ignore[assignment]

    def _restart_server(self) -> None:
        self._stop_server()
        self.server, self.thread, self.client = _start_test_server(self.db_path)

    def _get_pillars(self, include_inactive: bool = False) -> list[dict[str, Any]]:
        suffix = "?include_inactive=1" if include_inactive else ""
        status, body = self.client.request("GET", f"/api/pillars{suffix}")
        self.assertEqual(status, 200)
        return body["pillars"]

    def _export_backup(self) -> tuple[http.client.HTTPMessage, dict[str, Any]]:
        status, headers, body = self.client.request_json("GET", "/api/backup/export")
        self.assertEqual(status, 200, f"Export failed: {status} {body}")
        return headers, body

    def _capture_analytics(self, target_date: str) -> dict[str, dict[str, Any]]:
        snapshots: dict[str, dict[str, Any]] = {}
        for range_name in ("daily", "weekly", "monthly", "yearly"):
            status, body = self.client.request(
                "GET", f"/api/analytics?range={range_name}&date={target_date}"
            )
            self.assertEqual(
                status, 200, f"Analytics {range_name} failed: {status} {body}"
            )
            cleaned = dict(body)
            cleaned.pop("query_ms", None)
            snapshots[range_name] = cleaned
        return snapshots

    def _seed_rich_state(self) -> dict[str, Any]:
        """Populate realistic records across all 12 core SQLite tables."""
        # 1. settings
        status, settings_body = self.client.request(
            "PATCH",
            "/api/settings",
            body={
                "theme": "light",
                "accent_color": "#0ea5e9",
                "sidebar_collapsed": True,
                "office_target_hours": 6,
                "office_work_minutes": 45,
                "office_break_minutes": 15,
                "office_notifications_enabled": True,
            },
        )
        self.assertEqual(status, 200, f"Settings update failed: {settings_body}")

        # 2. pillars (add custom pillar alongside seeded defaults)
        pillars = self._get_pillars()
        self.assertGreaterEqual(len(pillars), 1)
        work_pillar_id = pillars[3]["id"] if len(pillars) > 3 else pillars[0]["id"]
        mind_pillar_id = pillars[2]["id"] if len(pillars) > 2 else pillars[0]["id"]
        groom_pillar_id = pillars[0]["id"]

        status, cp_body = self.client.request(
            "POST",
            "/api/pillars",
            body={
                "name": "Creative Lab",
                "color": "#f97316",
                "icon": "flame",
                "is_active": True,
            },
        )
        self.assertEqual(status, 201, f"Custom pillar failed: {cp_body}")
        custom_pillar_id = cp_body["pillar"]["id"]

        # 3. goals (active + completed)
        status, g_active_body = self.client.request(
            "POST",
            "/api/goals",
            body={
                "title": "Ship Sourai Backup Suite",
                "description": "End-to-end portable JSON backup and templates.",
                "pillar_id": work_pillar_id,
                "status": "active",
                "target_date": "2027-01-15",
                "is_sprint_50": True,
                "metric_current": 3.5,
                "metric_target": 10.0,
                "metric_unit": "modules",
            },
        )
        self.assertEqual(status, 201, f"Active goal failed: {g_active_body}")
        active_goal_id = g_active_body["goal"]["id"]

        status, g_done_body = self.client.request(
            "POST",
            "/api/goals",
            body={
                "title": "Complete Deep Work Challenge",
                "description": "Hit 20 uninterrupted focus cycles.",
                "pillar_id": custom_pillar_id,
                "status": "completed",
                "progress_override": 100,
                "target_date": self.TEST_DATE,
            },
        )
        self.assertEqual(status, 201, f"Completed goal failed: {g_done_body}")
        done_goal_id = g_done_body["goal"]["id"]

        # 4. milestones (active + completed)
        status, m1_body = self.client.request(
            "POST",
            f"/api/goals/{active_goal_id}/milestones",
            body={"title": "Verify export headers", "sort_order": 1},
        )
        self.assertEqual(status, 201, f"Milestone 1 failed: {m1_body}")
        milestone_id = m1_body["milestone"]["id"]

        status, m2_body = self.client.request(
            "POST",
            f"/api/goals/{active_goal_id}/milestones",
            body={"title": "Verify rollback trigger", "sort_order": 2},
        )
        self.assertEqual(status, 201, f"Milestone 2 failed: {m2_body}")

        status, mt_body = self.client.request(
            "POST",
            f"/api/milestones/{milestone_id}/toggle",
            body={},
        )
        self.assertEqual(status, 200, f"Milestone toggle failed: {mt_body}")

        # 5. tasks (sprint task + completed standard task)
        status, t_sprint_body = self.client.request(
            "POST",
            "/api/tasks",
            body={
                "title": "Run backup integration suite",
                "notes": "Cover dry-run, rollback, and restart parity.",
                "pillar_id": work_pillar_id,
                "goal_id": active_goal_id,
                "priority": "urgent",
                "due_date": self.TEST_DATE,
                "scheduled_date": self.TEST_DATE,
                "is_sprint_50": True,
            },
        )
        self.assertEqual(status, 201, f"Sprint task failed: {t_sprint_body}")
        sprint_task_id = t_sprint_body["task"]["id"]

        status, t_std_body = self.client.request(
            "POST",
            "/api/tasks",
            body={
                "title": "Archive old notes",
                "notes": "Standard completed task.",
                "pillar_id": custom_pillar_id,
                "priority": "medium",
                "due_date": self.TEST_DATE,
                "scheduled_date": self.TEST_DATE,
                "estimated_minutes": 30,
            },
        )
        self.assertEqual(status, 201, f"Standard task failed: {t_std_body}")
        std_task_id = t_std_body["task"]["id"]

        status, _ = self.client.request(
            "POST",
            f"/api/tasks/{std_task_id}/toggle",
            body={"date": self.TEST_DATE},
        )
        self.assertEqual(status, 200)

        # 6. habits (grooming + standard)
        status, h_groom_body = self.client.request(
            "POST",
            "/api/habits",
            body={
                "title": "Morning SPF Routine",
                "description": "Cleanse and apply SPF 50.",
                "pillar_id": groom_pillar_id,
                "time_of_day": "morning",
                "weekly_target": 6,
                "streak_freezes": 2,
                "is_grooming": True,
            },
        )
        self.assertEqual(status, 201, f"Grooming habit failed: {h_groom_body}")
        groom_habit_id = h_groom_body["habit"]["id"]

        status, h_read_body = self.client.request(
            "POST",
            "/api/habits",
            body={
                "title": "Evening Reading Block",
                "description": "20 pages before sleep.",
                "pillar_id": mind_pillar_id,
                "time_of_day": "evening",
                "weekly_target": 5,
                "streak_freezes": 2,
                "is_grooming": False,
            },
        )
        self.assertEqual(status, 201, f"Reading habit failed: {h_read_body}")
        read_habit_id = h_read_body["habit"]["id"]

        # 7. habit_logs (completed + freeze)
        status, _ = self.client.request(
            "POST",
            f"/api/habits/{groom_habit_id}/log",
            body={"date": self.TEST_DATE, "status": "completed", "toggle": False},
        )
        self.assertEqual(status, 200)

        status, _ = self.client.request(
            "POST",
            f"/api/habits/{read_habit_id}/log",
            body={"date": self.TEST_DATE, "status": "freeze", "toggle": False},
        )
        self.assertEqual(status, 200)

        # 8. focus_sessions (Office 50-10 + sprint_50 with notes & break_minutes)
        status, fs_office_body = self.client.request(
            "POST",
            "/api/focus-sessions",
            body={
                "mode": "office_50_10",
                "label": "Office Deep Block #1",
                "task_id": sprint_task_id,
                "goal_id": active_goal_id,
                "planned_minutes": 50,
                "actual_seconds": 3000,
                "is_office_cycle": True,
                "session_date": self.TEST_DATE,
                "notes": "Zero distractions during block.",
                "break_minutes": 10,
            },
        )
        self.assertEqual(status, 201, f"Office focus session failed: {fs_office_body}")

        status, fs_sprint_body = self.client.request(
            "POST",
            "/api/focus-sessions",
            body={
                "mode": "sprint_50",
                "label": "Fast Sprint Finish",
                "goal_id": active_goal_id,
                "planned_minutes": 50,
                "actual_seconds": 2520,
                "session_date": self.TEST_DATE,
                "notes": "Beat the clock by 8m.",
                "break_minutes": 5,
            },
        )
        self.assertEqual(status, 201, f"Sprint focus session failed: {fs_sprint_body}")

        # 9. books
        status, book_body = self.client.request(
            "POST",
            "/api/books",
            body={
                "title": "Designing Data-Intensive Applications",
                "author": "Martin Kleppmann",
                "status": "reading",
                "total_pages": 616,
                "current_page": 120,
                "pillar_id": mind_pillar_id,
                "cover_color": "#14b8a6",
                "started_date": "2026-12-10",
            },
        )
        self.assertEqual(status, 201, f"Book creation failed: {book_body}")
        book_id = book_body["book"]["id"]

        # 10. book_logs
        status, bl_body = self.client.request(
            "POST",
            f"/api/books/{book_id}/progress",
            body={
                "delta_pages": 32,
                "date": self.TEST_DATE,
                "note": "Transactions and isolation chapter.",
            },
        )
        self.assertEqual(status, 200, f"Book log failed: {bl_body}")

        # 11. wants (with reward_goal_id)
        status, want_body = self.client.request(
            "POST",
            "/api/wants",
            body={
                "title": "Mechanical Keyboard Upgrade",
                "category": "workspace",
                "pillar_id": custom_pillar_id,
                "estimated_cost": 189.50,
                "currency": "USD",
                "priority": "high",
                "why_note": "Tactile upgrade unlocked after shipping v1.",
                "cooling_off_date": "2027-01-10",
                "status": "waiting",
                "reward_goal_id": done_goal_id,
            },
        )
        self.assertEqual(status, 201, f"Want creation failed: {want_body}")
        want_id = want_body["want"]["id"]

        # 12. daily_checkins
        status, checkin_body = self.client.request(
            "PUT",
            f"/api/checkins/{self.TEST_DATE}",
            body={
                "mood_score": 5,
                "energy_score": 4,
                "reflection": "Strong shipping momentum today.",
            },
        )
        self.assertEqual(status, 200, f"Check-in failed: {checkin_body}")

        return {
            "custom_pillar_id": custom_pillar_id,
            "active_goal_id": active_goal_id,
            "done_goal_id": done_goal_id,
            "milestone_id": milestone_id,
            "sprint_task_id": sprint_task_id,
            "std_task_id": std_task_id,
            "groom_habit_id": groom_habit_id,
            "read_habit_id": read_habit_id,
            "book_id": book_id,
            "want_id": want_id,
        }


class Phase5BackupTests(Phase5TestBase):
    """Verify backup export, dry-run preview, restart parity, rollback, and v1 compat."""

    def test_export_headers_and_all_12_tables(self) -> None:
        self._seed_rich_state()
        headers, snapshot = self._export_backup()

        disposition = headers.get("Content-Disposition") or ""
        self.assertIn('attachment; filename="sourai-backup-', disposition)
        self.assertTrue(disposition.endswith('.json"'), f"Unexpected: {disposition}")
        self.assertEqual(headers.get("Cache-Control"), "no-store")
        expose = headers.get("Access-Control-Expose-Headers") or ""
        self.assertIn("Content-Disposition", expose)

        self.assertEqual(snapshot["app"], "SOURAI")
        self.assertEqual(snapshot["schema_version"], 4)
        self.assertIsInstance(snapshot["exported_at"], str)
        self.assertTrue(snapshot["exported_at"])

        data = snapshot["data"]
        counts = snapshot["counts"]
        self.assertEqual(set(data.keys()), set(CORE_TABLES))
        self.assertEqual(len(CORE_TABLES), 12)
        for table in CORE_TABLES:
            self.assertEqual(counts[table], len(data[table]))
            self.assertGreaterEqual(counts[table], 1, f"Table {table} was empty")

        self.assertEqual(data["settings"][0]["theme"], "light")
        self.assertEqual(data["settings"][0]["office_notifications_enabled"], 1)
        self.assertEqual(data["books"][0]["cover_color"], "#14b8a6")
        self.assertIsNotNone(data["wants"][0]["reward_goal_id"])
        self.assertTrue(
            any(row["status"] == "freeze" for row in data["habit_logs"])
        )
        self.assertTrue(
            any(row["is_office_cycle"] == 1 for row in data["focus_sessions"])
        )

    def test_dry_run_preview_does_not_mutate_db(self) -> None:
        seeded = self._seed_rich_state()
        _, original = self._export_backup()

        status, preview = self.client.request(
            "POST", "/api/backup/import?dry_run=1", body=original
        )
        self.assertEqual(status, 200, f"Dry-run failed: {preview}")
        self.assertTrue(preview["valid"])
        self.assertTrue(preview["dry_run"])
        self.assertEqual(preview["mode"], "replace")
        self.assertEqual(preview["schema_version"], 4)
        self.assertEqual(preview["counts"], original["counts"])
        self.assertEqual(preview["errors"], [])

        # Mutate a task, then dry-run the old backup and verify no revert occurs.
        p_status, _ = self.client.request(
            "PATCH",
            f"/api/tasks/{seeded['sprint_task_id']}",
            body={"title": "Mutated Task Title"},
        )
        self.assertEqual(p_status, 200)
        _, mutated = self._export_backup()
        self.assertNotEqual(mutated["data"]["tasks"], original["data"]["tasks"])

        status2, preview2 = self.client.request(
            "POST", "/api/backup/import?dry_run=1", body=original
        )
        self.assertEqual(status2, 200)
        self.assertTrue(preview2["valid"])
        self.assertTrue(preview2["dry_run"])
        self.assertEqual(preview2["counts"], original["counts"])

        _, after_dry_run = self._export_backup()
        self.assertEqual(after_dry_run["data"], mutated["data"])

    def test_wipe_mutate_restore_and_restart_analytics_parity(self) -> None:
        seeded = self._seed_rich_state()
        _, original = self._export_backup()
        original_analytics = self._capture_analytics(self.TEST_DATE)

        # Mutate settings, delete task/book/habit, and insert junk records.
        self.assertEqual(
            self.client.request(
                "PATCH",
                "/api/settings",
                body={
                    "theme": "dark",
                    "accent_color": "#ef4444",
                    "office_target_hours": 3,
                    "office_notifications_enabled": False,
                },
            )[0],
            200,
        )
        self.assertEqual(
            self.client.request("DELETE", f"/api/tasks/{seeded['std_task_id']}")[0],
            200,
        )
        self.assertEqual(
            self.client.request("DELETE", f"/api/books/{seeded['book_id']}")[0],
            200,
        )
        self.assertEqual(
            self.client.request("DELETE", f"/api/habits/{seeded['read_habit_id']}")[0],
            200,
        )
        self.assertEqual(
            self.client.request(
                "POST", "/api/tasks", body={"title": "Junk Task", "priority": "low"}
            )[0],
            201,
        )
        self.assertEqual(
            self.client.request(
                "POST", "/api/habits", body={"title": "Junk Habit"}
            )[0],
            201,
        )
        self.assertEqual(
            self.client.request(
                "POST",
                "/api/books",
                body={"title": "Junk Book", "author": "Nobody", "total_pages": 50},
            )[0],
            201,
        )
        self.assertEqual(
            self.client.request(
                "PUT",
                "/api/checkins/2026-12-20",
                body={"mood_score": 1, "energy_score": 1, "reflection": "junk"},
            )[0],
            200,
        )

        _, mutated = self._export_backup()
        self.assertNotEqual(mutated["data"], original["data"])
        self.assertNotEqual(
            self._capture_analytics(self.TEST_DATE)["daily"],
            original_analytics["daily"],
        )

        # Restore original snapshot.
        r_status, restored = self.client.request(
            "POST", "/api/backup/import", body=original
        )
        self.assertEqual(r_status, 200, f"Restore failed: {restored}")
        self.assertTrue(restored["valid"])
        self.assertFalse(restored["dry_run"])
        self.assertTrue(restored["restored"])
        self.assertEqual(restored["mode"], "replace")
        self.assertEqual(restored["counts"], original["counts"])
        self.assertEqual(
            restored["total_rows"], sum(original["counts"].values())
        )
        self.assertTrue(restored["restored_at"])

        # Stop and restart server against the exact same SQLite file.
        self._restart_server()

        _, after_restart = self._export_backup()
        self.assertEqual(after_restart["counts"], original["counts"])
        for table in CORE_TABLES:
            self.assertEqual(
                after_restart["data"][table],
                original["data"][table],
                f"Mismatch in table '{table}' after restore + restart",
            )

        restored_analytics = self._capture_analytics(self.TEST_DATE)
        for range_name in ("daily", "weekly", "monthly", "yearly"):
            self.assertEqual(
                restored_analytics[range_name],
                original_analytics[range_name],
                f"Analytics '{range_name}' mismatch after restore + restart",
            )

    def test_validation_rejections_and_atomic_rollback(self) -> None:
        self._seed_rich_state()
        _, baseline = self._export_backup()

        def mutate(fn: Any) -> dict[str, Any]:
            clone = copy.deepcopy(baseline)
            fn(clone)
            return clone

        bad_cases: list[tuple[str, dict[str, Any]]] = [
            ("wrong_app", mutate(lambda p: p.__setitem__("app", "OTHER"))),
            (
                "future_schema_version",
                mutate(lambda p: p.__setitem__("schema_version", 99)),
            ),
            (
                "bool_schema_version",
                mutate(lambda p: p.__setitem__("schema_version", True)),
            ),
            (
                "zero_schema_version",
                mutate(lambda p: p.__setitem__("schema_version", 0)),
            ),
            (
                "missing_required_table",
                mutate(lambda p: p["data"].pop("tasks")),
            ),
            (
                "unknown_extra_table",
                mutate(lambda p: p["data"].__setitem__("rogue_table", [])),
            ),
            (
                "unknown_column",
                mutate(lambda p: p["data"]["tasks"][0].__setitem__("extra_col", 1)),
            ),
            (
                "invalid_theme_enum",
                mutate(lambda p: p["data"]["settings"][0].__setitem__("theme", "neon")),
            ),
            (
                "invalid_hex_color",
                mutate(
                    lambda p: p["data"]["pillars"][0].__setitem__(
                        "color", "not-a-hex"
                    )
                ),
            ),
            (
                "invalid_iso_date",
                mutate(
                    lambda p: p["data"]["tasks"][0].__setitem__(
                        "due_date", "2026-02-30"
                    )
                ),
            ),
            (
                "bool_in_int_field",
                mutate(
                    lambda p: p["data"]["settings"][0].__setitem__(
                        "office_target_hours", True
                    )
                ),
            ),
            (
                "duplicate_id",
                mutate(
                    lambda p: p["data"]["tasks"].append(
                        copy.deepcopy(p["data"]["tasks"][0])
                    )
                ),
            ),
            (
                "duplicate_habit_log_key",
                mutate(
                    lambda p: p["data"]["habit_logs"].append(
                        {
                            **copy.deepcopy(p["data"]["habit_logs"][0]),
                            "id": 9999,
                        }
                    )
                ),
            ),
            (
                "duplicate_checkin_date",
                mutate(
                    lambda p: p["data"]["daily_checkins"].append(
                        {
                            **copy.deepcopy(p["data"]["daily_checkins"][0]),
                            "id": 9999,
                        }
                    )
                ),
            ),
            (
                "zero_active_pillars",
                mutate(
                    lambda p: [
                        row.__setitem__("is_active", 0)
                        for row in p["data"]["pillars"]
                    ]
                ),
            ),
            (
                "invalid_settings_id",
                mutate(lambda p: p["data"]["settings"][0].__setitem__("id", 2)),
            ),
            (
                "two_settings_rows",
                mutate(
                    lambda p: p["data"]["settings"].append(
                        {**copy.deepcopy(p["data"]["settings"][0]), "id": 2}
                    )
                ),
            ),
            (
                "dangling_fk_tasks_pillar",
                mutate(
                    lambda p: p["data"]["tasks"][0].__setitem__("pillar_id", 9999)
                ),
            ),
            (
                "dangling_fk_book_logs_book",
                mutate(
                    lambda p: p["data"]["book_logs"][0].__setitem__("book_id", 9999)
                ),
            ),
            (
                "dangling_fk_milestones_goal",
                mutate(
                    lambda p: p["data"]["milestones"][0].__setitem__("goal_id", 9999)
                ),
            ),
        ]

        for case_name, bad_payload in bad_cases:
            with self.subTest(case=case_name):
                status, body = self.client.request(
                    "POST", "/api/backup/import", body=bad_payload
                )
                self.assertEqual(status, 400, f"{case_name}: {status} {body}")
                self.assertIs(body.get("valid"), False)
                self.assertIsInstance(body.get("errors"), list)
                self.assertGreaterEqual(len(body["errors"]), 1)

                _, current = self._export_backup()
                self.assertEqual(
                    current["data"],
                    baseline["data"],
                    f"DB mutated after rejected case '{case_name}'",
                )

        # NaN / Infinity float values serialized as literal JSON tokens.
        for case_name, mutator in (
            (
                "nan_want_cost",
                lambda p: p["data"]["wants"][0].__setitem__(
                    "estimated_cost", float("nan")
                ),
            ),
            (
                "inf_goal_metric",
                lambda p: p["data"]["goals"][0].__setitem__(
                    "metric_current", float("inf")
                ),
            ),
        ):
            with self.subTest(case=case_name):
                payload = mutate(mutator)
                raw_json = json.dumps(payload, allow_nan=True)
                status, body = self.client.request_text(
                    "POST", "/api/backup/import", raw_json
                )
                self.assertEqual(status, 400, f"{case_name}: {status} {body}")
                self.assertIs(body.get("valid"), False)
                self.assertGreaterEqual(len(body.get("errors", [])), 1)
                self.assertEqual(self._export_backup()[1]["data"], baseline["data"])

        # Malformed non-JSON body.
        bad_status, bad_body = self.client.request_text(
            "POST", "/api/backup/import", "{not valid json"
        )
        self.assertEqual(bad_status, 400)
        self.assertEqual(bad_body.get("error"), "invalid_json")
        self.assertEqual(self._export_backup()[1]["data"], baseline["data"])

        # Non-object JSON body.
        arr_status, arr_body = self.client.request_text(
            "POST", "/api/backup/import", "[1, 2, 3]"
        )
        self.assertEqual(arr_status, 400)
        self.assertEqual(arr_body.get("error"), "invalid_json")
        self.assertEqual(self._export_backup()[1]["data"], baseline["data"])

        # Oversized body (413) with patched limit so test is instant.
        with mock.patch("backend.routes_backup.MAX_BACKUP_BODY_BYTES", 128):
            big_status, big_body = self.client.request_text(
                "POST",
                "/api/backup/import",
                json.dumps({"app": "SOURAI", "pad": "x" * 200}),
            )
        self.assertEqual(big_status, 413)
        self.assertEqual(big_body.get("error"), "payload_too_large")
        self.assertEqual(self._export_backup()[1]["data"], baseline["data"])

        # Mid-transaction SQLite error rollback after DELETE_ORDER + 11 tables inserted.
        replacement = copy.deepcopy(baseline)
        replacement["data"]["settings"][0]["accent_color"] = "#10b981"
        replacement["data"]["tasks"][0]["title"] = "Should Roll Back"

        conn = get_connection(self.db_path)
        try:
            with conn:
                conn.execute(
                    """
                    CREATE TRIGGER fail_daily_checkins_insert
                    BEFORE INSERT ON daily_checkins
                    BEGIN
                        SELECT RAISE(ABORT, 'simulated mid-tx failure');
                    END
                    """
                )
        finally:
            conn.close()

        tx_status, tx_body = self.client.request(
            "POST", "/api/backup/import", body=replacement
        )
        self.assertEqual(tx_status, 400, f"Expected rollback 400: {tx_body}")
        self.assertIs(tx_body.get("valid"), False)
        self.assertTrue(
            any("simulated mid-tx failure" in err for err in tx_body.get("errors", [])),
            f"Unexpected errors: {tx_body}",
        )

        # Confirm full atomic rollback preserved every single baseline row.
        _, after_rollback = self._export_backup()
        self.assertEqual(after_rollback["data"], baseline["data"])

        # Remove trigger and confirm replacement succeeds afterwards.
        conn = get_connection(self.db_path)
        try:
            with conn:
                conn.execute("DROP TRIGGER fail_daily_checkins_insert")
        finally:
            conn.close()

        ok_status, ok_body = self.client.request(
            "POST", "/api/backup/import", body=replacement
        )
        self.assertEqual(ok_status, 200, f"Post-trigger restore failed: {ok_body}")
        self.assertTrue(ok_body["restored"])
        self.assertEqual(
            self._export_backup()[1]["data"]["settings"][0]["accent_color"],
            "#10b981",
        )

    def test_v1_backward_compatibility_defaults_and_warnings(self) -> None:
        self._seed_rich_state()
        _, v4_snapshot = self._export_backup()

        v1_data = copy.deepcopy(v4_snapshot["data"])
        v1_data["settings"][0].pop("office_notifications_enabled", None)
        for row in v1_data["focus_sessions"]:
            row.pop("notes", None)
            row.pop("break_minutes", None)
        for row in v1_data["goals"]:
            row.pop("progress_override", None)
            row.pop("metric_current", None)
            row.pop("metric_target", None)
            row.pop("metric_unit", None)
        for row in v1_data["books"]:
            row.pop("cover_color", None)
        v1_data.pop("book_logs", None)

        v1_counts = {t: len(rows) for t, rows in v1_data.items()}
        v1_payload = {
            "app": "SOURAI",
            "schema_version": 1,
            "exported_at": v4_snapshot["exported_at"],
            "counts": v1_counts,
            "data": v1_data,
        }

        # Mutate current DB so dry-run non-mutation is also proven.
        self.assertEqual(
            self.client.request(
                "PATCH", "/api/settings", body={"accent_color": "#a855f7"}
            )[0],
            200,
        )

        d_status, dry = self.client.request(
            "POST", "/api/backup/import?dry_run=1", body=v1_payload
        )
        self.assertEqual(d_status, 200, f"v1 dry-run failed: {dry}")
        self.assertTrue(dry["valid"])
        self.assertTrue(dry["dry_run"])
        self.assertEqual(dry["schema_version"], 1)
        self.assertGreaterEqual(len(dry["warnings"]), 2)
        self.assertTrue(
            any("book_logs" in w for w in dry["warnings"]),
            f"Expected book_logs warning: {dry['warnings']}",
        )
        self.assertEqual(
            self._export_backup()[1]["data"]["settings"][0]["accent_color"],
            "#a855f7",
        )

        r_status, restored = self.client.request(
            "POST", "/api/backup/import", body=v1_payload
        )
        self.assertEqual(r_status, 200, f"v1 restore failed: {restored}")
        self.assertTrue(restored["valid"])
        self.assertTrue(restored["restored"])
        self.assertEqual(restored["schema_version"], 1)
        self.assertEqual(restored["current_schema_version"], 4)
        self.assertGreaterEqual(len(restored["warnings"]), 2)

        # Verify sane schema defaults directly in SQLite.
        conn = get_connection(self.db_path)
        try:
            s_row = conn.execute(
                "SELECT office_notifications_enabled, accent_color FROM settings WHERE id = 1"
            ).fetchone()
            self.assertEqual(int(s_row["office_notifications_enabled"]), 0)
            self.assertEqual(s_row["accent_color"], "#0ea5e9")

            fs_rows = conn.execute(
                "SELECT notes, break_minutes FROM focus_sessions"
            ).fetchall()
            self.assertGreaterEqual(len(fs_rows), 1)
            for row in fs_rows:
                self.assertEqual(row["notes"], "")
                self.assertEqual(int(row["break_minutes"]), 0)

            goal_rows = conn.execute(
                "SELECT progress_override, metric_current, metric_target, metric_unit FROM goals"
            ).fetchall()
            self.assertGreaterEqual(len(goal_rows), 1)
            for row in goal_rows:
                self.assertIsNone(row["progress_override"])
                self.assertIsNone(row["metric_current"])
                self.assertIsNone(row["metric_target"])
                self.assertEqual(row["metric_unit"], "")

            book_rows = conn.execute("SELECT cover_color FROM books").fetchall()
            self.assertGreaterEqual(len(book_rows), 1)
            for row in book_rows:
                self.assertEqual(row["cover_color"], "#6366f1")

            bl_count = int(
                conn.execute("SELECT COUNT(*) FROM book_logs").fetchone()[0]
            )
            self.assertEqual(bl_count, 0)
        finally:
            conn.close()

        # Re-exporting now yields a current v4 snapshot with book_logs: [].
        _, reexported = self._export_backup()
        self.assertEqual(reexported["schema_version"], 4)
        self.assertEqual(reexported["data"]["book_logs"], [])
        self.assertEqual(reexported["counts"]["book_logs"], 0)


class Phase5TemplatesAndSuggestionsTests(Phase5TestBase):
    """Verify optional starter templates, idempotency, pillar fallback, and suggestions."""

    def _get_suggestions(self, section: str) -> dict[str, dict[str, Any]]:
        status, body = self.client.request(
            "GET", f"/api/suggestions?section={section}&date={self.TEST_DATE}"
        )
        self.assertEqual(status, 200, f"Suggestions failed for {section}: {body}")
        return {item["id"]: item for item in body["suggestions"]}

    def test_zero_state_templates_and_suggestions_lifecycle(self) -> None:
        # Fresh DB must NOT auto-seed starter templates.
        _, initial_export = self._export_backup()
        for table in ("habits", "tasks", "goals", "milestones", "books", "wants"):
            self.assertEqual(
                initial_export["counts"][table],
                0,
                f"Fresh DB unexpectedly seeded '{table}'",
            )

        status, tpl_body = self.client.request(
            "GET", f"/api/templates?date={self.TEST_DATE}"
        )
        self.assertEqual(status, 200, f"GET /api/templates failed: {tpl_body}")
        self.assertEqual(tpl_body["date"], self.TEST_DATE)
        self.assertEqual(tpl_body["total_packs"], 3)
        self.assertEqual(tpl_body["applied_packs"], 0)
        packs_by_id = {p["id"]: p for p in tpl_body["packs"]}
        self.assertEqual(
            set(packs_by_id.keys()),
            {"grooming_daily", "office_sprint_starter", "mind_reading_starter"},
        )
        for pack in tpl_body["packs"]:
            self.assertEqual(pack["items_existing"], 0)
            self.assertIs(pack["is_applied"], False)

        # Zero-state suggestions include Phase 5 backup & template intents.
        today_sugs = self._get_suggestions("today")
        self.assertIn("today-starter-templates", today_sugs)
        self.assertEqual(
            today_sugs["today-starter-templates"]["action_intent"],
            "open_templates",
        )

        habits_sugs = self._get_suggestions("habits")
        self.assertIn("habits-starter-templates", habits_sugs)
        self.assertEqual(
            habits_sugs["habits-starter-templates"]["action_intent"],
            "open_templates",
        )

        settings_sugs = self._get_suggestions("settings")
        self.assertIn("settings-json-backup", settings_sugs)
        self.assertEqual(
            settings_sugs["settings-json-backup"]["action_intent"],
            "open_backup",
        )
        self.assertIn("settings-starter-templates", settings_sugs)
        self.assertEqual(
            settings_sugs["settings-starter-templates"]["action_intent"],
            "open_templates",
        )

        # Single-pack apply creates 6 grooming habits and marks pack applied.
        a_status, applied = self.client.request(
            "POST",
            "/api/templates/apply",
            body={"pack_id": "grooming_daily", "date": self.TEST_DATE},
        )
        self.assertEqual(a_status, 200, f"Single apply failed: {applied}")
        self.assertEqual(applied["applied_pack_ids"], ["grooming_daily"])
        self.assertEqual(applied["created"]["habits"], 6)
        self.assertEqual(applied["created_total"], 6)
        self.assertEqual(applied["skipped_total"], 0)
        applied_packs = {p["id"]: p for p in applied["packs"]}
        self.assertIs(applied_packs["grooming_daily"]["is_applied"], True)
        self.assertIs(applied_packs["office_sprint_starter"]["is_applied"], False)
        self.assertIs(applied_packs["mind_reading_starter"]["is_applied"], False)

        # Second apply is strictly idempotent.
        a2_status, applied_again = self.client.request(
            "POST",
            "/api/templates/apply",
            body={"pack_id": "grooming_daily", "date": self.TEST_DATE},
        )
        self.assertEqual(a2_status, 200)
        self.assertEqual(applied_again["created_total"], 0)
        self.assertEqual(applied_again["skipped"]["habits"], 6)
        self.assertEqual(applied_again["skipped_total"], 6)

        # Starter-template suggestions disappear once habits exist; backup remains.
        self.assertNotIn("today-starter-templates", self._get_suggestions("today"))
        self.assertNotIn("habits-starter-templates", self._get_suggestions("habits"))
        post_settings_sugs = self._get_suggestions("settings")
        self.assertIn("settings-json-backup", post_settings_sugs)
        self.assertNotIn("settings-starter-templates", post_settings_sugs)

    def test_apply_all_cross_entity_linkage_and_idempotency(self) -> None:
        # Install grooming first, then apply_all to verify partial skip + full install.
        self.assertEqual(
            self.client.request(
                "POST",
                "/api/templates/apply",
                body={"pack_id": "grooming_daily", "date": self.TEST_DATE},
            )[0],
            200,
        )

        status, res = self.client.request(
            "POST",
            "/api/templates/apply",
            body={"apply_all": True, "date": self.TEST_DATE},
        )
        self.assertEqual(status, 200, f"apply_all failed: {res}")
        self.assertEqual(res["skipped"]["habits"], 6)
        self.assertEqual(res["skipped_total"], 6)
        self.assertEqual(res["created"]["habits"], 1)
        self.assertEqual(res["created"]["goals"], 2)
        self.assertEqual(res["created"]["milestones"], 6)
        self.assertEqual(res["created"]["tasks"], 3)
        self.assertEqual(res["created"]["books"], 2)
        self.assertEqual(res["created"]["wants"], 1)
        self.assertEqual(res["created_total"], 15)
        self.assertTrue(all(p["is_applied"] is True for p in res["packs"]))

        # Verify cross-entity foreign keys and book statuses.
        _, snap = self._export_backup()
        data = snap["data"]
        goals_by_title = {g["title"]: g for g in data["goals"]}
        office_goal = goals_by_title["Build a 5-hour Office 50-10 deep work streak"]
        reading_goal = goals_by_title["Read 12 high-impact books this year"]

        tasks_by_title = {t["title"]: t for t in data["tasks"]}
        sprint_task = tasks_by_title["Clear top priority deep-work block"]
        self.assertIsNotNone(sprint_task["goal_id"])
        self.assertEqual(sprint_task["goal_id"], office_goal["id"])

        wants_by_title = {w["title"]: w for w in data["wants"]}
        reading_want = wants_by_title["Minimalist desk reading lamp"]
        self.assertIsNotNone(reading_want["reward_goal_id"])
        self.assertEqual(reading_want["reward_goal_id"], reading_goal["id"])

        books_by_title = {b["title"]: b for b in data["books"]}
        for title in ("Atomic Habits", "Deep Work"):
            self.assertIn(title, books_by_title)
            self.assertEqual(books_by_title[title]["status"], "to_read")

        # Calling apply_all again creates 0 rows and skips all 21 items.
        s2, res2 = self.client.request(
            "POST",
            "/api/templates/apply",
            body={"apply_all": True, "date": self.TEST_DATE},
        )
        self.assertEqual(s2, 200)
        self.assertEqual(res2["created_total"], 0)
        self.assertEqual(res2["skipped_total"], 21)

    def test_template_validation_and_custom_pillar_fallback(self) -> None:
        invalid_apply_payloads: list[tuple[str, dict[str, Any]]] = [
            ("missing_selector", {}),
            ("unknown_pack_id", {"pack_id": "unknown_pack"}),
            ("empty_pack_ids", {"pack_ids": []}),
            ("invalid_date", {"pack_id": "grooming_daily", "date": "2026-02-30"}),
        ]
        for case_name, payload in invalid_apply_payloads:
            with self.subTest(case=case_name):
                status, body = self.client.request(
                    "POST", "/api/templates/apply", body=payload
                )
                self.assertEqual(status, 400, f"{case_name}: {status} {body}")
                self.assertEqual(body.get("error"), "validation_error")

        bad_get_status, bad_get_body = self.client.request(
            "GET", "/api/templates?date=2026-02-30"
        )
        self.assertEqual(bad_get_status, 400)
        self.assertEqual(bad_get_body.get("error"), "validation_error")

        # Replace all default pillars with a single custom pillar.
        default_pillars = self._get_pillars(include_inactive=True)
        cp_status, cp_body = self.client.request(
            "POST",
            "/api/pillars",
            body={"name": "Custom Focus", "color": "#22c55e", "icon": "target"},
        )
        self.assertEqual(cp_status, 201, f"Custom pillar create failed: {cp_body}")
        custom_pillar_id = cp_body["pillar"]["id"]

        for pillar in default_pillars:
            del_status, del_body = self.client.request(
                "DELETE", f"/api/pillars/{pillar['id']}"
            )
            self.assertEqual(
                del_status, 200, f"Delete pillar {pillar['id']} failed: {del_body}"
            )

        remaining = self._get_pillars(include_inactive=True)
        self.assertEqual(len(remaining), 1)
        self.assertEqual(remaining[0]["id"], custom_pillar_id)
        self.assertEqual(remaining[0]["name"], "Custom Focus")

        # Apply two packs via pack_ids and confirm all rows attach to Custom Focus.
        app_status, app_body = self.client.request(
            "POST",
            "/api/templates/apply",
            body={
                "pack_ids": ["grooming_daily", "mind_reading_starter"],
                "date": self.TEST_DATE,
            },
        )
        self.assertEqual(app_status, 200, f"Multi-pack apply failed: {app_body}")
        self.assertEqual(app_body["created"]["habits"], 7)
        self.assertEqual(app_body["created"]["goals"], 1)
        self.assertEqual(app_body["created"]["milestones"], 3)
        self.assertEqual(app_body["created"]["books"], 2)
        self.assertEqual(app_body["created"]["wants"], 1)

        _, snap = self._export_backup()
        for table in ("habits", "goals", "books", "wants"):
            rows = snap["data"][table]
            self.assertGreaterEqual(len(rows), 1)
            for row in rows:
                self.assertEqual(
                    row["pillar_id"],
                    custom_pillar_id,
                    f"Row in '{table}' did not fall back to Custom Focus: {row}",
                )


if __name__ == "__main__":
    unittest.main()
