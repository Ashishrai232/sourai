---
phase: 4
plan: 6
wave: 3
depends_on:
  - "3"
  - "4"
  - "5"
files_modified:
  - frontend/src/components/progress/ProgressView.tsx
  - frontend/src/App.tsx
  - frontend/src/components/SectionPreview.tsx
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "ProgressView orchestrates Daily, Weekly, Monthly, and Yearly horizons with < Prev / Next > / Jump to Today / date-picker navigation, heatmap day drill-down into Daily view, and 12-month bar drill-down into Monthly view."
    - "App.tsx replaces SectionPreview with live ProgressView on the 'progress' section so all 7 SOURAI sections (Today, Habits & Grooming, Goals, Bookshelf, Wants, Progress, Settings) are 100% live."
    - "App.tsx handles Phase 4 SuggestionBar intents (open_progress_daily, open_progress_weekly, open_progress_monthly, open_progress_yearly, focus_goal, plus existing intents) and triggers Progress refresh when underlying cockpit/goals/books/habits mutate."
    - "Obsolescent frontend/src/components/SectionPreview.tsx is removed with zero dangling imports, and tsc --noEmit + vite build pass cleanly."
  artifacts:
    - "frontend/src/components/progress/ProgressView.tsx exists and exports ProgressView."
    - "frontend/src/App.tsx renders ProgressView on activeSection === 'progress'."
    - "frontend/src/components/SectionPreview.tsx is removed cleanly with zero remaining references."
  key_links:
    - "ProgressView calls api.getAnalytics(range, date) and delegates rendering to DailyAnalyticsView, WeeklyAnalyticsView, MonthlyAnalyticsView, and YearlyAnalyticsView."
    - "App.tsx passes progressRange, progressDate, theme, accentColor, refreshKey, and handlers into ProgressView."
---

# Plan 4.6: `ProgressView` Container, `App.tsx` Full Wiring & `SectionPreview` Cleanup

## Objective
Assemble the unified `ProgressView.tsx` container with horizon tabs (`Daily`, `Weekly`, `Monthly`, `Yearly`), period navigation, and drill-down handlers; integrate `ProgressView` and Phase 4 SuggestionBar intents into `frontend/src/App.tsx`; and remove the obsolete `SectionPreview.tsx` placeholder so all 7 SOURAI sections are live and production-ready.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- frontend/src/App.tsx
- frontend/src/components/SectionPreview.tsx
- frontend/src/components/progress/chartUtils.ts
- frontend/src/components/progress/DailyAnalyticsView.tsx
- frontend/src/components/progress/WeeklyAnalyticsView.tsx
- frontend/src/components/progress/MonthlyAnalyticsView.tsx
- frontend/src/components/progress/YearlyAnalyticsView.tsx

## Tasks

<task type="auto">
  <name>Create frontend/src/components/progress/ProgressView.tsx with horizon switcher, period nav, and drill-down</name>
  <files>
    frontend/src/components/progress/ProgressView.tsx
  </files>
  <action>
    Create `frontend/src/components/progress/ProgressView.tsx` to load `/api/analytics` for the active horizon and date, render loading/error states, and coordinate drill-downs across the 4 modular chart views.

    Steps:
    1. Define `ProgressViewProps`:
       - `range: AnalyticsRange`
       - `selectedDate: string`
       - `todayDate: string`
       - `theme: ThemeMode`
       - `accentColor: string`
       - `refreshKey?: number`
       - `onChangeRange: (range: AnalyticsRange) => void`
       - `onChangeDate: (date: string) => void`
       - `onNavigateSection: (section: SectionId) => void`
    2. State & Fetch Effect:
       - Store `analytics: AnalyticsResponse | null`, `loading: boolean`, `error: string | null`, plus a manual `reloadNonce`.
       - Inside `useEffect`, fetch `api.getAnalytics(range, selectedDate)` with a cancellation flag (`active = true / false`) so fast clicks between Daily/Weekly/Monthly/Yearly never overwrite newer responses with stale responses!
    3. Header Control Bar:
       - Horizon segmented tabs: `Daily`, `Weekly`, `Monthly`, `Yearly` with active accent styling (`aria-pressed` / `role="tablist"`).
       - Period Navigation Bar:
         - `<button aria-label="Previous period">` -> `onChangeDate(shiftPeriodDate(range, selectedDate, -1))`
         - Current period label pill (`analytics?.period.label` or formatted `selectedDate`) + accessible native `<input type="date" value={selectedDate} ...>` for instant arbitrary date jump
         - `<button aria-label="Next period">` -> `onChangeDate(shiftPeriodDate(range, selectedDate, 1))`
         - `"Today"` / `"Jump to Today"` button (disabled or subtle check badge when `isCurrentPeriod(range, selectedDate, todayDate)` is true)
         - Manual `"Refresh"` icon button (`RefreshCw`).
    4. View Rendering & Drill-Down Handlers:
       - When `error` and no cached matching data (or inline alert above content): show alert banner with `"Retry"` button.
       - When `loading && !matchingData`: show clean skeleton cards matching the layout.
       - Narrow `analytics` cleanly by `analytics.range === range`:
         - `"daily"` -> `<DailyAnalyticsView data={analytics} theme={theme} accentColor={accentColor} isToday={selectedDate === todayDate} onNavigateSection={onNavigateSection} />`
         - `"weekly"` -> `<WeeklyAnalyticsView data={analytics} theme={theme} accentColor={accentColor} onSelectDay={handleDrillDownToDay} />`
         - `"monthly"` -> `<MonthlyAnalyticsView data={analytics} theme={theme} accentColor={accentColor} onSelectDay={handleDrillDownToDay} />`
         - `"yearly"` -> `<YearlyAnalyticsView data={analytics} theme={theme} accentColor={accentColor} selectedDate={selectedDate} onSelectDay={handleDrillDownToDay} onSelectMonth={handleDrillDownToMonth} />`
       - Where `handleDrillDownToDay(dayIso)` sets `onChangeDate(dayIso)` and `onChangeRange("daily")`, and `handleDrillDownToMonth(monthStartIso)` sets `onChangeDate(monthStartIso)` and `onChangeRange("monthly")`!

    AVOID: Race conditions when switching tabs quickly (stale Daily response arriving after clicking Yearly — guard both with cancellation `active` boolean AND `analytics.range === range` check); AVOID mutating `selectedDate` outside props.
    USE: `shiftPeriodDate` and `isCurrentPeriod` from `./chartUtils`.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    ProgressView.tsx cleanly manages horizon tabs, period navigation, cancellation-safe /api/analytics fetching, and Daily/Monthly drill-downs with zero TypeScript errors.
  </done>
</task>

<task type="auto">
  <name>Wire ProgressView and Phase 4 Suggestion intents into frontend/src/App.tsx</name>
  <files>
    frontend/src/App.tsx
  </files>
  <action>
    Replace the `SectionPreview` branch in `frontend/src/App.tsx` with `<ProgressView />` and coordinate `progressRange`, `progressDate`, suggestion action intents, and cross-module refresh triggers.

    Steps:
    1. Imports:
       - Remove `import { SectionPreview } from "./components/SectionPreview";`.
       - Import `ProgressView` from `./components/progress/ProgressView`.
       - Import `AnalyticsRange` from `./types/sourai`.
    2. State in `App()`:
       - Add `progressRange: AnalyticsRange` (default `"daily"`).
       - Add `progressDate: string` (default `() => getLocalDateIso()`).
       - Add `analyticsRefreshKey: number` (default `0`) and helper `bumpAnalyticsRefresh = useCallback(() => setAnalyticsRefreshKey((n) => n + 1), [])`.
       - Call `bumpAnalyticsRefresh()` inside `handleSessionLogged`, `handleDeleteSession`, `handleCreateTask`, `handleUpdateTask`, `handleToggleTask`, `handleDeleteTask`, `syncHabitViews`, `handleSaveCheckin`, `syncGoalViews`, `syncBookViews`, and pillar mutations so MiniTimerBar completions or background refreshes always reflect in Progress immediately!
    3. Update `handleSuggestionActionItem`:
       - Support `"open_progress_daily"`, `"open_progress_weekly"`, `"open_progress_monthly"`, `"open_progress_yearly"` -> set `progressRange` to `"daily" | "weekly" | "monthly" | "yearly"`, reset/preserve `progressDate` (`localToday` if switching via suggestion), and `setActiveSection("progress")`.
       - Support `"focus_goal"` -> `setActiveSection("goals")` (cleanly matches `goals-behind-schedule` suggestion!).
    4. Section Rendering & Retry Banner:
       - Replace the fallback `<SectionPreview ... />` branch with:
         ```tsx
         <ProgressView
           range={progressRange}
           selectedDate={progressDate}
           todayDate={localToday}
           theme={theme}
           accentColor={accentColor}
           refreshKey={analyticsRefreshKey}
           onChangeRange={setProgressRange}
           onChangeDate={setProgressDate}
           onNavigateSection={setActiveSection}
         />
         ```
       - In the Retry notice `onClick`, add `else if (activeSection === "progress") { bumpAnalyticsRefresh(); }`.

    AVOID: Leaving any import or JSX reference to `SectionPreview`; AVOID resetting `progressDate` unexpectedly when switching between Daily/Weekly/Monthly/Yearly inside ProgressView (only update via user navigation, drill-down, or suggestion intent).
    USE: Clean `useCallback` dependencies and existing `activeSection` routing pattern.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    App.tsx renders ProgressView on 'progress', supports all Phase 4 SuggestionBar intents, keeps analytics synced across mutations, and passes tsc --noEmit.
  </done>
</task>

<task type="auto">
  <name>Remove obsolete SectionPreview.tsx and verify clean frontend typecheck and production Vite build</name>
  <files>
    frontend/src/components/SectionPreview.tsx
  </files>
  <action>
    Cleanly remove `frontend/src/components/SectionPreview.tsx` now that all 7 SOURAI sections (`Today`, `Habits & Grooming`, `Goals`, `Bookshelf`, `Wants`, `Progress`, `Settings`) are live, and verify zero remaining references and a clean Vite production bundle.

    Steps:
    1. Confirm with `grep -rn "SectionPreview" frontend/src` that zero imports or references remain in `frontend/src`.
    2. Delete `frontend/src/components/SectionPreview.tsx` (`rm frontend/src/components/SectionPreview.tsx`).
    3. Run `npm --prefix frontend run typecheck && npm --prefix frontend run build` and confirm exit code 0 with zero TypeScript errors and zero bundler failures.

    AVOID: Leaving unused dead placeholder files in `frontend/src/components/` or broken imports anywhere in `frontend/src`.
    USE: `grep` verification before/after deletion and full `typecheck` + `vite build`.
  </action>
  <verify>
    npm --prefix frontend run typecheck && npm --prefix frontend run build
  </verify>
  <done>
    SectionPreview.tsx is cleanly removed with zero references across frontend/src, and both tsc --noEmit and vite build succeed with exit code 0.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `ProgressView.tsx` renders all 4 horizons (`Daily`, `Weekly`, `Monthly`, `Yearly`) with period navigation and drill-down support.
- [ ] `App.tsx` wires `ProgressView`, `progressRange`/`progressDate`, and Phase 4 SuggestionBar intents cleanly.
- [ ] `SectionPreview.tsx` is deleted with zero dead references, and `typecheck` + `vite build` pass cleanly.

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] `npm --prefix frontend run typecheck && npm --prefix frontend run build` exits 0
