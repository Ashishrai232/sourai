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


if __name__ == "__main__":
    unittest.main()
