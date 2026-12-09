---
phase: 3
plan: 8
wave: 3
depends_on:
  - "2"
  - "4"
  - "5"
  - "6"
files_modified:
  - frontend/src/App.tsx
  - frontend/src/components/SectionPreview.tsx
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "App.tsx loads Goals, Bookshelf, and Wants state from SQLite on bootstrap and renders GoalsView on 'goals', BookshelfView on 'bookshelf', and WantsView on 'wants' (keeping SectionPreview strictly on 'progress' until Phase 4)."
    - "App.tsx keeps cross-module state synchronized: task/focus mutations refresh goals; goal/milestone mutations refresh goals, wants, cockpit, and suggestions; want mutations refresh wants, goals, and suggestions; book mutations refresh books and suggestions."
    - "App.tsx SuggestionBar action handler executes 'start_goal_sprint', 'focus_book', and 'focus_want' intents cleanly, and GoalsView launches 50m goal sprints directly into the persistent Focus Timer."
    - "SectionPreview.tsx cleanly retains the Phase 4 Progress preview without stale Phase 3 module spec clutter."
  artifacts:
    - "frontend/src/App.tsx mounts GoalsView, BookshelfView, WantsView, and full cross-module state orchestration."
    - "frontend/src/components/SectionPreview.tsx remains clean for Phase 4 Progress placeholder."
  key_links:
    - "App.tsx passes timer.startGoalSprint and timer.startGoalFocus into GoalsView so MiniTimerBar appears immediately when a sprint starts away from Today."
    - "App.tsx SuggestionBar onActionItem handles start_goal_sprint, focus_book, and focus_want."
---

# Plan 3.8: App.tsx Phase 3 Module Wiring, Cross-Module Sync & Suggestion Intents

## Objective
Integrate `GoalsView`, `BookshelfView`, and `WantsView` into `frontend/src/App.tsx` (replacing `SectionPreview` for `"goals"`, `"bookshelf"`, and `"wants"` while keeping `"progress"` on `SectionPreview` until Phase 4), wire cross-module state refreshes and `SuggestionBar` Phase 3 intents (`REQ-16`, `REQ-18`), and tidy `SectionPreview.tsx`.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- frontend/src/App.tsx
- frontend/src/components/SectionPreview.tsx
- frontend/src/components/goals/GoalsView.tsx
- frontend/src/components/books/BookshelfView.tsx
- frontend/src/components/wants/WantsView.tsx

## Tasks

<task type="auto">
  <name>Wire GoalsView, BookshelfView, WantsView, cross-module sync, and Phase 3 SuggestionBar intents into frontend/src/App.tsx</name>
  <files>
    frontend/src/App.tsx
  </files>
  <action>
    Update `frontend/src/App.tsx` to load and synchronize Goals, Bookshelf, and Wants state with SQLite, render the three new Phase 3 views, and wire `SuggestionBar` intents and Focus Timer goal sprint launching.

    Steps:
    1. Import `GoalsView`, `BookshelfView`, `WantsView` and Phase 3 types (`Book`, `BookCreate`, `BookProgressPayload`, `BookUpdate`, `BooksSummary`, `Goal`, `GoalCreate`, `GoalUpdate`, `MilestoneCreate`, `MilestoneUpdate`, `Want`, `WantCreate`, `WantUpdate`, `WantsSummary`).
    2. State & Bootstrap:
       - Update `goals` state to `Goal[]`.
       - Add `books: Book[]`, `booksSummary: BooksSummary | null`, `booksLoading: boolean`.
       - Add `wants: Want[]`, `wantsSummary: WantsSummary | null`, `wantsLoading: boolean`.
       - Add `goalsLoading: boolean`, `focusedBookId: number | null`, `focusedWantId: number | null`.
       - In `loadBootstrapData`: fetch `api.getGoals(undefined)` (returns `Goal[]`), `api.getBooks(undefined, localToday)`, and `api.getWants(undefined, localToday)` in `Promise.allSettled` alongside health/settings/pillars/cockpit/checkins!
       - Add `refreshGoals`, `refreshBooks`, `refreshWants` callbacks (`useCallback`).
    3. Cross-Module Synchronization Handlers:
       - Wrap `handleSessionLogged` and `handleDeleteSession` to also call `refreshGoals()` (when a focus session is logged or deleted, goal focus minutes & `beat_timebox` stay live).
       - Update `handleCreateTask`, `handleUpdateTask`, `handleToggleTask`, `handleDeleteTask` to also call `refreshGoals()` (since linked task completion updates Goal progress!).
       - Update `handleCreatePillar`, `handleUpdatePillar`, `handleDeletePillar` to also call `refreshGoals()`, `refreshBooks()`, `refreshWants()`.
       - Add Goal & Milestone handlers (`handleCreateGoal`, `handleUpdateGoal`, `handleDeleteGoal`, `handleCreateMilestone`, `handleUpdateMilestone`, `handleToggleMilestone`, `handleDeleteMilestone`): each runs API mutation then `Promise.all([refreshGoals(), refreshWants(), refreshCockpit(localToday), refreshSuggestions(activeSection, localToday)])` (and clears `timer.linkedGoalId` on goal delete if active).
       - Add Bookshelf handlers (`handleCreateBook`, `handleUpdateBook`, `handleLogBookProgress`, `handleDeleteBook`): run API mutation then `Promise.all([refreshBooks(), refreshSuggestions(activeSection, localToday)])`.
       - Add Wants handlers (`handleCreateWant`, `handleUpdateWant`, `handleDeleteWant`): run API mutation then `Promise.all([refreshWants(), refreshGoals(), refreshSuggestions(activeSection, localToday)])`.
    4. `SuggestionBar` Intents (`handleSuggestionActionItem`):
       - Add `"start_goal_sprint"`: find goal in `goals` by `item.action_target_id`; navigate to `item.action_section` (`"today"` or `"goals"`), and call `timer.startGoalSprint(matchingGoal)` (fallback `timer.selectMode("sprint_50")`).
       - Add `"focus_book"`: set `focusedBookId(item.action_target_id ?? null)` and `setActiveSection("bookshelf")`.
       - Add `"focus_want"`: set `focusedWantId(item.action_target_id ?? null)` and `setActiveSection("wants")`.
    5. Section Routing inside `<main>`:
       - `"today"` -> `<TodayCockpitView ... />`
       - `"habits"` -> `<HabitsView ... />`
       - `"goals"` -> `<GoalsView ... activeTimerGoalId={timer.status !== "idle" ? timer.linkedGoalId : null} onLaunchGoalSprint={timer.startGoalSprint} onLaunchGoalFocus={timer.startGoalFocus} ... />`
       - `"bookshelf"` -> `<BookshelfView ... />`
       - `"wants"` -> `<WantsView ... todayDate={localToday} ... />`
       - `"settings"` -> `<SettingsView ... />`
       - `"progress"` (default fallback) -> `<SectionPreview section="progress" ... />`
       - Also make sure the retry notice button refreshes the active Phase 3 section when retrying from `"goals"`, `"bookshelf"`, or `"wants"`.

    AVOID: Replacing `"progress"` with a custom placeholder or broken stub (keep `SectionPreview` rendering `"progress"` until Phase 4); AVOID leaving stale `wants` reward status after marking a goal completed.
    USE: `Promise.all` / `Promise.allSettled` and clean `useCallback` dependencies.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    App.tsx renders GoalsView, BookshelfView, and WantsView cleanly, keeps cross-module data synchronized, and passes strict tsc --noEmit.
  </done>
</task>

<task type="auto">
  <name>Clean up SectionPreview.tsx for Phase 4 Progress only and verify full frontend build</name>
  <files>
    frontend/src/components/SectionPreview.tsx
  </files>
  <action>
    Inspect `frontend/src/components/SectionPreview.tsx` and keep it clean and focused for the remaining Phase 4 `progress` preview (removing dead Phase 1/2/3 preview blocks if unused or keeping `SectionPreviewProps` clean with `section: "progress"` or `SectionId` fallback without TypeScript warnings).

    Steps:
    1. Check imports and props of `SectionPreview.tsx`. Keep `SectionPreviewProps` accepting `section: SectionId` (or `"progress"`) so any type union works cleanly, and ensure no unused Lucide icon imports (`Sunrise`, `Sun`, `Moon`, `Timer`, `Clock`, `BookOpen`, `ShoppingBag`, `Target`, `Sparkles`) trigger lint/TS unused warnings if the dead Phase 1/2/3 spec blocks are simplified or kept typed. Actually, simplifying `SectionPreview.tsx` to cleanly render the Phase 4 `"progress"` module preview (plus a clean fallback) removes ~350 lines of dead Phase 1-3 placeholder copy ("Phase 2 Preview", "Phase 3 Module") while keeping `ActivePillarChips` and `progress` capability cards crisp!
    2. Run `npm --prefix frontend run typecheck && npm --prefix frontend run build` to confirm zero TypeScript or bundler errors.

    AVOID: Breaking the `"progress"` preview card or `ActivePillarChips` shown on the Progress tab before Phase 4.
    USE: Clean, minimal `SectionPreview.tsx` rendering `"progress"` with live SQLite table readiness badges (`tasks`, `habits`, `habit_logs`, `focus_sessions`, `daily_checkins`, `book_logs`).
  </action>
  <verify>
    npm --prefix frontend run typecheck && npm --prefix frontend run build
  </verify>
  <done>
    SectionPreview.tsx is clean, unused Phase 1-3 preview stubs are removed, and both tsc --noEmit and vite build succeed with exit code 0.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `App.tsx` renders `GoalsView`, `BookshelfView`, and `WantsView` for `goals`, `bookshelf`, and `wants`, while `progress` stays on `SectionPreview`.
- [ ] Cross-module sync keeps Goals, Wants, Today Cockpit, Focus Timer, and SuggestionBar aligned on every mutation.
- [ ] `npm --prefix frontend run typecheck && npm --prefix frontend run build` exits 0.

## Success Criteria
- [ ] All 2 tasks verified passing
- [ ] Must-haves confirmed
- [ ] Production frontend bundle builds cleanly with zero errors
