import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BatteryCharging,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ChevronRight,
  Flame,
  HeartHandshake,
  Minus,
} from "lucide-react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  ThemeMode,
  WeeklyAnalyticsDay,
  WeeklyAnalyticsResponse,
} from "../../types/sourai";
import {
  formatDurationMinutes,
  formatShortDate,
  getChartTheme,
} from "./chartUtils";

export interface WeeklyAnalyticsViewProps {
  data: WeeklyAnalyticsResponse;
  theme: ThemeMode;
  accentColor: string;
  onSelectDay: (date: string) => void;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(value)));
}

function DeltaBadge({
  delta,
  unit = "",
}: {
  delta: number;
  unit?: string;
}) {
  const safe = Number.isFinite(delta) ? Math.round(delta) : 0;
  if (safe > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
        <ArrowUpRight className="h-3 w-3" />+{safe}
        {unit}
      </span>
    );
  }
  if (safe < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
        <ArrowDownRight className="h-3 w-3" />
        {safe}
        {unit}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400 tabular-nums">
      <Minus className="h-3 w-3" />0{unit}
    </span>
  );
}

interface DayTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: WeeklyAnalyticsDay }>;
  chartTheme: ReturnType<typeof getChartTheme>;
}

function WeeklyBarTooltip({
  active,
  payload,
  chartTheme,
}: DayTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  const day = payload[0]?.payload;
  if (!day) {
    return null;
  }

  return (
    <div style={chartTheme.tooltipContentStyle}>
      <div style={chartTheme.tooltipLabelStyle}>
        {day.day_label} · {formatShortDate(day.date)} ({clampPct(day.score_pct)}
        %)
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Tasks completed:{" "}
        <strong style={{ color: chartTheme.emerald }}>
          {day.tasks_completed}
        </strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Habits hit:{" "}
        <strong style={{ color: chartTheme.sky }}>{day.habits_done}</strong>
        {day.habits_frozen > 0 ? ` (${day.habits_frozen} frozen)` : ""}
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Office 50-10 cycles:{" "}
        <strong style={{ color: chartTheme.amber }}>{day.office_cycles}</strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Focus logged:{" "}
        <strong style={{ color: chartTheme.accent }}>
          {formatDurationMinutes(day.focus_minutes)}
        </strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Pages read:{" "}
        <strong style={{ color: chartTheme.tooltipText }}>
          {day.pages_read}p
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
        Click to inspect day
      </div>
    </div>
  );
}

function WeeklyTrendTooltip({
  active,
  payload,
  chartTheme,
}: DayTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  const day = payload[0]?.payload;
  if (!day) {
    return null;
  }

  return (
    <div style={chartTheme.tooltipContentStyle}>
      <div style={chartTheme.tooltipLabelStyle}>
        {day.day_label} · {formatShortDate(day.date)}
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Daily Score:{" "}
        <strong style={{ color: chartTheme.accent }}>
          {clampPct(day.score_pct)}%
        </strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Mood:{" "}
        <strong style={{ color: chartTheme.emerald }}>
          {day.mood_score !== null ? `${day.mood_score}/5` : "—"}
        </strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Energy:{" "}
        <strong style={{ color: chartTheme.amber }}>
          {day.energy_score !== null ? `${day.energy_score}/5` : "—"}
        </strong>
      </div>
    </div>
  );
}

export function WeeklyAnalyticsView({
  data,
  theme,
  accentColor,
  onSelectDay,
}: WeeklyAnalyticsViewProps) {
  const chartTheme = getChartTheme(theme, accentColor);
  const { summary, delta_vs_prev_week: delta, days } = data;

  const hasMoodCheckins = days.some(
    (day) => day.mood_score !== null || day.energy_score !== null
  );
  const hasAnyActivity = days.some(
    (day) =>
      day.tasks_completed > 0 ||
      day.habits_done > 0 ||
      day.focus_minutes > 0 ||
      day.office_cycles > 0 ||
      day.pages_read > 0
  );

  const handleChartClick = (chartState: {
    activeTooltipIndex?: number;
    activePayload?: Array<{ payload?: WeeklyAnalyticsDay }>;
  }) => {
    const payloadDate = chartState?.activePayload?.[0]?.payload?.date;
    if (payloadDate) {
      onSelectDay(payloadDate);
      return;
    }
    const idx = chartState?.activeTooltipIndex;
    if (typeof idx === "number" && days[idx]?.date) {
      onSelectDay(days[idx].date);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Weekly Consistency Summary Strip */}
      <section
        aria-label="Weekly Consistency Summary"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: Habit Consistency */}
        <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Habit Consistency
            </span>
            <Flame className="h-4 w-4 text-sky-500 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {clampPct(summary.habit_consistency_pct)}%
            </span>
            <DeltaBadge delta={delta.habits_done} unit=" habits" />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.weekly_targets_met}/{summary.habits_total} weekly targets met
            · {summary.grooming_completed} grooming
          </p>
        </article>

        {/* KPI 2: Tasks Completed */}
        <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Tasks Completed
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {summary.tasks_completed}
            </span>
            <DeltaBadge delta={delta.tasks_completed} unit=" vs prev" />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.sprints_beaten} beat-the-clock 50m{" "}
            {summary.sprints_beaten === 1 ? "sprint" : "sprints"} won
          </p>
        </article>

        {/* KPI 3: Focus & Office 50-10 */}
        <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Focus &amp; Office 50-10
            </span>
            <Briefcase className="h-4 w-4 text-amber-500 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {summary.focus_hours}h
            </span>
            <DeltaBadge delta={delta.focus_minutes} unit="m" />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {formatDurationMinutes(summary.focus_minutes)} ·{" "}
            {summary.office_cycles} Office cycles ·{" "}
            {summary.office_days_target_met}/7 5h days
          </p>
        </article>

        {/* KPI 4: Reading & Active Days */}
        <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Reading &amp; Active Days
            </span>
            <BookOpen className="h-4 w-4 text-accent shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {summary.active_days}/7 days
            </span>
            <DeltaBadge delta={delta.avg_score_pct} unit="% avg" />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.pages_read} pages read · Avg score{" "}
            {clampPct(summary.avg_score_pct)}%
          </p>
        </article>
      </section>

      {/* 7-Day Grouped Bar Chart */}
      <section
        aria-label="7-Day Output and Focus Grouped Bar Chart"
        className="min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="h-4 w-4 text-accent" />
              Mon–Sun Execution Breakdown
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Grouped comparison of tasks, habits, Office 50-10 cycles (left
              axis) and focus minutes (right axis). Click any day to drill in.
            </p>
          </div>
          {!hasAnyActivity && (
            <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              No activity recorded this week
            </span>
          )}
        </div>

        <div className="w-full min-w-0" style={{ height: 300 }}>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart
              data={days}
              margin={{ top: 10, right: 6, left: -12, bottom: 0 }}
              onClick={handleChartClick}
              style={{ cursor: "pointer" }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={chartTheme.gridColor}
                vertical={false}
              />
              <XAxis
                dataKey="day_label"
                tick={chartTheme.axisTickStyle}
                stroke={chartTheme.axisStroke}
                tickLine={false}
              />
              <YAxis
                yAxisId="count"
                allowDecimals={false}
                domain={[0, (max: number) => Math.max(4, max)]}
                tick={chartTheme.axisTickStyle}
                stroke={chartTheme.axisStroke}
                tickLine={false}
                width={32}
              />
              <YAxis
                yAxisId="minutes"
                orientation="right"
                allowDecimals={false}
                domain={[
                  0,
                  (max: number) => Math.max(60, Math.ceil(max / 30) * 30),
                ]}
                tick={chartTheme.axisTickStyle}
                stroke={chartTheme.axisStroke}
                tickLine={false}
                width={44}
                unit="m"
              />
              <Tooltip
                cursor={{ fill: chartTheme.cursorFill }}
                content={<WeeklyBarTooltip chartTheme={chartTheme} />}
              />
              <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
              <Bar
                yAxisId="count"
                dataKey="tasks_completed"
                name="Tasks Completed"
                fill={chartTheme.emerald}
                radius={[4, 4, 0, 0]}
                maxBarSize={20}
              />
              <Bar
                yAxisId="count"
                dataKey="habits_done"
                name="Habits Hit"
                fill={chartTheme.sky}
                radius={[4, 4, 0, 0]}
                maxBarSize={20}
              />
              <Bar
                yAxisId="count"
                dataKey="office_cycles"
                name="Office 50-10 Cycles"
                fill={chartTheme.amber}
                radius={[4, 4, 0, 0]}
                maxBarSize={20}
              />
              <Bar
                yAxisId="minutes"
                dataKey="focus_minutes"
                name="Focus Minutes"
                fill={chartTheme.accent}
                radius={[4, 4, 0, 0]}
                maxBarSize={20}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Mood, Energy & Score Trend Overlay */}
      <section
        aria-label="Weekly Mood, Energy and Daily Score Trend"
        className="min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <HeartHandshake className="h-4 w-4 text-accent" />
              Mood, Energy &amp; Daily Score Overlay
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {hasMoodCheckins
                ? "Compare your daily completion score (%) against mood & energy check-ins (1–5)."
                : "No mood or energy check-ins logged this week yet — completion score trend shown below."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
              <HeartHandshake className="h-3.5 w-3.5" />
              Avg Mood:{" "}
              {summary.avg_mood !== null
                ? `${summary.avg_mood.toFixed(1)}/5`
                : "—"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
              <BatteryCharging className="h-3.5 w-3.5" />
              Avg Energy:{" "}
              {summary.avg_energy !== null
                ? `${summary.avg_energy.toFixed(1)}/5`
                : "—"}
            </span>
          </div>
        </div>

        <div className="w-full min-w-0" style={{ height: 230 }}>
          <ResponsiveContainer width="100%" height={230}>
            <ComposedChart
              data={days}
              margin={{ top: 10, right: 6, left: -10, bottom: 0 }}
              onClick={handleChartClick}
              style={{ cursor: "pointer" }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={chartTheme.gridColor}
                vertical={false}
              />
              <XAxis
                dataKey="day_label"
                tick={chartTheme.axisTickStyle}
                stroke={chartTheme.axisStroke}
                tickLine={false}
              />
              <YAxis
                yAxisId="score"
                domain={[0, 100]}
                tick={chartTheme.axisTickStyle}
                stroke={chartTheme.axisStroke}
                tickLine={false}
                width={38}
                unit="%"
              />
              <YAxis
                yAxisId="mood"
                orientation="right"
                domain={[1, 5]}
                ticks={[1, 2, 3, 4, 5]}
                tick={chartTheme.axisTickStyle}
                stroke={chartTheme.axisStroke}
                tickLine={false}
                width={28}
              />
              <Tooltip
                content={<WeeklyTrendTooltip chartTheme={chartTheme} />}
              />
              <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
              <Area
                yAxisId="score"
                type="monotone"
                dataKey="score_pct"
                name="Daily Score (%)"
                stroke={chartTheme.accent}
                fill={chartTheme.accentSoft}
                strokeWidth={2}
              />
              <Line
                yAxisId="mood"
                type="monotone"
                dataKey="mood_score"
                name="Mood (1-5)"
                stroke={chartTheme.emerald}
                strokeWidth={2.5}
                dot={{ r: 4, fill: chartTheme.emerald }}
                activeDot={{ r: 5 }}
                connectNulls
              />
              <Line
                yAxisId="mood"
                type="monotone"
                dataKey="energy_score"
                name="Energy (1-5)"
                stroke={chartTheme.amber}
                strokeWidth={2.5}
                strokeDasharray="5 3"
                dot={{ r: 4, fill: chartTheme.amber }}
                activeDot={{ r: 5 }}
                connectNulls
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Interactive Mon-Sun Day Drill-Down Strip */}
      <section
        aria-label="Weekly Day-by-Day Drill Down"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Inspect Individual Day
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Select any day to open its full Daily breakdown
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {days.map((day) => {
            const pct = clampPct(day.score_pct);
            const isAnchor = day.date === data.date;
            return (
              <button
                key={day.date}
                type="button"
                onClick={() => onSelectDay(day.date)}
                className={`group rounded-xl border p-3 text-left transition-all flex flex-col justify-between gap-2 ${
                  isAnchor
                    ? "border-accent bg-accent/5 dark:bg-accent/10"
                    : "border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-950/60 hover:border-accent/60 hover:bg-white dark:hover:bg-surface-900"
                }`}
              >
                <div className="flex items-center justify-between gap-1 w-full">
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {day.day_label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatShortDate(day.date)}
                    </div>
                  </div>
                  <span
                    className={`rounded-full border px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      pct >= 80
                        ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : pct > 0
                          ? "border-accent/30 bg-accent/10 text-accent"
                          : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {pct}%
                  </span>
                </div>

                <div className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                  <div>
                    {day.tasks_completed} tasks · {day.habits_done} habits
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {formatDurationMinutes(day.focus_minutes)} focus
                    {day.office_cycles > 0 ? ` · ${day.office_cycles}c` : ""}
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] font-semibold text-accent opacity-80 group-hover:opacity-100">
                  <span>Inspect Day</span>
                  <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
