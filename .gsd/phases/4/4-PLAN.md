---
phase: 4
plan: 4
wave: 2
depends_on:
  - "2"
files_modified:
  - frontend/src/components/progress/DailyAnalyticsView.tsx
  - frontend/src/components/progress/WeeklyAnalyticsView.tsx
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "DailyAnalyticsView renders REQ-10 cleanly: SVG Completion Ring/Score %, Focus Blocks Recharts BarChart + Office 50-10 5h target meter + 50-min sprint wins + session log, Self-Grooming/Habit Morning/Afternoon/Evening/Anytime breakdown + habit chips, Reading pages logged today + entries, and Mood/Energy badge + reflection."
    - "WeeklyAnalyticsView renders REQ-11 cleanly: Weekly consistency summary strip with week-over-week deltas, Recharts 7-day grouped BarChart (tasks completed, habits hit, focus minutes, Office 50-10 cycles Mon-Sun) with dual Y-axes, Mood & Energy overlay Line/ComposedChart, and clickable day breakdown to drill into Daily view."
    - "Both views adapt cleanly to Dark and Light themes using shared chartUtils.ts helpers and handle empty/zero-state days gracefully."
  artifacts:
    - "frontend/src/components/progress/DailyAnalyticsView.tsx exports DailyAnalyticsView."
    - "frontend/src/components/progress/WeeklyAnalyticsView.tsx exports WeeklyAnalyticsView."
  key_links:
    - "DailyAnalyticsView and WeeklyAnalyticsView import types from ../../types/sourai and shared helpers from ./chartUtils."
    - "WeeklyAnalyticsView invokes onSelectDay(date) when clicking a bar or day card to drill down into Daily view."
---

# Plan 4.4: Daily & Weekly Analytics Views (`REQ-10`, `REQ-11`)

## Objective
Build the modular React + Recharts presentation views for the **Daily** (`DailyAnalyticsView.tsx`) and **Weekly** (`WeeklyAnalyticsView.tsx`) analytics horizons so users can inspect daily completion rings, focus blocks, Office 50-10 cycles, 50m sprint wins, self-grooming breakdowns, reading pages, mood/energy check-ins, and 7-day Mon–Sun grouped comparisons with click-to-drill-down.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- frontend/src/types/sourai.ts
- frontend/src/components/progress/chartUtils.ts
- frontend/src/components/TodayCockpitView.tsx

## Tasks

<task type="auto">
  <name>Create frontend/src/components/progress/DailyAnalyticsView.tsx (REQ-10)</name>
  <files>
    frontend/src/components/progress/DailyAnalyticsView.tsx
  </files>
  <action>
    Create `frontend/src/components/progress/DailyAnalyticsView.tsx` to display all Daily Analytics (`REQ-10`, `REQ-17`, `REQ-18`) metrics cleanly in responsive Tailwind cards + SVG ring + Recharts bar chart.

    Steps:
    1. Define props:
       `data: DailyAnalyticsResponse`, `theme: ThemeMode`, `accentColor: string`, `isToday: boolean`, `onNavigateSection: (section: SectionId) => void`.
    2. **Top Row — Completion Ring + Daily KPI Summary**:
       - Custom SVG completion ring (`viewBox="0 0 120 120"`, `r="48"`, `strokeDasharray` / `strokeDashoffset` computed from `score.score_pct`, emerald when `100%` and `total_items > 0`, otherwise `accentColor`), displaying `{score.score_pct}%` (`tabular-nums`) and `{score.completed_items}/{score.total_items} items`.
       - Alongside the ring: compact stat pills for Tasks Completed (`score.tasks_completed`, open backlog `score.tasks_open`), Habits Hit (`score.habits_done / score.habits_total`), Focus Logged (`formatDurationMinutes(score.focus_minutes)`), 50m Sprint Wins (`score.sprints_beaten / score.sprints_total`), and Reading Pages (`score.pages_read`).
    3. **Focus Blocks & Office 50-10 Breakdown Card**:
       - Office 50-10 progress meter showing `{office_summary.completed_cycles}/{office_summary.target_cycles} cycles` (`{office_summary.logged_work_minutes}/{office_summary.target_work_minutes}m`, `{office_summary.progress_pct}%`, `office_summary.reminder_message`).
       - Recharts `<ResponsiveContainer width="100%" height={210}>` `<BarChart data={data.focus_blocks.by_mode}>` showing focus minutes per mode (`Office 50-10`, `50m Sprint`, `Pomodoro`, `Custom`, `Stopwatch`) using `getChartTheme(theme, accentColor)` with clean dark/light tooltip.
       - Scrollable list of sessions logged that day (mode pill, label, linked task/goal title, `actual_minutes`, and `"Beat 50m"` badge when `beat_timebox === true`), with clean empty state if `sessions.length === 0`.
    4. **Self-Grooming & Habit Time-of-Day Breakdown Card**:
       - 4 progress rows for `Morning`, `Afternoon`, `Evening`, and `Anytime` (`done / total`, showing frozen badge if any frozen).
       - Summary split: Grooming routines (`grooming_done / grooming_total`) vs General habits (`other_done / other_total`).
       - Per-habit status pills for the selected date (`completed`, `freeze`, `skipped`, or pending).
    5. **Bottom Row — Reading Pages Today & Mood/Energy Check-In**:
       - **Reading Card**: `pages_read` total, `books_touched`, `books_completed`, plus list of `reading.entries` (`cover_color` dot, `book_title`, `+pages_read p`, `page_after`, and note). Includes quick link to `"Open Bookshelf"`.
       - **Mood & Energy Card**: If `data.checkin` exists, display Mood badge (`mood_score/5` + label `Low..Great`) and Energy badge (`energy_score/5` + label `Drained..Charged`) plus `reflection` block; if `null`, display a friendly empty state with `"Log Today's Check-In"` button (`onNavigateSection("today")`) when `isToday` is true.
       - **Completed Tasks Card**: Compact list of `tasks_completed_list` (`priority`, `pillar_name`/`pillar_color`, `beat_timebox` badge) so drilling down from the 365-day heatmap shows everything accomplished on that day!

    AVOID: Giving `<ResponsiveContainer>` a percentage height inside an unsized flex container (always pass numeric `height={210}` and put `min-w-0` on grid children); AVOID calling `new Date(...)` without explicit parts.
    USE: `getChartTheme(theme, accentColor)` and `formatDurationMinutes` from `./chartUtils`.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    DailyAnalyticsView.tsx renders the completion ring, focus blocks bar chart, Office 50-10 meter, sprint wins, habit breakdown, reading log, completed tasks, and mood/energy badge cleanly with zero TypeScript errors.
  </done>
</task>

<task type="auto">
  <name>Create frontend/src/components/progress/WeeklyAnalyticsView.tsx (REQ-11)</name>
  <files>
    frontend/src/components/progress/WeeklyAnalyticsView.tsx
  </files>
  <action>
    Create `frontend/src/components/progress/WeeklyAnalyticsView.tsx` displaying 7-day Mon–Sun grouped analytics, weekly consistency metrics, mood/energy overlay, and day drill-down.

    Steps:
    1. Define props:
       `data: WeeklyAnalyticsResponse`, `theme: ThemeMode`, `accentColor: string`, `onSelectDay: (date: string) => void`.
    2. **Top Weekly Consistency Summary Strip (4 KPI Cards)**:
       - **Habit Consistency**: `{summary.habit_consistency_pct}%` (`{summary.weekly_targets_met}/{summary.active_habits_total}` forgiving weekly targets met, delta badge `delta_vs_prev_week.habit_consistency_delta`%).
       - **Tasks Completed**: `{summary.total_tasks_completed}` (`{summary.total_sprints_beaten}` 50m sprints beaten, delta `delta_vs_prev_week.tasks_delta`).
       - **Focus & Office 50-10**: `{summary.total_focus_hours}h` (`{summary.total_focus_minutes}m` total · `{summary.total_office_cycles}` Office cycles · `{summary.office_days_target_met}/7` days met 5h goal, delta `delta_vs_prev_week.focus_minutes_delta`m).
       - **Reading & Active Days**: `{summary.active_days}/7` active days · `{summary.total_pages_read}` pages read · Avg score `{summary.avg_score_pct}%`.
    3. **7-Day Grouped Bar Chart (`Recharts` BarChart)**:
       - `<ResponsiveContainer width="100%" height={300}>` `<BarChart data={data.days}>`:
         - `<XAxis dataKey="day_label" />`
         - Left `<YAxis yAxisId="count" allowDecimals={false} />` for counts (`tasks_completed`, `habits_done`, `office_cycles`)
         - Right `<YAxis yAxisId="minutes" orientation="right" />` for `focus_minutes` (`m`)
         - `<CartesianGrid />`, themed `<Tooltip />` (showing date, tasks, habits, focus minutes, office cycles, pages read, and score %), `<Legend />`
         - 4 grouped `<Bar>` series:
           - `tasks_completed` (`yAxisId="count"`, emerald/accent)
           - `habits_done` (`yAxisId="count"`, sky)
           - `office_cycles` (`yAxisId="count"`, amber)
           - `focus_minutes` (`yAxisId="minutes"`, `accentColor`)
         - Clicking a bar or day row triggers `onSelectDay(day.date)` so the user can inspect that exact day in Daily view!
    4. **Mood, Energy & Score Trend Overlay (`Recharts` ComposedChart)**:
       - `<ResponsiveContainer width="100%" height={230}>` `<ComposedChart data={data.days}>`:
         - Left `<YAxis yAxisId="score" domain={[0, 100]} />` for `score_pct` (`Area` or `Bar`)
         - Right `<YAxis yAxisId="mood" orientation="right" domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} />`
         - `<Line yAxisId="mood" dataKey="mood_score" name="Mood (1-5)" connectNulls ... />`
         - `<Line yAxisId="mood" dataKey="energy_score" name="Energy (1-5)" connectNulls ... />`
         - Show weekly average badges (`Avg Mood: X/5`, `Avg Energy: Y/5`).
    5. **Interactive Mon–Sun Day Drill-Down Strip**:
       - 7 clickable day buttons (`Mon`..`Sun`) displaying date suffix, `score_pct%`, tasks/habits/focus summary, and hovering affordance `"Inspect Day →"` calling `onSelectDay(day.date)`.

    AVOID: Mixing minutes (0–350) and item counts (0–10) on a single Y-axis (which crushes task/habit bars down to 1–2px); AVOID `null` crash when `avg_mood` / `avg_energy` or `mood_score` is `null` (use `connectNulls` and `"—"` fallback).
    USE: Dual Y-axes on the 7-day grouped `BarChart` and shared theme helpers from `./chartUtils`.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    WeeklyAnalyticsView.tsx renders the weekly consistency summary, 7-day grouped BarChart, mood/energy overlay chart, and clickable day drill-down with zero TypeScript errors.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `DailyAnalyticsView.tsx` satisfies `REQ-10` (completion ring, focus blocks bar + Office 50-10 + 50m sprints, grooming/habit breakdown, reading pages, mood/energy badge + reflection).
- [ ] `WeeklyAnalyticsView.tsx` satisfies `REQ-11` (7-day grouped bar chart across tasks, habits, focus minutes, and Office 50-10 cycles, weekly consistency summary, mood/energy overlay, and day drill-down).

## Success Criteria
- [ ] All 2 tasks verified passing
- [ ] Must-haves confirmed
- [ ] `npm --prefix frontend run typecheck` exits 0
