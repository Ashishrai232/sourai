---
phase: 4
plan: 5
wave: 2
depends_on:
  - "2"
files_modified:
  - frontend/src/components/progress/ActivityHeatmap365.tsx
  - frontend/src/components/progress/MonthlyAnalyticsView.tsx
  - frontend/src/components/progress/YearlyAnalyticsView.tsx
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "ActivityHeatmap365 renders a custom responsive SVG GitHub-style 365/366-day calendar matrix with Mon-Sun weekday rows, Jan-Dec month headers, 5 intensity levels (0..4), interactive hover/focus tooltips, intensity legend, and click-to-drill-down into Daily view."
    - "MonthlyAnalyticsView renders REQ-12 cleanly: Monthly summary KPIs, Recharts ComposedChart/AreaChart of daily score % & focus minutes across the month, Life Pillar balance chart (with RadarChart + horizontal BarChart toggle), and Mood vs Focus correlation summary."
    - "YearlyAnalyticsView renders REQ-13 cleanly: Yearly totals (focus hours, Office 50-10 hours & cycles, tasks completed, 50m sprints beaten, books finished, pages read, goals completed, longest active streak), ActivityHeatmap365, and 12-month Recharts BarChart rollup with click-to-Monthly drill-down."
  artifacts:
    - "frontend/src/components/progress/ActivityHeatmap365.tsx exports ActivityHeatmap365."
    - "frontend/src/components/progress/MonthlyAnalyticsView.tsx exports MonthlyAnalyticsView."
    - "frontend/src/components/progress/YearlyAnalyticsView.tsx exports YearlyAnalyticsView."
  key_links:
    - "YearlyAnalyticsView embeds ActivityHeatmap365 and forwards day clicks to onSelectDay(date)."
    - "MonthlyAnalyticsView and YearlyAnalyticsView share theme helpers from ./chartUtils and types from ../../types/sourai."
---

# Plan 4.5: Monthly & Yearly Analytics Views + Custom 365-Day SVG Heatmap (`REQ-12`, `REQ-13`)

## Objective
Build the custom SVG 365-day GitHub-style activity heatmap (`ActivityHeatmap365.tsx`), the Monthly analytics view (`MonthlyAnalyticsView.tsx` with daily score & focus-minutes trend, Life Pillar balance Radar/Bar chart, and Mood-vs-Focus correlation), and the Yearly analytics view (`YearlyAnalyticsView.tsx` combining the 365-day heatmap, 12-month rollup bar chart, and yearly totals).

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- frontend/src/types/sourai.ts
- frontend/src/components/progress/chartUtils.ts

## Tasks

<task type="auto">
  <name>Create custom SVG GitHub-style 365-day heatmap in frontend/src/components/progress/ActivityHeatmap365.tsx</name>
  <files>
    frontend/src/components/progress/ActivityHeatmap365.tsx
  </files>
  <action>
    Create `frontend/src/components/progress/ActivityHeatmap365.tsx` as a crisp, accessible, custom SVG calendar matrix for `REQ-13`.

    Steps:
    1. Define props:
       `year: number`, `days: HeatmapDay[]`, `theme: ThemeMode`, `accentColor: string`, `selectedDate?: string`, `onSelectDay: (date: string) => void`.
    2. Compute the Mon–Sun calendar grid from `days`:
       - Determine `jan1 = new Date(year, 0, 1)`, compute `startOffset = (jan1.getDay() + 6) % 7` (where Monday = 0 .. Sunday = 6, aligning with ISO week rows!).
       - Place each `HeatmapDay` at `(col = Math.floor((dayIndex + startOffset) / 7), row = (dayIndex + startOffset) % 7)` so `totalCols` is `52` or `53`.
       - Compute month header label positions (`Jan`..`Dec`) at the first `col` where the 1st of each month lands (with clean spacing so `Jan` doesn't collide with `Feb` if Jan 1 is late in week 0).
    3. Render responsive SVG matrix (`overflow-x-auto` wrapper with crisp SVG sizing e.g. `cellSize = 13`, `gap = 3`, `leftMargin = 32`, `topMargin = 20`):
       - Weekday labels (`Mon`, `Wed`, `Fri`) at rows `0, 2, 4`.
       - Month labels (`Jan`..`Dec`) along the top row.
       - For every day cell: render an accessible `<g>`/`<rect>` (or `<rect>` inside interactive button/SVG role="button" with `tabIndex={0}`, `aria-label`, `onClick={() => onSelectDay(day.date)}`, `onKeyDown` handling Enter/Space, `onMouseEnter`/`onFocus` setting hovered day state, `onMouseLeave`/`onBlur` clearing it).
       - Highlight `selectedDate === day.date` with a subtle contrasting stroke ring.
       - Color cells via `getHeatmapCellFill(day.level, theme, accentColor)` from `./chartUtils`.
    4. Render Interactive Tooltip Summary Strip / Floating Info Bar & Intensity Legend:
       - Show either the currently hovered/focused day's full summary (`"{formattedDate} · {tasks_completed} tasks · {habits_done} habits · {focus_minutes}m focus · {pages_read} pages · Click to open Daily view"`) or a helpful default hint (`"Hover any day for details · Click a square to drill down into Daily view"`).
       - Render `Less` [level 0..4 squares] `More` legend cleanly below/right of the grid.

    AVOID: Using UTC `new Date("YYYY-MM-DD")` parsing that shifts weekdays; AVOID tiny untappable SVG cells without hover/keyboard labels or horizontal scroll safety on mobile viewports (`overflow-x-auto`).
    USE: Local `Date(year, month - 1, day)` alignment and `getHeatmapCellFill` from `./chartUtils`.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    ActivityHeatmap365.tsx renders a full 365/366-day interactive SVG matrix with month/weekday labels, 5 intensity levels, rich tooltip summary, and click/keyboard drill-down to Daily view.
  </done>
</task>

<task type="auto">
  <name>Create frontend/src/components/progress/MonthlyAnalyticsView.tsx (REQ-12)</name>
  <files>
    frontend/src/components/progress/MonthlyAnalyticsView.tsx
  </files>
  <action>
    Create `frontend/src/components/progress/MonthlyAnalyticsView.tsx` covering daily score & focus trend, Life Pillar balance, and Mood vs Focus correlation (`REQ-12`).

    Steps:
    1. Define props:
       `data: MonthlyAnalyticsResponse`, `theme: ThemeMode`, `accentColor: string`, `onSelectDay: (date: string) => void`.
    2. **Top Monthly Summary KPI Strip (4 Cards)**:
       - Avg Daily Score (`summary.avg_score_pct%`, `{summary.active_days}/{summary.days_in_month}` active days, `best_day` badge if present)
       - Focus & Office 50-10 (`summary.total_focus_hours}h` · `{summary.total_office_cycles}` Office cycles · `{summary.total_sprints_beaten}` 50m sprints beaten)
       - Execution & Habits (`summary.total_tasks_completed}` tasks · `{summary.total_habits_done}` routine checkoffs)
       - Reading & Goals (`summary.total_pages_read}` pages · `{summary.books_completed}` books · `{summary.goals_completed}` goals finished)
    3. **Daily Score & Focus-Minutes Trend (`Recharts` ComposedChart)**:
       - `<ResponsiveContainer width="100%" height={280}>` `<ComposedChart data={data.daily_trend}>`:
         - `<defs>` linearGradient using `accentColor` for the score `<Area>`
         - `<XAxis dataKey="day" />`
         - Left `<YAxis yAxisId="score" domain={[0, 100]} unit="%" />`
         - Right `<YAxis yAxisId="focus" orientation="right" unit="m" />`
         - `<Area yAxisId="score" type="monotone" dataKey="score_pct" name="Daily Score %" stroke={accentColor} fill="url(#souraiScoreGrad)" />`
         - `<Bar yAxisId="focus" dataKey="focus_minutes" name="Focus Minutes" fill={chartTheme.emerald} opacity={0.7} radius={[3, 3, 0, 0]} onClick={...} />` (or `<Line>`/`<Bar>` clickable to drill down via `onSelectDay(entry.date)`!)
         - Custom dark/light `<Tooltip />` displaying formatted date, score %, focus minutes, tasks, habits, and mood/energy.
    4. **Life Pillar Balance (`Recharts` RadarChart + Horizontal BarChart toggle)**:
       - Provide a clean `[Bars | Radar]` view toggle (default `"bars"` if `pillar_balance.length < 3`, `"radar"` or `"bars"` cleanly toggleable when `>= 3` pillars exist).
       - In `"radar"`: `<ResponsiveContainer width="100%" height={270}>` `<RadarChart data={data.pillar_balance}>` with `<PolarGrid />`, `<PolarAngleAxis dataKey="pillar_name" />`, `<Radar dataKey="activity_points" stroke={accentColor} fill={accentColor} fillOpacity={0.35} />`, `<Tooltip />`.
       - In `"bars"`: `<ResponsiveContainer width="100%" height={270}>` `<BarChart layout="vertical" data={data.pillar_balance}>` with pillar color `<Cell key={p.pillar_id} fill={p.pillar_color} />`!
       - Also render compact pillar chips below showing each pillar's `share_pct%`, tasks, habits, focus minutes, and pages read.
    5. **Mood vs Focus Correlation Card**:
       - Render `mood_focus_correlation` metrics:
         - Logged Check-In Days (`logged_days`), Avg Mood (`avg_mood/5`), Avg Energy (`avg_energy/5`).
         - Side-by-side comparison bars: High Mood (4–5) vs Lower Mood (1–3) avg focus minutes, AND High Energy (4–5) vs Lower Energy (1–3) avg focus minutes.
         - Pearson correlation badges (`Mood r` and `Energy r`) when available, plus the deterministic `insight` summary banner.

    AVOID: Rendering `<RadarChart>` with fewer than 3 pillars (collapses visually into a single line — auto-fallback to horizontal `BarChart` when `< 3` pillars); AVOID NaN/null display glitches when correlation values are `null`.
    USE: `getChartTheme(theme, accentColor)` and `formatDurationMinutes` from `./chartUtils`.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    MonthlyAnalyticsView.tsx renders the daily score & focus trend ComposedChart, Life Pillar balance Radar/Bar chart with per-pillar stats, and Mood vs Focus correlation summary cleanly with zero TypeScript errors.
  </done>
</task>

<task type="auto">
  <name>Create frontend/src/components/progress/YearlyAnalyticsView.tsx (REQ-13)</name>
  <files>
    frontend/src/components/progress/YearlyAnalyticsView.tsx
  </files>
  <action>
    Create `frontend/src/components/progress/YearlyAnalyticsView.tsx` bringing together yearly totals, the 365-day `ActivityHeatmap365`, and the 12-month Recharts BarChart rollup (`REQ-13`).

    Steps:
    1. Define props:
       `data: YearlyAnalyticsResponse`, `theme: ThemeMode`, `accentColor: string`, `selectedDate: string`, `onSelectDay: (date: string) => void`, `onSelectMonth: (monthStartDate: string) => void`.
    2. **Yearly Totals KPI Grid (4 primary + 4 secondary cards or clean 4x2 responsive grid)**:
       - Total Focus Hours (`{summary.total_focus_hours}h`, `{summary.total_focus_minutes}m` total)
       - Office 50-10 Hours (`{summary.office_hours}h`, `{summary.office_cycles}` cycles completed)
       - Tasks Completed (`{summary.tasks_completed}`, `{summary.sprints_beaten}` 50m sprints beaten)
       - Books & Pages (`{summary.books_finished}` books finished, `{summary.pages_read}` pages read)
       - Goals & Habits (`{summary.goals_completed}` goals completed, `{summary.habits_done}` routine checkoffs)
       - Active Days & Streak (`{summary.active_days}/{summary.total_days}` active days, longest streak `{summary.longest_active_streak_days}d`, Avg Mood `{summary.avg_mood ?? "—"}`)
    3. **365-Day Activity Heatmap Card**:
       - Header showing `{summary.year} Activity Heatmap` + `{summary.active_days} active days · longest streak {summary.longest_active_streak_days}d`.
       - Embed `<ActivityHeatmap365 year={summary.year} days={data.heatmap} theme={theme} accentColor={accentColor} selectedDate={selectedDate} onSelectDay={onSelectDay} />`.
    4. **12-Month Rollup Bar Chart (`Recharts` BarChart)**:
       - Metric selector pill bar (`[All Activity | Focus Hours | Tasks & Habits | Reading Pages]` or grouped bars + toggleable focus/pages view so every metric is legible!).
       - `<ResponsiveContainer width="100%" height={280}>` `<BarChart data={data.months}>`:
         - `<XAxis dataKey="month_label" />`
         - `<YAxis allowDecimals={false} />` (and secondary YAxis for `focus_hours` when showing combined view)
         - Clicking a month bar invokes `onSelectMonth(`${m.month_key}-01`)` to inspect that month in Monthly view!
         - Also render a compact 12-month quick-jump chip strip below (`Jan`..`Dec`) showing active days or focus hours and opening Monthly view on click.

    AVOID: Duplicating heatmap rendering logic inside `YearlyAnalyticsView.tsx` (always delegate to `<ActivityHeatmap365 />`); AVOID hardcoding `365` instead of `summary.total_days` (handles leap years cleanly!).
    USE: `<ActivityHeatmap365 />`, `Recharts` `<BarChart>`, and `./chartUtils`.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    YearlyAnalyticsView.tsx renders yearly totals, the 365-day SVG heatmap with Daily drill-down, and the 12-month Recharts BarChart with Monthly drill-down, passing tsc --noEmit.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `ActivityHeatmap365.tsx` implements a custom SVG 365/366-day GitHub-style heatmap with intensity levels, tooltips, month/weekday labels, and clickable Daily drill-down.
- [ ] `MonthlyAnalyticsView.tsx` implements `REQ-12` (daily score & focus trend, Life Pillar balance chart, Mood vs Focus correlation).
- [ ] `YearlyAnalyticsView.tsx` implements `REQ-13` (yearly totals, 365-day heatmap, 12-month Recharts rollup).

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] `npm --prefix frontend run typecheck` exits 0
