---
phase: 3
plan: 4
wave: 2
depends_on:
  - "2"
files_modified:
  - frontend/src/components/goals/GoalFormPanel.tsx
  - frontend/src/components/goals/GoalCard.tsx
  - frontend/src/components/goals/GoalsView.tsx
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "GoalFormPanel supports creating and editing goals with title, description, Life Pillar, status, target date, 50-minute '1-hour goal' sprint flag (60m est / 50m timebox), optional metric target/unit, optional manual progress override (0-100%), and initial milestones on creation."
    - "GoalCard displays automatic progress bar + source indicator, target date & overdue badge, 50m sprint badge + beat-the-clock status, 'Start 50m Sprint' / 'Focus' buttons on both goals and individual milestones, inline milestone checklist with 1-tap toggle/add/edit/delete, linked tasks & focus minutes summary, and linked reward wants indicator."
    - "GoalsView provides top summary metrics, status filtering (active, completed, paused, archived, all), pillar filter, 50m sprint filter, search, and full Goals + Milestones CRUD state orchestration."
  artifacts:
    - "frontend/src/components/goals/GoalFormPanel.tsx implements create/edit goal form."
    - "frontend/src/components/goals/GoalCard.tsx implements goal card with milestones, 50m sprint launch, and linked summary."
    - "frontend/src/components/goals/GoalsView.tsx implements the complete Goals & Milestones Manager view."
  key_links:
    - "GoalsView invokes onCreateGoal, onUpdateGoal, onDeleteGoal, milestone handlers, and onLaunchGoalSprint / onLaunchGoalFocus."
    - "GoalCard renders nested milestones and dispatches 1-tap toggles and inline milestone additions cleanly."
---

# Plan 3.4: Goals & Milestones Manager UI (`REQ-07`, `REQ-18`)

## Objective
Build the modular **Goals & Milestones Manager** UI under `frontend/src/components/goals/` (`GoalFormPanel.tsx`, `GoalCard.tsx`, `GoalsView.tsx`) supporting multi-pillar long-term goals, nested milestones with 1-tap checkoffs, automatic progress bar calculation (with optional metric targets or manual override), status/pillar/sprint filtering, linked tasks & focus summary, and direct 50-minute "1-hour goal" sprint launching into the Focus Timer (`REQ-18`).

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- frontend/src/types/sourai.ts
- frontend/src/api/client.ts
- frontend/src/components/HabitsView.tsx

## Tasks

<task type="auto">
  <name>Create frontend/src/components/goals/GoalFormPanel.tsx for goal creation and editing</name>
  <files>
    frontend/src/components/goals/GoalFormPanel.tsx
  </files>
  <action>
    Create `frontend/src/components/goals/GoalFormPanel.tsx` providing a responsive, accessible create/edit form for Goals.

    Steps:
    1. Export `GoalFormState`, `createInitialGoalFormState()`, `goalToFormState(goal)`, and `GoalFormPanel` component.
    2. Form fields:
       - `title` (required, max 200) and `description` (textarea/input, max 2000).
       - `pillar_id` select (Active Life Pillars + General).
       - `status` select (`active`, `completed`, `paused`, `archived`).
       - `target_date` date input (`YYYY-MM-DD`, optional).
       - **50-Minute "1-Hour Goal" Sprint toggle** (`is_sprint_50` switch button): indicates 60m estimated -> 50m strict time-box challenge (`REQ-18`).
       - Optional **Metric Target** collapsible/inline row (`metric_current`, `metric_target`, `metric_unit` like `"km"`, `"chapters"`, `"hours"`) and optional **Manual Progress Override (0–100%)** number input (empty = automatic from milestones/tasks/metric).
       - When `mode === "create"`: optional quick initial milestones list (newline-separated or quick add chips) so a user can define a goal + its first 2–3 milestones in one submit!
    3. Submit & Cancel buttons with disabled loading state (`Saving...` / `Create Goal`).

    AVOID: Embedding API fetch calls inside `GoalFormPanel` (call parent `onSubmit` cleanly); AVOID mutating parent state directly.
    USE: Consistent SOURAI Tailwind styling (`rounded-2xl`, `dark:bg-surface-900`, `text-accent`, `tabular-nums`) matching `HabitsView.tsx`.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    GoalFormPanel.tsx compiles cleanly under strict TypeScript and exposes full goal form fields including 50m sprint toggle, metric target, manual override, and initial milestones.
  </done>
</task>

<task type="auto">
  <name>Create frontend/src/components/goals/GoalCard.tsx with progress bar, milestones CRUD, linked summary, and 50m sprint launch</name>
  <files>
    frontend/src/components/goals/GoalCard.tsx
  </files>
  <action>
    Create `frontend/src/components/goals/GoalCard.tsx` rendering an interactive Goal card with automatic progress calculation display, inline milestone management, linked tasks/focus summary, and Focus Timer sprint launching.

    Steps:
    1. Header & Badges:
       - Goal title, status pill (`active`, `completed`, `paused`, `archived`), Life Pillar color chip, target date pill (with amber/rose `"Overdue"` badge when `goal.is_overdue`).
       - If `goal.is_sprint_50`: show `"50m Sprint Goal"` Zap badge; if `goal.beat_timebox`: show `"Beat 50m ⚡"` emerald badge!
       - If `isTimerActiveForGoal`: show subtle `"Timer Active"` pulse badge.
       - Action controls: `"Start 50m Sprint"` (if `goal.is_sprint_50` or quick sprint button) / `"Focus"` button calling `onLaunchGoalSprint(goal)` / `onLaunchGoalFocus(goal)`, 1-tap `"Complete"` / `"Reopen"` button, Edit button, and 2-step Confirm Delete button.
    2. Progress Bar & Source Indicator:
       - Bold `progress_pct%` (`tabular-nums`) + progress bar (`bg-emerald-500` at 100%, `bg-accent` otherwise).
       - Clear helper label showing source: e.g. `"2/4 milestones"` (`milestones`), `"3/5 tasks"` (`tasks`), `"40/100 km"` (`metric`), `"Manual override"` (`manual`), or `"Marked completed"` (`status`).
    3. Linked Summary Strip:
       - Compact counters (`tabular-nums`): linked tasks (`linked_tasks_completed / linked_tasks_total`), logged focus time (`focus_minutes_logged`m across `focus_sessions_count` sessions), beat-the-clock wins (`sprints_beaten_count`), and linked reward wants count (`reward_wants_count` or matching want titles if passed).
       - Optional expandable drawer showing `goal.linked_tasks` titles + completion status!
    4. Interactive Milestones Section:
       - Expandable or always-visible checklist of `goal.milestones`:
         - 1-tap checkbox toggling `onToggleMilestone(milestone.id)`.
         - Inline milestone title edit (`onUpdateMilestone`) + small `"50m"` sprint launcher button (`onLaunchGoalSprint(goal, milestone.title)`) + delete milestone button (`onDeleteMilestone`).
         - Compact inline `"Add milestone..."` input + Add button (`onCreateMilestone(goal.id, { title })`).

    AVOID: Duplicating delete confirmation bugs (reset confirm state when opening edit form); AVOID passing raw `goal.id` without busy/disabled feedback during async milestone toggles.
    USE: `tabular-nums`, Lucide icons (`Target`, `Zap`, `Play`, `CheckCircle2`, `Circle`, `Plus`, `Trash2`, `Pencil`, `Clock`, `Gift`), and accessible `aria-label`s.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    GoalCard.tsx compiles cleanly and renders milestones CRUD, progress bar, linked tasks/focus summary, and direct goal/milestone 50m sprint launchers.
  </done>
</task>

<task type="auto">
  <name>Create frontend/src/components/goals/GoalsView.tsx with summary strip, status/pillar/sprint filters, and state handlers</name>
  <files>
    frontend/src/components/goals/GoalsView.tsx
  </files>
  <action>
    Create `frontend/src/components/goals/GoalsView.tsx` as the main Goals & Milestones section component.

    Steps:
    1. Export `GoalsViewProps`:
       - `goals: Goal[]`, `pillars: Pillar[]`, `wants?: Want[]`, `loading: boolean`, `activeTimerGoalId: number | null`
       - `onRefresh: () => Promise<void> | void`
       - `onCreateGoal: (payload: GoalCreate) => Promise<void>`
       - `onUpdateGoal: (id: number, patch: GoalUpdate) => Promise<void>`
       - `onDeleteGoal: (id: number) => Promise<void>`
       - `onCreateMilestone: (goalId: number, payload: MilestoneCreate) => Promise<void>`
       - `onUpdateMilestone: (milestoneId: number, patch: MilestoneUpdate) => Promise<void>`
       - `onToggleMilestone: (milestoneId: number) => Promise<void>`
       - `onDeleteMilestone: (milestoneId: number) => Promise<void>`
       - `onLaunchGoalSprint: (goal: Goal, milestoneTitle?: string) => void`
       - `onLaunchGoalFocus: (goal: Goal, milestoneTitle?: string) => void`
    2. Top 4-Card Summary Strip (`grid gap-3 sm:grid-cols-2 xl:grid-cols-4`):
       - **Active Goals** (active count + overdue count)
       - **Average Progress** (average `progress_pct%` across active goals + milestones completed/total)
       - **Completed Goals** (completed count + total focus hours logged on goals)
       - **50m Goal Sprints** (sprint-flagged goals + total beat-the-clock sprint wins)
    3. Controls & Filters Bar:
       - Status tabs (`active`, `completed`, `paused`, `archived`, `all`) with live item counts!
       - Life Pillar filter pills (`All Pillars` + each active/used pillar with color dot).
       - `50m Sprints Only` toggle filter + search input (`q`) + Refresh button + `"New Goal"` primary button.
       - Inline error banner (`role="alert"`) displaying clean `ApiError` messages if any CRUD call fails.
    4. Render `GoalFormPanel` when creating or editing a goal, followed by the filtered `GoalCard` grid/list (with helpful empty-state CTA when zero goals match).

    AVOID: Making direct `fetch` calls inside `GoalsView.tsx` (delegate all mutations through props so `App.tsx` keeps goals, cockpit, wants, and suggestions synchronized).
    USE: `useMemo` for summary counts & filtering and `GoalFormPanel` + `GoalCard`.
  </action>
  <verify>
    npm --prefix frontend run typecheck && npm --prefix frontend run build
  </verify>
  <done>
    GoalsView.tsx, GoalCard.tsx, and GoalFormPanel.tsx compile cleanly and Vite builds the bundle with zero TypeScript errors.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `GoalsView` supports full Goals and Milestones CRUD, status filtering (`active|completed|paused|archived|all`), pillar filtering, and search.
- [ ] Progress bars display automatic milestone/task/metric progress or manual override clearly.
- [ ] Goals and individual milestones can be launched directly into SOURAI's 50-minute Focus Timer (`REQ-18`).

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] `npm --prefix frontend run typecheck && npm --prefix frontend run build` exits 0
