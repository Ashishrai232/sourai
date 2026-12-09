"""Integration tests for Phase 3 Growth endpoints (Goals, Bookshelf, Wants, Suggestions)."""

from __future__ import annotations

import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from backend.db import get_connection
from backend.server import SouraiHTTPServer, create_app_server


class _HTTPTestClient:
    """Thin urllib wrapper against a live ephemeral SouraiHTTPServer."""

    def __init__(self, base_url: str) -> None:
        self.base_url = base_url

    def request(
        self,
        method: str,
        path: str,
        body: Any = None,
    ) -> tuple[int, dict[str, Any]]:
        """Send an HTTP request and return (status_code, parsed_json_body)."""
        data: bytes | None = None
        headers: dict[str, str] = {}
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"

        req = urllib.request.Request(
            f"{self.base_url}{path}",
            data=data,
            headers=headers,
            method=method,
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                raw = resp.read().decode("utf-8")
                parsed = json.loads(raw) if raw else {}
                return resp.status, parsed
        except urllib.error.HTTPError as err:
            raw = err.read().decode("utf-8")
            parsed = json.loads(raw) if raw else {}
            return err.code, parsed


def _start_test_server(
    db_path: Path,
) -> tuple[SouraiHTTPServer, threading.Thread, _HTTPTestClient]:
    """Start an ephemeral SouraiHTTPServer on localhost:0 bound to db_path."""
    server = create_app_server("127.0.0.1", 0, db_path=db_path, quiet=True)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    port = server.server_address[1]
    return server, thread, _HTTPTestClient(f"http://127.0.0.1:{port}")


class Phase3GrowthTestBase(unittest.TestCase):
    """Base test case managing a fresh on-disk SQLite DB and live HTTP server."""

    TEST_DATE = "2026-12-09"

    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp_dir.cleanup)
        self.db_path = Path(self.tmp_dir.name) / "phase3_growth.db"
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

    def _get_pillars(self) -> list[dict[str, Any]]:
        status, body = self.client.request("GET", "/api/pillars")
        self.assertEqual(status, 200)
        return body["pillars"]

    def _assert_validation_error(
        self, method: str, path: str, body: Any
    ) -> dict[str, Any]:
        code, err = self.client.request(method, path, body=body)
        self.assertEqual(
            code,
            400,
            f"Expected 400 validation_error for {method} {path} {body}, got {code}: {err}",
        )
        self.assertEqual(err.get("error"), "validation_error")
        return err


class TestGoalsMilestonesAndSprints(Phase3GrowthTestBase):
    """Verify Goals CRUD, milestones, progress precedence, 50m sprints, and cascade deletes."""

    def test_goals_milestones_progress_filters_sprints_and_delete(self) -> None:
        pillars = self._get_pillars()
        health_pillar_id = pillars[1]["id"]
        mind_pillar_id = pillars[2]["id"]
        work_pillar_id = pillars[3]["id"]

        # POST /api/goals validation guards
        invalid_goal_payloads = [
            {},
            {"title": "   "},
            {"title": "Bad pillar", "pillar_id": 999999},
            {"title": "Bad status", "status": "done"},
            {"title": "Override negative", "progress_override": -1},
            {"title": "Override over 100", "progress_override": 101},
            {"title": "Override bool true", "progress_override": True},
            {"title": "Override bool false", "progress_override": False},
            {"title": "Bad target date", "target_date": "2026-02-30"},
            {"title": "Bad metric target", "metric_target": 0},
            {"title": "Unknown key", "extra": "nope"},
        ]
        for bad in invalid_goal_payloads:
            self._assert_validation_error("POST", "/api/goals", bad)

        # Create 50m sprint goal with 3 initial milestones
        c_g1, r_g1 = self.client.request(
            "POST",
            "/api/goals",
            body={
                "title": "Ship Phase 3 Backend",
                "description": "Deliver Goals, Bookshelf & Wants APIs",
                "pillar_id": work_pillar_id,
                "target_date": "2026-12-15",
                "is_sprint_50": True,
                "milestones": ["M1", "M2", "M3"],
            },
        )
        self.assertEqual(c_g1, 201)
        g1 = r_g1["goal"]
        g1_id = g1["id"]
        self.assertEqual(g1["estimated_minutes"], 60)
        self.assertEqual(g1["timebox_minutes"], 50)
        self.assertIs(g1["is_sprint_50"], True)
        self.assertIs(g1["beat_timebox"], False)
        self.assertEqual(g1["progress_pct"], 0)
        self.assertEqual(g1["progress_source"], "milestones")
        self.assertEqual(g1["milestones_total"], 3)
        self.assertEqual(g1["milestones_completed"], 0)
        self.assertEqual([m["title"] for m in g1["milestones"]], ["M1", "M2", "M3"])
        m1_id, m2_id, m3_id = [m["id"] for m in g1["milestones"]]

        # Toggle 1st milestone -> 1/3 => 33%
        c_t1, r_t1 = self.client.request("POST", f"/api/milestones/{m1_id}/toggle", body={})
        self.assertEqual(c_t1, 200)
        self.assertIs(r_t1["milestone"]["is_completed"], True)
        self.assertIsNotNone(r_t1["milestone"]["completed_at"])
        self.assertEqual(r_t1["goal"]["milestones_completed"], 1)
        self.assertEqual(r_t1["goal"]["progress_pct"], 33)

        # Add 4th milestone -> 1/4 => 25%
        c_m4, r_m4 = self.client.request(
            "POST",
            f"/api/goals/{g1_id}/milestones",
            body={"title": "M4"},
        )
        self.assertEqual(c_m4, 201)
        m4_id = r_m4["milestone"]["id"]
        self.assertEqual(r_m4["goal"]["milestones_total"], 4)
        self.assertEqual(r_m4["goal"]["progress_pct"], 25)

        # Toggle 2nd milestone -> 2/4 => 50%
        c_t2, r_t2 = self.client.request("POST", f"/api/milestones/{m2_id}/toggle", body={})
        self.assertEqual(c_t2, 200)
        self.assertEqual(r_t2["goal"]["milestones_completed"], 2)
        self.assertEqual(r_t2["goal"]["progress_pct"], 50)

        # Patch 4th milestone title
        c_mp, r_mp = self.client.request(
            "PATCH",
            f"/api/milestones/{m4_id}",
            body={"title": "M4 Finalized"},
        )
        self.assertEqual(c_mp, 200)
        self.assertEqual(r_mp["milestone"]["title"], "M4 Finalized")

        # Delete 3rd (uncompleted) milestone -> 2/3 => 67%
        c_md, r_md = self.client.request("DELETE", f"/api/milestones/{m3_id}")
        self.assertEqual(c_md, 200)
        self.assertIs(r_md["deleted"], True)
        self.assertEqual(r_md["goal"]["milestones_total"], 3)
        self.assertEqual(r_md["goal"]["milestones_completed"], 2)
        self.assertEqual(r_md["goal"]["progress_pct"], 67)

        # Second goal driven by linked tasks (progress_source == "tasks")
        c_g2, r_g2 = self.client.request(
            "POST",
            "/api/goals",
            body={
                "title": "Clear Execution Tasks",
                "pillar_id": work_pillar_id,
                "status": "active",
            },
        )
        self.assertEqual(c_g2, 201)
        g2_id = r_g2["goal"]["id"]
        self.assertEqual(r_g2["goal"]["progress_source"], "none")

        c_task1, r_task1 = self.client.request(
            "POST",
            "/api/tasks",
            body={"title": "Task A", "goal_id": g2_id, "pillar_id": work_pillar_id},
        )
        self.assertEqual(c_task1, 201)
        t1_id = r_task1["task"]["id"]
        c_task2, _ = self.client.request(
            "POST",
            "/api/tasks",
            body={"title": "Task B", "goal_id": g2_id, "pillar_id": work_pillar_id},
        )
        self.assertEqual(c_task2, 201)

        c_g2_get0, r_g2_get0 = self.client.request("GET", f"/api/goals/{g2_id}")
        self.assertEqual(c_g2_get0, 200)
        self.assertEqual(r_g2_get0["goal"]["progress_source"], "tasks")
        self.assertEqual(r_g2_get0["goal"]["linked_tasks_total"], 2)
        self.assertEqual(r_g2_get0["goal"]["linked_tasks_completed"], 0)
        self.assertEqual(r_g2_get0["goal"]["progress_pct"], 0)

        c_tog_task, _ = self.client.request(
            "POST",
            f"/api/tasks/{t1_id}/toggle",
            body={"date": self.TEST_DATE},
        )
        self.assertEqual(c_tog_task, 200)

        c_g2_get1, r_g2_get1 = self.client.request("GET", f"/api/goals/{g2_id}")
        self.assertEqual(c_g2_get1, 200)
        self.assertEqual(r_g2_get1["goal"]["progress_source"], "tasks")
        self.assertEqual(r_g2_get1["goal"]["linked_tasks_completed"], 1)
        self.assertEqual(r_g2_get1["goal"]["progress_pct"], 50)

        # Third goal driven by metric_target/metric_current + progress_override precedence
        c_g3, r_g3 = self.client.request(
            "POST",
            "/api/goals",
            body={
                "title": "Run Distance Target",
                "description": "Endurance training block",
                "pillar_id": health_pillar_id,
                "metric_target": 100,
                "metric_current": 40,
                "metric_unit": "km",
            },
        )
        self.assertEqual(c_g3, 201)
        g3_id = r_g3["goal"]["id"]
        self.assertEqual(r_g3["goal"]["progress_pct"], 40)
        self.assertEqual(r_g3["goal"]["progress_source"], "metric")
        self.assertEqual(r_g3["goal"]["metric_unit"], "km")

        c_g3_ov, r_g3_ov = self.client.request(
            "PATCH",
            f"/api/goals/{g3_id}",
            body={"progress_override": 75},
        )
        self.assertEqual(c_g3_ov, 200)
        self.assertEqual(r_g3_ov["goal"]["progress_pct"], 75)
        self.assertEqual(r_g3_ov["goal"]["progress_source"], "manual")

        c_g3_clr, r_g3_clr = self.client.request(
            "PATCH",
            f"/api/goals/{g3_id}",
            body={"progress_override": None},
        )
        self.assertEqual(c_g3_clr, 200)
        self.assertEqual(r_g3_clr["goal"]["progress_pct"], 40)
        self.assertEqual(r_g3_clr["goal"]["progress_source"], "metric")

        # Complete Goal 2, and create paused + archived goals for status/pillar/search filters
        c_g2_done, r_g2_done = self.client.request(
            "PATCH",
            f"/api/goals/{g2_id}",
            body={"status": "completed"},
        )
        self.assertEqual(c_g2_done, 200)
        self.assertEqual(r_g2_done["goal"]["progress_pct"], 100)
        self.assertEqual(r_g2_done["goal"]["progress_source"], "status")
        self.assertIsNotNone(r_g2_done["goal"]["completed_at"])

        c_g4, r_g4 = self.client.request(
            "POST",
            "/api/goals",
            body={
                "title": "Paused Research Goal",
                "pillar_id": mind_pillar_id,
                "status": "paused",
            },
        )
        self.assertEqual(c_g4, 201)
        g4_id = r_g4["goal"]["id"]

        c_g5, r_g5 = self.client.request(
            "POST",
            "/api/goals",
            body={
                "title": "Archived Initiative",
                "pillar_id": mind_pillar_id,
                "status": "archived",
            },
        )
        self.assertEqual(c_g5, 201)
        g5_id = r_g5["goal"]["id"]

        for status_filter, expected_ids in (
            ("active", {g1_id, g3_id}),
            ("completed", {g2_id}),
            ("paused", {g4_id}),
            ("archived", {g5_id}),
            ("all", {g1_id, g2_id, g3_id, g4_id, g5_id}),
        ):
            code_f, body_f = self.client.request("GET", f"/api/goals?status={status_filter}")
            self.assertEqual(code_f, 200)
            self.assertEqual({g["id"] for g in body_f["goals"]}, expected_ids)

        _, by_pillar = self.client.request("GET", f"/api/goals?pillar_id={work_pillar_id}")
        self.assertEqual({g["id"] for g in by_pillar["goals"]}, {g1_id, g2_id})

        _, sprint_only = self.client.request("GET", "/api/goals?sprint_only=1")
        self.assertEqual([g["id"] for g in sprint_only["goals"]], [g1_id])

        _, search_desc = self.client.request("GET", "/api/goals?q=ENDURANCE")
        self.assertEqual([g["id"] for g in search_desc["goals"]], [g3_id])

        _, search_title = self.client.request("GET", "/api/goals?q=Paused")
        self.assertEqual([g["id"] for g in search_title["goals"]], [g4_id])

        # 50m goal sprint updates goal.beat_timebox and focus_minutes_logged
        c_fs, r_fs = self.client.request(
            "POST",
            "/api/focus-sessions",
            body={
                "mode": "sprint_50",
                "label": "50m Goal Sprint",
                "goal_id": g1_id,
                "planned_minutes": 50,
                "actual_seconds": 2600,
                "session_date": self.TEST_DATE,
            },
        )
        self.assertEqual(c_fs, 201)
        self.assertIs(r_fs["session"]["beat_timebox"], True)
        self.assertEqual(r_fs["session"]["goal_id"], g1_id)
        updated_goal = r_fs["updated_goal"]
        self.assertIsNotNone(updated_goal)
        self.assertIs(updated_goal["beat_timebox"], True)
        self.assertGreater(updated_goal["focus_minutes_logged"], 0)
        self.assertEqual(updated_goal["focus_minutes_logged"], 43)
        self.assertEqual(updated_goal["sprints_beaten_count"], 1)
        self.assertEqual(updated_goal["focus_sessions_count"], 1)

        # Link a task and a reward want to g1_id, then verify DELETE /api/goals/<id>
        c_ltask, r_ltask = self.client.request(
            "POST",
            "/api/tasks",
            body={"title": "Linked to deleted goal", "goal_id": g1_id},
        )
        self.assertEqual(c_ltask, 201)
        linked_task_id = r_ltask["task"]["id"]

        c_lwant, r_lwant = self.client.request(
            "POST",
            "/api/wants",
            body={"title": "Goal Reward Headphones", "reward_goal_id": g1_id},
        )
        self.assertEqual(c_lwant, 201)
        linked_want_id = r_lwant["want"]["id"]

        c_del_g1, r_del_g1 = self.client.request("DELETE", f"/api/goals/{g1_id}")
        self.assertEqual(c_del_g1, 200)
        self.assertIs(r_del_g1["deleted"], True)

        c_missing, _ = self.client.request("GET", f"/api/goals/{g1_id}")
        self.assertEqual(c_missing, 404)

        c_ms_404, _ = self.client.request("POST", f"/api/milestones/{m1_id}/toggle", body={})
        self.assertEqual(c_ms_404, 404)

        conn = get_connection(self.db_path)
        try:
            ms_remaining = conn.execute(
                "SELECT COUNT(*) FROM milestones WHERE goal_id = ?", (g1_id,)
            ).fetchone()[0]
            self.assertEqual(ms_remaining, 0)
        finally:
            conn.close()

        _, tasks_after = self.client.request("GET", "/api/tasks")
        re_task = next(t for t in tasks_after["tasks"] if t["id"] == linked_task_id)
        self.assertIsNone(re_task["goal_id"])

        c_want_after, r_want_after = self.client.request("GET", f"/api/wants/{linked_want_id}")
        self.assertEqual(c_want_after, 200)
        self.assertIsNone(r_want_after["want"]["reward_goal_id"])

        c_sess_after, r_sess_after = self.client.request(
            "GET", f"/api/focus-sessions?date={self.TEST_DATE}"
        )
        self.assertEqual(c_sess_after, 200)
        sess_row = next(s for s in r_sess_after["sessions"] if s["id"] == r_fs["session"]["id"])
        self.assertIsNone(sess_row["goal_id"])


class TestBookshelfAndReadingPace(Phase3GrowthTestBase):
    """Verify Bookshelf CRUD, +pages logging, pace/ETA math, ratings, and takeaways."""

    def test_bookshelf_validation_progress_pace_ratings_and_delete(self) -> None:
        pillars = self._get_pillars()
        mind_pillar_id = pillars[2]["id"]
        work_pillar_id = pillars[3]["id"]

        # POST /api/books validation errors
        invalid_book_payloads = [
            {},
            {"title": "   "},
            {"title": "Too far", "total_pages": 100, "current_page": 101},
            {"title": "Rating 0", "rating": 0},
            {"title": "Rating 6", "rating": 6},
            {"title": "Rating bool", "rating": True},
            {"title": "Bad color word", "cover_color": "green"},
            {"title": "Bad color length", "cover_color": "#12345"},
            {"title": "Bad pillar", "pillar_id": 999999},
            {"title": "Unknown key", "extra": 1},
        ]
        for bad in invalid_book_payloads:
            self._assert_validation_error("POST", "/api/books", bad)

        # Create a to_read book (total_pages=200, cover_color="#10b981")
        c_b1, r_b1 = self.client.request(
            "POST",
            "/api/books",
            body={
                "title": "Deep Work",
                "author": "Cal Newport",
                "status": "to_read",
                "total_pages": 200,
                "cover_color": "#10b981",
                "pillar_id": mind_pillar_id,
            },
        )
        self.assertEqual(c_b1, 201)
        b1 = r_b1["book"]
        b1_id = b1["id"]
        self.assertEqual(b1["status"], "to_read")
        self.assertEqual(b1["cover_color"], "#10b981")
        self.assertEqual(b1["current_page"], 0)
        self.assertEqual(b1["progress_pct"], 0)
        self.assertEqual(b1["remaining_pages"], 200)
        self.assertIsNone(b1["started_date"])

        # Log +25 pages on 2026-12-07 -> auto-promotes to_read -> reading
        c_p1, r_p1 = self.client.request(
            "POST",
            f"/api/books/{b1_id}/progress",
            body={"delta_pages": 25, "date": "2026-12-07", "note": "Part 1"},
        )
        self.assertEqual(c_p1, 200)
        self.assertEqual(r_p1["book"]["status"], "reading")
        self.assertEqual(r_p1["book"]["started_date"], "2026-12-07")
        self.assertEqual(r_p1["book"]["current_page"], 25)
        # 25 / 200 * 100 = 12.5 -> Python round(12.5) == 12 (round-half-to-even)
        self.assertEqual(r_p1["book"]["progress_pct"], 12)
        self.assertEqual(r_p1["log"]["pages_read"], 25)
        self.assertEqual(r_p1["log"]["page_after"], 25)

        # Log +25 pages on 2026-12-09 and inspect GET /api/books?date=2026-12-09
        c_p2, _ = self.client.request(
            "POST",
            f"/api/books/{b1_id}/progress",
            body={"delta_pages": 25, "date": "2026-12-09", "note": "Rules"},
        )
        self.assertEqual(c_p2, 200)

        c_list, list_body = self.client.request("GET", f"/api/books?date={self.TEST_DATE}")
        self.assertEqual(c_list, 200)
        b1_listed = next(b for b in list_body["books"] if b["id"] == b1_id)
        self.assertEqual(b1_listed["current_page"], 50)
        self.assertEqual(b1_listed["progress_pct"], 25)
        self.assertEqual(b1_listed["pages_read_today"], 25)
        self.assertEqual(b1_listed["pages_per_day"], 16.7)
        self.assertEqual(b1_listed["estimated_days_left"], 9)
        self.assertEqual(b1_listed["estimated_finish_date"], "2026-12-18")
        self.assertEqual(b1_listed["logs_count"], 2)

        # Verify +10 delta and custom current_page progress logging + validation
        self._assert_validation_error(
            "POST",
            f"/api/books/{b1_id}/progress",
            {"delta_pages": 10, "current_page": 60},
        )
        self._assert_validation_error("POST", f"/api/books/{b1_id}/progress", {})

        c_p3, r_p3 = self.client.request(
            "POST",
            f"/api/books/{b1_id}/progress",
            body={"delta_pages": 10, "date": self.TEST_DATE},
        )
        self.assertEqual(c_p3, 200)
        self.assertEqual(r_p3["book"]["current_page"], 60)
        self.assertEqual(r_p3["book"]["pages_read_today"], 35)

        c_p4, r_p4 = self.client.request(
            "POST",
            f"/api/books/{b1_id}/progress",
            body={"current_page": 75, "date": self.TEST_DATE, "note": "Custom jump"},
        )
        self.assertEqual(c_p4, 200)
        self.assertEqual(r_p4["book"]["current_page"], 75)
        self.assertEqual(r_p4["log"]["pages_read"], 15)
        self.assertEqual(r_p4["book"]["pages_read_today"], 50)

        # Log +200 near end -> clamps to 200/200 and auto-promotes to completed
        c_p5, r_p5 = self.client.request(
            "POST",
            f"/api/books/{b1_id}/progress",
            body={"delta_pages": 200, "date": self.TEST_DATE},
        )
        self.assertEqual(c_p5, 200)
        self.assertEqual(r_p5["book"]["current_page"], 200)
        self.assertEqual(r_p5["book"]["status"], "completed")
        self.assertEqual(r_p5["book"]["completed_date"], self.TEST_DATE)
        self.assertEqual(r_p5["book"]["progress_pct"], 100)
        self.assertEqual(r_p5["book"]["remaining_pages"], 0)
        self.assertEqual(r_p5["book"]["estimated_days_left"], 0)
        self.assertEqual(r_p5["book"]["estimated_finish_date"], self.TEST_DATE)

        # Subsequent +10 when already at total_pages -> 400 validation_error
        self._assert_validation_error(
            "POST",
            f"/api/books/{b1_id}/progress",
            {"delta_pages": 10, "date": self.TEST_DATE},
        )

        # Rating 1..5 and takeaways update via PATCH
        self._assert_validation_error("PATCH", f"/api/books/{b1_id}", {"rating": 0})
        self._assert_validation_error("PATCH", f"/api/books/{b1_id}", {"rating": 6})
        c_patch, r_patch = self.client.request(
            "PATCH",
            f"/api/books/{b1_id}",
            body={"rating": 5, "takeaways": "Protect unbroken blocks for hard thinking."},
        )
        self.assertEqual(c_patch, 200)
        self.assertEqual(r_patch["book"]["rating"], 5)
        self.assertEqual(
            r_patch["book"]["takeaways"], "Protect unbroken blocks for hard thinking."
        )

        # Secondary books for shelf filtering, summary, and delete
        c_b2, r_b2 = self.client.request(
            "POST",
            "/api/books",
            body={
                "title": "Staff Engineer",
                "author": "Will Larson",
                "status": "to_read",
                "total_pages": 280,
                "pillar_id": work_pillar_id,
            },
        )
        self.assertEqual(c_b2, 201)
        b2_id = r_b2["book"]["id"]

        c_b3, r_b3 = self.client.request(
            "POST",
            "/api/books",
            body={
                "title": "Paused Volume",
                "status": "paused",
                "total_pages": 150,
                "current_page": 30,
                "pillar_id": mind_pillar_id,
            },
        )
        self.assertEqual(c_b3, 201)
        b3_id = r_b3["book"]["id"]

        _, f_completed = self.client.request(
            "GET", f"/api/books?status=completed&date={self.TEST_DATE}"
        )
        self.assertEqual([b["id"] for b in f_completed["books"]], [b1_id])
        self.assertEqual(f_completed["summary"]["avg_rating"], 5.0)

        _, f_to_read = self.client.request("GET", "/api/books?status=to_read")
        self.assertEqual([b["id"] for b in f_to_read["books"]], [b2_id])

        _, f_pillar = self.client.request("GET", f"/api/books?pillar_id={work_pillar_id}")
        self.assertEqual([b["id"] for b in f_pillar["books"]], [b2_id])

        _, f_search = self.client.request("GET", "/api/books?q=UNBROKEN")
        self.assertEqual([b["id"] for b in f_search["books"]], [b1_id])

        c_del, r_del = self.client.request("DELETE", f"/api/books/{b3_id}")
        self.assertEqual(c_del, 200)
        self.assertIs(r_del["deleted"], True)

        c_404, _ = self.client.request("GET", f"/api/books/{b3_id}")
        self.assertEqual(c_404, 404)


class TestWantsCoolingOffAndGoalRewards(Phase3GrowthTestBase):
    """Verify Wants CRUD, cooling-off countdowns, reward goal unlocking, filters, and status transitions."""

    def test_wants_validation_cooling_off_goal_rewards_filters_and_delete(self) -> None:
        pillars = self._get_pillars()
        mind_pillar_id = pillars[2]["id"]
        work_pillar_id = pillars[3]["id"]

        # POST /api/wants validation errors
        invalid_want_payloads = [
            {},
            {"title": "   "},
            {"title": "Negative cost", "estimated_cost": -0.01},
            {"title": "Bool cost", "estimated_cost": True},
            {"title": "Bad goal", "reward_goal_id": 999999},
            {"title": "Bad pillar", "pillar_id": 999999},
            {"title": "Bad priority", "priority": "urgent"},
            {"title": "Bad status", "status": "bought"},
            {"title": "Bad cooling date", "cooling_off_date": "2026-02-30"},
            {"title": "Unknown key", "extra": "nope"},
        ]
        for bad in invalid_want_payloads:
            self._assert_validation_error("POST", "/api/wants", bad)

        # Create active goal to link as reward_goal_id
        c_goal, r_goal = self.client.request(
            "POST",
            "/api/goals",
            body={
                "title": "Finish 50km Running Block",
                "pillar_id": pillars[1]["id"],
                "status": "active",
            },
        )
        self.assertEqual(c_goal, 201)
        reward_goal_id = r_goal["goal"]["id"]

        # Create want linked to active goal with cooling_off_date = 2026-12-12
        c_w1, r_w1 = self.client.request(
            "POST",
            "/api/wants",
            body={
                "title": "Standing Desk Converter",
                "category": "Workspace",
                "pillar_id": work_pillar_id,
                "estimated_cost": 185.50,
                "currency": "USD",
                "priority": "high",
                "why_note": "Improve posture during 50-10 office cycles",
                "cooling_off_date": "2026-12-12",
                "reward_goal_id": reward_goal_id,
            },
        )
        self.assertEqual(c_w1, 201)
        w1_id = r_w1["want"]["id"]

        # On 2026-12-09: 3 days left, cooling off incomplete, reward locked, not ready
        c_d09, r_d09 = self.client.request(
            "GET", f"/api/wants/{w1_id}?date={self.TEST_DATE}"
        )
        self.assertEqual(c_d09, 200)
        w_d09 = r_d09["want"]
        self.assertEqual(w_d09["cooling_off_days_left"], 3)
        self.assertIs(w_d09["is_cooling_off_complete"], False)
        self.assertIs(w_d09["is_reward_unlocked"], False)
        self.assertIs(w_d09["is_ready_to_buy"], False)
        self.assertEqual(w_d09["reward_goal_status"], "active")

        # On 2026-12-12: cooling off complete, still locked by active reward goal
        c_d12, r_d12 = self.client.request("GET", f"/api/wants/{w1_id}?date=2026-12-12")
        self.assertEqual(c_d12, 200)
        w_d12 = r_d12["want"]
        self.assertEqual(w_d12["cooling_off_days_left"], 0)
        self.assertIs(w_d12["is_cooling_off_complete"], True)
        self.assertIs(w_d12["is_reward_unlocked"], False)
        self.assertIs(w_d12["is_ready_to_buy"], False)

        # Complete linked goal -> reward unlocks and want becomes ready to buy
        c_complete, _ = self.client.request(
            "PATCH",
            f"/api/goals/{reward_goal_id}",
            body={"status": "completed"},
        )
        self.assertEqual(c_complete, 200)

        c_unlocked, r_unlocked = self.client.request(
            "GET", f"/api/wants/{w1_id}?date=2026-12-12"
        )
        self.assertEqual(c_unlocked, 200)
        w_unlocked = r_unlocked["want"]
        self.assertEqual(w_unlocked["reward_goal_status"], "completed")
        self.assertIs(w_unlocked["is_reward_unlocked"], True)
        self.assertIs(w_unlocked["is_ready_to_buy"], True)

        # Create a second unready want to test ready_only, category, priority, pillar, and q filters
        c_w2, r_w2 = self.client.request(
            "POST",
            "/api/wants",
            body={
                "title": "E-Ink Reader",
                "category": "Reading",
                "pillar_id": mind_pillar_id,
                "estimated_cost": 140.0,
                "priority": "low",
                "why_note": "Travel bookshelf companion",
                "cooling_off_date": "2026-12-20",
            },
        )
        self.assertEqual(c_w2, 201)
        w2_id = r_w2["want"]["id"]

        _, ready_list = self.client.request(
            "GET", "/api/wants?date=2026-12-12&ready_only=1"
        )
        self.assertEqual([w["id"] for w in ready_list["wants"]], [w1_id])
        self.assertEqual(ready_list["summary"]["ready_count"], 1)

        _, cat_list = self.client.request("GET", "/api/wants?category=workspace")
        self.assertEqual([w["id"] for w in cat_list["wants"]], [w1_id])

        _, prio_list = self.client.request("GET", "/api/wants?priority=low")
        self.assertEqual([w["id"] for w in prio_list["wants"]], [w2_id])

        _, pillar_list = self.client.request(
            "GET", f"/api/wants?pillar_id={mind_pillar_id}"
        )
        self.assertEqual([w["id"] for w in pillar_list["wants"]], [w2_id])

        _, search_list = self.client.request("GET", "/api/wants?q=COMPANION")
        self.assertEqual([w["id"] for w in search_list["wants"]], [w2_id])

        # Status transitions: approved -> purchased (auto purchased_date) -> archived (clears purchased_date)
        c_app, r_app = self.client.request(
            "PATCH",
            f"/api/wants/{w1_id}",
            body={"status": "approved"},
        )
        self.assertEqual(c_app, 200)
        self.assertEqual(r_app["want"]["status"], "approved")

        c_app_get, r_app_get = self.client.request(
            "GET", f"/api/wants/{w1_id}?date=2026-12-12"
        )
        self.assertEqual(c_app_get, 200)
        self.assertIs(r_app_get["want"]["is_ready_to_buy"], True)

        c_buy, r_buy = self.client.request(
            "PATCH",
            f"/api/wants/{w1_id}",
            body={"status": "purchased"},
        )
        self.assertEqual(c_buy, 200)
        self.assertEqual(r_buy["want"]["status"], "purchased")
        self.assertIsNotNone(r_buy["want"]["purchased_date"])
        self.assertIs(r_buy["want"]["is_ready_to_buy"], False)

        _, all_wants = self.client.request("GET", "/api/wants?date=2026-12-12")
        self.assertEqual(all_wants["summary"]["purchased"], 1)
        self.assertEqual(all_wants["summary"]["waiting"], 1)
        self.assertEqual(all_wants["summary"]["purchased_cost"], 185.5)
        self.assertEqual(all_wants["summary"]["active_estimated_cost"], 140.0)

        c_arch, r_arch = self.client.request(
            "PATCH",
            f"/api/wants/{w1_id}",
            body={"status": "archived"},
        )
        self.assertEqual(c_arch, 200)
        self.assertEqual(r_arch["want"]["status"], "archived")
        self.assertIsNone(r_arch["want"]["purchased_date"])

        # Delete want -> 200, then 404
        c_del, r_del = self.client.request("DELETE", f"/api/wants/{w2_id}")
        self.assertEqual(c_del, 200)
        self.assertIs(r_del["deleted"], True)
        c_404, _ = self.client.request("GET", f"/api/wants/{w2_id}")
        self.assertEqual(c_404, 404)


class TestPhase3SuggestionsAndRestartDurability(Phase3GrowthTestBase):
    """Verify live Phase 3 Suggestions and full SQLite persistence across server restarts."""

    def test_phase3_suggestions_and_server_restart_durability(self) -> None:
        pillars = self._get_pillars()
        mind_pillar_id = pillars[2]["id"]
        work_pillar_id = pillars[3]["id"]

        # 1. Seed a 50m sprint goal with milestones and near target date
        c_sg, r_sg = self.client.request(
            "POST",
            "/api/goals",
            body={
                "title": "Architect Sync Engine",
                "pillar_id": work_pillar_id,
                "target_date": "2026-12-10",
                "is_sprint_50": True,
                "milestones": ["Design", "Implement", "Verify"],
            },
        )
        self.assertEqual(c_sg, 201)
        sprint_goal_id = r_sg["goal"]["id"]
        m1_id = r_sg["goal"]["milestones"][0]["id"]

        # 2. Seed an active reading book without today's pages
        c_bk, r_bk = self.client.request(
            "POST",
            "/api/books",
            body={
                "title": "Designing Data-Intensive Apps",
                "author": "Martin Kleppmann",
                "status": "reading",
                "total_pages": 400,
                "current_page": 80,
                "started_date": "2026-12-07",
                "pillar_id": mind_pillar_id,
            },
        )
        self.assertEqual(c_bk, 201)
        book_id = r_bk["book"]["id"]

        # 3. Seed a want whose cooling-off ended
        c_cw, r_cw = self.client.request(
            "POST",
            "/api/wants",
            body={
                "title": "Mechanical Keyboard",
                "category": "Tech",
                "priority": "medium",
                "estimated_cost": 180.0,
                "cooling_off_date": "2026-12-08",
                "status": "waiting",
            },
        )
        self.assertEqual(c_cw, 201)
        cooling_want_id = r_cw["want"]["id"]

        # 4. Seed a completed reward goal + a want linked to it
        c_rg, r_rg = self.client.request(
            "POST",
            "/api/goals",
            body={
                "title": "Complete Q4 Portfolio",
                "pillar_id": work_pillar_id,
                "status": "completed",
            },
        )
        self.assertEqual(c_rg, 201)
        completed_goal_id = r_rg["goal"]["id"]

        c_rw, r_rw = self.client.request(
            "POST",
            "/api/wants",
            body={
                "title": "Noise-Cancelling Headphones",
                "category": "Audio",
                "priority": "high",
                "estimated_cost": 320.0,
                "reward_goal_id": completed_goal_id,
                "status": "waiting",
            },
        )
        self.assertEqual(c_rw, 201)
        reward_want_id = r_rw["want"]["id"]

        # Verify live Phase 3 suggestions for goals, bookshelf, and wants
        c_gsug, gsug_body = self.client.request(
            "GET", f"/api/suggestions?section=goals&date={self.TEST_DATE}"
        )
        self.assertEqual(c_gsug, 200)
        gsug_map = {s["id"]: s for s in gsug_body["suggestions"]}
        self.assertIn("goals-sprint-50-ready", gsug_map)
        self.assertEqual(
            gsug_map["goals-sprint-50-ready"]["action_intent"], "start_goal_sprint"
        )
        self.assertEqual(
            gsug_map["goals-sprint-50-ready"]["action_target_id"], sprint_goal_id
        )
        self.assertIn("goals-behind-schedule", gsug_map)
        self.assertEqual(
            gsug_map["goals-behind-schedule"]["action_intent"], "focus_goal"
        )
        self.assertIn("goals-reward-unlocked", gsug_map)
        self.assertEqual(
            gsug_map["goals-reward-unlocked"]["action_intent"], "focus_want"
        )
        self.assertEqual(
            gsug_map["goals-reward-unlocked"]["action_target_id"], reward_want_id
        )

        c_bsug, bsug_body = self.client.request(
            "GET", f"/api/suggestions?section=bookshelf&date={self.TEST_DATE}"
        )
        self.assertEqual(c_bsug, 200)
        bsug_map = {s["id"]: s for s in bsug_body["suggestions"]}
        self.assertIn("bookshelf-log-today", bsug_map)
        self.assertEqual(bsug_map["bookshelf-log-today"]["action_intent"], "focus_book")
        self.assertEqual(bsug_map["bookshelf-log-today"]["action_target_id"], book_id)

        c_wsug, wsug_body = self.client.request(
            "GET", f"/api/suggestions?section=wants&date={self.TEST_DATE}"
        )
        self.assertEqual(c_wsug, 200)
        wsug_map = {s["id"]: s for s in wsug_body["suggestions"]}
        self.assertIn("wants-reward-unlocked", wsug_map)
        self.assertEqual(
            wsug_map["wants-reward-unlocked"]["action_intent"], "focus_want"
        )
        self.assertEqual(
            wsug_map["wants-reward-unlocked"]["action_target_id"], reward_want_id
        )
        self.assertIn("wants-cooling-ready", wsug_map)
        self.assertEqual(wsug_map["wants-cooling-ready"]["action_intent"], "focus_want")
        self.assertEqual(
            wsug_map["wants-cooling-ready"]["action_target_id"], cooling_want_id
        )

        # Persist milestone toggle, 50m goal sprint, book progress log, and want approval
        c_mtog, _ = self.client.request(
            "POST", f"/api/milestones/{m1_id}/toggle", body={}
        )
        self.assertEqual(c_mtog, 200)

        c_fs, r_fs = self.client.request(
            "POST",
            "/api/focus-sessions",
            body={
                "mode": "sprint_50",
                "label": "Sync Engine Sprint",
                "goal_id": sprint_goal_id,
                "planned_minutes": 50,
                "actual_seconds": 2520,
                "session_date": self.TEST_DATE,
            },
        )
        self.assertEqual(c_fs, 201)
        self.assertIs(r_fs["updated_goal"]["beat_timebox"], True)
        self.assertEqual(r_fs["updated_goal"]["focus_minutes_logged"], 42)

        c_blog, _ = self.client.request(
            "POST",
            f"/api/books/{book_id}/progress",
            body={
                "delta_pages": 20,
                "date": self.TEST_DATE,
                "note": "Replication chapter",
            },
        )
        self.assertEqual(c_blog, 200)

        c_wapp, _ = self.client.request(
            "PATCH",
            f"/api/wants/{cooling_want_id}",
            body={"status": "approved"},
        )
        self.assertEqual(c_wapp, 200)

        # Full server restart against the same SQLite database
        self._restart_server()

        # Verify Goals, Milestones, Focus Minutes, and beat_timebox persist
        c_g_after, r_g_after = self.client.request(
            "GET", f"/api/goals/{sprint_goal_id}?date={self.TEST_DATE}"
        )
        self.assertEqual(c_g_after, 200)
        g_after = r_g_after["goal"]
        self.assertEqual(g_after["title"], "Architect Sync Engine")
        self.assertIs(g_after["is_sprint_50"], True)
        self.assertIs(g_after["beat_timebox"], True)
        self.assertEqual(g_after["focus_minutes_logged"], 42)
        self.assertEqual(g_after["sprints_beaten_count"], 1)
        self.assertEqual(g_after["focus_sessions_count"], 1)
        self.assertEqual(g_after["milestones_total"], 3)
        self.assertEqual(g_after["milestones_completed"], 1)
        self.assertEqual(g_after["progress_pct"], 33)
        self.assertIs(g_after["milestones"][0]["is_completed"], True)

        # Verify Bookshelf & book_logs persist
        c_b_after, r_b_after = self.client.request(
            "GET", f"/api/books/{book_id}?date={self.TEST_DATE}"
        )
        self.assertEqual(c_b_after, 200)
        b_after = r_b_after["book"]
        self.assertEqual(b_after["title"], "Designing Data-Intensive Apps")
        self.assertEqual(b_after["current_page"], 100)
        self.assertEqual(b_after["pages_read_today"], 20)
        self.assertEqual(b_after["logs_count"], 1)
        self.assertEqual(b_after["recent_logs"][0]["pages_read"], 20)
        self.assertEqual(b_after["recent_logs"][0]["note"], "Replication chapter")
        self.assertEqual(b_after["recent_logs"][0]["log_date"], self.TEST_DATE)

        # Verify bookshelf suggestion switched to pace celebration after today's log
        c_bsug2, bsug2_body = self.client.request(
            "GET", f"/api/suggestions?section=bookshelf&date={self.TEST_DATE}"
        )
        self.assertEqual(c_bsug2, 200)
        self.assertEqual(bsug2_body["suggestions"][0]["id"], "bookshelf-pace-celebrate")
        self.assertEqual(bsug2_body["suggestions"][0]["action_intent"], "focus_book")

        # Verify Wants & reward goal links persist
        c_w_after, r_w_after = self.client.request(
            "GET", f"/api/wants?date={self.TEST_DATE}"
        )
        self.assertEqual(c_w_after, 200)
        wants_map = {w["id"]: w for w in r_w_after["wants"]}
        self.assertEqual(wants_map[reward_want_id]["reward_goal_id"], completed_goal_id)
        self.assertIs(wants_map[reward_want_id]["is_reward_unlocked"], True)
        self.assertIs(wants_map[reward_want_id]["is_ready_to_buy"], True)
        self.assertEqual(wants_map[cooling_want_id]["status"], "approved")
        self.assertEqual(wants_map[cooling_want_id]["cooling_off_date"], "2026-12-08")
        self.assertIs(wants_map[cooling_want_id]["is_cooling_off_complete"], True)
        self.assertIs(wants_map[cooling_want_id]["is_ready_to_buy"], True)

        # Verify focus session persists with goal_id intact
        c_fs_after, r_fs_after = self.client.request(
            "GET", f"/api/focus-sessions?date={self.TEST_DATE}"
        )
        self.assertEqual(c_fs_after, 200)
        self.assertEqual(len(r_fs_after["sessions"]), 1)
        self.assertEqual(r_fs_after["sessions"][0]["goal_id"], sprint_goal_id)
        self.assertIs(r_fs_after["sessions"][0]["beat_timebox"], True)
        self.assertEqual(r_fs_after["sessions"][0]["actual_seconds"], 2520)


if __name__ == "__main__":
    unittest.main()
