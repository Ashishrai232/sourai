---
phase: 2
plan: 4
wave: 2
depends_on:
  - "2"
files_modified:
  - frontend/src/components/HabitsView.tsx
  - frontend/src/components/TodayRoutinesCard.tsx
  - frontend/src/components/DailyCheckinCard.tsx
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "HabitsView groups self-grooming and daily habits by Morning, Afternoon, Evening, and Anytime with Life Pillar filters/badges, 1-tap checkoff, Mon-Sun weekly dot matrix, forgiving weekly target progress (X/Y), weekly streak badge, 1-tap Streak Freeze usage/undo, and Add/Edit/Delete habit CRUD."
    - "TodayRoutinesCard renders concise Morning/Afternoon/Evening/Anytime routine checkoffs inside the Today Cockpit with 1-tap completion toggles and weekly target badges."
    - "DailyCheckinCard allows 1-tap Mood (1-5) and Energy (1-5) logging that persists immediately to SQLite plus a quick daily reflection note and recent check-ins strip."
    - "All 3 components compile cleanly under strict TypeScript (tsc --noEmit)."
  artifacts:
    - "frontend/src/components/HabitsView.tsx implements full Habits & Self-Grooming workspace."
    - "frontend/src/components/TodayRoutinesCard.tsx implements Today Cockpit self-grooming routine blocks."
    - "frontend/src/components/DailyCheckinCard.tsx implements 1-tap Mood & Energy check-in and reflection card."
  key_links:
    - "HabitsView and TodayRoutinesCard call api.logHabit() and onMutate callbacks wired from parent state."
    - "DailyCheckinCard calls api.upsertCheckin() on 1-tap mood/energy button clicks and reflection save."
---

# Plan 2.4: Self-Grooming Habits Tracker, Today Routines Card & Daily Check-In UI

## Objective
Build the self-grooming, forgiving habit tracking, and daily mood/energy check-in UI components (`REQ-04`, `REQ-06`) matching SOURAI's dark-first, accent-customizable Tailwind aesthetic and tabular numerals.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- .gsd/RESEARCH.md
- frontend/src/types/sourai.ts
- frontend/src/api/client.ts
- frontend/src/components/SettingsView.tsx

## Tasks

<task type="auto">
  <name>Build frontend/src/components/HabitsView.tsx with Morning/Afternoon/Evening grouping, forgiving streaks, freezes & CRUD</name>
  <files>
    frontend/src/components/HabitsView.tsx
  </files>
  <action>
    Create `frontend/src/components/HabitsView.tsx` implementing the full **Habits & Grooming** section (`REQ-04`).

    Steps:
    1. Define exported `HabitsViewProps`:
       - `pillars: Pillar[]`
       - `selectedDate: string`
       - `onChangeDate: (date: string) => void`
       - `habits: HabitWithStats[]`
       - `summary: HabitsSummary | null`
       - `loading: boolean`
       - `onRefresh: () => Promise<void>` (or void)
       - `onToggleHabitLog: (habitId: number, status?: HabitLogStatus, date?: string) => Promise<void>`
       - `onCreateHabit: (payload: HabitCreate) => Promise<void>`
       - `onUpdateHabit: (id: number, patch: HabitUpdate) => Promise<void>`
       - `onDeleteHabit: (id: number) => Promise<void>`
    2. Build top summary strip:
       - Daily Checkoffs (`completed_today / total`, progress bar, `completion_pct% tabular-nums`), Forgiving Weekly Targets Met count (`habits.filter(h => h.week_target_met).length`), Active Streaks (`max` / count with `current_streak_weeks >= 1`), plus a **Date Picker / Quick Today vs Yesterday** toggle so missed yesterday logs can be checked off or frozen easily, and an optional Life Pillar filter pill bar + Self-Grooming vs All filter.
    3. Build Add / Edit Habit form (collapsible or inline panel):
       - Title (required), Description, Time of Day (`morning`, `afternoon`, `evening`, `anytime`), Life Pillar dropdown (`pillars`), Weekly Target (`1–7` buttons/select, default `5`), Streak Freezes (`0–10`, default `1`), and `"Self-Grooming Routine"` toggle (`is_grooming`).
       - Support editing any existing habit inline or pre-filling the edit row and deleting with confirmation/busy state.
    4. Group habits cleanly into 4 visual blocks (`Morning`, `Afternoon`, `Evening`, `Anytime`) with Lucide icons (`Sunrise`, `Sun`, `Moon`, `Sparkles`):
       - Each habit row displays:
         - **1-tap Checkoff button** (`aria-pressed={habit.today_status === "completed"}`): emerald check state when completed, snowflake state when frozen, clean clickable ring otherwise.
         - Title, Life Pillar color chip, and `"Grooming"` badge when `is_grooming`.
         - **7-day Mon–Sun dot matrix** (`habit.week_days`) showing each day's initial (`M T W T F S S`) with visual state (`completed`, `freeze`, empty) and allowing 1-tap toggle on any day in that week!
         - **Forgiving weekly progress**: `{habit.week_effective}/{habit.weekly_target} this wk` bar + `current_streak_weeks` flame badge (`{n}w streak`) + `best_streak_weeks`.
         - **1-tap Streak Freeze button** (`Snowflake` icon): shows `{habit.streak_freezes} freeze(s)`, lets user freeze `selectedDate` (or undo freeze if `today_status === "freeze"`), disabling cleanly with tooltip when `streak_freezes === 0` and not currently frozen.
    5. Clean zero-state card when no habits exist yet encouraging adding a Morning/Evening self-grooming routine.

    AVOID: Mutating `habits` directly or storing anything in `localStorage`; AVOID leaving unused imports/params (`noUnusedLocals: true`, `noUnusedParameters: true`).
    USE: `tabular-nums`, semantic `aria-label`s for 1-tap checkoff and freeze buttons, and Tailwind `bg-accent` / `text-accent` tokens.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    HabitsView.tsx renders Morning/Afternoon/Evening/Anytime routines, 7-day Mon-Sun grids, forgiving weekly streaks, freeze toggles, and habit CRUD with zero TS errors.
  </done>
</task>

<task type="auto">
  <name>Build frontend/src/components/TodayRoutinesCard.tsx for Today Cockpit 1-tap routine checkoffs</name>
  <files>
    frontend/src/components/TodayRoutinesCard.tsx
  </files>
  <action>
    Create `frontend/src/components/TodayRoutinesCard.tsx` so the Today Cockpit displays Morning, Afternoon, Evening (and Anytime if populated) self-grooming routines with 1-tap checkoff without leaving Today.

    Steps:
    1. Define exported `TodayRoutinesCardProps`:
       - `habits: HabitWithStats[]`
       - `summary: HabitsSummary | null`
       - `busyHabitId: number | null`
       - `onToggleHabit: (habitId: number, status?: HabitLogStatus) => Promise<void>`
       - `onOpenHabits: () => void`
    2. Display header with today's routine completion count (`{completed}/{total}` + percentage pill) and `"Manage Routines"` button calling `onOpenHabits`.
    3. Group into `Morning`, `Afternoon`, `Evening` (plus `Anytime` if any habits belong to it), hiding empty optional blocks or showing a clean `"No routines in this block"` hint when total habits == 0.
    4. Each compact habit item has:
       - 1-tap checkoff button (`completed` / `freeze` / unchecked)
       - Habit title + optional subtle Life Pillar color dot
       - Compact forgiving weekly badge (`{habit.week_effective}/{habit.weekly_target} wk` + `🔥{habit.current_streak_weeks}w` if > 0)
       - Quick freeze icon button if unchecked and `streak_freezes > 0` (or undo freeze if frozen).

    AVOID: Duplicating full Habit CRUD forms inside TodayRoutinesCard (that belongs in `HabitsView.tsx`); keep Today Cockpit crisp and scannable.
    USE: Clean F-pattern scannable rows and `tabular-nums`.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    TodayRoutinesCard.tsx compiles cleanly and provides 1-tap Morning/Afternoon/Evening routine checkoffs on Today.
  </done>
</task>

<task type="auto">
  <name>Build frontend/src/components/DailyCheckinCard.tsx for 1-tap Mood & Energy check-ins and reflection</name>
  <files>
    frontend/src/components/DailyCheckinCard.tsx
  </files>
  <action>
    Create `frontend/src/components/DailyCheckinCard.tsx` implementing `REQ-06` (1-tap Mood & Energy 1–5 + daily reflection note persisted per `YYYY-MM-DD`).

    Steps:
    1. Define exported `DailyCheckinCardProps`:
       - `date: string`
       - `checkin: DailyCheckin | null`
       - `recentCheckins?: DailyCheckin[]`
       - `saving: boolean`
       - `onSaveCheckin: (payload: DailyCheckinUpsert) => Promise<void>`
    2. Build 1-tap Mood selector (`1..5` with clear labels: `1 Low`, `2 Tired`, `3 Steady`, `4 Good`, `5 Great`) and 1-tap Energy selector (`1..5`: `1 Drained`, `2 Low`, `3 Moderate`, `4 High`, `5 Charged`):
       - Clicking ANY mood or energy button immediately invokes `onSaveCheckin({ mood_score: n })` or `onSaveCheckin({ energy_score: n })` (1-tap persistence to SQLite!).
       - Active button highlights cleanly with `bg-accent text-white` / `border-accent`.
    3. Build quick reflection textarea (`placeholder="Quick note on today's focus, grooming, or mindset..."`, synced via `useEffect` when `checkin?.reflection` or `date` changes):
       - Show `"Save Note"` button (disabled when unchanged or saving) + `"Saved"` confirmation badge with `updated_at` / check indicator.
    4. Optionally render a compact recent check-ins strip (`recentCheckins.slice(0, 5)`) showing `MM-DD · M{mood}/E{energy}` pills so the user sees immediate multi-day continuity.

    AVOID: Requiring the user to fill both mood, energy, AND reflection before saving (each mood/energy tap must persist immediately on its own!).
    USE: Local error banner if API call fails and strict TypeScript props.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    DailyCheckinCard.tsx compiles cleanly and supports immediate 1-tap Mood/Energy check-ins and reflection persistence.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `HabitsView.tsx` covers Morning/Afternoon/Evening/Anytime routines, Pillar tags, 7-day Mon-Sun views, forgiving weekly targets, Streak Freezes, and full Habit CRUD.
- [ ] `TodayRoutinesCard.tsx` covers 1-tap Today Cockpit checkoffs grouped by time of day.
- [ ] `DailyCheckinCard.tsx` covers 1-tap Mood (1–5) & Energy (1–5) + reflection note persistence.
- [ ] `npm --prefix frontend run typecheck` passes with zero errors.

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] Zero TypeScript errors
