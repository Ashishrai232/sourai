---
phase: 2
plan: 5
wave: 2
depends_on:
  - "2"
files_modified:
  - frontend/src/components/TodoPanel.tsx
  - frontend/src/components/FocusTimerPanel.tsx
  - frontend/src/components/MiniTimerBar.tsx
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "TodoPanel supports creating, editing, deleting, filtering (All/Open/Completed/50m Sprints + Pillar + Search), sorting (Smart/Priority/Due Date/Newest), 1-tap complete/reopen, optional goal linking, 1h-goal-in-50m sprint tagging, and launching any task directly into the Focus Timer."
    - "FocusTimerPanel supports Pomodoro (25/5), dedicated Office 50-10 mode (50m work / 10m break, 5-hour daily target progress meter, in-app behind/remaining reminder banner, and optional Browser Notification toggle), 50-min Sprint countdown with overtime & Beat-the-Clock completion, Custom timer, Stopwatch, and today's logged focus sessions."
    - "MiniTimerBar shows active timer state (mode, countdown/overtime, linked label, Pause/Resume/Complete/Open Today) when navigating away from Today."
    - "All 3 components compile cleanly under strict TypeScript (tsc --noEmit)."
  artifacts:
    - "frontend/src/components/TodoPanel.tsx implements To-Do CRUD, filtering/sorting, and 50m sprint launcher."
    - "frontend/src/components/FocusTimerPanel.tsx implements full Focus Timer, Office 50-10 progress & reminders, and 50m sprint controls."
    - "frontend/src/components/MiniTimerBar.tsx implements persistent cross-section active timer bar."
  key_links:
    - "TodoPanel launch actions invoke timer.startTaskSprint(task) / timer.startTaskFocus(task) on FocusTimerController."
    - "FocusTimerPanel consumes FocusTimerController, OfficeSummary, Settings, Tasks, Goals, and recent FocusSession records."
---

# Plan 2.5: To-Do CRUD, 50-Min Sprint Panel, Focus Timer & Office 50-10 UI

## Objective
Build the execution and focus UI modules (`REQ-03`, `REQ-05`, `REQ-17`, `REQ-18`): the full To-Do manager with 1-tap complete/reopen, filter/sort, and `"1-hour goal in 50 mins"` sprint tagging & launch; the multi-mode Focus Timer featuring dedicated **Office 50-10** mode with 5-hour daily progress meter + in-app/browser Notification reminders; and the cross-section `MiniTimerBar`.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- .gsd/DECISIONS.md
- frontend/src/types/sourai.ts
- frontend/src/api/client.ts
- frontend/src/hooks/useFocusTimer.ts

## Tasks

<task type="auto">
  <name>Build frontend/src/components/TodoPanel.tsx with CRUD, filter/sort, 1-tap toggle & 50m sprint launcher</name>
  <files>
    frontend/src/components/TodoPanel.tsx
  </files>
  <action>
    Create `frontend/src/components/TodoPanel.tsx` implementing `REQ-03` and `REQ-18`.

    Steps:
    1. Define exported `TodoPanelProps`:
       - `tasks: Task[]`
       - `pillars: Pillar[]`
       - `goals: GoalSummary[]`
       - `todayDate: string`
       - `activeTimerTaskId: number | null`
       - `onCreateTask: (payload: TaskCreate) => Promise<void>`
       - `onUpdateTask: (id: number, patch: TaskUpdate) => Promise<void>`
       - `onToggleTask: (id: number) => Promise<void>`
       - `onDeleteTask: (id: number) => Promise<void>`
       - `onLaunchSprint: (task: Task) => void`
       - `onLaunchFocus: (task: Task) => void`
    2. Build clean quick-add task form:
       - Title input + **"+ Add Task"** submit button.
       - Compact option row: Priority (`low | medium | high | urgent`), Life Pillar selector (`pillars`), Due Date (`<input type="date">`), optional Goal link selector (only rendered or enabled gracefully with `None` + active `goals`), and a 1-tap **"1h Goal → 50m Sprint"** toggle chip (`is_sprint_50`, setting `estimated_minutes = 60`, `timebox_minutes = 50`), plus optional expandable Notes field.
    3. Build Filter & Sort toolbar (client-side responsive filtering over `tasks` for instant zero-lag UX, matching backend semantics):
       - Status tabs: `Open`, `All`, `Completed`, `50m Sprints` (with counts).
       - Pillar filter dropdown (`All Pillars` + `pillars`), Priority/Sort selector (`Smart`, `Priority`, `Due Date`, `Newest`), and quick search input (`Search tasks...`).
    4. Render each task row cleanly:
       - **1-tap Checkbox button** (`aria-label={task.is_completed ? "Reopen task" : "Complete task"}`): crisp checkmark transition.
       - Title (line-through muted when completed) + optional collapsible notes preview.
       - Metadata chips:
         - Priority badge (`urgent` rose, `high` amber, `medium` accent/indigo, `low` slate).
         - Life Pillar color pill.
         - Due date badge (highlight `"Overdue"` in rose if `!is_completed && due_date < todayDate`, `"Today"` if `due_date === todayDate`).
         - Optional Goal badge if `goal_title` present.
         - **50m Sprint badges (`REQ-18`)**:
           - If `timebox_minutes != null`: show `{estimated_minutes ?? 60}m → {timebox_minutes}m Sprint` badge.
           - If `is_completed && beat_timebox`: show emerald `"Beat 50m Clock ⚡"` badge!
           - If `is_completed && timebox_minutes && !beat_timebox && focus_minutes_logged > timebox_minutes`: show amber `"Overtime"` badge.
         - If `focus_minutes_logged > 0`: show `{focus_minutes_logged}m focused` (`tabular-nums`).
       - Action buttons on row:
         - When open: **"Start 50m Sprint"** button (accent pill with `Zap`/`Timer` icon when `timebox_minutes != null`, or **"Focus"** / **"50m Sprint"** quick button) highlighting `"Running"` if `activeTimerTaskId === task.id`.
         - Inline Edit button (opens clean inline edit row for title, priority, pillar, due date, goal, 50m sprint toggle) and Delete button.

    AVOID: Dropping keyboard accessibility (`Enter` submits quick-add form cleanly) or mutating props directly.
    USE: `tabular-nums`, semantic button `aria-label`s, and responsive flex-wrap layout so rows look clean on mobile (`375px`) and desktop.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    TodoPanel.tsx compiles cleanly under strict TypeScript and implements To-Do CRUD, filtering, sorting, 1-tap toggle, and 50m sprint launching.
  </done>
</task>

<task type="auto">
  <name>Build frontend/src/components/FocusTimerPanel.tsx with Pomodoro, Office 50-10 target meter + reminders, 50m Sprint & session log</name>
  <files>
    frontend/src/components/FocusTimerPanel.tsx
  </files>
  <action>
    Create `frontend/src/components/FocusTimerPanel.tsx` implementing `REQ-05`, `REQ-17`, and `REQ-18`.

    Steps:
    1. Define exported `FocusTimerPanelProps`:
       - `timer: FocusTimerController`
       - `settings: Settings | null`
       - `officeSummary: OfficeSummary | null`
       - `tasks: Task[]`
       - `goals: GoalSummary[]`
       - `recentSessions: FocusSession[]`
       - `onToggleBrowserNotifications: (enabled: boolean) => Promise<void>`
       - `onDeleteSession?: (sessionId: number) => Promise<void>`
       - `onNavigateSettings: () => void`
    2. Build **Mode Selector Tabs** at top of timer card:
       - `Office 50-10` (`office_50_10`)
       - `50m Sprint` (`sprint_50`)
       - `Pomodoro` (`pomodoro`)
       - `Custom` (`custom`)
       - `Stopwatch` (`stopwatch`)
       (Disabling mode switches while actively running or warning cleanly / letting user click Reset first.)
    3. Build **Dedicated Office 50-10 Progress Meter & Reminder Card (`REQ-17`)** (prominently visible when `mode === "office_50_10"`, plus compact summary badge even in other modes):
       - Shows `{completed_cycles} / {target_cycles} Cycles` AND `{logged_work_minutes} / {target_work_minutes} active min` (`{equivalent_office_hours}h / {office_target_hours}h`) with a visual segmented 5-block cycle bar + overall percentage bar (`tabular-nums`).
       - **In-app Reminder Banner**: displays `officeSummary.reminder_message` (e.g., `"0/5 Office cycles done today — 5 cycles (250m) remaining"` in amber/accent when behind/active, or emerald `"Daily 5h Office 50-10 target complete!"` when met), plus a quick `"Tune Cadence"` link to Settings.
       - **Optional Browser Notification Reminder Toggle**:
         - Button/Switch showing `"Browser Alerts: On"` / `"Enable Browser Alerts"`.
         - On enable: calls `timer.requestNotificationPermission()` first, then saves `{ office_notifications_enabled: true }` via `onToggleBrowserNotifications(true)`; shows clear status if browser permission is `"denied"` or `"unsupported"` without throwing.
    4. Build **Main Countdown / Stopwatch Display**:
       - Format `MM:SS` (or `+MM:SS` overtime in amber for `sprint_50` when `status === "overtime"`) with large crisp `tabular-nums` font.
       - Show active phase badge (`Office Work (50m)`, `Office Break (10m)`, `50m Sprint · 1h Goal`, `Sprint Overtime`, etc.).
       - Show `lastCompletionBanner` alert if present (e.g. `"Beat the 50m clock! Task completed."` or `"Office Cycle #2 logged — 10m break active."`) with dismiss button.
       - Custom duration numeric input when `mode === "custom"` (`1..240` min) when `status === "idle"`.
       - Task & Goal Linker controls (label text input, optional Task dropdown of open tasks, optional Goal dropdown if `goals.length > 0`).
       - Action controls:
         - Idle: **Start** button (accent primary)
         - Running / Overtime: **Pause**, **Complete & Log** (and for `sprint_50` with a linked task: **"Beat Clock & Complete Task"** button when within 50m, or **"Finish & Log Overtime"** when in overtime!), plus **Reset**.
         - Break phase (`phase === "break"`): **Skip Break & Ready Next Cycle**.
         - Paused: **Resume**, **Finish & Log**, **Discard/Reset**.
    5. Build **Today's Logged Focus Sessions** collapsible/compact list at bottom showing recent sessions (`mode` badge, `label` or linked task, `actual_minutes`m, `Office #N` or `Beat 50m ⚡` badge, delete icon if `onDeleteSession` provided).

    AVOID: Allowing unhandled rejections on `Notification.requestPermission()` in environments where `Notification` is undefined or blocked; AVOID hiding the Office 50-10 5h daily progress meter behind hidden modals.
    USE: `tabular-nums`, crisp SVG/CSS progress bar + cycle pips, and `FocusTimerController` actions.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    FocusTimerPanel.tsx compiles cleanly under strict TypeScript and surfaces Pomodoro, Office 50-10 meter + reminders, 50m Sprint beat-the-clock UI, Custom/Stopwatch, and session logs.
  </done>
</task>

<task type="auto">
  <name>Build frontend/src/components/MiniTimerBar.tsx for cross-section persistent timer control</name>
  <files>
    frontend/src/components/MiniTimerBar.tsx
  </files>
  <action>
    Create `frontend/src/components/MiniTimerBar.tsx` so whenever the Focus Timer is running, paused, in overtime, or in an Office break while the user is browsing `Habits`, `Settings`, or other tabs, a compact bar stays accessible at the top of the workspace.

    Steps:
    1. Define exported `MiniTimerBarProps`:
       - `timer: FocusTimerController`
       - `onOpenToday: () => void`
    2. Render `null` if `timer.status === "idle"` (so zero visual noise when timer isn't running).
    3. When active (`running | paused | overtime`), display a sleek accent-bordered pill bar containing:
       - Mode + phase indicator (`Office Work`, `Office Break`, `50m Sprint`, `Overtime`, `Pomodoro`, `Stopwatch`) + animated pulse dot when running.
       - Monospace `tabular-nums` time remaining (or elapsed/overtime).
       - Current label / task name (truncated cleanly).
       - Quick **Pause / Resume**, **Complete**, and **"Back to Today"** buttons.

    AVOID: Obstructing mobile bottom nav or sticky header; render cleanly inside the main content stack above or below `SuggestionBar`.
    USE: Minimal responsive flex layout with `tabular-nums`.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    MiniTimerBar.tsx compiles cleanly and provides cross-tab timer visibility and controls whenever a session is active.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `TodoPanel.tsx` implements full To-Do CRUD, filtering, sorting, 1-tap toggle, and 50m sprint task creation/launching.
- [ ] `FocusTimerPanel.tsx` implements Pomodoro, dedicated Office 50-10 mode (5h meter + cycle pips + in-app & optional browser Notification reminders), 50m Sprint beat-the-clock & overtime tracking, Custom/Stopwatch, and logged session list.
- [ ] `MiniTimerBar.tsx` keeps active timer controllable across all 7 sections.
- [ ] `npm --prefix frontend run typecheck` passes with zero errors.

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero TypeScript errors
