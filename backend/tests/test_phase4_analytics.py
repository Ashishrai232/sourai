"""Integration and performance tests for Phase 4 Analytics & Suggestions (REQ-10..13, REQ-16, NFR-01)."""

from __future__ import annotations

import json
import sqlite3
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from datetime import date, timedelta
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


class Phase4AnalyticsTestBase(unittest.TestCase):
    """Base test case managing a fresh on-disk SQLite DB and live HTTP server."""

    TEST_DATE = "2026-12-09"

    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp_dir.cleanup)
        self.db_path = Path(self.tmp_dir.name) / "phase4_analytics.db"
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

    def _create_task(self, **payload: Any) -> dict[str, Any]:
        status, body = self.client.request("POST", "/api/tasks", body=payload)
        self.assertEqual(status, 201, f"Task creation failed: {status} {body}")
        return body["task"]

    def _complete_task(self, task_id: int, completed_date: str) -> dict[str, Any]:
        status, body = self.client.request(
            "POST",
            f"/api/tasks/{task_id}/toggle",
            body={"date": completed_date},
        )
        self.assertEqual(status, 200, f"Task toggle failed: {status} {body}")
        return body["task"]

    def _create_habit(self, **payload: Any) -> dict[str, Any]:
        status, body = self.client.request("POST", "/api/habits", body=payload)
        self.assertEqual(status, 201, f"Habit creation failed: {status} {body}")
        return body["habit"]

    def _log_habit(
        self, habit_id: int, log_date: str, log_status: str = "completed"
    ) -> dict[str, Any]:
        status, body = self.client.request(
            "POST",
            f"/api/habits/{habit_id}/log",
            body={"date": log_date, "status": log_status, "toggle": False},
        )
        self.assertEqual(status, 200, f"Habit log failed: {status} {body}")
        return body["habit"]

    def _log_focus(self, **payload: Any) -> dict[str, Any]:
        status, body = self.client.request("POST", "/api/focus-sessions", body=payload)
        self.assertEqual(status, 201, f"Focus log failed: {status} {body}")
        return body

    def _create_book(self, **payload: Any) -> dict[str, Any]:
        status, body = self.client.request("POST", "/api/books", body=payload)
        self.assertEqual(status, 201, f"Book create failed: {status} {body}")
        return body["book"]

    def _log_reading(
        self, book_id: int, delta_pages: int, log_date: str, note: str = ""
    ) -> dict[str, Any]:
        status, body = self.client.request(
            "POST",
            f"/api/books/{book_id}/progress",
            body={"delta_pages": delta_pages, "date": log_date, "note": note},
        )
        self.assertEqual(status, 200, f"Reading log failed: {status} {body}")
        return body["book"]

    def _upsert_checkin(
        self, checkin_date: str, mood_score: int, energy_score: int, reflection: str = ""
    ) -> dict[str, Any]:
        status, body = self.client.request(
            "PUT",
            f"/api/checkins/{checkin_date}",
            body={
                "mood_score": mood_score,
                "energy_score": energy_score,
                "reflection": reflection,
            },
        )
        self.assertEqual(status, 200, f"Check-in failed: {status} {body}")
        return body["checkin"]

    def _set_goal_completed_at(self, goal_id: int, completed_at_iso: str) -> None:
        conn = get_connection(self.db_path)
        try:
            with conn:
                conn.execute(
                    "UPDATE goals SET status = 'completed', completed_at = ? WHERE id = ?",
                    (completed_at_iso, goal_id),
                )
        finally:
            conn.close()


class TestPhase4AnalyticsAPI(Phase4AnalyticsTestBase):
    """Validate /api/analytics query validation, empty defaults, and all 4 horizons."""

    def test_analytics_query_validation_and_empty_db_defaults(self) -> None:
        invalid_urls = [
            "/api/analytics?range=invalid",
            "/api/analytics?range=quarterly&date=2026-12-09",
            "/api/analytics?range=daily&date=2026-02-30",
            "/api/analytics?date=not-a-date",
            "/api/analytics?range=weekly&date=2026-13-01",
        ]
        for url in invalid_urls:
            code, err = self.client.request("GET", url)
            self.assertEqual(code, 400, f"Expected 400 for {url}, got {code}: {err}")
            self.assertEqual(err.get("error"), "validation_error")

        # Daily empty defaults
        c_d, d_body = self.client.request(
            "GET", f"/api/analytics?range=daily&date={self.TEST_DATE}"
        )
        self.assertEqual(c_d, 200)
        json.dumps(d_body, allow_nan=False)
        self.assertEqual(d_body["range"], "daily")
        self.assertEqual(d_body["date"], self.TEST_DATE)
        self.assertEqual(d_body["score"]["score_pct"], 0)
        self.assertEqual(d_body["score"]["completed_items"], 0)
        self.assertEqual(d_body["score"]["total_items"], 0)
        self.assertEqual(d_body["score"]["focus_minutes"], 0)
        self.assertEqual(d_body["score"]["pages_read"], 0)
        self.assertEqual(d_body["office_summary"]["completed_cycles"], 0)
        self.assertEqual(d_body["office_summary"]["progress_pct"], 0)
        self.assertEqual(d_body["habits_breakdown"]["total"], 0)
        self.assertEqual(d_body["habits_breakdown"]["completion_pct"], 0)
        self.assertEqual(d_body["reading"]["pages_read"], 0)
        self.assertEqual(d_body["reading"]["entries"], [])
        self.assertIsNone(d_body["checkin"])

        # Weekly empty defaults
        c_w, w_body = self.client.request(
            "GET", f"/api/analytics?range=weekly&date={self.TEST_DATE}"
        )
        self.assertEqual(c_w, 200)
        json.dumps(w_body, allow_nan=False)
        self.assertEqual(w_body["range"], "weekly")
        self.assertEqual(w_body["period"]["start_date"], "2026-12-07")
        self.assertEqual(w_body["period"]["end_date"], "2026-12-13")
        self.assertEqual(len(w_body["days"]), 7)
        self.assertEqual(w_body["summary"]["habit_consistency_pct"], 0)
        self.assertEqual(w_body["summary"]["avg_score_pct"], 0)
        self.assertEqual(w_body["summary"]["active_days"], 0)
        self.assertIsNone(w_body["summary"]["avg_mood"])
        self.assertIsNone(w_body["summary"]["avg_energy"])

        # Monthly empty defaults (standard Dec + leap Feb 2024)
        c_m, m_body = self.client.request(
            "GET", f"/api/analytics?range=monthly&date={self.TEST_DATE}"
        )
        self.assertEqual(c_m, 200)
        json.dumps(m_body, allow_nan=False)
        self.assertEqual(len(m_body["daily_trend"]), 31)
        self.assertEqual(m_body["summary"]["days_in_month"], 31)
        self.assertEqual(m_body["summary"]["avg_score_pct"], 0)
        self.assertIsNone(m_body["summary"]["best_day"])
        self.assertEqual(m_body["mood_focus_correlation"]["logged_days"], 0)
        self.assertIsNone(m_body["mood_focus_correlation"]["avg_mood"])
        self.assertIsNone(m_body["mood_focus_correlation"]["pearson_mood_focus"])
        self.assertEqual(len(m_body["pillar_balance"]), 5)
        self.assertTrue(all(p["share_pct"] == 0 for p in m_body["pillar_balance"]))

        c_m_leap, m_leap = self.client.request(
            "GET", "/api/analytics?range=monthly&date=2024-02-15"
        )
        self.assertEqual(c_m_leap, 200)
        self.assertEqual(len(m_leap["daily_trend"]), 29)
        self.assertEqual(m_leap["daily_trend"][-1]["date"], "2024-02-29")

        # Yearly empty defaults (2026 standard 365 vs 2024 leap 366)
        c_y26, y26 = self.client.request(
            "GET", "/api/analytics?range=yearly&date=2026-12-09"
        )
        self.assertEqual(c_y26, 200)
        json.dumps(y26, allow_nan=False)
        self.assertEqual(len(y26["heatmap"]), 365)
        self.assertEqual(len(y26["months"]), 12)
        self.assertEqual(y26["summary"]["total_days"], 365)
        self.assertEqual(y26["summary"]["active_days"], 0)
        self.assertEqual(y26["summary"]["longest_active_streak_days"], 0)
        self.assertIsNone(y26["summary"]["avg_mood"])

        c_y24, y24 = self.client.request(
            "GET", "/api/analytics?range=yearly&date=2024-06-01"
        )
        self.assertEqual(c_y24, 200)
        json.dumps(y24, allow_nan=False)
        self.assertEqual(len(y24["heatmap"]), 366)
        self.assertEqual(y24["summary"]["total_days"], 366)
        self.assertIn("2024-02-29", {c["date"] for c in y24["heatmap"]})

    def test_daily_and_weekly_analytics_accuracy(self) -> None:
        pillars = self._get_pillars()
        health_id = pillars[1]["id"]
        mind_id = pillars[2]["id"]
        work_id = pillars[3]["id"]

        # Create 4 active habits spanning Morning/Afternoon/Evening & grooming split
        h_morn_groom = self._create_habit(
            title="Skincare & Groom",
            pillar_id=health_id,
            time_of_day="morning",
            weekly_target=5,
            is_grooming=True,
            streak_freezes=2,
        )
        h_aft_groom = self._create_habit(
            title="Posture Reset",
            pillar_id=health_id,
            time_of_day="afternoon",
            weekly_target=3,
            is_grooming=True,
            streak_freezes=1,
        )
        h_eve_other = self._create_habit(
            title="Evening Journal",
            pillar_id=mind_id,
            time_of_day="evening",
            weekly_target=4,
            is_grooming=False,
            streak_freezes=1,
        )
        h_morn_other = self._create_habit(
            title="Hydration 2L",
            pillar_id=health_id,
            time_of_day="morning",
            weekly_target=6,
            is_grooming=False,
            streak_freezes=1,
        )

        # Target Day (2026-12-09): tasks (completed regular + beaten 50m sprint + open scheduled today)
        t_reg = self._create_task(
            title="Ship Analytics Spec",
            pillar_id=work_id,
            priority="high",
            due_date=self.TEST_DATE,
        )
        self._complete_task(t_reg["id"], self.TEST_DATE)

        t_sprint = self._create_task(
            title="50m API Refactor Sprint",
            pillar_id=work_id,
            priority="urgent",
            due_date=self.TEST_DATE,
            is_sprint_50=True,
        )
        # Complete t_sprint via beaten sprint_50 session (40m <= 50m)
        self._log_focus(
            mode="sprint_50",
            label="Refactor Sprint",
            task_id=t_sprint["id"],
            planned_minutes=50,
            actual_seconds=2400,
            session_date=self.TEST_DATE,
            mark_task_completed=True,
        )

        # Open task due on 2026-12-09 (and no other open tasks anywhere in DB -> 1:1 cockpit parity)
        self._create_task(
            title="Open Review Checklist",
            pillar_id=work_id,
            priority="medium",
            due_date=self.TEST_DATE,
        )

        # Additional focus sessions on 2026-12-09
        self._log_focus(
            mode="office_50_10",
            label="Office Block 1",
            planned_minutes=50,
            actual_seconds=3000,
            is_office_cycle=True,
            session_date=self.TEST_DATE,
        )
        self._log_focus(
            mode="office_50_10",
            label="Office Block 2",
            planned_minutes=50,
            actual_seconds=3000,
            is_office_cycle=True,
            session_date=self.TEST_DATE,
        )
        self._log_focus(
            mode="sprint_50",
            label="Overtime Sprint",
            planned_minutes=50,
            actual_seconds=3600,
            session_date=self.TEST_DATE,
        )
        self._log_focus(
            mode="pomodoro",
            label="Docs Pomodoro",
            planned_minutes=25,
            actual_seconds=1500,
            session_date=self.TEST_DATE,
        )

        # Habits on 2026-12-09: 2 completed + 1 freeze (2/2 grooming done, 1/2 other done)
        self._log_habit(h_morn_groom["id"], self.TEST_DATE, "completed")
        self._log_habit(h_aft_groom["id"], self.TEST_DATE, "freeze")
        self._log_habit(h_eve_other["id"], self.TEST_DATE, "completed")

        # Book log & check-in on 2026-12-09
        book = self._create_book(
            title="Clean Architecture",
            author="Robert Martin",
            status="reading",
            total_pages=350,
            current_page=40,
            started_date="2026-12-01",
            pillar_id=mind_id,
        )
        self._log_reading(book["id"], 25, self.TEST_DATE, note="Boundaries chapter")
        self._upsert_checkin(
            self.TEST_DATE,
            mood_score=4,
            energy_score=5,
            reflection="Deep focus morning",
        )

        # Other days in Week 2 (2026-12-07..2026-12-13)
        t_tue = self._create_task(title="Tuesday Task", pillar_id=work_id)
        self._complete_task(t_tue["id"], "2026-12-08")

        for day in ("2026-12-07", "2026-12-08"):
            self._log_habit(h_aft_groom["id"], day, "completed")
        for day in ("2026-12-07", "2026-12-08", "2026-12-10"):
            self._log_habit(h_eve_other["id"], day, "completed")
        for day in ("2026-12-07", "2026-12-10"):
            self._log_habit(h_morn_other["id"], day, "completed")

        # 5 office cycles on 2026-12-10 -> meets 5h daily target (1 target-met day this week)
        for idx in range(5):
            self._log_focus(
                mode="office_50_10",
                label=f"Thu Cycle {idx + 1}",
                planned_minutes=50,
                actual_seconds=3000,
                is_office_cycle=True,
                session_date="2026-12-10",
            )
        self._log_reading(book["id"], 15, "2026-12-10", note="SOLID review")

        # Week 1 (2026-11-30..2026-12-06)
        t_w1 = self._create_task(title="Week 1 Task", pillar_id=work_id)
        self._complete_task(t_w1["id"], "2026-12-01")
        self._log_habit(h_morn_groom["id"], "2026-12-01", "completed")
        self._log_habit(h_morn_groom["id"], "2026-12-02", "completed")
        self._log_focus(
            mode="pomodoro",
            label="W1 Pomo",
            planned_minutes=25,
            actual_seconds=1500,
            session_date="2026-12-02",
        )
        self._log_focus(
            mode="office_50_10",
            label="W1 Office",
            planned_minutes=50,
            actual_seconds=3000,
            is_office_cycle=True,
            session_date="2026-12-02",
        )
        self._log_reading(book["id"], 10, "2026-12-03", note="Intro notes")

        # Cross-year week (2026-12-28..2027-01-03)
        t_ny = self._create_task(title="Year-End Cleanup", pillar_id=work_id)
        self._complete_task(t_ny["id"], "2026-12-29")
        self._log_focus(
            mode="pomodoro",
            label="Jan 2 Kickoff",
            planned_minutes=30,
            actual_seconds=1800,
            session_date="2027-01-02",
        )

        # Restart server to verify full SQLite persistence
        self._restart_server()

        # 1. Verify Daily Analytics & 1:1 Cockpit Parity
        c_daily, daily = self.client.request(
            "GET", f"/api/analytics?range=daily&date={self.TEST_DATE}"
        )
        self.assertEqual(c_daily, 200)
        c_cockpit, cockpit = self.client.request(
            "GET", f"/api/cockpit?date={self.TEST_DATE}"
        )
        self.assertEqual(c_cockpit, 200)

        self.assertEqual(daily["score"]["tasks_completed"], 2)
        self.assertEqual(daily["score"]["tasks_open"], 1)
        self.assertEqual(daily["score"]["habits_done"], 3)
        self.assertEqual(daily["score"]["habits_completed"], 2)
        self.assertEqual(daily["score"]["habits_frozen"], 1)
        self.assertEqual(daily["score"]["habits_total"], 4)
        self.assertEqual(daily["score"]["sprints_beaten"], 1)
        self.assertEqual(daily["score"]["sprints_total"], 2)
        self.assertEqual(daily["score"]["focus_minutes"], 225)
        self.assertEqual(daily["score"]["pages_read"], 25)
        self.assertEqual(daily["score"]["score_pct"], 71)

        self.assertEqual(
            daily["score"]["score_pct"], cockpit["score"]["score_pct"]
        )
        self.assertEqual(
            daily["score"]["completed_items"], cockpit["score"]["completed_items"]
        )
        self.assertEqual(
            daily["score"]["total_items"], cockpit["score"]["total_items"]
        )
        self.assertEqual(
            daily["score"]["tasks_completed"], cockpit["score"]["tasks_completed_today"]
        )
        self.assertEqual(daily["score"]["tasks_open"], cockpit["score"]["tasks_open"])
        self.assertEqual(
            daily["score"]["focus_minutes"], cockpit["score"]["focus_minutes_today"]
        )
        self.assertEqual(
            daily["score"]["sprints_beaten"], cockpit["score"]["sprints_beaten_today"]
        )
        self.assertEqual(
            daily["office_summary"]["completed_cycles"],
            cockpit["office_summary"]["completed_cycles"],
        )
        self.assertEqual(
            daily["office_summary"]["progress_pct"],
            cockpit["office_summary"]["progress_pct"],
        )

        # Office & focus mode breakdown
        self.assertEqual(daily["office_summary"]["completed_cycles"], 2)
        self.assertEqual(daily["office_summary"]["logged_work_minutes"], 100)
        self.assertEqual(daily["office_summary"]["progress_pct"], 40)
        by_mode = {m["mode"]: m for m in daily["focus_blocks"]["by_mode"]}
        self.assertEqual(by_mode["office_50_10"]["sessions"], 2)
        self.assertEqual(by_mode["office_50_10"]["minutes"], 100)
        self.assertEqual(by_mode["sprint_50"]["sessions"], 2)
        self.assertEqual(by_mode["sprint_50"]["minutes"], 100)
        self.assertEqual(by_mode["pomodoro"]["sessions"], 1)
        self.assertEqual(by_mode["pomodoro"]["minutes"], 25)
        self.assertEqual(by_mode["custom"]["sessions"], 0)
        self.assertEqual(by_mode["stopwatch"]["sessions"], 0)

        # Habits breakdown (time of day + grooming split)
        hb = daily["habits_breakdown"]
        self.assertEqual(hb["total"], 4)
        self.assertEqual(hb["done"], 3)
        self.assertEqual(hb["completion_pct"], 75)
        self.assertEqual(hb["grooming_total"], 2)
        self.assertEqual(hb["grooming_done"], 2)
        self.assertEqual(hb["other_total"], 2)
        self.assertEqual(hb["other_done"], 1)
        self.assertEqual(hb["by_time_of_day"]["morning"]["total"], 2)
        self.assertEqual(hb["by_time_of_day"]["morning"]["done"], 1)
        self.assertEqual(hb["by_time_of_day"]["morning"]["completion_pct"], 50)
        self.assertEqual(hb["by_time_of_day"]["afternoon"]["frozen"], 1)
        self.assertEqual(hb["by_time_of_day"]["afternoon"]["completion_pct"], 100)
        self.assertEqual(hb["by_time_of_day"]["evening"]["completed"], 1)
        self.assertEqual(hb["by_time_of_day"]["evening"]["completion_pct"], 100)

        # Reading & check-in
        self.assertEqual(daily["reading"]["pages_read"], 25)
        self.assertEqual(daily["reading"]["books_touched"], 1)
        self.assertEqual(len(daily["reading"]["entries"]), 1)
        self.assertEqual(daily["reading"]["entries"][0]["note"], "Boundaries chapter")
        self.assertIsNotNone(daily["checkin"])
        self.assertEqual(daily["checkin"]["mood_score"], 4)
        self.assertEqual(daily["checkin"]["energy_score"], 5)
        self.assertEqual(daily["checkin"]["reflection"], "Deep focus morning")

        # 2. Verify Weekly Analytics & Delta vs Previous Week
        c_weekly, weekly = self.client.request(
            "GET", f"/api/analytics?range=weekly&date={self.TEST_DATE}"
        )
        self.assertEqual(c_weekly, 200)
        self.assertEqual(weekly["period"]["start_date"], "2026-12-07")
        self.assertEqual(weekly["period"]["end_date"], "2026-12-13")
        self.assertEqual(
            [d["day_label"] for d in weekly["days"]],
            ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
        )
        self.assertEqual(weekly["days"][0]["date"], "2026-12-07")
        self.assertEqual(weekly["days"][6]["date"], "2026-12-13")

        ws = weekly["summary"]
        self.assertEqual(ws["tasks_completed"], 3)
        self.assertEqual(ws["habits_done"], 10)
        self.assertEqual(ws["habits_completed"], 9)
        self.assertEqual(ws["habits_frozen"], 1)
        self.assertEqual(ws["weekly_targets_met"], 2)
        self.assertEqual(ws["habit_consistency_pct"], 36)
        self.assertEqual(ws["focus_minutes"], 475)
        self.assertEqual(ws["office_cycles"], 7)
        self.assertEqual(ws["office_days_target_met"], 1)
        self.assertEqual(ws["sprints_beaten"], 1)
        self.assertEqual(ws["pages_read"], 40)

        delta = weekly["delta_vs_prev_week"]
        self.assertEqual(delta["tasks_completed"], 2)
        self.assertEqual(delta["habits_done"], 8)
        self.assertEqual(delta["focus_minutes"], 400)
        self.assertEqual(delta["office_cycles"], 6)
        self.assertEqual(delta["pages_read"], 30)
        self.assertEqual(delta["sprints_beaten"], 1)

        # 3. Verify ISO week spanning year transition (2026-12-28..2027-01-03)
        c_ny1, ny1 = self.client.request(
            "GET", "/api/analytics?range=weekly&date=2026-12-31"
        )
        c_ny2, ny2 = self.client.request(
            "GET", "/api/analytics?range=weekly&date=2027-01-02"
        )
        self.assertEqual(c_ny1, 200)
        self.assertEqual(c_ny2, 200)
        for payload in (ny1, ny2):
            self.assertEqual(payload["period"]["start_date"], "2026-12-28")
            self.assertEqual(payload["period"]["end_date"], "2027-01-03")
            self.assertEqual(len(payload["days"]), 7)
            self.assertEqual(payload["days"][0]["date"], "2026-12-28")
            self.assertEqual(payload["days"][6]["date"], "2027-01-03")
            self.assertEqual(payload["summary"]["tasks_completed"], 1)
            self.assertEqual(payload["summary"]["focus_minutes"], 30)

    def test_monthly_and_yearly_analytics_heatmap_and_rollups(self) -> None:
        pillars = self._get_pillars()
        health_id = pillars[1]["id"]
        mind_id = pillars[2]["id"]
        work_id = pillars[3]["id"]

        # Goals across Jun & Dec 2026
        c_gw, r_gw = self.client.request(
            "POST",
            "/api/goals",
            body={"title": "Ship Sourai v1", "pillar_id": work_id, "status": "active"},
        )
        self.assertEqual(c_gw, 201)
        goal_work_id = r_gw["goal"]["id"]
        self._set_goal_completed_at(goal_work_id, "2026-12-12T10:00:00Z")

        c_gm, r_gm = self.client.request(
            "POST",
            "/api/goals",
            body={"title": "Mindful Reading Goal", "pillar_id": mind_id, "status": "active"},
        )
        self.assertEqual(c_gm, 201)
        goal_mind_id = r_gm["goal"]["id"]
        self._set_goal_completed_at(goal_mind_id, "2026-06-15T10:00:00Z")

        # Tasks completed in Dec 2026
        t_work = self._create_task(title="Deploy Core Engine", pillar_id=work_id)
        self._complete_task(t_work["id"], "2026-12-03")
        t_health = self._create_task(title="Mobility Session", pillar_id=health_id)
        self._complete_task(t_health["id"], "2026-12-04")

        # January 2026 task + reading
        t_jan = self._create_task(title="Jan Setup", pillar_id=work_id)
        self._complete_task(t_jan["id"], "2026-01-10")

        # Books across Jan, Jun, Dec 2026
        b_jun = self._create_book(
            title="Atomic Habits",
            author="James Clear",
            status="reading",
            total_pages=100,
            current_page=0,
            started_date="2026-01-10",
            pillar_id=mind_id,
        )
        self._log_reading(b_jun["id"], 40, "2026-01-10")
        self._log_reading(b_jun["id"], 60, "2026-06-16")  # finishes book on 2026-06-16

        b_dec = self._create_book(
            title="Deep Work",
            author="Cal Newport",
            status="reading",
            total_pages=80,
            current_page=0,
            started_date="2026-12-05",
            pillar_id=mind_id,
        )
        self._log_reading(b_dec["id"], 80, "2026-12-05")  # finishes book on 2026-12-05

        # 7-day active streak in June 2026 (2026-06-10..2026-06-16)
        for day_num in range(10, 17):
            self._log_focus(
                mode="pomodoro",
                label=f"Jun Streak {day_num}",
                goal_id=goal_mind_id,
                planned_minutes=25,
                actual_seconds=1500,
                session_date=f"2026-06-{day_num:02d}",
            )

        # Dec 2026 focus sessions + check-ins yielding clear positive Mood-vs-Focus correlation
        self._log_focus(
            mode="pomodoro",
            label="Dec1 Health",
            task_id=t_health["id"],
            planned_minutes=15,
            actual_seconds=900,
            session_date="2026-12-01",
        )
        self._upsert_checkin("2026-12-01", mood_score=2, energy_score=2)

        self._log_focus(
            mode="custom",
            label="Dec2 Health",
            task_id=t_health["id"],
            planned_minutes=20,
            actual_seconds=1200,
            session_date="2026-12-02",
        )
        self._upsert_checkin("2026-12-02", mood_score=2, energy_score=2)

        # Dec 3: 2x office_50_10 (100m) + 1 beaten sprint_50 (40m) linked to Work
        for idx in range(2):
            self._log_focus(
                mode="office_50_10",
                label=f"Dec3 Office {idx + 1}",
                goal_id=goal_work_id,
                planned_minutes=50,
                actual_seconds=3000,
                is_office_cycle=True,
                session_date="2026-12-03",
            )
        self._log_focus(
            mode="sprint_50",
            label="Dec3 Sprint",
            task_id=t_work["id"],
            planned_minutes=50,
            actual_seconds=2400,
            session_date="2026-12-03",
        )
        self._upsert_checkin("2026-12-03", mood_score=5, energy_score=5)

        # Dec 4: 3x office_50_10 (150m) linked to Work
        for idx in range(3):
            self._log_focus(
                mode="office_50_10",
                label=f"Dec4 Office {idx + 1}",
                goal_id=goal_work_id,
                planned_minutes=50,
                actual_seconds=3000,
                is_office_cycle=True,
                session_date="2026-12-04",
            )
        self._upsert_checkin("2026-12-04", mood_score=5, energy_score=4)

        # Dec 5: 1x office_50_10 (50m) linked to Mind
        self._log_focus(
            mode="office_50_10",
            label="Dec5 Mind",
            goal_id=goal_mind_id,
            planned_minutes=50,
            actual_seconds=3000,
            is_office_cycle=True,
            session_date="2026-12-05",
        )
        self._upsert_checkin("2026-12-05", mood_score=3, energy_score=3)

        # Leap-day (2024-02-29) data
        t_leap = self._create_task(title="Leap Day Task", pillar_id=work_id)
        self._complete_task(t_leap["id"], "2024-02-29")
        self._log_focus(
            mode="pomodoro",
            label="Leap Focus",
            task_id=t_leap["id"],
            planned_minutes=25,
            actual_seconds=1500,
            session_date="2024-02-29",
        )

        # Monthly Dec 2026 verification
        c_dec, m_dec = self.client.request(
            "GET", "/api/analytics?range=monthly&date=2026-12-15"
        )
        self.assertEqual(c_dec, 200)
        self.assertEqual(len(m_dec["daily_trend"]), 31)
        self.assertEqual(m_dec["summary"]["total_tasks_completed"], 2)
        self.assertEqual(m_dec["summary"]["total_focus_minutes"], 375)
        self.assertEqual(m_dec["summary"]["total_office_cycles"], 6)
        self.assertEqual(m_dec["summary"]["total_sprints_beaten"], 1)
        self.assertEqual(m_dec["summary"]["total_pages_read"], 80)
        self.assertEqual(m_dec["summary"]["books_completed"], 1)
        self.assertEqual(m_dec["summary"]["goals_completed"], 1)

        # Pillar balance verification
        pb_by_id = {p["pillar_id"]: p for p in m_dec["pillar_balance"]}
        self.assertEqual(pb_by_id[work_id]["tasks_completed"], 1)
        self.assertEqual(pb_by_id[work_id]["focus_minutes"], 290)
        self.assertEqual(pb_by_id[work_id]["goals_completed"], 1)
        self.assertEqual(pb_by_id[mind_id]["pages_read"], 80)
        self.assertEqual(pb_by_id[mind_id]["focus_minutes"], 50)
        self.assertEqual(pb_by_id[health_id]["tasks_completed"], 1)
        self.assertEqual(pb_by_id[health_id]["focus_minutes"], 35)
        self.assertGreater(
            pb_by_id[work_id]["share_pct"], pb_by_id[health_id]["share_pct"]
        )
        share_sum = sum(p["share_pct"] for p in m_dec["pillar_balance"])
        self.assertGreaterEqual(share_sum, 98)
        self.assertLessEqual(share_sum, 102)

        # Mood vs Focus correlation
        corr = m_dec["mood_focus_correlation"]
        self.assertEqual(corr["logged_days"], 5)
        self.assertGreater(corr["avg_focus_high_mood"], corr["avg_focus_low_mood"])
        self.assertIsNotNone(corr["pearson_mood_focus"])
        self.assertGreater(corr["pearson_mood_focus"], 0.5)

        # Monthly Feb 2024 leap year verification
        c_feb24, m_feb24 = self.client.request(
            "GET", "/api/analytics?range=monthly&date=2024-02-15"
        )
        self.assertEqual(c_feb24, 200)
        self.assertEqual(len(m_feb24["daily_trend"]), 29)
        self.assertEqual(m_feb24["daily_trend"][-1]["date"], "2024-02-29")
        self.assertEqual(m_feb24["daily_trend"][-1]["tasks_completed"], 1)
        self.assertEqual(m_feb24["daily_trend"][-1]["focus_minutes"], 25)

        # Yearly 2026 verification
        c_y26, y26 = self.client.request(
            "GET", "/api/analytics?range=yearly&date=2026-12-15"
        )
        self.assertEqual(c_y26, 200)
        self.assertEqual(len(y26["heatmap"]), 365)
        self.assertEqual(len(y26["months"]), 12)
        hm_by_date = {cell["date"]: cell for cell in y26["heatmap"]}
        self.assertIn(hm_by_date["2026-12-03"]["level"], (1, 2, 3, 4))
        self.assertEqual(hm_by_date["2026-03-15"]["level"], 0)

        dec_month = y26["months"][11]
        self.assertEqual(dec_month["month_label"], "Dec")
        self.assertEqual(
            dec_month["tasks_completed"], m_dec["summary"]["total_tasks_completed"]
        )
        self.assertEqual(
            dec_month["focus_minutes"], m_dec["summary"]["total_focus_minutes"]
        )
        self.assertEqual(
            dec_month["office_cycles"], m_dec["summary"]["total_office_cycles"]
        )
        self.assertEqual(
            dec_month["sprints_beaten"], m_dec["summary"]["total_sprints_beaten"]
        )
        self.assertEqual(dec_month["pages_read"], m_dec["summary"]["total_pages_read"])
        self.assertEqual(dec_month["books_finished"], 1)
        self.assertEqual(dec_month["goals_completed"], 1)

        jun_month = y26["months"][5]
        self.assertEqual(jun_month["focus_minutes"], 175)
        self.assertEqual(jun_month["pages_read"], 60)
        self.assertEqual(jun_month["books_finished"], 1)
        self.assertEqual(jun_month["goals_completed"], 1)

        ys = y26["summary"]
        self.assertEqual(ys["tasks_completed"], 3)
        self.assertEqual(ys["total_focus_minutes"], 550)
        self.assertEqual(ys["total_focus_hours"], 9.2)
        self.assertEqual(ys["office_cycles"], 6)
        self.assertEqual(ys["office_hours"], 6.0)
        self.assertEqual(ys["sprints_beaten"], 1)
        self.assertEqual(ys["books_finished"], 2)
        self.assertEqual(ys["pages_read"], 180)
        self.assertEqual(ys["goals_completed"], 2)
        self.assertEqual(ys["longest_active_streak_days"], 7)

        # Yearly 2024 leap year verification
        c_y24, y24 = self.client.request(
            "GET", "/api/analytics?range=yearly&date=2024-02-29"
        )
        self.assertEqual(c_y24, 200)
        self.assertEqual(len(y24["heatmap"]), 366)
        hm24 = {cell["date"]: cell for cell in y24["heatmap"]}
        self.assertIn(hm24["2024-02-29"]["level"], (1, 2, 3, 4))
        self.assertEqual(y24["months"][1]["tasks_completed"], 1)
        self.assertEqual(y24["summary"]["tasks_completed"], 1)


if __name__ == "__main__":
    unittest.main()
