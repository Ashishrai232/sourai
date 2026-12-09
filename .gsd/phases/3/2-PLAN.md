---
phase: 3
plan: 2
wave: 1
depends_on: []
files_modified:
  - frontend/src/types/sourai.ts
  - frontend/src/api/client.ts
  - frontend/src/hooks/useFocusTimer.ts
  - frontend/src/components/FocusTimerPanel.tsx
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "frontend/src/types/sourai.ts defines complete strict TypeScript contracts for Goals, Milestones, Books, BookLogs, Wants, and Phase 3 SuggestionActionIntents while keeping GoalSummary backwards-compatible."
    - "frontend/src/api/client.ts exposes typed CRUD and action methods for Goals, Milestones, Bookshelf (+pages logging), and Wants/Wishlist."
    - "useFocusTimer exposes startGoalSprint(goal, milestoneTitle?) and startGoalFocus(goal, milestoneTitle?) and supports markGoalCompleted when completing a goal-linked 50-minute sprint."
    - "FocusTimerPanel renders goal-linked sprint actions cleanly when a 50m sprint is linked to a goal without a linked task."
  artifacts:
    - "frontend/src/types/sourai.ts includes Goal, Milestone, Book, BookLog, Want, and updated FocusSessionMutationResult types."
    - "frontend/src/api/client.ts provides typed REST methods for all Phase 3 endpoints."
    - "frontend/src/hooks/useFocusTimer.ts implements startGoalSprint and startGoalFocus."
    - "frontend/src/components/FocusTimerPanel.tsx supports goal-linked sprint completion controls."
  key_links:
    - "Goal extends GoalSummary in frontend/src/types/sourai.ts so Phase 2 TodayCockpitView/TodoPanel/FocusTimerPanel remain seamlessly compatible."
    - "useFocusTimer.ts calls api.createFocusSession with mark_goal_completed when requested on goal-linked sprint_50 completion."
---

# Plan 3.2: Phase 3 TypeScript Domain Contracts, Typed API Client & Goal Sprint Timer Support

## Objective
Define the complete frontend TypeScript contract, typed REST API client methods, and Focus Timer goal-sprint capabilities (`REQ-07`, `REQ-08`, `REQ-09`, `REQ-16`, `REQ-18`) so all Phase 3 UI modules (`Goals`, `Bookshelf`, `Wants`) can be implemented in parallel in Wave 2 with strict type safety.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- frontend/src/types/sourai.ts
- frontend/src/api/client.ts
- frontend/src/hooks/useFocusTimer.ts
- frontend/src/components/FocusTimerPanel.tsx

## Tasks

<task type="auto">
  <name>Extend frontend/src/types/sourai.ts with Phase 3 Goal, Milestone, Book, and Want types</name>
  <files>
    frontend/src/types/sourai.ts
  </files>
  <action>
    Add all Phase 3 domain interfaces, filter payloads, and updated timer/suggestion types to `frontend/src/types/sourai.ts` while preserving existing Phase 1/2 types intact.

    Steps:
    1. Update `SuggestionActionIntent`:
       - `"navigate" | "start_office" | "start_sprint" | "start_goal_sprint" | "focus_checkin" | "focus_book" | "focus_want"`
    2. Goals & Milestones:
       - `export type GoalProgressSource = "status" | "manual" | "milestones" | "tasks" | "metric" | "none";`
       - Keep `GoalSummary` intact (add optional `is_sprint_50?: boolean; progress_pct?: number;`).
       - Add `Milestone` (`id, goal_id, title, is_completed, sort_order, completed_at, created_at, updated_at`), `MilestoneCreate` (`title, is_completed?, sort_order?`), `MilestoneUpdate` (`title?, is_completed?, sort_order?`).
       - Add `GoalLinkedTaskSummary` (`id, title, priority, is_completed, due_date, is_sprint_50, beat_timebox`).
       - Add `Goal extends GoalSummary` with required `description: string`, `pillar_name: string | null`, `pillar_color: string | null`, `is_sprint_50: boolean`, `progress_override: number | null`, `metric_current: number | null`, `metric_target: number | null`, `metric_unit: string`, `progress_pct: number`, `progress_source: GoalProgressSource`, `milestones_total: number`, `milestones_completed: number`, `linked_tasks_total: number`, `linked_tasks_completed: number`, `focus_minutes_logged: number`, `focus_sessions_count: number`, `sprints_beaten_count: number`, `milestones: Milestone[]`, `linked_tasks: GoalLinkedTaskSummary[]`, `reward_wants_count: number`, `is_overdue: boolean`, `completed_at: string | null`, `created_at: string`, `updated_at: string`.
       - Add `GoalCreate`, `GoalUpdate`, `GoalFilters`.
    3. Bookshelf:
       - `export type BookShelfStatus = "to_read" | "reading" | "completed" | "paused";`
       - `BookLog` (`id, book_id, log_date, pages_read, page_after, note, created_at`).
       - `Book` (`id, title, author, status, total_pages, current_page, progress_pct, remaining_pages, pillar_id, pillar_name, pillar_color, cover_color, rating, takeaways, started_date, completed_date, pages_read_today, pages_per_day, estimated_days_left, estimated_finish_date, recent_logs, created_at, updated_at`).
       - `BooksSummary` (`total, to_read, reading, completed, paused, pages_read_today, total_pages_read, avg_rating`).
       - `BookCreate`, `BookUpdate`, `BookProgressPayload` (`delta_pages?, current_page?, date?, note?`), `BookFilters`.
    4. Wants / Wishlist:
       - `export type WantPriority = "low" | "medium" | "high";`
       - `export type WantStatus = "waiting" | "approved" | "purchased" | "archived";`
       - `Want` (`id, title, category, pillar_id, pillar_name, pillar_color, estimated_cost, currency, priority, why_note, cooling_off_date, cooling_off_days_left, is_cooling_off_complete, is_ready_to_buy, status, reward_goal_id, reward_goal_title, reward_goal_status, is_reward_unlocked, purchased_date, created_at, updated_at`).
       - `WantsSummary` (`total, waiting, approved, purchased, archived, ready_count, active_estimated_cost, purchased_cost`).
       - `WantCreate`, `WantUpdate`, `WantFilters`.
    5. Extend `FocusSessionCreate`, `FocusSessionUpdate` with `mark_goal_completed?: boolean`, and `FocusSessionMutationResult` with `updated_goal?: Goal | null`.

    AVOID: Breaking existing `GoalSummary` usage in `TodayCockpitView`, `TodoPanel`, or `FocusTimerPanel`; AVOID using `any` anywhere in `sourai.ts`.
    USE: Exact field names matching `backend/growth_metrics.py` and `backend/routes_cockpit.py`.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    frontend/src/types/sourai.ts defines all Phase 3 types cleanly and passes strict tsc --noEmit.
  </done>
</task>

<task type="auto">
  <name>Add Phase 3 Goals, Milestones, Bookshelf, and Wants endpoints to frontend/src/api/client.ts</name>
  <files>
    frontend/src/api/client.ts
  </files>
  <action>
    Implement typed API methods on `api` in `frontend/src/api/client.ts` for all Phase 3 endpoints.

    Steps:
    1. Update `getGoals(filters?: GoalStatus | "all" | GoalFilters): Promise<Goal[]>`:
       - Support both legacy string (`"active"` / `"all"`) and `GoalFilters` object (`status`, `pillar_id`, `sprint_only`, `q`, `date`) so existing callers in `App.tsx` keep working seamlessly while Phase 3 gets full filtering and `Goal[]` responses.
    2. Add Goal & Milestone CRUD methods:
       - `getGoal(id: number, date?: string): Promise<Goal>` (`GET /api/goals/${id}?date=...`)
       - `createGoal(payload: GoalCreate): Promise<Goal>` (`POST /api/goals`)
       - `updateGoal(id: number, patch: GoalUpdate): Promise<Goal>` (`PATCH /api/goals/${id}`)
       - `deleteGoal(id: number): Promise<{ deleted: boolean; id: number }>` (`DELETE /api/goals/${id}`)
       - `createMilestone(goalId: number, payload: MilestoneCreate): Promise<{ milestone: Milestone; goal: Goal }>` (`POST /api/goals/${goalId}/milestones`)
       - `updateMilestone(id: number, patch: MilestoneUpdate): Promise<{ milestone: Milestone; goal: Goal }>` (`PATCH /api/milestones/${id}`)
       - `toggleMilestone(id: number): Promise<{ milestone: Milestone; goal: Goal }>` (`POST /api/milestones/${id}/toggle`, `{}`)
       - `deleteMilestone(id: number): Promise<{ deleted: boolean; id: number; goal: Goal }>` (`DELETE /api/milestones/${id}`)
    3. Add Bookshelf methods:
       - `getBooks(filters?: BookFilters, date: string = getLocalDateIso()): Promise<{ books: Book[]; summary: BooksSummary }>` (`GET /api/books?...`)
       - `createBook(payload: BookCreate): Promise<Book>` (`POST /api/books`)
       - `updateBook(id: number, patch: BookUpdate): Promise<Book>` (`PATCH /api/books/${id}`)
       - `logBookProgress(id: number, payload: BookProgressPayload): Promise<{ book: Book; log: BookLog | null }>` (`POST /api/books/${id}/progress`, defaults `date: payload.date ?? getLocalDateIso()`)
       - `deleteBook(id: number): Promise<{ deleted: boolean; id: number }>` (`DELETE /api/books/${id}`)
    4. Add Wants / Wishlist methods:
       - `getWants(filters?: WantFilters, date: string = getLocalDateIso()): Promise<{ wants: Want[]; summary: WantsSummary }>` (`GET /api/wants?...`)
       - `createWant(payload: WantCreate): Promise<Want>` (`POST /api/wants`)
       - `updateWant(id: number, patch: WantUpdate): Promise<Want>` (`PATCH /api/wants/${id}`)
       - `deleteWant(id: number): Promise<{ deleted: boolean; id: number }>` (`DELETE /api/wants/${id}`)

    AVOID: Dropping backwards compatibility on `api.getGoals("active")` or omitting `getLocalDateIso()` on `getBooks`/`getWants`/`logBookProgress`.
    USE: Existing `request<T>` helper and `URLSearchParams`.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    frontend/src/api/client.ts exposes fully typed methods for all Phase 3 Goals, Milestones, Books, and Wants endpoints and passes tsc --noEmit.
  </done>
</task>

<task type="auto">
  <name>Add startGoalSprint / startGoalFocus to useFocusTimer.ts and goal-sprint controls to FocusTimerPanel.tsx</name>
  <files>
    frontend/src/hooks/useFocusTimer.ts
    frontend/src/components/FocusTimerPanel.tsx
  </files>
  <action>
    Extend `useFocusTimer` and `FocusTimerPanel` for `REQ-18` Phase 3 completion so Goals and Milestones can launch directly into the 50-minute Focus Timer and track beat-the-clock wins.

    Steps:
    1. In `frontend/src/hooks/useFocusTimer.ts`:
       - Extend `FocusTimerController` interface:
         - `completeNow: (opts?: { markTaskCompleted?: boolean; markGoalCompleted?: boolean }) => Promise<void>;`
         - `startGoalSprint: (goal: GoalSummary, milestoneTitle?: string) => void;`
         - `startGoalFocus: (goal: GoalSummary, milestoneTitle?: string) => void;`
       - Implement `startGoalSprint(goal, milestoneTitle?)`:
         - Sets `mode: "sprint_50"`, `phase: "work"`, `status: "running"`, `plannedSeconds: (goal.timebox_minutes && goal.timebox_minutes > 0 ? goal.timebox_minutes : 50) * 60`, `elapsedSeconds: 0`, `remainingSeconds: planned`, `overtimeSeconds: 0`, `label: milestoneTitle ? `${goal.title}: ${milestoneTitle}` : goal.title`, `linkedTaskId: null`, `linkedGoalId: goal.id`, `lastCompletionBanner: null`.
         - Resets/initializes `accumulatedMsRef`, `segmentStartMsRef`, `startedAtIsoRef`.
       - Implement `startGoalFocus(goal, milestoneTitle?)`:
         - If `goal.is_sprint_50 || goal.timebox_minutes === 50`, delegates to `startGoalSprint(goal, milestoneTitle)`.
         - Otherwise starts `office_50_10` (if currently selected) or `pomodoro` with `linkedGoalId: goal.id`, `linkedTaskId: null`, and `label`.
       - Update `completeNow`:
         - For `sprint_50`, when `opts?.markGoalCompleted && snap.linkedGoalId !== null`, include `mark_goal_completed: true` in `persistFocusSession(...)`.
    2. In `frontend/src/components/FocusTimerPanel.tsx`:
       - Filter goal selector options to active goals plus any currently `timer.linkedGoalId` so completed/archived goals don't clutter active selection.
       - When `timer.mode === "sprint_50"` and `timer.linkedTaskId === null && timer.linkedGoalId !== null` (while running, overtime, or paused):
         - Primary green/amber CTA reads `"Beat Clock & Log Goal Sprint"` (or `"Finish & Log Overtime"` in overtime) calling `timer.completeNow()`, plus a compact secondary button `"Complete Goal"` calling `timer.completeNow({ markGoalCompleted: true })` so users can either log a beat-the-clock sprint toward a multi-milestone goal OR finish the entire goal in one click!

    AVOID: Clearing `linkedTaskId` when starting a standalone timer unless explicitly launching a goal sprint/focus; AVOID altering existing task-linked sprint behavior.
    USE: Existing ref/snapshot sync discipline in `useFocusTimer.ts`.
  </action>
  <verify>
    npm --prefix frontend run typecheck && npm --prefix frontend run build
  </verify>
  <done>
    useFocusTimer exposes startGoalSprint and startGoalFocus, FocusTimerPanel supports goal-linked 50m sprints, and frontend typecheck + build succeed.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `frontend/src/types/sourai.ts` defines complete strict TypeScript contracts for Phase 3 modules.
- [ ] `frontend/src/api/client.ts` exposes typed methods for Goals, Milestones, Books, and Wants.
- [ ] `useFocusTimer.ts` and `FocusTimerPanel.tsx` support launching and completing 50m sprints directly on Goals/Milestones.

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] `npm --prefix frontend run typecheck && npm --prefix frontend run build` exits 0
