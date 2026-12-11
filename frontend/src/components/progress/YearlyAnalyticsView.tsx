import { useState } from "react";
import {
  BookOpen,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  Clock,
  Flame,
  Target,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  ThemeMode,
  YearlyAnalyticsResponse,
  YearlyMonthRollup,
} from "../../types/sourai";
import { ActivityHeatmap365 } from "./ActivityHeatmap365";
import { formatDurationMinutes, getChartTheme } from "./chartUtils";

export interface YearlyAnalyticsViewProps {
  data: YearlyAnalyticsResponse;
  theme: ThemeMode;
  accentColor: string;
  selectedDate: string;
  onSelectDay: (date: string) => void;
  onSelectMonth: (monthStartDate: string) => void;
}

type YearlyRollupMetric = "all" | "focus" | "execution" | "reading";

const METRIC_OPTIONS: Array<{ id: YearlyRollupMetric; label: string }> = [
  { id: "all", label: "All Activity" },
  { id: "focus", label: "Focus Hours" },
  { id: "execution", label: "Tasks & Habits" },
  { id: "reading", label: "Reading Pages" },
];

interface MonthTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: YearlyMonthRollup }>;
  year: number;
  chartTheme: ReturnType<typeof getChartTheme>;
}

function YearlyMonthTooltip({
  active,
  payload,
  year,
  chartTheme,
}: MonthTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  const month = payload[0]?.payload;
  if (!month) {
    return null;
  }

  return (
    <div style={chartTheme.tooltipContentStyle}>
      <div style={chartTheme.tooltipLabelStyle}>
        {month.month_label} {year} · {month.active_days} active days
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Focus logged:{" "}
        <strong style={{ color: chartTheme.emerald }}>
          {month.focus_hours}h ({formatDurationMinutes(month.focus_minutes)})
        </strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Office 50-10:{" "}
        <strong style={{ color: chartTheme.amber }}>
          {month.office_hours}h ({month.office_cycles} cycles)
        </strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Tasks:{" "}
        <strong style={{ color: chartTheme.accent }}>
          {month.tasks_completed}
        </strong>{" "}
        · Habits:{" "}
        <strong style={{ color: chartTheme.sky }}>{month.habits_done}</strong>{" "}
        · Sprints:{" "}
        <strong style={{ color: chartTheme.violet }}>
          {month.sprints_beaten}
        </strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Reading:{" "}
        <strong style={{ color: chartTheme.tooltipText }}>
          {month.pages_read}p
        </strong>{" "}
        · Books:{" "}
        <strong style={{ color: chartTheme.emerald }}>
          {month.books_finished}
        </strong>{" "}
        · Goals:{" "}
        <strong style={{ color: chartTheme.tooltipText }}>
          {month.goals_completed}
        </strong>
      </div>
      <div
        style={{
          ...chartTheme.tooltipItemStyle,
          marginTop: "4px",
          fontSize: "11px",
          opacity: 0.8,
        }}
      >
        Click to open Monthly view
      </div>
    </div>
  );
}

/**
 * Yearly Analytics View (REQ-13):
 * Displays yearly totals, the 365/366-day GitHub-style SVG activity heatmap,
 * and an interactive 12-month Recharts BarChart rollup with Monthly drill-down.
 */
export function YearlyAnalyticsView({
  data,
  theme,
  accentColor,
  selectedDate,
  onSelectDay,
  onSelectMonth,
}: YearlyAnalyticsViewProps) {
  const [metric, setMetric] = useState<YearlyRollupMetric>("all");
  const chartTheme = getChartTheme(theme, accentColor);
  const { summary, heatmap, months } = data;

  const handleMonthChartClick = (chartState: {
    activeTooltipIndex?: number;
    activePayload?: Array<{ payload?: YearlyMonthRollup }>;
  }) => {
    const payloadKey = chartState?.activePayload?.[0]?.payload?.month_key;
    if (payloadKey) {
      onSelectMonth(`${payloadKey}-01`);
      return;
    }
    const idx = chartState?.activeTooltipIndex;
    if (typeof idx === "number" && months[idx]?.month_key) {
      onSelectMonth(`${months[idx].month_key}-01`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Yearly Totals KPI Grid (6 balanced cards across 3x2 desktop) */}
      <section
        aria-label="Yearly Totals Summary"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        {/* KPI 1: Total Focus Hours */}
        <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Focus Hours
            </span>
            <Clock className="h-4 w-4 text-emerald-500 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {summary.total_focus_hours}h
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {summary.total_focus_minutes}m total
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {formatDurationMinutes(summary.total_focus_minutes)} logged across{" "}
            {summary.year}
          </p>
        </article>

        {/* KPI 2: Office 50-10 Hours */}
        <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Office 50-10 Hours
            </span>
            <Briefcase className="h-4 w-4 text-amber-500 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {summary.office_hours}h
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {summary.office_cycles} cycles
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {summary.office_cycles}
            </span>{" "}
            50-10 cycles completed ({summary.office_work_minutes}m)
          </p>
        </article>

        {/* KPI 3: Tasks Completed & Sprints */}
        <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Tasks & 50m Sprints
            </span>
            <CheckCircle2 className="h-4 w-4 text-accent shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {summary.tasks_completed}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              tasks done
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {summary.sprints_beaten}
            </span>{" "}
            50m sprints beaten under timebox
          </p>
        </article>

        {/* KPI 4: Books & Pages */}
        <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Books & Pages
            </span>
            <BookOpen className="h-4 w-4 text-sky-500 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {summary.books_finished}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              books finished
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {summary.pages_read}
            </span>{" "}
            pages read across library
          </p>
        </article>

        {/* KPI 5: Goals & Habits */}
        <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Goals & Habits
            </span>
            <Target className="h-4 w-4 text-violet-500 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {summary.goals_completed}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              goals completed
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {summary.habits_done}
            </span>{" "}
            routine checkoffs logged
          </p>
        </article>

        {/* KPI 6: Active Days & Streak */}
        <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Active Days & Streak
            </span>
            <Flame className="h-4 w-4 text-rose-500 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {summary.active_days}/{summary.total_days}
            </span>
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {summary.longest_active_streak_days}d streak
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Longest streak{" "}
            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {summary.longest_active_streak_days}d
            </span>{" "}
            · Avg Mood{" "}
            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {summary.avg_mood !== null ? `${summary.avg_mood.toFixed(1)}/5` : "—"}
            </span>
          </p>
        </article>
      </section>

      {/* 365/366-Day Activity Heatmap Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-accent" />
              {summary.year} Activity Heatmap
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {summary.active_days} active days · longest streak{" "}
              {summary.longest_active_streak_days}d
            </p>
          </div>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.total_days} calendar days
          </span>
        </div>

        <ActivityHeatmap365
          year={summary.year}
          days={heatmap}
          theme={theme}
          accentColor={accentColor}
          selectedDate={selectedDate}
          onSelectDay={onSelectDay}
        />
      </section>

      {/* 12-Month Rollup Bar Chart */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              12-Month Rollup
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click any month bar or pill below to drill down into Monthly view
            </p>
          </div>

          <div
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-surface-950 p-1"
            role="group"
            aria-label="Yearly rollup metric filter"
          >
            {METRIC_OPTIONS.map((option) => {
              const isActive = metric === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setMetric(option.id)}
                  aria-pressed={isActive}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    isActive
                      ? "bg-white dark:bg-surface-850 text-slate-900 dark:text-slate-100 shadow-sm"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart
              key={metric}
              data={months}
              margin={{ top: 10, right: 8, left: -12, bottom: 0 }}
              onClick={handleMonthChartClick}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={chartTheme.gridColor}
                vertical={false}
              />
              <XAxis
                dataKey="month_label"
                tick={chartTheme.axisTickStyle}
                stroke={chartTheme.axisStroke}
                tickLine={false}
              />

              {metric === "all" && (
                <>
                  <YAxis
                    yAxisId="count"
                    allowDecimals={false}
                    tick={chartTheme.axisTickStyle}
                    stroke={chartTheme.axisStroke}
                    tickLine={false}
                    width={40}
                  />
                  <YAxis
                    yAxisId="hours"
                    orientation="right"
                    unit="h"
                    tick={chartTheme.axisTickStyle}
                    stroke={chartTheme.axisStroke}
                    tickLine={false}
                    width={44}
                  />
                  <Bar
                    yAxisId="count"
                    dataKey="tasks_completed"
                    name="Tasks Completed"
                    fill={accentColor}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={16}
                    className="cursor-pointer"
                  />
                  <Bar
                    yAxisId="count"
                    dataKey="habits_done"
                    name="Routine Checkoffs"
                    fill={chartTheme.sky}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={16}
                    className="cursor-pointer"
                  />
                  <Bar
                    yAxisId="hours"
                    dataKey="focus_hours"
                    name="Focus Hours"
                    fill={chartTheme.emerald}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={16}
                    className="cursor-pointer"
                  />
                </>
              )}

              {metric === "focus" && (
                <>
                  <YAxis
                    unit="h"
                    tick={chartTheme.axisTickStyle}
                    stroke={chartTheme.axisStroke}
                    tickLine={false}
                    width={44}
                  />
                  <Bar
                    dataKey="focus_hours"
                    name="Focus Hours"
                    fill={chartTheme.emerald}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={20}
                    className="cursor-pointer"
                  />
                  <Bar
                    dataKey="office_hours"
                    name="Office 50-10 Hours"
                    fill={chartTheme.amber}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={20}
                    className="cursor-pointer"
                  />
                </>
              )}

              {metric === "execution" && (
                <>
                  <YAxis
                    allowDecimals={false}
                    tick={chartTheme.axisTickStyle}
                    stroke={chartTheme.axisStroke}
                    tickLine={false}
                    width={40}
                  />
                  <Bar
                    dataKey="tasks_completed"
                    name="Tasks Completed"
                    fill={accentColor}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={18}
                    className="cursor-pointer"
                  />
                  <Bar
                    dataKey="habits_done"
                    name="Routine Checkoffs"
                    fill={chartTheme.sky}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={18}
                    className="cursor-pointer"
                  />
                  <Bar
                    dataKey="sprints_beaten"
                    name="50m Sprints Beaten"
                    fill={chartTheme.violet}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={18}
                    className="cursor-pointer"
                  />
                </>
              )}

              {metric === "reading" && (
                <>
                  <YAxis
                    yAxisId="pages"
                    allowDecimals={false}
                    unit="p"
                    tick={chartTheme.axisTickStyle}
                    stroke={chartTheme.axisStroke}
                    tickLine={false}
                    width={46}
                  />
                  <YAxis
                    yAxisId="books"
                    orientation="right"
                    allowDecimals={false}
                    tick={chartTheme.axisTickStyle}
                    stroke={chartTheme.axisStroke}
                    tickLine={false}
                    width={36}
                  />
                  <Bar
                    yAxisId="pages"
                    dataKey="pages_read"
                    name="Pages Read"
                    fill={chartTheme.amber}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={22}
                    className="cursor-pointer"
                  />
                  <Bar
                    yAxisId="books"
                    dataKey="books_finished"
                    name="Books Finished"
                    fill={chartTheme.emerald}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={18}
                    className="cursor-pointer"
                  />
                </>
              )}

              <Tooltip
                content={
                  <YearlyMonthTooltip
                    year={summary.year}
                    chartTheme={chartTheme}
                  />
                }
                cursor={{ fill: chartTheme.cursorFill }}
              />
              <Legend
                wrapperStyle={{
                  fontSize: "12px",
                  paddingTop: "8px",
                  color: chartTheme.tickColor,
                }}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* 12-Month Quick-Jump Chip Strip */}
        <div
          className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-12"
          aria-label="Jump to month"
        >
          {months.map((m) => {
            const hasActivity =
              m.active_days > 0 ||
              m.focus_minutes > 0 ||
              m.tasks_completed > 0 ||
              m.habits_done > 0 ||
              m.pages_read > 0;
            return (
              <button
                key={m.month_key}
                type="button"
                onClick={() => onSelectMonth(`${m.month_key}-01`)}
                className={`rounded-xl border px-2 py-1.5 text-left transition-colors ${
                  hasActivity
                    ? "border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-surface-950/70 hover:border-accent/60 hover:bg-accent/5"
                    : "border-slate-100 dark:border-slate-800/70 bg-transparent opacity-70 hover:opacity-100 hover:border-slate-300 dark:hover:border-slate-700"
                }`}
                title={`Open ${m.month_label} ${summary.year} in Monthly view`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                    {m.month_label}
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {m.active_days}d
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-accent tabular-nums">
                  {m.focus_hours}h
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
