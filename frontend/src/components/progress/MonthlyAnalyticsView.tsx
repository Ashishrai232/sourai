import { useState } from "react";
import {
  Activity,
  BarChart3,
  BatteryCharging,
  BookOpen,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Compass,
  HeartHandshake,
  Radar as RadarIcon,
  Sparkles,
  Trophy,
} from "lucide-react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  MonthlyAnalyticsDay,
  MonthlyAnalyticsResponse,
  PillarBalanceItem,
  ThemeMode,
} from "../../types/sourai";
import {
  formatDisplayDate,
  formatDurationMinutes,
  formatShortDate,
  getChartTheme,
} from "./chartUtils";

export interface MonthlyAnalyticsViewProps {
  data: MonthlyAnalyticsResponse;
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

function formatScoreOutOf5(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }
  return `${value.toFixed(1)}/5`;
}

function formatPearson(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}`;
}

function getPearsonBadgeClass(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 text-slate-600 dark:text-slate-400";
  }
  if (value >= 0.2) {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
  }
  if (value <= -0.2) {
    return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300";
  }
  return "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300";
}

interface TrendTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: MonthlyAnalyticsDay }>;
  chartTheme: ReturnType<typeof getChartTheme>;
}

function MonthlyTrendTooltip({
  active,
  payload,
  chartTheme,
}: TrendTooltipProps) {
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
        {formatDisplayDate(day.date)}
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Daily Score:{" "}
        <strong style={{ color: chartTheme.accent }}>
          {clampPct(day.score_pct)}%
        </strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Focus logged:{" "}
        <strong style={{ color: chartTheme.emerald }}>
          {formatDurationMinutes(day.focus_minutes)}
        </strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Tasks completed:{" "}
        <strong style={{ color: chartTheme.tooltipText }}>
          {day.tasks_completed}
        </strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Habits hit:{" "}
        <strong style={{ color: chartTheme.sky }}>{day.habits_done}</strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Mood / Energy:{" "}
        <strong style={{ color: chartTheme.amber }}>
          {day.mood_score !== null ? `${day.mood_score}/5` : "—"} ·{" "}
          {day.energy_score !== null ? `${day.energy_score}/5` : "—"}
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
        Click to open Daily view
      </div>
    </div>
  );
}

interface PillarTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: PillarBalanceItem }>;
  chartTheme: ReturnType<typeof getChartTheme>;
}

function PillarBalanceTooltip({
  active,
  payload,
  chartTheme,
}: PillarTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  const pillar = payload[0]?.payload;
  if (!pillar) {
    return null;
  }

  return (
    <div style={chartTheme.tooltipContentStyle}>
      <div style={chartTheme.tooltipLabelStyle}>
        {pillar.pillar_name} ({Math.round(pillar.share_pct)}%)
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Activity points:{" "}
        <strong style={{ color: chartTheme.accent }}>
          {pillar.activity_points}
        </strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Tasks:{" "}
        <strong style={{ color: chartTheme.tooltipText }}>
          {pillar.tasks_completed}
        </strong>{" "}
        · Habits:{" "}
        <strong style={{ color: chartTheme.sky }}>{pillar.habits_done}</strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Focus:{" "}
        <strong style={{ color: chartTheme.emerald }}>
          {formatDurationMinutes(pillar.focus_minutes)}
        </strong>{" "}
        · Pages:{" "}
        <strong style={{ color: chartTheme.amber }}>
          {pillar.pages_read}p
        </strong>
      </div>
    </div>
  );
}

function ComparisonBarRow({
  label,
  minutes,
  maxMinutes,
  barColor,
}: {
  label: string;
  minutes: number | null;
  maxMinutes: number;
  barColor: string;
}) {
  const safeMinutes =
    minutes !== null && Number.isFinite(minutes) ? Math.max(0, minutes) : null;
  const pct =
    safeMinutes !== null && maxMinutes > 0
      ? Math.min(100, Math.round((safeMinutes / maxMinutes) * 100))
      : 0;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-600 dark:text-slate-300">{label}</span>
        <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
          {safeMinutes !== null
            ? `${formatDurationMinutes(Math.round(safeMinutes))} avg`
            : "No days"}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-surface-850">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${pct}%`,
            backgroundColor: barColor,
          }}
        />
      </div>
    </div>
  );
}

/**
 * Monthly Analytics View (REQ-12):
 * Displays monthly summary KPIs, daily score & focus-minutes trend,
 * Life Pillar balance (Radar/Bar toggle), and Mood vs Focus correlation.
 */
export function MonthlyAnalyticsView({
  data,
  theme,
  accentColor,
  onSelectDay,
}: MonthlyAnalyticsViewProps) {
  const chartTheme = getChartTheme(theme, accentColor);
  const { summary, daily_trend, pillar_balance, mood_focus_correlation: corr } =
    data;

  const canShowRadar = pillar_balance.length >= 3;
  const [pillarView, setPillarView] = useState<"bars" | "radar">(
    canShowRadar ? "radar" : "bars"
  );
  const effectivePillarView = canShowRadar ? pillarView : "bars";

  const hasAnyTrendActivity = daily_trend.some(
    (day) =>
      day.score_pct > 0 ||
      day.focus_minutes > 0 ||
      day.tasks_completed > 0 ||
      day.habits_done > 0
  );

  const handleTrendClick = (chartState: {
    activeTooltipIndex?: number;
    activePayload?: Array<{ payload?: MonthlyAnalyticsDay }>;
  }) => {
    const payloadDate = chartState?.activePayload?.[0]?.payload?.date;
    if (payloadDate) {
      onSelectDay(payloadDate);
      return;
    }
    const idx = chartState?.activeTooltipIndex;
    if (typeof idx === "number" && daily_trend[idx]?.date) {
      onSelectDay(daily_trend[idx].date);
    }
  };

  const moodMax = Math.max(
    corr.avg_focus_high_mood ?? 0,
    corr.avg_focus_low_mood ?? 0,
    1
  );
  const energyMax = Math.max(
    corr.avg_focus_high_energy ?? 0,
    corr.avg_focus_low_energy ?? 0,
    1
  );

  return (
    <div className="space-y-5">
      {/* Top Monthly Summary KPI Strip (4 Cards) */}
      <section
        aria-label="Monthly Summary KPIs"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: Avg Daily Score */}
        <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Avg Daily Score
            </span>
            <Activity className="h-4 w-4 text-accent shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {clampPct(summary.avg_score_pct)}%
            </span>
            {summary.best_day && (
              <button
                type="button"
                onClick={() => onSelectDay(summary.best_day!.date)}
                className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent hover:bg-accent/15 transition-colors"
                title="Open best day in Daily view"
              >
                <Trophy className="h-3 w-3" />
                Best: {formatShortDate(summary.best_day.date)} (
                {clampPct(summary.best_day.score_pct)}%)
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {summary.active_days}/{summary.days_in_month}
            </span>{" "}
            active days logged
          </p>
        </article>

        {/* KPI 2: Focus & Office 50-10 */}
        <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Focus & Office 50-10
            </span>
            <Clock className="h-4 w-4 text-emerald-500 shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {summary.total_focus_hours}h
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
              {formatDurationMinutes(summary.total_focus_minutes)}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {summary.total_office_cycles}
            </span>{" "}
            Office cycles ·{" "}
            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {summary.total_sprints_beaten}
            </span>{" "}
            50m sprints beaten
          </p>
        </article>

        {/* KPI 3: Execution & Habits */}
        <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Execution & Habits
            </span>
            <CheckCircle2 className="h-4 w-4 text-sky-500 shrink-0" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {summary.total_tasks_completed}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              tasks completed
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {summary.total_habits_done}
            </span>{" "}
            routine checkoffs this month
          </p>
        </article>

        {/* KPI 4: Reading & Goals */}
        <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Reading & Goals
            </span>
            <BookOpen className="h-4 w-4 text-amber-500 shrink-0" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums">
              {summary.total_pages_read}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              pages read
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {summary.books_completed}
            </span>{" "}
            books ·{" "}
            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              {summary.goals_completed}
            </span>{" "}
            goals finished
          </p>
        </article>
      </section>

      {/* Daily Score & Focus-Minutes Trend */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Daily Score & Focus-Minutes Trend
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {data.period.label} · Click any day column to inspect its Daily
              breakdown
            </p>
          </div>
          {!hasAnyTrendActivity && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              No activity recorded yet in {data.period.label}
            </span>
          )}
        </div>

        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart
              data={daily_trend}
              margin={{ top: 10, right: 8, left: 4, bottom: 0 }}
              onClick={handleTrendClick}
            >
              <defs>
                <linearGradient
                  id="souraiScoreGrad"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="5%" stopColor={accentColor} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={accentColor} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={chartTheme.gridColor}
                vertical={false}
              />
              <XAxis
                dataKey="day"
                tick={chartTheme.axisTickStyle}
                stroke={chartTheme.axisStroke}
                tickLine={false}
              />
              <YAxis
                yAxisId="score"
                domain={[0, 100]}
                unit="%"
                tick={chartTheme.axisTickStyle}
                stroke={chartTheme.axisStroke}
                tickLine={false}
                width={48}
              />
              <YAxis
                yAxisId="focus"
                orientation="right"
                unit="m"
                allowDecimals={false}
                tick={chartTheme.axisTickStyle}
                stroke={chartTheme.axisStroke}
                tickLine={false}
                width={46}
              />
              <Tooltip
                content={<MonthlyTrendTooltip chartTheme={chartTheme} />}
                cursor={{ fill: chartTheme.cursorFill }}
              />
              <Legend
                wrapperStyle={{
                  fontSize: "12px",
                  paddingTop: "8px",
                  color: chartTheme.tickColor,
                }}
              />
              <Bar
                yAxisId="focus"
                dataKey="focus_minutes"
                name="Focus Minutes"
                fill={chartTheme.emerald}
                fillOpacity={0.72}
                radius={[3, 3, 0, 0]}
                maxBarSize={18}
                className="cursor-pointer"
              />
              <Area
                yAxisId="score"
                type="monotone"
                dataKey="score_pct"
                name="Daily Score %"
                stroke={accentColor}
                strokeWidth={2.25}
                fill="url(#souraiScoreGrad)"
                activeDot={{ r: 5, strokeWidth: 2 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Bottom 2-Column Row: Life Pillar Balance + Mood vs Focus Correlation */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Life Pillar Balance */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Compass className="h-4 w-4 text-accent" />
                Life Pillar Balance
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Distribution of tasks, routines, focus, and reading across
                pillars
              </p>
            </div>

            <div
              className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-surface-950 p-1"
              role="group"
              aria-label="Life pillar chart view"
            >
              <button
                type="button"
                onClick={() => setPillarView("bars")}
                aria-pressed={effectivePillarView === "bars"}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  effectivePillarView === "bars"
                    ? "bg-white dark:bg-surface-850 text-slate-900 dark:text-slate-100 shadow-sm"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Bars
              </button>
              <button
                type="button"
                disabled={!canShowRadar}
                onClick={() => setPillarView("radar")}
                aria-pressed={effectivePillarView === "radar"}
                title={
                  canShowRadar
                    ? "Radar view"
                    : "Radar view requires at least 3 life pillars"
                }
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  !canShowRadar
                    ? "opacity-45 cursor-not-allowed text-slate-400 dark:text-slate-600"
                    : effectivePillarView === "radar"
                      ? "bg-white dark:bg-surface-850 text-slate-900 dark:text-slate-100 shadow-sm"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                <RadarIcon className="h-3.5 w-3.5" />
                Radar
              </button>
            </div>
          </div>

          {pillar_balance.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-surface-950/60 px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No life pillar activity logged in {data.period.label}.
            </div>
          ) : (
            <>
              <div className="w-full">
                {effectivePillarView === "radar" ? (
                  <ResponsiveContainer width="100%" height={270}>
                    <RadarChart
                      data={pillar_balance}
                      outerRadius="58%"
                      margin={{ top: 16, right: 36, bottom: 16, left: 36 }}
                    >
                      <PolarGrid stroke={chartTheme.gridColor} />
                      <PolarAngleAxis
                        dataKey="pillar_name"
                        tick={{ fill: chartTheme.tickColor, fontSize: 10 }}
                        tickFormatter={(val: string) =>
                          val.length > 15 ? `${val.slice(0, 14)}…` : val
                        }
                      />
                      <PolarRadiusAxis
                        tick={{ fill: chartTheme.tickColor, fontSize: 10 }}
                        axisLine={false}
                      />
                      <Radar
                        name="Activity Points"
                        dataKey="activity_points"
                        stroke={accentColor}
                        fill={accentColor}
                        fillOpacity={0.35}
                        strokeWidth={2}
                      />
                      <Tooltip
                        content={<PillarBalanceTooltip chartTheme={chartTheme} />}
                      />
                    </RadarChart>
                  </ResponsiveContainer>
                ) : (
                  <ResponsiveContainer
                    width="100%"
                    height={Math.max(270, pillar_balance.length * 42)}
                  >
                    <BarChart
                      layout="vertical"
                      data={pillar_balance}
                      margin={{ top: 6, right: 20, left: 6, bottom: 6 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={chartTheme.gridColor}
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        tick={chartTheme.axisTickStyle}
                        stroke={chartTheme.axisStroke}
                        tickLine={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="pillar_name"
                        width={142}
                        tick={chartTheme.axisTickStyle}
                        stroke={chartTheme.axisStroke}
                        tickLine={false}
                      />
                      <Tooltip
                        content={<PillarBalanceTooltip chartTheme={chartTheme} />}
                        cursor={{ fill: chartTheme.cursorFill }}
                      />
                      <Bar
                        dataKey="activity_points"
                        name="Activity Points"
                        radius={[0, 6, 6, 0]}
                        maxBarSize={22}
                      >
                        {pillar_balance.map((pillar) => (
                          <Cell
                            key={pillar.pillar_id}
                            fill={pillar.color || accentColor}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Compact per-pillar breakdown chips */}
              <div className="grid gap-2 sm:grid-cols-2">
                {pillar_balance.map((pillar) => (
                  <div
                    key={pillar.pillar_id}
                    className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-950/60 px-3 py-2 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: pillar.color || accentColor }}
                        />
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                          {pillar.pillar_name}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {pillar.tasks_completed} tasks · {pillar.habits_done}{" "}
                        habits · {formatDurationMinutes(pillar.focus_minutes)} ·{" "}
                        {pillar.pages_read}p
                      </p>
                    </div>
                    <span className="shrink-0 rounded-md bg-white dark:bg-surface-900 border border-slate-200 dark:border-slate-800 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                      {Math.round(pillar.share_pct)}%
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        {/* Mood vs Focus Correlation Card */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <HeartHandshake className="h-4 w-4 text-rose-500" />
                  Mood vs Focus Correlation
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  How daily mood & energy relate to deep focus output
                </p>
              </div>
            </div>

            {/* Check-in overview pills */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-surface-950/60 p-2.5">
                <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <CalendarCheck2 className="h-3 w-3" />
                  Check-Ins
                </div>
                <div className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {corr.logged_days}d
                </div>
              </div>
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-surface-950/60 p-2.5">
                <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <HeartHandshake className="h-3 w-3 text-emerald-500" />
                  Avg Mood
                </div>
                <div className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatScoreOutOf5(corr.avg_mood)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-surface-950/60 p-2.5">
                <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <BatteryCharging className="h-3 w-3 text-amber-500" />
                  Avg Energy
                </div>
                <div className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {formatScoreOutOf5(corr.avg_energy)}
                </div>
              </div>
            </div>

            {/* Side-by-side comparison bars */}
            <div className="space-y-4 pt-1">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Mood vs Daily Focus
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${getPearsonBadgeClass(
                      corr.pearson_mood_focus
                    )}`}
                  >
                    Mood r = {formatPearson(corr.pearson_mood_focus)}
                  </span>
                </div>
                <ComparisonBarRow
                  label="High Mood (4–5)"
                  minutes={corr.avg_focus_high_mood}
                  maxMinutes={moodMax}
                  barColor={chartTheme.emerald}
                />
                <ComparisonBarRow
                  label="Lower Mood (1–3)"
                  minutes={corr.avg_focus_low_mood}
                  maxMinutes={moodMax}
                  barColor={chartTheme.sky}
                />
              </div>

              <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Energy vs Daily Focus
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${getPearsonBadgeClass(
                      corr.pearson_energy_focus
                    )}`}
                  >
                    Energy r = {formatPearson(corr.pearson_energy_focus)}
                  </span>
                </div>
                <ComparisonBarRow
                  label="High Energy (4–5)"
                  minutes={corr.avg_focus_high_energy}
                  maxMinutes={energyMax}
                  barColor={accentColor}
                />
                <ComparisonBarRow
                  label="Lower Energy (1–3)"
                  minutes={corr.avg_focus_low_energy}
                  maxMinutes={energyMax}
                  barColor={chartTheme.amber}
                />
              </div>
            </div>
          </div>

          {/* Deterministic insight summary banner */}
          <div className="rounded-xl border border-accent/25 bg-accent/5 dark:bg-accent/10 px-3.5 py-2.5 flex items-start gap-2.5">
            <Sparkles className="h-4 w-4 text-accent shrink-0 mt-0.5" />
            <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              {corr.insight ||
                "Log daily Mood & Energy check-ins alongside focus sessions to unlock personalized correlation insights."}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
