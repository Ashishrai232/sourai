---
phase: 2
plan: 6
wave: 3
depends_on:
  - "3"
  - "4"
  - "5"
files_modified:
  - frontend/src/components/TodayCockpitView.tsx
  - frontend/src/App.tsx
  - frontend/src/components/AppShell.tsx
  - frontend/src/components/SuggestionBar.tsx
  - frontend/src/components/SettingsView.tsx
  - scripts/verify_stack.py
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "TodayCockpitView renders the live F-pattern Today Cockpit displaying Today's Score %, Office 50-10 progress meter, Focus minutes + 50m sprints beaten, Mood/Energy badge, FocusTimerPanel, TodoPanel, TodayRoutinesCard, and DailyCheckinCard."
    - "App.tsx mounts useFocusTimer persistently, renders TodayCockpitView on 'today' and HabitsView on 'habits' (retaining SectionPreview for Phases 3-4 sections), updates SuggestionBar dynamically after every cockpit/habit/timer/check-in mutation, and renders MiniTimerBar whenever a session is active away from Today."
    - "SuggestionBar dispatches action_intent ('start_office', 'start_sprint', 'focus_checkin', 'navigate') cleanly so clicking contextual suggestions triggers immediate action."
    - "SettingsView exposes the Browser Notification reminder toggle for Office 50-10 persisted in SQLite settings."
    - "Full verification passes empirically: backend unittest suite, tsc --noEmit, vite build, and scripts/verify_stack.py testing all Phase 2 endpoints and restart durability through the Vite /api proxy on ephemeral ports."
  artifacts:
    - "frontend/src/components/TodayCockpitView.tsx composes the 4-metric summary strip and 2-column Today execution panels."
    - "frontend/src/App.tsx manages live cockpit/habits/goals/checkins state, focus timer lifecycle, and live suggestion refreshes."
    - "frontend/src/components/AppShell.tsx displays live Office 50-10 cycle progress in the sticky header pill."
    - "frontend/src/components/SuggestionBar.tsx executes SuggestionItem action_intent callbacks."
    - "frontend/src/components/SettingsView.tsx includes Browser Notifications preference persisted via PATCH /api/settings."
    - "scripts/verify_stack.py verifies full Phase 2 stack round-trips across restart."
  key_links:
    - "App.tsx loads /api/cockpit?date=... and /api/goals on bootstrap and passes handlers down to TodayCockpitView and HabitsView."
    - "SuggestionBar CTA click invokes onActionItem(item) -> App.tsx routes to Today and triggers startOfficeCycle() / startTaskSprint() / checkin scroll."
    - "scripts/verify_stack.py runs ./start.sh against an isolated temp DB and asserts tasks, sprints, habits, freezes, Office 50-10 cycles, check-ins, and suggestions survive full process restart."
---

# Plan 2.6: Today Cockpit Assembly, App/Shell/SuggestionBar/Settings Wiring & Full-Stack Verification

## Objective
Assemble all Phase 2 components into the live **Today Cockpit** (`TodayCockpitView.tsx`), wire `App.tsx`, `AppShell.tsx`, `SuggestionBar.tsx`, and `SettingsView.tsx` to real SQLite persistence and persistent Focus Timer state, and update `scripts/verify_stack.py` to empirically verify every Phase 2 requirement through the live Vite `/api` proxy across server restarts.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- .gsd/DECISIONS.md
- frontend/src/App.tsx
- frontend/src/components/AppShell.tsx
- frontend/src/components/SuggestionBar.tsx
- frontend/src/components/SettingsView.tsx
- frontend/src/components/TodayRoutinesCard.tsx
- frontend/src/components/DailyCheckinCard.tsx
- frontend/src/components/TodoPanel.tsx
- frontend/src/components/FocusTimerPanel.tsx
- frontend/src/components/MiniTimerBar.tsx
- frontend/src/components/HabitsView.tsx
- scripts/verify_stack.py

## Tasks

<task type="auto">
  <name>Create frontend/src/components/TodayCockpitView.tsx composing metrics strip and 2-column execution cockpit</name>
  <files>
    frontend/src/components/TodayCockpitView.tsx
  </files>
  <action>
    Create `frontend/src/components/TodayCockpitView.tsx` delivering the F-pattern Today Cockpit (`SPEC` Goal 1 & `RESEARCH.md` F-pattern layout).

    Steps:
    1. Define exported `TodayCockpitViewProps`:
       - `cockpit: CockpitData | null`, `loading: boolean`, `date: string`
       - `pillars: Pillar[]`, `goals: GoalSummary[]`, `settings: Settings | null`
       - `recentCheckins: DailyCheckin[]`
       - `timer: FocusTimerController`
       - `busyHabitId: number | null`, `savingCheckin: boolean`
       - `checkinSectionRef?: React.RefObject<HTMLDivElement>` (for SuggestionBar `"focus_checkin"` scroll/focus)
       - Task callbacks: `onCreateTask`, `onUpdateTask`, `onToggleTask`, `onDeleteTask`
       - Habit callbacks: `onToggleHabit`, `onOpenHabits`
       - Check-in callback: `onSaveCheckin`
       - Timer/Settings callbacks: `onToggleBrowserNotifications`, `onDeleteSession`, `onNavigateSettings`
    2. Build Top F-Pattern 4-Card Summary Strip (`grid gap-3 sm:grid-cols-2 xl:grid-cols-4`):
       - **Card 1 — Today's Score**: `score.score_pct%` (`tabular-nums`), visual progress bar, `{score.completed_items}/{score.total_items} items ({score.tasks_completed_today} tasks · {score.habits_completed_today} routines)`.
       - **Card 2 — Office 50-10 Target**: `{completed_cycles} / {target_cycles}h` (`tabular-nums`), progress bar (`progress_pct%`), badge (`"Target Met"` emerald or `"{remaining_cycles} left"` amber/accent).
       - **Card 3 — Focus & 50m Sprints**: `{score.focus_minutes_today}m` focused today + `{score.sprints_beaten_today}` beat-the-clock sprints won.
       - **Card 4 — Mood & Energy**: displays `{checkin.mood_score}/5 · {checkin.energy_score}/5` if logged today, or `"Tap to check in"` prompt.
    3. Build Responsive 2-Column Cockpit Grid (`grid gap-5 lg:grid-cols-12`):
       - Left/Primary column (`lg:col-span-7 space-y-5`):
         - `<FocusTimerPanel />`
         - `<TodoPanel />` (wiring `onLaunchSprint={timer.startTaskSprint}` and `onLaunchFocus={timer.startTaskFocus}`)
       - Right/Secondary column (`lg:col-span-5 space-y-5`):
         - `<TodayRoutinesCard />`
         - `<div ref={checkinSectionRef}><DailyCheckinCard /></div>`

    AVOID: Cramming yearly/monthly Recharts analytics onto Today (those belong in Phase 4 Progress); keep Today focused on today's execution.
    USE: `tabular-nums`, crisp loading skeleton if `loading && !cockpit`, and clean responsive layout down to `375px` mobile.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    TodayCockpitView.tsx compiles cleanly under strict TypeScript and composes all Today Cockpit cards and panels.
  </done>
</task>

<task type="auto">
  <name>Wire App.tsx, AppShell.tsx, SuggestionBar.tsx, and SettingsView.tsx for live Phase 2 execution</name>
  <files>
    frontend/src/App.tsx
    frontend/src/components/AppShell.tsx
    frontend/src/components/SuggestionBar.tsx
    frontend/src/components/SettingsView.tsx
  </files>
  <action>
    Connect all Phase 2 state, timer persistence, live suggestions, header metrics, and browser notification preferences into `App.tsx`, `AppShell.tsx`, `SuggestionBar.tsx`, and `SettingsView.tsx`.

    Steps:
    1. Update `frontend/src/components/AppShell.tsx`:
       - Add optional props `officeCompletedCycles?: number` and `officeProgressPct?: number` (and optional `onClickOfficeBadge?: () => void`).
       - Update the header Office pill to display live cycles when available (e.g., `Office {officeWorkMinutes}-{officeBreakMinutes} · {officeCompletedCycles}/{officeTargetHours}h` with subtle accent highlight when target is met, clickable to jump to `today`).
    2. Update `frontend/src/components/SuggestionBar.tsx`:
       - Keep `onAction: (targetSection: SectionId) => void` AND add optional `onActionItem?: (item: SuggestionItem) => void` so `App.tsx` can inspect `item.action_intent` and `item.action_target_id` while preserving full backwards compatibility.
       - Button click calls `onActionItem ? onActionItem(item) : onAction(item.action_section)`.
    3. Update `frontend/src/components/SettingsView.tsx`:
       - Inside the **Office 50-10 & Focus Defaults** card, add an opt-in checkbox/toggle for **"Enable Browser Notification reminders (Office 50-10 cycles & daily target)"** bound to `settings?.office_notifications_enabled ?? false`.
       - When toggled on: safely check `"Notification" in window`, call `Notification.requestPermission()` if `"default"`, and persist `{ office_notifications_enabled: nextVal }` via `onUpdateSettings(...)`.
    4. Update `frontend/src/App.tsx`:
       - Maintain `localToday = getLocalDateIso()`, `cockpit: CockpitData | null`, `habitsDate` (default `localToday`), `habitsData` (habits + summary when viewing `habits` tab on custom date), `goals: GoalSummary[]`, `recentCheckins: DailyCheckin[]`, `busyHabitId`, `savingCheckin`, and `checkinSectionRef`.
       - Fetch `/api/cockpit?date=${localToday}`, `/api/goals`, and `/api/checkins?date=${localToday}` alongside bootstrap health/settings/pillars.
       - Mount `useFocusTimer` at `App` root so the timer runs seamlessly across tab switches; inside `onSessionLogged`, refresh `cockpit` + `suggestions`.
       - Pass `localToday` to `api.getSuggestions(activeSection, localToday)` and automatically call `refreshSuggestions(activeSection)` + `refreshCockpit()` after every task, habit, check-in, pillar, settings, or focus session mutation!
       - Render `<MiniTimerBar timer={timer} onOpenToday={() => setActiveSection("today")} />` when `activeSection !== "today"` and `timer.status !== "idle"`.
       - Handle `SuggestionBar` `onActionItem(item)`:
         - `"start_office"` -> `setActiveSection("today"); timer.startOfficeCycle();`
         - `"start_sprint"` -> find matching task in `cockpit?.tasks` by `item.action_target_id`, `setActiveSection("today");` and `timer.startTaskSprint(task)` (fallback `timer.selectMode("sprint_50")`)
         - `"focus_checkin"` -> `setActiveSection("today")` and `requestAnimationFrame(() => checkinSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }))`
         - default -> `setActiveSection(item.action_section)`.
       - Render:
         - `activeSection === "today"` -> `<TodayCockpitView ... />`
         - `activeSection === "habits"` -> `<HabitsView ... />`
         - `activeSection === "settings"` -> `<SettingsView ... />`
         - `"goals" | "bookshelf" | "wants" | "progress"` -> `<SectionPreview ... />`

    AVOID: Causing stale state when deleting/toggling a habit from `TodayRoutinesCard` vs `HabitsView` (always reload cockpit + habitsData cleanly or sync from `refreshCockpit()` + `loadHabitsForDate()`).
    USE: `Promise.allSettled` on bootstrap, clean error notice banner on API failure, and strict TypeScript typing with zero unused vars.
  </action>
  <verify>
    npm --prefix frontend run typecheck && npm --prefix frontend run build
  </verify>
  <done>
    App.tsx, AppShell.tsx, SuggestionBar.tsx, and SettingsView.tsx compile cleanly and Vite builds the complete Phase 2 bundle with zero TypeScript or bundler errors.
  </done>
</task>

<task type="auto">
  <name>Extend scripts/verify_stack.py and run full empirical verification (unittest, typecheck, build, live E2E)</name>
  <files>
    scripts/verify_stack.py
  </files>
  <action>
    Update `scripts/verify_stack.py` to test all Phase 2 capabilities through the live Vite `/api` proxy across a full stack restart on ephemeral ports, then run all verification gates.

    Steps:
    1. Update `scripts/verify_stack.py`:
       - Verify `health["schema_version"] == 2` (and `init_db()` returns `>= 2`).
       - In Session 1 (via `ui_base` Vite `/api` proxy):
         - Verify `PATCH /api/settings` persists `office_notifications_enabled: True` alongside theme/accent/office_target_hours.
         - Create a 50-min sprint task (`POST /api/tasks` with `is_sprint_50: True`), create a regular task, toggle regular task complete (`POST /api/tasks/<id>/toggle`), verify `GET /api/tasks?sprint_only=1`.
         - Log a beat-the-clock `sprint_50` focus session (`actual_seconds: 2400`, `mark_task_completed: True`) and verify the sprint task becomes `is_completed=True` and `beat_timebox=True`.
         - Log 2 `office_50_10` focus cycles (`actual_seconds: 3000`) and verify `GET /api/focus/office-summary` reports `completed_cycles == 2` and `logged_work_minutes == 100`.
         - Create a Morning self-grooming habit (`POST /api/habits`), log completion for today (`POST /api/habits/<id>/log`), test a Streak Freeze on yesterday (`status: "freeze"`), and assert `streak_freezes` decremented from `1` to `0` and `week_effective == 2`.
         - Upsert daily Mood & Energy check-in (`PUT /api/checkins/<today>` with `mood_score: 4, energy_score: 5, reflection: "E2E verified"`).
         - Fetch `GET /api/cockpit?date=<today>` and verify non-zero `score_pct`, `sprints_beaten_today == 1`, `office_summary.completed_cycles == 2`, and live `GET /api/suggestions?section=today&date=<today>`.
       - In Session 2 (brand new `./start.sh` instance against the SAME `e2e.db`):
         - Verify settings, completed sprint task (`beat_timebox == True`), habit logs & freeze count (`0`), Office cycles (`2`), and Mood/Energy check-in (`4/5`) all persisted across full stack restart, with clean port teardown.
    2. Run full empirical test suite & static checks:
       - `python3 -m unittest discover -s backend/tests -v`
       - `npm --prefix frontend run typecheck`
       - `npm --prefix frontend run build`
       - `python3 scripts/verify_stack.py`
       - `grep -rnE "TODO|FIXME|XXX|HACK|coming soon|console\.log" backend frontend/src` (confirm 0 matches)

    AVOID: Binding hardcoded port `8000` (occupied on host)—`scripts/verify_stack.py` already selects free ephemeral ports via `find_free_port` and passes `SOURAI_API_PORT` / `SOURAI_UI_PORT`; AVOID leaving background server processes running after verification.
    USE: `scripts/verify_stack.py` context manager teardown + `wait_for_port_closed`.
  </action>
  <verify>
    python3 -m unittest discover -s backend/tests -v && npm --prefix frontend run typecheck && npm --prefix frontend run build && python3 scripts/verify_stack.py
  </verify>
  <done>
    Backend unittest suite, frontend strict TypeScript typecheck, production Vite build, and live 2-session Vite->API->SQLite E2E verification all pass with exit code 0.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `TodayCockpitView.tsx` replaces the Today placeholder with live metrics, Focus Timer + Office 50-10, To-Dos + 50m sprints, Self-Grooming Routines, and Mood/Energy Check-in.
- [ ] `HabitsView` replaces the Habits placeholder with Morning/Afternoon/Evening routines, forgiving weekly streaks, Streak Freezes, and CRUD.
- [ ] `MiniTimerBar` keeps active timers accessible across all sections, and `SuggestionBar` triggers live actions (`start_office`, `start_sprint`, `focus_checkin`, `navigate`).
- [ ] `python3 -m unittest discover -s backend/tests -v`, `npm --prefix frontend run typecheck`, `npm --prefix frontend run build`, and `python3 scripts/verify_stack.py` all pass cleanly.

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero TypeScript errors, zero backend test failures, zero orphaned server processes
