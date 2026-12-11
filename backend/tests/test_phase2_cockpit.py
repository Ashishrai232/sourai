"""Integration tests for Phase 2 Cockpit endpoints, forgiving streaks, 50m sprints & Office 50-10."""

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
    server = create_app_server("127.0.0.1", 0, db_path=db_path, quiet=True)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    port = server.server_address[1]
    return server, thread, _HTTPTestClient(f"http://127.0.0.1:{port}")


class Phase2CockpitTestBase(unittest.TestCase):
    """Base test case managing a fresh on-disk SQLite DB and live HTTP server."""

    TEST_DATE = "2026-12-09"  # Deterministic Wednesday (ISO week 2026-12-07..2026-12-13)

    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp_dir.cleanup)
        self.db_path = Path(self.tmp_dir.name) / "phase2_cockpit.db"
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

    def _seed_goal(self, title: str, pillar_id: int | None = None) -> int:
        now = "2026-12-08T10:00:00Z"
        conn = get_connection(self.db_path)
        try:
            with conn:
                cur = conn.execute(
                    """
                    INSERT INTO goals (title, pillar_id, status, created_at, updated_at)
                    VALUES (?, ?, 'active', ?, ?)
                    """,
                    (title, pillar_id, now, now),
                )
                return int(cur.lastrowid)
        finally:
            conn.close()


class TestTasksAndSprints(Phase2CockpitTestBase):
    """Verify Tasks CRUD, filtering/sorting, 1-tap toggles, FK checks, and 50m sprints."""

    def test_tasks_crud_validation_filtering_sorting_and_toggle(self) -> None:
        pillars = self._get_pillars()
        work_pillar_id = pillars[3]["id"]
        mind_pillar_id = pillars[2]["id"]
        goal_id = self._seed_goal("Ship Phase 2 Cockpit", pillar_id=work_pillar_id)

        code_goals, goals_body = self.client.request("GET", "/api/goals?status=active")
        self.assertEqual(code_goals, 200)
        self.assertEqual(len(goals_body["goals"]), 1)
        self.assertEqual(goals_body["goals"][0]["id"], goal_id)

        # Negative validation checks
        invalid_payloads = [
            {"title": "   "},
            {"title": "Bad pillar", "pillar_id": 999999},
            {"title": "Bad goal", "goal_id": 999999},
            {"title": "Bad date", "due_date": "2026-02-30"},
            {"title": "Bad priority", "priority": "critical"},
            {"title": "Unknown key", "extra": True},
        ]
        for bad in invalid_payloads:
            code, err = self.client.request("POST", "/api/tasks", body=bad)
            self.assertEqual(code, 400, f"Expected 400 for {bad}, got {code}: {err}")
            self.assertEqual(err["error"], "validation_error")

        # Create regular tasks and a 50m sprint task
        c1, r1 = self.client.request(
            "POST",
            "/api/tasks",
            body={
                "title": "Write API docs",
                "notes": "Document sprint endpoints",
                "pillar_id": work_pillar_id,
                "goal_id": goal_id,
                "priority": "urgent",
                "due_date": "2026-12-12",
                "is_sprint_50": True,
            },
        )
        self.assertEqual(c1, 201)
        t_sprint = r1["task"]
        self.assertIs(t_sprint["is_sprint_50"], True)
        self.assertEqual(t_sprint["estimated_minutes"], 60)
        self.assertEqual(t_sprint["timebox_minutes"], 50)
        self.assertIs(t_sprint["beat_timebox"], False)
        self.assertIs(t_sprint["is_completed"], False)
        self.assertEqual(t_sprint["goal_id"], goal_id)

        c2, r2 = self.client.request(
            "POST",
            "/api/tasks",
            body={
                "title": "Clean reading desk",
                "notes": "Organize bookshelf notes",
                "pillar_id": mind_pillar_id,
                "priority": "low",
                "due_date": "2026-12-08",
            },
        )
        self.assertEqual(c2, 201)
        t_low = r2["task"]
        self.assertIs(t_low["is_sprint_50"], False)
        self.assertIsNone(t_low["timebox_minutes"])

        c3, r3 = self.client.request(
            "POST",
            "/api/tasks",
            body={
                "title": "Review architecture spec",
                "pillar_id": work_pillar_id,
                "priority": "high",
                "due_date": "2026-12-10",
            },
        )
        self.assertEqual(c3, 201)
        t_high = r3["task"]

        # Filtering tests
        _, sprint_list = self.client.request("GET", "/api/tasks?sprint_only=1")
        self.assertEqual([t["id"] for t in sprint_list["tasks"]], [t_sprint["id"]])

        _, search_list = self.client.request("GET", "/api/tasks?q=BOOKSHELF")
        self.assertEqual([t["id"] for t in search_list["tasks"]], [t_low["id"]])

        _, pillar_list = self.client.request(
            "GET", f"/api/tasks?pillar_id={work_pillar_id}"
        )
        self.assertEqual(
            {t["id"] for t in pillar_list["tasks"]}, {t_sprint["id"], t_high["id"]}
        )

        # Sorting tests
        _, by_priority = self.client.request("GET", "/api/tasks?sort=priority")
        self.assertEqual(
            [t["priority"] for t in by_priority["tasks"]],
            ["urgent", "high", "low"],
        )

        _, by_due = self.client.request("GET", "/api/tasks?sort=due_date")
        self.assertEqual(
            [t["due_date"] for t in by_due["tasks"]],
            ["2026-12-08", "2026-12-10", "2026-12-12"],
        )

        # Patch task
        c_patch, patched = self.client.request(
            "PATCH",
            f"/api/tasks/{t_high['id']}",
            body={"priority": "medium", "notes": "Updated notes"},
        )
        self.assertEqual(c_patch, 200)
        self.assertEqual(patched["task"]["priority"], "medium")
        self.assertEqual(patched["task"]["notes"], "Updated notes")

        # 1-tap toggle complete + status filtering + reopen clears completed_date & beat_timebox
        c_beat, _ = self.client.request(
            "PATCH",
            f"/api/tasks/{t_sprint['id']}",
            body={"is_completed": True, "completed_date": self.TEST_DATE, "beat_timebox": True},
        )
        self.assertEqual(c_beat, 200)

        _, completed_only = self.client.request("GET", "/api/tasks?status=completed")
        self.assertEqual([t["id"] for t in completed_only["tasks"]], [t_sprint["id"]])

        _, open_only = self.client.request("GET", "/api/tasks?status=open")
        self.assertEqual(
            {t["id"] for t in open_only["tasks"]}, {t_low["id"], t_high["id"]}
        )

        # Toggle completed task -> reopens and clears completed_date & beat_timebox
        c_reopen, reopened = self.client.request(
            "POST",
            f"/api/tasks/{t_sprint['id']}/toggle",
            body={"date": self.TEST_DATE},
        )
        self.assertEqual(c_reopen, 200)
        self.assertIs(reopened["task"]["is_completed"], False)
        self.assertIsNone(reopened["task"]["completed_date"])
        self.assertIsNone(reopened["task"]["completed_at"])
        self.assertIs(reopened["task"]["beat_timebox"], False)

        # Toggle open task -> completes with toggle date
        c_done, done_body = self.client.request(
            "POST",
            f"/api/tasks/{t_low['id']}/toggle",
            body={"date": self.TEST_DATE},
        )
        self.assertEqual(c_done, 200)
        self.assertIs(done_body["task"]["is_completed"], True)
        self.assertEqual(done_body["task"]["completed_date"], self.TEST_DATE)

        # Nonexistent task -> 404
        c_404, _ = self.client.request("POST", "/api/tasks/999999/toggle", body={})
        self.assertEqual(c_404, 404)

    def test_delete_task_preserves_focus_sessions_with_set_null(self) -> None:
        pillars = self._get_pillars()
        c_task, r_task = self.client.request(
            "POST",
            "/api/tasks",
            body={"title": "Transient sprint task", "pillar_id": pillars[0]["id"]},
        )
        self.assertEqual(c_task, 201)
        task_id = r_task["task"]["id"]

        c_sess, r_sess = self.client.request(
            "POST",
            "/api/focus-sessions",
            body={
                "mode": "pomodoro",
                "label": "Focus block",
                "task_id": task_id,
                "planned_minutes": 25,
                "actual_seconds": 1500,
                "session_date": self.TEST_DATE,
            },
        )
        self.assertEqual(c_sess, 201)
        session_id = r_sess["session"]["id"]
        self.assertEqual(r_sess["session"]["task_id"], task_id)

        c_del, del_body = self.client.request("DELETE", f"/api/tasks/{task_id}")
        self.assertEqual(c_del, 200)
        self.assertIs(del_body["deleted"], True)

        c_list, sess_list = self.client.request(
            "GET", f"/api/focus-sessions?date={self.TEST_DATE}"
        )
        self.assertEqual(c_list, 200)
        matching = [s for s in sess_list["sessions"] if s["id"] == session_id]
        self.assertEqual(len(matching), 1)
        self.assertIsNone(matching[0]["task_id"])
        self.assertIsNone(matching[0]["task_title"])


class TestHabitsAndForgivingStreaks(Phase2CockpitTestBase):
    """Verify Habits CRUD, time-of-day grouping, streak freezes, and forgiving weekly streaks."""

    def test_habits_grouping_streak_freezes_and_multiweek_streaks(self) -> None:
        pillars = self._get_pillars()
        grooming_pillar_id = pillars[0]["id"]

        # Create Morning, Afternoon, Evening habits
        c_m, r_m = self.client.request(
            "POST",
            "/api/habits",
            body={
                "title": "Skincare & Sunscreen",
                "pillar_id": grooming_pillar_id,
                "time_of_day": "morning",
                "weekly_target": 5,
                "streak_freezes": 1,
                "is_grooming": True,
            },
        )
        self.assertEqual(c_m, 201)
        morning_id = r_m["habit"]["id"]

        c_e, r_e = self.client.request(
            "POST",
            "/api/habits",
            body={
                "title": "Evening Brush & Floss",
                "pillar_id": grooming_pillar_id,
                "time_of_day": "evening",
                "weekly_target": 6,
                "streak_freezes": 1,
            },
        )
        self.assertEqual(c_e, 201)
        evening_id = r_e["habit"]["id"]

        c_a, r_a = self.client.request(
            "POST",
            "/api/habits",
            body={
                "title": "Posture & Hydration Reset",
                "pillar_id": grooming_pillar_id,
                "time_of_day": "afternoon",
                "weekly_target": 5,
                "streak_freezes": 1,
            },
        )
        self.assertEqual(c_a, 201)
        afternoon_id = r_a["habit"]["id"]

        # Verify grouping order (morning -> afternoon -> evening)
        c_list, h_list = self.client.request("GET", f"/api/habits?date={self.TEST_DATE}")
        self.assertEqual(c_list, 200)
        self.assertEqual(
            [h["time_of_day"] for h in h_list["habits"]],
            ["morning", "afternoon", "evening"],
        )
        self.assertEqual(h_list["summary"]["total"], 3)
        self.assertEqual(h_list["summary"]["done_today"], 0)

        # Validation errors on habit creation
        c_bad_tod, err_tod = self.client.request(
            "POST",
            "/api/habits",
            body={"title": "Invalid TOD", "time_of_day": "midnight"},
        )
        self.assertEqual(c_bad_tod, 400)
        self.assertEqual(err_tod["error"], "validation_error")

        # Multi-week logs on morning_id (weekly_target=5, streak_freezes=1):
        # Week -2 (Mon 2026-11-23 .. Fri 2026-11-27): 5 completions
        for day in ("2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"):
            code, _ = self.client.request(
                "POST",
                f"/api/habits/{morning_id}/log",
                body={"date": day, "status": "completed"},
            )
            self.assertEqual(code, 200)

        # Week -1 (Mon 2026-11-30 .. Thu 2026-12-03): 4 completions + 1 freeze on 2026-12-04
        for day in ("2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"):
            code, _ = self.client.request(
                "POST",
                f"/api/habits/{morning_id}/log",
                body={"date": day, "status": "completed"},
            )
            self.assertEqual(code, 200)

        c_freeze, r_freeze = self.client.request(
            "POST",
            f"/api/habits/{morning_id}/log",
            body={"date": "2026-12-04", "status": "freeze", "note": "Travel day"},
        )
        self.assertEqual(c_freeze, 200)
        self.assertEqual(r_freeze["habit"]["streak_freezes"], 0)
        self.assertEqual(r_freeze["habit"]["week_freezes"], 1)
        self.assertIs(r_freeze["habit"]["week_target_met"], True)

        # Attempting a second freeze with 0 remaining returns 400 validation_error
        c_freeze2, err_freeze2 = self.client.request(
            "POST",
            f"/api/habits/{morning_id}/log",
            body={"date": "2026-12-05", "status": "freeze"},
        )
        self.assertEqual(c_freeze2, 400)
        self.assertEqual(err_freeze2["error"], "validation_error")

        # Current week (Mon 2026-12-07, Tue 2026-12-08): 2 completions so far
        for day in ("2026-12-07", "2026-12-08"):
            code, _ = self.client.request(
                "POST",
                f"/api/habits/{morning_id}/log",
                body={"date": day, "status": "completed"},
            )
            self.assertEqual(code, 200)

        # On Wednesday 2026-12-09: current in-progress week does NOT break the 2-week streak
        c_wed, wed_body = self.client.request("GET", f"/api/habits?date={self.TEST_DATE}")
        self.assertEqual(c_wed, 200)
        morning_wed = next(h for h in wed_body["habits"] if h["id"] == morning_id)
        self.assertEqual(morning_wed["week_completed"], 2)
        self.assertEqual(morning_wed["week_remaining"], 3)
        self.assertIs(morning_wed["week_target_met"], False)
        self.assertEqual(morning_wed["current_streak_weeks"], 2)
        self.assertEqual(morning_wed["best_streak_weeks"], 2)
        self.assertIsNone(morning_wed["today_status"])
        self.assertEqual(morning_wed["current_day_streak"], 2)

        # Complete 3 more days in current week -> bumps current_streak_weeks to 3
        for day in ("2026-12-09", "2026-12-10", "2026-12-11"):
            c_log, r_log = self.client.request(
                "POST",
                f"/api/habits/{morning_id}/log",
                body={"date": day, "status": "completed"},
            )
            self.assertEqual(c_log, 200)

        c_after, after_body = self.client.request("GET", f"/api/habits?date={self.TEST_DATE}")
        self.assertEqual(c_after, 200)
        morning_after = next(h for h in after_body["habits"] if h["id"] == morning_id)
        self.assertEqual(morning_after["week_completed"], 5)
        self.assertIs(morning_after["week_target_met"], True)
        self.assertEqual(morning_after["current_streak_weeks"], 3)
        self.assertEqual(morning_after["best_streak_weeks"], 3)
        self.assertEqual(morning_after["today_status"], "completed")

        # Toggling off the freeze refunds streak_freezes 0 -> 1
        c_unfreeze, r_unfreeze = self.client.request(
            "POST",
            f"/api/habits/{morning_id}/log",
            body={"date": "2026-12-04", "status": "freeze"},
        )
        self.assertEqual(c_unfreeze, 200)
        self.assertEqual(r_unfreeze["habit"]["streak_freezes"], 1)
        self.assertIsNone(r_unfreeze["habit"]["today_status"])

        # Re-apply freeze so week -1 remains 5/5 for restart/consistency checks
        c_refreeze, r_refreeze = self.client.request(
            "POST",
            f"/api/habits/{morning_id}/log",
            body={"date": "2026-12-04", "status": "freeze"},
        )
        self.assertEqual(c_refreeze, 200)
        self.assertEqual(r_refreeze["habit"]["streak_freezes"], 0)

        # Verify 1-tap toggle off for completed log, and PATCH/DELETE on auxiliary habit
        c_toggle_a1, r_a1 = self.client.request(
            "POST",
            f"/api/habits/{afternoon_id}/log",
            body={"date": self.TEST_DATE},
        )
        self.assertEqual(c_toggle_a1, 200)
        self.assertEqual(r_a1["habit"]["today_status"], "completed")

        c_toggle_a2, r_a2 = self.client.request(
            "POST",
            f"/api/habits/{afternoon_id}/log",
            body={"date": self.TEST_DATE},
        )
        self.assertEqual(c_toggle_a2, 200)
        self.assertIsNone(r_a2["habit"]["today_status"])

        # Live habits suggestion reflects remaining afternoon habit
        c_hsug, hsug_body = self.client.request(
            "GET", f"/api/suggestions?section=habits&date={self.TEST_DATE}"
        )
        self.assertEqual(c_hsug, 200)
        self.assertIn("Afternoon: 1 left", hsug_body["suggestions"][0]["title"])

        # PATCH habit (rename & deactivate) + include_inactive filter
        c_hpatch, r_hpatch = self.client.request(
            "PATCH",
            f"/api/habits/{afternoon_id}",
            body={"title": "Afternoon Mobility", "weekly_target": 4, "is_active": False},
        )
        self.assertEqual(c_hpatch, 200)
        self.assertEqual(r_hpatch["habit"]["title"], "Afternoon Mobility")
        self.assertEqual(r_hpatch["habit"]["weekly_target"], 4)
        self.assertIs(r_hpatch["habit"]["is_active"], False)

        _, active_only = self.client.request("GET", f"/api/habits?date={self.TEST_DATE}")
        self.assertEqual([h["id"] for h in active_only["habits"]], [morning_id, evening_id])
        _, with_inactive = self.client.request(
            "GET", f"/api/habits?date={self.TEST_DATE}&include_inactive=1"
        )
        self.assertEqual(len(with_inactive["habits"]), 3)

        c_del, del_body = self.client.request("DELETE", f"/api/habits/{evening_id}")
        self.assertEqual(c_del, 200)
        self.assertIs(del_body["deleted"], True)


class TestFocusSprintsOfficeCheckinsCockpitAndSuggestions(Phase2CockpitTestBase):
    """Verify 50m sprint beat/overtime, Office 50-10 cycles, check-ins, cockpit, suggestions, and restart persistence."""

    def test_end_to_end_cockpit_sprints_office_checkins_suggestions_and_restart(self) -> None:
        pillars = self._get_pillars()
        work_pillar_id = pillars[3]["id"]
        grooming_pillar_id = pillars[0]["id"]

        # Seed a sprint task, a habit, and verify initial office summary + live suggestions
        c_sp1, r_sp1 = self.client.request(
            "POST",
            "/api/tasks",
            body={
                "title": "Finish quarterly deck",
                "pillar_id": work_pillar_id,
                "priority": "urgent",
                "is_sprint_50": True,
            },
        )
        self.assertEqual(c_sp1, 201)
        sprint_beat_id = r_sp1["task"]["id"]

        c_sp2, r_sp2 = self.client.request(
            "POST",
            "/api/tasks",
            body={
                "title": "Refactor data pipeline",
                "pillar_id": work_pillar_id,
                "priority": "high",
                "is_sprint_50": True,
            },
        )
        self.assertEqual(c_sp2, 201)
        sprint_overtime_id = r_sp2["task"]["id"]

        c_hab, r_hab = self.client.request(
            "POST",
            "/api/habits",
            body={
                "title": "Morning Grooming Check",
                "pillar_id": grooming_pillar_id,
                "time_of_day": "morning",
                "weekly_target": 5,
            },
        )
        self.assertEqual(c_hab, 201)
        habit_id = r_hab["habit"]["id"]

        # Office summary starts at 0/5
        c_off0, off0_body = self.client.request(
            "GET", f"/api/focus/office-summary?date={self.TEST_DATE}"
        )
        self.assertEqual(c_off0, 200)
        off0 = off0_body["office_summary"]
        self.assertEqual(off0["completed_cycles"], 0)
        self.assertEqual(off0["target_cycles"], 5)
        self.assertEqual(off0["target_work_minutes"], 250)
        self.assertEqual(off0["progress_pct"], 0)
        self.assertIs(off0["is_target_met"], False)
        self.assertNotEqual(off0["reminder_level"], "complete")

        # Initial live suggestions for today on TEST_DATE
        c_sug0, sug0_body = self.client.request(
            "GET", f"/api/suggestions?section=today&date={self.TEST_DATE}"
        )
        self.assertEqual(c_sug0, 200)
        sug0_ids = {item["id"]: item for item in sug0_body["suggestions"]}
        self.assertIn("today-office-50-10", sug0_ids)
        self.assertIn("today-launch-sprint-50", sug0_ids)
        self.assertEqual(sug0_ids["today-launch-sprint-50"]["action_target_id"], sprint_beat_id)
        self.assertIn("today-grooming-remaining", sug0_ids)
        self.assertIn("today-missing-checkin", sug0_ids)

        # Sprint 1: 45m (2700s <= 50m) beat-the-clock completion
        c_fs1, r_fs1 = self.client.request(
            "POST",
            "/api/focus-sessions",
            body={
                "mode": "sprint_50",
                "label": "Sprint 1",
                "task_id": sprint_beat_id,
                "planned_minutes": 50,
                "actual_seconds": 2700,
                "session_date": self.TEST_DATE,
                "mark_task_completed": True,
                "notes": "Beat the 50m clock!",
            },
        )
        self.assertEqual(c_fs1, 201)
        self.assertIs(r_fs1["session"]["beat_timebox"], True)
        self.assertEqual(r_fs1["session"]["actual_minutes"], 45)
        self.assertIsNotNone(r_fs1["updated_task"])
        self.assertIs(r_fs1["updated_task"]["is_completed"], True)
        self.assertIs(r_fs1["updated_task"]["beat_timebox"], True)
        self.assertEqual(r_fs1["updated_task"]["completed_date"], self.TEST_DATE)

        # Sprint 2: 55m (3300s > 50m) overtime completion
        c_fs2, r_fs2 = self.client.request(
            "POST",
            "/api/focus-sessions",
            body={
                "mode": "sprint_50",
                "label": "Sprint 2",
                "task_id": sprint_overtime_id,
                "planned_minutes": 50,
                "actual_seconds": 3300,
                "session_date": self.TEST_DATE,
                "mark_task_completed": True,
            },
        )
        self.assertEqual(c_fs2, 201)
        self.assertIs(r_fs2["session"]["beat_timebox"], False)
        self.assertEqual(r_fs2["session"]["actual_minutes"], 55)
        self.assertIsNotNone(r_fs2["updated_task"])
        self.assertIs(r_fs2["updated_task"]["is_completed"], True)
        self.assertIs(r_fs2["updated_task"]["beat_timebox"], False)

        # After both sprint tasks completed, sprint launch nudge disappears
        _, sug1_body = self.client.request(
            "GET", f"/api/suggestions?section=today&date={self.TEST_DATE}"
        )
        sug1_ids = {item["id"] for item in sug1_body["suggestions"]}
        self.assertNotIn("today-launch-sprint-50", sug1_ids)

        # Log 5 Office 50-10 cycles (50m work / 10m break)
        for idx in range(1, 6):
            c_off_post, r_off_post = self.client.request(
                "POST",
                "/api/focus-sessions",
                body={
                    "mode": "office_50_10",
                    "label": f"Office Cycle {idx}",
                    "planned_minutes": 50,
                    "actual_seconds": 3000,
                    "break_minutes": 10,
                    "session_date": self.TEST_DATE,
                },
            )
            self.assertEqual(c_off_post, 201)
            self.assertIs(r_off_post["session"]["is_office_cycle"], True)
            self.assertEqual(r_off_post["session"]["office_cycle_number"], idx)
            if idx == 2:
                mid = r_off_post["office_summary"]
                self.assertEqual(mid["completed_cycles"], 2)
                self.assertEqual(mid["logged_work_minutes"], 100)
                self.assertEqual(mid["progress_pct"], 40)
                self.assertIs(mid["is_target_met"], False)

        c_off5, off5_body = self.client.request(
            "GET", f"/api/focus/office-summary?date={self.TEST_DATE}"
        )
        self.assertEqual(c_off5, 200)
        off5 = off5_body["office_summary"]
        self.assertEqual(off5["completed_cycles"], 5)
        self.assertEqual(off5["logged_work_minutes"], 250)
        self.assertEqual(off5["target_work_minutes"], 250)
        self.assertEqual(off5["progress_pct"], 100)
        self.assertIs(off5["is_target_met"], True)
        self.assertEqual(off5["reminder_level"], "complete")

        # Complete the habit for TEST_DATE
        c_hlog, _ = self.client.request(
            "POST",
            f"/api/habits/{habit_id}/log",
            body={"date": self.TEST_DATE, "status": "completed"},
        )
        self.assertEqual(c_hlog, 200)

        # Daily Mood & Energy Check-in validation & partial/full upserts
        invalid_checkins = [
            {"mood_score": 0},
            {"mood_score": 6},
            {"mood_score": True},
            {"energy_score": 0},
            {"energy_score": 6},
            {"energy_score": False},
            {},
        ]
        for bad in invalid_checkins:
            code_bad, err_bad = self.client.request(
                "PUT", f"/api/checkins/{self.TEST_DATE}", body=bad
            )
            self.assertEqual(code_bad, 400, f"Expected 400 for {bad}, got {code_bad}")
            self.assertEqual(err_bad["error"], "validation_error")

        c_bad_date, _ = self.client.request(
            "PUT", "/api/checkins/2026-02-30", body={"mood_score": 4}
        )
        self.assertEqual(c_bad_date, 400)

        # Partial 1-tap mood upsert
        c_chk1, r_chk1 = self.client.request(
            "PUT", f"/api/checkins/{self.TEST_DATE}", body={"mood_score": 4}
        )
        self.assertEqual(c_chk1, 200)
        self.assertEqual(r_chk1["checkin"]["mood_score"], 4)
        self.assertEqual(r_chk1["checkin"]["energy_score"], 3)
        self.assertEqual(r_chk1["checkin"]["reflection"], "")

        # Follow-up energy + reflection upsert preserves mood_score
        c_chk2, r_chk2 = self.client.request(
            "PUT",
            f"/api/checkins/{self.TEST_DATE}",
            body={"energy_score": 5, "reflection": "Strong morning routine"},
        )
        self.assertEqual(c_chk2, 200)
        self.assertEqual(r_chk2["checkin"]["mood_score"], 4)
        self.assertEqual(r_chk2["checkin"]["energy_score"], 5)
        self.assertEqual(r_chk2["checkin"]["reflection"], "Strong morning routine")

        # Live suggestions now reflect completed Office 50-10 & logged check-in
        c_sug2, sug2_body = self.client.request(
            "GET", f"/api/suggestions?section=today&date={self.TEST_DATE}"
        )
        self.assertEqual(c_sug2, 200)
        sug2_ids = {item["id"] for item in sug2_body["suggestions"]}
        self.assertIn("today-office-complete", sug2_ids)
        self.assertNotIn("today-office-50-10", sug2_ids)
        self.assertNotIn("today-missing-checkin", sug2_ids)
        self.assertNotIn("today-grooming-remaining", sug2_ids)

        # Unified /api/cockpit payload verification
        c_cockpit, cockpit = self.client.request(
            "GET", f"/api/cockpit?date={self.TEST_DATE}"
        )
        self.assertEqual(c_cockpit, 200)
        self.assertEqual(cockpit["date"], self.TEST_DATE)
        self.assertEqual(len(cockpit["tasks"]), 2)
        self.assertEqual(len(cockpit["habits"]), 1)
        self.assertEqual(cockpit["habits_summary"]["completed_today"], 1)
        self.assertEqual(cockpit["habits_summary"]["completion_pct"], 100)
        self.assertEqual(cockpit["checkin"]["mood_score"], 4)
        self.assertEqual(cockpit["checkin"]["energy_score"], 5)
        self.assertEqual(cockpit["office_summary"]["completed_cycles"], 5)
        self.assertEqual(len(cockpit["recent_sessions"]), 7)
        self.assertEqual(cockpit["score"]["tasks_completed_today"], 2)
        self.assertEqual(cockpit["score"]["tasks_open"], 0)
        self.assertEqual(cockpit["score"]["habits_completed_today"], 1)
        self.assertEqual(cockpit["score"]["sprints_beaten_today"], 1)
        self.assertEqual(cockpit["score"]["focus_minutes_today"], 350)
        self.assertEqual(cockpit["score"]["score_pct"], 100)

        # Restart server completely against the same SQLite DB and verify persistence
        self._restart_server()

        c_after, cockpit_after = self.client.request(
            "GET", f"/api/cockpit?date={self.TEST_DATE}"
        )
        self.assertEqual(c_after, 200)
        self.assertEqual(cockpit_after["office_summary"]["completed_cycles"], 5)
        self.assertEqual(cockpit_after["office_summary"]["reminder_level"], "complete")
        self.assertEqual(cockpit_after["checkin"]["reflection"], "Strong morning routine")
        self.assertEqual(cockpit_after["score"]["sprints_beaten_today"], 1)
        self.assertEqual(cockpit_after["score"]["focus_minutes_today"], 350)
        self.assertEqual(len(cockpit_after["recent_sessions"]), 7)

    def test_active_session_patch_delete_and_checkin_post_get(self) -> None:
        pillars = self._get_pillars()
        c_task, r_task = self.client.request(
            "POST",
            "/api/tasks",
            body={
                "title": "Active sprint session task",
                "pillar_id": pillars[3]["id"],
                "is_sprint_50": True,
            },
        )
        self.assertEqual(c_task, 201)
        task_id = r_task["task"]["id"]

        # Start an active session (ended_at=None)
        c_start, r_start = self.client.request(
            "POST",
            "/api/focus-sessions",
            body={
                "mode": "sprint_50",
                "label": "Live sprint",
                "task_id": task_id,
                "planned_minutes": 50,
                "actual_seconds": 0,
                "status": "active",
                "session_date": self.TEST_DATE,
            },
        )
        self.assertEqual(c_start, 201)
        session_id = r_start["session"]["id"]
        self.assertEqual(r_start["session"]["status"], "active")
        self.assertIsNone(r_start["session"]["ended_at"])

        # Active sessions are queryable via ?status=active and excluded from cockpit recent_sessions
        c_act, act_body = self.client.request(
            "GET", "/api/focus-sessions?status=active&limit=1"
        )
        self.assertEqual(c_act, 200)
        self.assertEqual([s["id"] for s in act_body["sessions"]], [session_id])

        c_cp_act, cp_act_body = self.client.request(
            "GET", f"/api/cockpit?date={self.TEST_DATE}"
        )
        self.assertEqual(c_cp_act, 200)
        self.assertNotIn(session_id, [s["id"] for s in cp_act_body["recent_sessions"]])

        # Complete active session via PATCH and atomically complete linked sprint task
        c_finish, r_finish = self.client.request(
            "PATCH",
            f"/api/focus-sessions/{session_id}",
            body={
                "status": "completed",
                "actual_seconds": 2880,
                "notes": "48m clean finish",
                "mark_task_completed": True,
            },
        )
        self.assertEqual(c_finish, 200)
        self.assertEqual(r_finish["session"]["status"], "completed")
        self.assertEqual(r_finish["session"]["actual_minutes"], 48)
        self.assertIs(r_finish["session"]["beat_timebox"], True)
        self.assertIsNotNone(r_finish["session"]["ended_at"])
        self.assertIs(r_finish["updated_task"]["is_completed"], True)
        self.assertIs(r_finish["updated_task"]["beat_timebox"], True)

        # Query filtered focus sessions and delete the session
        c_q, q_body = self.client.request(
            "GET", f"/api/focus-sessions?task_id={task_id}&mode=sprint_50"
        )
        self.assertEqual(c_q, 200)
        self.assertEqual([s["id"] for s in q_body["sessions"]], [session_id])

        c_del, del_body = self.client.request(
            "DELETE", f"/api/focus-sessions/{session_id}"
        )
        self.assertEqual(c_del, 200)
        self.assertIs(del_body["deleted"], True)

        c_del_404, _ = self.client.request(
            "DELETE", f"/api/focus-sessions/{session_id}"
        )
        self.assertEqual(c_del_404, 404)

        # POST /api/checkins and GET /api/checkins
        c_post_chk, r_post_chk = self.client.request(
            "POST",
            "/api/checkins",
            body={
                "date": "2026-12-08",
                "mood_score": 5,
                "energy_score": 4,
                "reflection": "High energy Tuesday",
            },
        )
        self.assertEqual(c_post_chk, 200)
        self.assertEqual(r_post_chk["checkin"]["checkin_date"], "2026-12-08")

        c_get_chk, r_get_chk = self.client.request("GET", "/api/checkins?date=2026-12-08")
        self.assertEqual(c_get_chk, 200)
        self.assertEqual(r_get_chk["checkin"]["mood_score"], 5)
        self.assertEqual(len(r_get_chk["recent"]), 1)


if __name__ == "__main__":
    unittest.main()
