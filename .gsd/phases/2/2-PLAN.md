---
phase: 2
plan: 2
wave: 1
depends_on: []
files_modified:
  - frontend/src/types/sourai.ts
  - frontend/src/api/client.ts
  - frontend/src/hooks/useFocusTimer.ts
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "frontend/src/types/sourai.ts defines strongly typed Phase 2 interfaces matching Plan 2.1 backend JSON contracts (Task, HabitWithStats, FocusSession, OfficeSummary, DailyCheckin, GoalSummary, CockpitData, Settings.office_notifications_enabled, SuggestionItem.action_intent)."
    - "frontend/src/api/client.ts exposes typed fetch wrappers for tasks, habits, habit logs, focus sessions, office summary, check-ins, goals, cockpit summary, and local calendar date formatting (getLocalDateIso)."
    - "frontend/src/hooks/useFocusTimer.ts implements a timestamp-accurate timer state machine supporting Pomodoro (25/5), Office 50-10 mode (work/break transitions + optional Browser Notification reminders), 50-min Sprint countdown with overtime & beat-the-clock completion, Custom timer, and Stopwatch, logging sessions to /api/focus-sessions."
    - "npm --prefix frontend run typecheck passes with strict TypeScript (noUnusedLocals, noUnusedParameters)."
  artifacts:
    - "frontend/src/types/sourai.ts exports all Phase 2 domain types."
    - "frontend/src/api/client.ts exports typed API client methods and getLocalDateIso()."
    - "frontend/src/hooks/useFocusTimer.ts exports FocusTimerController and useFocusTimer()."
  key_links:
    - "frontend/src/api/client.ts calls /api/tasks, /api/habits, /api/focus-sessions, /api/focus/office-summary, /api/checkins, /api/goals, /api/cockpit, and /api/suggestions?date=YYYY-MM-DD."
    - "frontend/src/hooks/useFocusTimer.ts logs finished/interrupted sessions via api.createFocusSession() and emits optional Browser Notification alerts when settings.office_notifications_enabled is true."
---

# Plan 2.2: Phase 2 Domain Types, Typed API Client & Persistent Focus Timer Hook

## Objective
Create the strongly typed frontend foundation for Phase 2 in parallel with the backend: extend TypeScript domain interfaces (`sourai.ts`), implement all Phase 2 `/api/*` client methods (`client.ts`), and build the persistent `useFocusTimer` controller hook supporting Pomodoro `25/5`, Office `50-10` mode (with 5-hour progress & optional Browser Notification reminders), `50-min` sprint tasks (with overtime & beat-the-clock completion), Custom timers, and Stopwatch.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- .gsd/DECISIONS.md
- frontend/src/types/sourai.ts
- frontend/src/api/client.ts
- frontend/tsconfig.json

## Tasks

<task type="auto">
  <name>Extend frontend/src/types/sourai.ts with Phase 2 domain interfaces</name>
  <files>
    frontend/src/types/sourai.ts
  </files>
  <action>
    Update `frontend/src/types/sourai.ts` preserving all Phase 1 exports while adding exact Phase 2 types matching Plan 2.1 backend JSON payloads.

    Steps:
    1. Update `Settings` and `SettingsUpdate` to include `office_notifications_enabled: boolean` (optional in `SettingsUpdate`).
    2. Update `SuggestionItem` to add optional `action_intent?: "navigate" | "start_office" | "start_sprint" | "focus_checkin"` and `action_target_id?: number | null`.
    3. Add Tasks & Goals types (`REQ-03`, `REQ-18`):
       - `TaskPriority = "low" | "medium" | "high" | "urgent"`
       - `TaskSort = "smart" | "priority" | "due_date" | "created_at"`
       - `GoalSummary` (`id`, `title`, `pillar_id: number | null`, `status`, `target_date: string | null`, `estimated_minutes: number | null`, `timebox_minutes: number | null`, `beat_timebox: boolean`)
       - `Task` (`id`, `title`, `notes`, `pillar_id: number | null`, `pillar_name: string | null`, `pillar_color: string | null`, `goal_id: number | null`, `goal_title: string | null`, `priority: TaskPriority`, `due_date: string | null`, `scheduled_date: string | null`, `estimated_minutes: number | null`, `timebox_minutes: number | null`, `beat_timebox: boolean`, `is_completed: boolean`, `completed_date: string | null`, `completed_at: string | null`, `focus_minutes_logged: number`, `created_at`, `updated_at`)
       - `TaskCreate` and `TaskUpdate` (with optional `is_sprint_50?: boolean` on `TaskCreate`).
    4. Add Habits & Self-Grooming types (`REQ-04`):
       - `HabitTimeOfDay = "morning" | "afternoon" | "evening" | "anytime"`
       - `HabitLogStatus = "completed" | "freeze" | "skipped"`
       - `HabitDayLog = { date: string; day_label: string; status: HabitLogStatus | null }`
       - `HabitWithStats` (`id`, `title`, `description`, `pillar_id: number | null`, `pillar_name: string | null`, `pillar_color: string | null`, `time_of_day: HabitTimeOfDay`, `weekly_target: number`, `streak_freezes: number`, `is_grooming: boolean`, `is_active: boolean`, `sort_order: number`, `created_at`, `updated_at`, `today_status: HabitLogStatus | null`, `week_start: string`, `week_end: string`, `week_completed: number`, `week_freezes: number`, `week_effective: number`, `week_target_met: boolean`, `current_streak_weeks: number`, `best_streak_weeks: number`, `current_day_streak: number`, `week_days: HabitDayLog[]`)
       - `HabitsSummary = { total: number; completed_today: number; frozen_today: number; completion_pct: number; by_time_of_day: Record<HabitTimeOfDay, { total: number; completed: number }> }`
       - `HabitCreate`, `HabitUpdate`.
    5. Add Focus Timer, Office 50-10, Check-in & Cockpit types (`REQ-05`, `REQ-06`, `REQ-17`):
       - `FocusSessionMode = "pomodoro" | "office_50_10" | "sprint_50" | "custom" | "stopwatch"`
       - `FocusSessionStatus = "completed" | "interrupted" | "active"`
       - `FocusSession` (`id`, `mode`, `label`, `task_id: number | null`, `task_title: string | null`, `goal_id: number | null`, `goal_title: string | null`, `planned_minutes`, `actual_minutes`, `actual_seconds`, `is_office_cycle`, `office_cycle_number: number | null`, `beat_timebox`, `status`, `session_date`, `started_at`, `ended_at: string | null`, `notes`, `break_minutes`)
       - `FocusSessionCreate`, `FocusSessionUpdate`, `FocusSessionMutationResult = { session: FocusSession; office_summary: OfficeSummary; updated_task: Task | null }`
       - `OfficeSummary` (`date`, `office_target_hours`, `office_work_minutes`, `office_break_minutes`, `target_cycles`, `completed_cycles`, `target_work_minutes`, `logged_work_seconds`, `logged_work_minutes`, `equivalent_office_hours`, `remaining_cycles`, `remaining_work_minutes`, `progress_pct`, `is_target_met`, `reminder_level: "complete" | "behind" | "active"`, `reminder_message`)
       - `DailyCheckin` (`id`, `checkin_date`, `mood_score`, `energy_score`, `reflection`, `created_at`, `updated_at`) and `DailyCheckinUpsert`
       - `CockpitScore` (`completed_items`, `total_items`, `score_pct`, `tasks_completed_today`, `tasks_open`, `habits_completed_today`, `habits_total`, `sprints_beaten_today`, `focus_minutes_today`)
       - `CockpitData` (`date`, `tasks: Task[]`, `habits: HabitWithStats[]`, `habits_summary: HabitsSummary`, `checkin: DailyCheckin | null`, `office_summary: OfficeSummary`, `recent_sessions: FocusSession[]`, `score: CockpitScore`).

    AVOID: Removing or renaming any existing Phase 1 interfaces (`HealthStatus`, `Settings`, `Pillar`, `SuggestionItem`, `NavSectionMeta`, `SectionId`, `ThemeMode`); AVOID using `any`.
    USE: Exact field names matching Plan 2.1 backend JSON payloads.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    frontend/src/types/sourai.ts compiles cleanly under strict TypeScript with all Phase 1 and Phase 2 interfaces exported.
  </done>
</task>

<task type="auto">
  <name>Extend frontend/src/api/client.ts with Phase 2 API endpoints and local date helper</name>
  <files>
    frontend/src/api/client.ts
  </files>
  <action>
    Add local date formatting and typed REST client methods to `frontend/src/api/client.ts` for all Phase 2 endpoints.

    Steps:
    1. Add `getLocalDateIso(date: Date = new Date()): string` using local `getFullYear()`, `getMonth() + 1`, `getDate()` padded to 2 digits (`YYYY-MM-DD`). Never use `toISOString().slice(0, 10)` for local calendar days.
    2. Extend `api` object in `frontend/src/api/client.ts`:
       - Update `getSuggestions(section: SectionId, date?: string)`: append `&date=${encodeURIComponent(date)}` when `date` is passed (or default to `getLocalDateIso()`).
       - `getCockpit(date: string = getLocalDateIso()): Promise<CockpitData>` -> `GET /api/cockpit?date=...`
       - `getGoals(status?: string): Promise<GoalSummary[]>` -> `GET /api/goals`
       - Tasks:
         - `getTasks(filters?: { status?: "all" | "open" | "completed"; pillar_id?: number; priority?: string; sprint_only?: boolean; q?: string; sort?: TaskSort }): Promise<Task[]>` -> `GET /api/tasks?...`
         - `createTask(payload: TaskCreate): Promise<Task>` -> `POST /api/tasks`
         - `updateTask(id: number, patch: TaskUpdate): Promise<Task>` -> `PATCH /api/tasks/${id}`
         - `toggleTask(id: number, date: string = getLocalDateIso()): Promise<Task>` -> `POST /api/tasks/${id}/toggle`
         - `deleteTask(id: number): Promise<{ deleted: boolean; id: number }>` -> `DELETE /api/tasks/${id}`
       - Habits:
         - `getHabits(date: string = getLocalDateIso(), timeOfDay?: HabitTimeOfDay): Promise<{ date: string; habits: HabitWithStats[]; summary: HabitsSummary }>` -> `GET /api/habits?...`
         - `createHabit(payload: HabitCreate): Promise<HabitWithStats>` -> `POST /api/habits`
         - `updateHabit(id: number, patch: HabitUpdate): Promise<HabitWithStats>` -> `PATCH /api/habits/${id}`
         - `deleteHabit(id: number): Promise<{ deleted: boolean; id: number }>` -> `DELETE /api/habits/${id}`
         - `logHabit(id: number, payload: { date?: string; status?: HabitLogStatus | null; note?: string; toggle?: boolean }): Promise<HabitWithStats>` -> `POST /api/habits/${id}/log`
       - Focus Sessions & Office Summary:
         - `getFocusSessions(params?: { date?: string; mode?: FocusSessionMode; limit?: number }): Promise<{ sessions: FocusSession[]; office_summary: OfficeSummary }>`
         - `createFocusSession(payload: FocusSessionCreate): Promise<FocusSessionMutationResult>` -> `POST /api/focus-sessions`
         - `updateFocusSession(id: number, patch: FocusSessionUpdate): Promise<FocusSessionMutationResult>` -> `PATCH /api/focus-sessions/${id}`
         - `deleteFocusSession(id: number): Promise<{ deleted: boolean; id: number }>` -> `DELETE /api/focus-sessions/${id}`
         - `getOfficeSummary(date: string = getLocalDateIso()): Promise<OfficeSummary>` -> `GET /api/focus/office-summary?date=...`
       - Daily Check-ins:
         - `getCheckin(date: string = getLocalDateIso()): Promise<{ date: string; checkin: DailyCheckin | null; recent: DailyCheckin[] }>` -> `GET /api/checkins?date=...`
         - `upsertCheckin(date: string, payload: DailyCheckinUpsert): Promise<DailyCheckin>` -> `PUT /api/checkins/${encodeURIComponent(date)}`

    AVOID: Using `toISOString().slice(0, 10)` for local dates because UTC shifts can log late-evening self-grooming checkoffs onto tomorrow's date; AVOID ignoring `ApiError` error shapes or using `any`.
    USE: Existing `request<T>()` helper and `URLSearchParams` for clean query encoding.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    frontend/src/api/client.ts exposes typed Phase 2 API wrappers and getLocalDateIso() with zero TypeScript errors.
  </done>
</task>

<task type="auto">
  <name>Build persistent useFocusTimer hook supporting Office 50-10, 50m Sprints, Pomodoro, Custom, Stopwatch & Browser Notifications</name>
  <files>
    frontend/src/hooks/useFocusTimer.ts
  </files>
  <action>
    Create `frontend/src/hooks/useFocusTimer.ts` encapsulating the focus timer state machine so the timer continues ticking smoothly across section switches (`Today`, `Habits`, `Settings`, etc.) and handles Office 50-10 cycling, 50-min sprint overtime + beat-the-clock logging, and optional Browser Notifications.

    Steps:
    1. Define `UseFocusTimerOptions`:
       - `settings: Settings | null`
       - `officeSummary: OfficeSummary | null`
       - `onSessionLogged: (result: FocusSessionMutationResult) => void`
       - `onError?: (message: string) => void`
    2. Define `FocusTimerController` interface:
       - State: `mode: FocusSessionMode`, `phase: "work" | "break"`, `status: "idle" | "running" | "paused" | "overtime"`, `plannedSeconds: number`, `elapsedSeconds: number`, `remainingSeconds: number`, `overtimeSeconds: number`, `label: string`, `linkedTaskId: number | null`, `linkedGoalId: number | null`, `customMinutes: number`, `saving: boolean`, `lastCompletionBanner: string | null`, `notificationPermission: NotificationPermission | "unsupported"`.
       - Actions: `selectMode(mode)`, `setCustomMinutes(mins)`, `setLabel(label)`, `setLinkedTaskId(id)`, `setLinkedGoalId(id)`, `start()`, `pause()`, `resume()`, `reset()`, `completeNow(opts?: { markTaskCompleted?: boolean })`, `startOfficeCycle()`, `startTaskSprint(task: Task)`, `startTaskFocus(task: Task)`, `skipBreak()`, `dismissBanner()`, `requestNotificationPermission()`.
    3. Implement accurate timestamp-delta ticking (`useRef` holding `segmentStartMs` + `accumulatedSeconds` so browser tab backgrounding never drifts):
       - **Pomodoro**: defaults to 25m work (`25 * 60`s); when work reaches 0, logs `focus_sessions` (`mode="pomodoro"`, `status="completed"`), optionally starts 5m break countdown (`phase="break"`).
       - **Office 50-10 (`mode === "office_50_10"`)**: uses `settings?.office_work_minutes ?? 50` for work and `settings?.office_break_minutes ?? 10` for break. When work block reaches 0:
         - Automatically logs `focus_sessions` (`mode="office_50_10"`, `is_office_cycle=true`, `status="completed"`, `break_minutes=officeBreakMinutes`, `session_date=getLocalDateIso()`).
         - Fires browser `Notification` if `settings?.office_notifications_enabled` and `Notification.permission === "granted"`.
         - Automatically transitions to `phase = "break"` (`10m` countdown) and sets `lastCompletionBanner` ("Office work block complete! Break started.").
         - When break reaches 0: stops cleanly at idle (`phase = "work"`) with banner + optional Notification ("Break complete! Ready for next Office cycle.").
       - **50-Min Sprint (`mode === "sprint_50"`, `REQ-18`)**:
         - `plannedSeconds = 50 * 60` (or `task.timebox_minutes * 60` if launched from a task).
         - If countdown hits 0 while still running, transitions to `status = "overtime"` and keeps counting `overtimeSeconds` upwards!
         - `completeNow({ markTaskCompleted })`: logs `focus_sessions` with `mode="sprint_50"`, `actual_seconds=elapsedSeconds`, `status="completed"`, `beat_timebox = elapsedSeconds <= plannedSeconds`, `mark_task_completed = markTaskCompleted ?? true` (when `linkedTaskId` is set), and displays banner ("Beat the 50m clock!" vs "Completed in overtime").
       - **Custom** (`customMinutes * 60`, clamped `1..240`) and **Stopwatch** (counts `elapsedSeconds` up from `0`, `plannedMinutes = 0`, `completeNow()` logs `actual_seconds` if `>= 10` or explicitly completed).
       - Stopping early via `completeNow()` during `"work"` when `elapsedSeconds < plannedSeconds` and `mode !== "sprint_50"` logs `status="interrupted"` if `elapsedSeconds >= 60` (or `completed` if `mode === "stopwatch"` / `elapsedSeconds >= plannedSeconds`).
    4. Implement safe Browser `Notification` helper:
       - Guard every reference with `typeof window !== "undefined" && "Notification" in window`.
       - Never call `Notification.requestPermission()` automatically on mount—only inside `requestNotificationPermission()` triggered by user click!
       - Also add a gentle throttled behind-target office reminder check (at most once per 60 minutes per browser session, only when `settings?.office_notifications_enabled === true`, `officeSummary` is loaded, `!officeSummary.is_target_met`, and `status === "idle"` after midday `hour >= 13`).

    AVOID: Using `setInterval(() => setSeconds(s => s - 1), 1000)` without wall-clock `Date.now()` anchoring (throttled background tabs lose minutes); AVOID calling `Notification.requestPermission()` automatically on page load; AVOID forgetting to clear intervals on unmount.
    USE: `Date.now()` elapsed delta calculation, `useRef` guards against duplicate auto-completion calls, and `api.createFocusSession()`.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    useFocusTimer.ts compiles under strict TypeScript with full support for Pomodoro, Office 50-10 cycles/breaks, 50m Sprints with overtime & beat-the-clock logging, Custom/Stopwatch, and safe Browser Notification support.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `frontend/src/types/sourai.ts` exports all Phase 2 types matching backend schemas.
- [ ] `frontend/src/api/client.ts` implements typed methods for all Phase 2 endpoints and local calendar `getLocalDateIso()`.
- [ ] `frontend/src/hooks/useFocusTimer.ts` implements timestamp-accurate timer state, Office 50-10 cycling, 50m Sprint overtime/beat-the-clock completion, and safe Browser Notification handling.
- [ ] `npm --prefix frontend run typecheck` passes with 0 errors.

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero TypeScript warnings or unused symbols
