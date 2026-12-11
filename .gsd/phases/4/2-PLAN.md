---
phase: 4
plan: 2
wave: 1
depends_on: []
files_modified:
  - frontend/src/types/sourai.ts
  - frontend/src/api/client.ts
  - frontend/src/components/progress/chartUtils.ts
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "frontend/src/types/sourai.ts defines complete TypeScript contracts matching the /api/analytics?range=daily|weekly|monthly|yearly payloads and Phase 4 suggestion action intents."
    - "frontend/src/api/client.ts exposes a typed api.getAnalytics(range, date) helper calling /api/analytics?range=...&date=...."
    - "frontend/src/components/progress/chartUtils.ts centralizes period date math (day/week/month/year navigation), Recharts dark/light theme styling, and 365-day heatmap intensity color helpers with zero duplicated logic."
  artifacts:
    - "frontend/src/types/sourai.ts exports AnalyticsRange, DailyAnalyticsResponse, WeeklyAnalyticsResponse, MonthlyAnalyticsResponse, YearlyAnalyticsResponse, AnalyticsResponse, HeatmapDay, PillarBalanceItem, and MoodFocusCorrelation."
    - "frontend/src/api/client.ts exports api.getAnalytics."
    - "frontend/src/components/progress/chartUtils.ts exports date shifting, period formatting, Recharts theme palette helpers, and heatmap color helpers."
  key_links:
    - "frontend/src/api/client.ts imports Phase 4 Analytics types from ../types/sourai."
    - "frontend/src/components/progress/chartUtils.ts uses getLocalDateIso from ../../api/client for local-timezone-safe date navigation."
---

# Plan 4.2: Phase 4 TypeScript Contracts, Typed Analytics API Client & Shared Chart/Date Utilities

## Objective
Define the strongly typed frontend data contracts for Daily, Weekly, Monthly, and Yearly analytics in `frontend/src/types/sourai.ts`, add `api.getAnalytics` to `frontend/src/api/client.ts`, and build `frontend/src/components/progress/chartUtils.ts` so all Wave 2 chart views share consistent date navigation, formatting, and dark/light Recharts styling without duplication.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- frontend/src/types/sourai.ts
- frontend/src/api/client.ts

## Tasks

<task type="auto">
  <name>Add Phase 4 Analytics types and SuggestionActionIntent variants to frontend/src/types/sourai.ts</name>
  <files>
    frontend/src/types/sourai.ts
  </files>
  <action>
    Extend `frontend/src/types/sourai.ts` with complete TypeScript interfaces mirroring the `/api/analytics` payloads from `backend/analytics.py` and Phase 4 suggestion action intents.

    Steps:
    1. Extend `SuggestionActionIntent` union with `"focus_goal" | "open_progress_daily" | "open_progress_weekly" | "open_progress_monthly" | "open_progress_yearly"` alongside existing `"navigate" | "start_office" | "start_sprint" | "start_goal_sprint" | "focus_checkin" | "focus_book" | "focus_want"`.
    2. Define Analytics base types:
       - `export type AnalyticsRange = "daily" | "weekly" | "monthly" | "yearly";`
       - `export interface AnalyticsPeriod { start_date: string; end_date: string; label: string; }`
       - `DailyAnalyticsResponse`:
         - `range: "daily"`, `date: string`, `period: AnalyticsPeriod`, `query_ms?: number`
         - `score`: `{ score_pct, completed_items, total_items, tasks_completed, tasks_open, habits_done, habits_completed, habits_frozen, habits_total, sprints_beaten, sprints_total, focus_minutes, pages_read }`
         - `office_summary: OfficeSummary`
         - `focus_blocks`: `{ total_minutes, total_sessions, sprints_total, sprints_beaten, by_mode: Array<{ mode: FocusSessionMode; label: string; sessions: number; minutes: number }>, sessions: FocusSession[] }`
         - `habits_breakdown`: `{ total, completed, frozen, done, completion_pct, grooming_total, grooming_done, other_total, other_done, by_time_of_day: Record<HabitTimeOfDay, HabitsTimeOfDaySummary>, items: Array<{ id: number; title: string; time_of_day: HabitTimeOfDay; is_grooming: boolean; pillar_name: string | null; pillar_color: string | null; status: HabitLogStatus | null }> }`
         - `reading`: `{ pages_read, books_touched, books_completed, entries: Array<{ id: number; book_id: number; book_title: string; author: string; cover_color: string; pages_read: number; page_after: number; note: string }> }`
         - `tasks_completed_list`: `Array<{ id: number; title: string; priority: TaskPriority; pillar_name: string | null; pillar_color: string | null; beat_timebox: boolean }>`
         - `checkin`: `{ mood_score: number; energy_score: number; reflection: string; updated_at: string } | null`
       - `WeeklyAnalyticsDay` & `WeeklyAnalyticsResponse`:
         - `range: "weekly"`, `date: string`, `period: AnalyticsPeriod`, `query_ms?: number`
         - `days`: `Array<{ date: string; day_label: string; tasks_completed: number; habits_completed: number; habits_frozen: number; habits_done: number; grooming_completed: number; focus_minutes: number; office_cycles: number; pages_read: number; sprints_beaten: number; score_pct: number; mood_score: number | null; energy_score: number | null }>`
         - `summary`: `{ week_start, week_end, total_tasks_completed, total_habits_done, active_habits_total, weekly_targets_met, habit_consistency_pct, total_focus_minutes, total_focus_hours, total_office_cycles, office_target_cycles_daily, office_workday_target_cycles, office_days_target_met, total_sprints_beaten, total_pages_read, active_days, avg_score_pct, avg_mood: number | null, avg_energy: number | null, delta_vs_prev_week: { tasks_delta: number; focus_minutes_delta: number; habit_consistency_delta: number } }`
       - `PillarBalanceItem`: `{ pillar_id: number; pillar_name: string; pillar_color: string; tasks_completed: number; habits_done: number; focus_minutes: number; pages_read: number; goals_active: number; goals_completed: number; activity_points: number; share_pct: number }`
       - `MoodFocusCorrelation`: `{ logged_days: number; avg_mood: number | null; avg_energy: number | null; avg_focus_high_mood: number | null; avg_focus_low_mood: number | null; avg_focus_high_energy: number | null; avg_focus_low_energy: number | null; pearson_mood_focus: number | null; pearson_energy_focus: number | null; insight: string }`
       - `MonthlyAnalyticsDay` & `MonthlyAnalyticsResponse`:
         - `range: "monthly"`, `date: string`, `period: AnalyticsPeriod`, `query_ms?: number`
         - `daily_trend`: `Array<{ date: string; day: number; label: string; score_pct: number; focus_minutes: number; tasks_completed: number; habits_done: number; office_cycles: number; pages_read: number; mood_score: number | null; energy_score: number | null }>`
         - `pillar_balance: PillarBalanceItem[]`
         - `mood_focus_correlation: MoodFocusCorrelation`
         - `summary`: `{ days_in_month, active_days, avg_score_pct, total_tasks_completed, total_habits_done, total_focus_minutes, total_focus_hours, total_office_cycles, total_sprints_beaten, total_pages_read, books_completed, goals_completed, best_day: { date: string; score_pct: number; focus_minutes: number } | null }`
       - `HeatmapDay` (`{ date: string; month: number; weekday: number; week_index: number; tasks_completed: number; habits_done: number; focus_minutes: number; office_cycles: number; pages_read: number; score_pct: number; mood_score: number | null; activity_score: number; level: 0 | 1 | 2 | 3 | 4 }`), `YearlyMonthRollup`, & `YearlyAnalyticsResponse`:
         - `range: "yearly"`, `date: string`, `period: AnalyticsPeriod`, `query_ms?: number`
         - `heatmap: HeatmapDay[]`
         - `months: YearlyMonthRollup[]` (`month, month_key, month_label, tasks_completed, habits_done, focus_minutes, focus_hours, office_cycles, office_hours, sprints_beaten, pages_read, books_finished, goals_completed, active_days`)
         - `summary`: `{ year, total_days, active_days, longest_active_streak_days, total_focus_minutes, total_focus_hours, office_cycles, office_work_minutes, office_hours, tasks_completed, habits_done, sprints_beaten, books_finished, pages_read, goals_completed, avg_mood: number | null, avg_energy: number | null }`
       - `export type AnalyticsResponse = DailyAnalyticsResponse | WeeklyAnalyticsResponse | MonthlyAnalyticsResponse | YearlyAnalyticsResponse;`
       - Also export a type map `AnalyticsResponseByRange` so `api.getAnalytics<R extends AnalyticsRange>(range: R, date)` can narrow cleanly!

    AVOID: Modifying existing Phase 1–3 type interfaces in `sourai.ts` in ways that break existing components; AVOID `any` types anywhere in the analytics interfaces.
    USE: Discriminated union on `range` (`"daily" | "weekly" | "monthly" | "yearly"`) and strict nullable fields.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    frontend/src/types/sourai.ts exports all Phase 4 analytics interfaces and action intents cleanly with zero TypeScript errors.
  </done>
</task>

<task type="auto">
  <name>Add typed api.getAnalytics helper to frontend/src/api/client.ts</name>
  <files>
    frontend/src/api/client.ts
  </files>
  <action>
    Add `getAnalytics` to the `api` object in `frontend/src/api/client.ts`.

    Steps:
    1. Import `AnalyticsRange` and `AnalyticsResponseByRange` from `../types/sourai`.
    2. Add `getAnalytics`:
       ```ts
       getAnalytics<R extends AnalyticsRange>(
         range: R,
         date: string = getLocalDateIso()
       ): Promise<AnalyticsResponseByRange[R]> {
         const params = new URLSearchParams({ range, date });
         return request<AnalyticsResponseByRange[R]>(
           `/api/analytics?${params.toString()}`
         );
       },
       ```

    AVOID: Duplicating fetch/error handling logic instead of calling the existing `request<T>()` helper; AVOID hardcoding UTC dates instead of `getLocalDateIso()`.
    USE: Generic `AnalyticsResponseByRange[R]` return typing so callers passing `"daily"`, `"weekly"`, `"monthly"`, or `"yearly"` get exact narrowed types automatically.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    api.getAnalytics cleanly queries /api/analytics with strict narrowed return types and passes tsc --noEmit.
  </done>
</task>

<task type="auto">
  <name>Create frontend/src/components/progress/chartUtils.ts with period math, Recharts theme helpers, and heatmap color helpers</name>
  <files>
    frontend/src/components/progress/chartUtils.ts
  </files>
  <action>
    Create `frontend/src/components/progress/chartUtils.ts` to eliminate duplicated date arithmetic, Recharts axis/grid/tooltip styles, and formatting across the 4 progress views.

    Steps:
    1. Date & Period Navigation helpers (all local-calendar safe using `new Date(y, m - 1, d)` + `getLocalDateIso`):
       - `parseIsoDateParts(isoDate: string): [number, number, number]`
       - `shiftIsoDate(isoDate: string, deltaDays: number): string`
       - `shiftIsoMonth(isoDate: string, deltaMonths: number): string` (clamping day to month length, e.g., Jan 31 + 1 month -> Feb 28/29, or snapping cleanly to `01` when navigating months if appropriate; clamping safely prevents rollover!)
       - `shiftIsoYear(isoDate: string, deltaYears: number): string` (clamping Feb 29 -> Feb 28 on non-leap years)
       - `shiftPeriodDate(range: AnalyticsRange, isoDate: string, delta: -1 | 1): string`
       - `isCurrentPeriod(range: AnalyticsRange, selectedDate: string, todayIso: string): boolean` (e.g., same date for daily, same Mon-Sun week for weekly, same `YYYY-MM` for monthly, same `YYYY` for yearly!)
       - `formatDisplayDate(isoDate: string): string` (e.g., `"Wed, Dec 9, 2026"`)
       - `formatDurationMinutes(minutes: number): string` (e.g., `150 -> "2h 30m"`, `45 -> "45m"`)
    2. Theme-aware Recharts helpers:
       - `getChartTheme(theme: ThemeMode, accentColor: string)` returning consistent `gridColor`, `tickColor`, `tooltipBg`, `tooltipBorder`, `tooltipText`, `accent` (normalized hex), plus secondary palette colors (`emerald`, `sky`, `amber`, `rose`, `violet`).
       - `HEATMAP_LEVEL_CLASSES` / `getHeatmapCellFill(level: 0 | 1 | 2 | 3 | 4, theme: ThemeMode, accentColor: string): string` (or opacity/tint stops mixing accent/emerald cleanly so empty level `0` is subtle slate and levels `1..4` scale visually in both dark and light mode!).

    AVOID: Parsing `YYYY-MM-DD` with `new Date("2026-12-09")` directly because JS parses date-only ISO strings as UTC midnight, causing off-by-one day shifts in western/local timezones; AVOID duplicating Recharts tooltip/axis colors in 4 separate view files.
    USE: Explicit `(year, month - 1, day)` local `Date` construction and `getLocalDateIso()`.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    chartUtils.ts exports timezone-safe period shifting, duration/date formatters, Recharts theme styling, and heatmap level colors, passing tsc --noEmit.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `frontend/src/types/sourai.ts` defines all Phase 4 analytics interfaces and suggestion intents.
- [ ] `frontend/src/api/client.ts` exposes typed `api.getAnalytics`.
- [ ] `frontend/src/components/progress/chartUtils.ts` provides shared date navigation and Recharts/heatmap theme helpers.

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] `npm --prefix frontend run typecheck` exits 0
