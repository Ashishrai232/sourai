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
  MoodFocusCorrelation,
  PillarBalanceItem,
  ThemeMode,
  WeeklyAnalyticsDay,
  WeeklyAnalyticsResponse,
  YearlyAnalyticsResponse,
} from "../../types/sourai";
import { ActivityHeatmap365 } from "./ActivityHeatmap365";
import {
  formatDurationMinutes,
  formatShortDate,
  getChartTheme,
} from "./chartUtils";

export interface WeeklyAnalyticsViewProps {
  data: WeeklyAnalyticsResponse;
  theme: ThemeMode;
  accentColor: string;
  pillarBalance?: PillarBalanceItem[];
  moodCorrelation?: MoodFocusCorrelation | null;
  yearlyAnalytics?: YearlyAnalyticsResponse | null;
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
  pillarBalance = [],
  moodCorrelation = null,
  yearlyAnalytics = null,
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
        className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: Weekly Focus Time */}
        <article className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 flex flex-col justify-between gap-2 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Weekly Focus Time
            </span>
            <Briefcase className="h-4 w-4 text-amber-500 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {summary.focus_hours}h
            </span>
            <DeltaBadge delta={delta.focus_minutes} unit="m" />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.office_cycles} Office cycles ·{" "}
            {summary.office_days_target_met}/7 5h days
          </p>
        </article>

        {/* KPI 2: Avg Daily Score */}
        <article className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 flex flex-col justify-between gap-2 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Avg Daily Score
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {clampPct(summary.avg_score_pct)}{" "}
              <span className="text-sm font-normal text-slate-400">/ 100</span>
            </span>
            <DeltaBadge delta={delta.avg_score_pct} unit="% vs prev" />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.active_days}/7 active days this week
          </p>
        </article>

        {/* KPI 3: Habit Consistency */}
        <article className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 flex flex-col justify-between gap-2 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Habit Consistency
            </span>
            <Flame className="h-4 w-4 text-sky-500 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400 tabular-nums">
              {clampPct(summary.habit_consistency_pct)}%
            </span>
            <DeltaBadge delta={delta.habits_done} unit=" habits" />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.weekly_targets_met}/{summary.habits_total} weekly targets met
            · {summary.grooming_completed} grooming
          </p>
        </article>

        {/* KPI 4: Tasks & Pages */}
        <article className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 flex flex-col justify-between gap-2 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Tasks &amp; Pages
            </span>
            <BookOpen className="h-4 w-4 text-accent shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {summary.tasks_completed} · {summary.pages_read}p
            </span>
            <DeltaBadge delta={delta.tasks_completed} unit=" tasks" />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.sprints_beaten} beat-the-clock 50m sprints won
          </p>
        </article>
      </section>

      {/* Stitch 12-Col Middle Bento: Execution Chart (6) + Life Pillar Balance (3) + Mood vs Focus (3) */}
      <div className="grid gap-5 lg:grid-cols-12 items-stretch">
        <section
          aria-label="7-Day Output and Focus Grouped Bar Chart"
          className="lg:col-span-12 xl:col-span-6 min-w-0 rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-5 flex flex-col justify-between gap-4 sourai-card"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="h-4 w-4 text-accent" />
                Focus Cycles &amp; Task Completion
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Tasks, habits, Office cycles &amp; focus minutes. Click a day to drill in.
              </p>
            </div>
            {!hasAnyActivity && (
              <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                No activity this week
              </span>
            )}
          </div>

          <div className="w-full min-w-0" style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height={260}>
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
                  width={28}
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
                  width={40}
                  unit="m"
                />
                <Tooltip
                  cursor={{ fill: chartTheme.cursorFill }}
                  content={<WeeklyBarTooltip chartTheme={chartTheme} />}
                />
                <Legend wrapperStyle={{ fontSize: "11px", paddingTop: "8px" }} />
                <Bar
                  yAxisId="count"
                  dataKey="tasks_completed"
                  name="Tasks"
                  fill={chartTheme.emerald}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={16}
                />
                <Bar
                  yAxisId="count"
                  dataKey="habits_done"
                  name="Habits"
                  fill={chartTheme.sky}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={16}
                />
                <Bar
                  yAxisId="count"
                  dataKey="office_cycles"
                  name="Office 50-10"
                  fill={chartTheme.amber}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={16}
                />
                <Bar
                  yAxisId="minutes"
                  dataKey="focus_minutes"
                  name="Focus Min"
                  fill={chartTheme.accent}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={16}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Life Pillar Balance Breakdown */}
        <section
          aria-label="Life Pillar Balance"
          className="lg:col-span-6 xl:col-span-3 rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-5 flex flex-col justify-between gap-4 sourai-card"
        >
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Life Pillar Balance
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Weighted monthly effort distribution
            </p>
          </div>

          {pillarBalance.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Complete tasks, routines, or reading blocks to populate Life Pillar balance.
            </p>
          ) : (
            <div className="space-y-3">
              {pillarBalance.map((pillar) => (
                <div key={pillar.pillar_id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                      {pillar.pillar_name}
                    </span>
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                      {pillar.share_pct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-surface-850 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(pillar.share_pct, pillar.activity_points > 0 ? 6 : 0)}%`,
                        backgroundColor: pillar.color || "#6366f1",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Mood vs Focus Correlation Card */}
        <section
          aria-label="Mood vs Focus Correlation"
          className="lg:col-span-6 xl:col-span-3 rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-5 flex flex-col justify-between gap-4 sourai-card"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Mood vs. Focus
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {moodCorrelation?.logged_days ?? 0}d logged correlation
              </p>
            </div>
            {moodCorrelation?.pearson_mood_focus !== null &&
              moodCorrelation?.pearson_mood_focus !== undefined && (
                <span className="font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  r = {moodCorrelation.pearson_mood_focus > 0 ? "+" : ""}
                  {moodCorrelation.pearson_mood_focus}
                </span>
              )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl border border-slate-200/70 dark:border-white/[0.06] bg-slate-50/70 dark:bg-surface-850/70 p-2.5">
              <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                High Mood Focus
              </span>
              <span className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                {moodCorrelation?.avg_focus_high_mood !== null &&
                moodCorrelation?.avg_focus_high_mood !== undefined
                  ? `${Math.round(moodCorrelation.avg_focus_high_mood)}m`
                  : "—"}
              </span>
            </div>
            <div className="rounded-xl border border-slate-200/70 dark:border-white/[0.06] bg-slate-50/70 dark:bg-surface-850/70 p-2.5">
              <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                High Energy
              </span>
              <span className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                {moodCorrelation?.avg_focus_high_energy !== null &&
                moodCorrelation?.avg_focus_high_energy !== undefined
                  ? `${Math.round(moodCorrelation.avg_focus_high_energy)}m`
                  : "—"}
              </span>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {moodCorrelation?.insight ??
              "Log daily mood & energy check-ins to unlock focus correlations."}
          </p>
        </section>
      </div>

      {/* Full-Year Consistency Activity Heatmap directly inside Progress overview */}
      {yearlyAnalytics && (
        <section
          aria-label="Annual Activity Heatmap"
          className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-5 space-y-3 sourai-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {yearlyAnalytics.period.year} Activity Heatmap
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {yearlyAnalytics.summary.active_days} active days ·{" "}
                {yearlyAnalytics.summary.total_focus_hours}h focus ·{" "}
                {yearlyAnalytics.summary.longest_active_streak_days}d best streak
              </p>
            </div>
          </div>
          <ActivityHeatmap365
            year={yearlyAnalytics.period.year}
            days={yearlyAnalytics.heatmap}
            theme={theme}
            accentColor={accentColor}
            selectedDate={data.date}
            onSelectDay={onSelectDay}
          />
        </section>
      )}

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
