import {
  BatteryCharging,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock,
  Flame,
  HeartHandshake,
  ListChecks,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  DailyAnalyticsResponse,
  DailyFocusModeSummary,
  FocusSessionMode,
  HabitLogStatus,
  HabitTimeOfDay,
  SectionId,
  TaskPriority,
  ThemeMode,
} from "../../types/sourai";
import {
  formatDisplayDate,
  formatDurationMinutes,
  getChartTheme,
} from "./chartUtils";

export interface DailyAnalyticsViewProps {
  data: DailyAnalyticsResponse;
  theme: ThemeMode;
  accentColor: string;
  isToday: boolean;
  onNavigateSection: (section: SectionId) => void;
}

const MOOD_LABELS: Record<number, string> = {
  1: "Low",
  2: "Tired",
  3: "Steady",
  4: "Good",
  5: "Great",
};

const ENERGY_LABELS: Record<number, string> = {
  1: "Drained",
  2: "Low",
  3: "Moderate",
  4: "High",
  5: "Charged",
};

const TIME_OF_DAY_META: Array<{ key: HabitTimeOfDay; label: string }> = [
  { key: "morning", label: "Morning" },
  { key: "afternoon", label: "Afternoon" },
  { key: "evening", label: "Evening" },
  { key: "anytime", label: "Anytime" },
];

const PRIORITY_BADGE_CLASSES: Record<TaskPriority, string> = {
  urgent:
    "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  high: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  medium:
    "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  low: "border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 text-slate-600 dark:text-slate-300",
};

const HABIT_STATUS_META: Record<
  HabitLogStatus | "pending",
  { label: string; className: string }
> = {
  completed: {
    label: "Done",
    className:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  freeze: {
    label: "Frozen",
    className:
      "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  skipped: {
    label: "Skipped",
    className:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  pending: {
    label: "Pending",
    className:
      "border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-surface-850 text-slate-500 dark:text-slate-400",
  },
};

function clampPct(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(value)));
}

function getModeColor(
  mode: FocusSessionMode,
  chartTheme: ReturnType<typeof getChartTheme>
): string {
  switch (mode) {
    case "office_50_10":
      return chartTheme.amber;
    case "sprint_50":
      return chartTheme.emerald;
    case "pomodoro":
      return chartTheme.accent;
    case "custom":
      return chartTheme.sky;
    case "stopwatch":
      return chartTheme.violet;
  }
}

interface FocusTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: DailyFocusModeSummary }>;
  chartTheme: ReturnType<typeof getChartTheme>;
}

function FocusModeTooltip({ active, payload, chartTheme }: FocusTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  const item = payload[0]?.payload;
  if (!item) {
    return null;
  }

  return (
    <div style={chartTheme.tooltipContentStyle}>
      <div style={chartTheme.tooltipLabelStyle}>{item.label}</div>
      <div style={chartTheme.tooltipItemStyle}>
        Focus logged:{" "}
        <strong style={{ color: chartTheme.tooltipText }}>
          {formatDurationMinutes(item.minutes)}
        </strong>
      </div>
      <div style={chartTheme.tooltipItemStyle}>
        Sessions:{" "}
        <strong style={{ color: chartTheme.tooltipText }}>
          {item.sessions}
        </strong>
      </div>
    </div>
  );
}

export function DailyAnalyticsView({
  data,
  theme,
  accentColor,
  isToday,
  onNavigateSection,
}: DailyAnalyticsViewProps) {
  const chartTheme = getChartTheme(theme, accentColor);
  const { score, office_summary, focus_blocks, habits_breakdown, reading } =
    data;

  const scorePct = clampPct(score.score_pct);
  const officePct = clampPct(office_summary.progress_pct);
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - scorePct / 100);
  const ringStroke =
    scorePct >= 100 && score.total_items > 0
      ? chartTheme.emerald
      : chartTheme.accent;

  const hasFocusMinutes = focus_blocks.by_mode.some((item) => item.minutes > 0);
  const formattedDate = formatDisplayDate(data.date);

  return (
    <div className="space-y-5">
      {/* Top Row: Completion Ring + Daily KPI Summary */}
      <section
        aria-label="Daily Completion Score and KPI Summary"
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5"
      >
        <div className="flex flex-col lg:flex-row lg:items-center gap-6">
          {/* SVG Completion Ring */}
          <div className="flex items-center gap-4 shrink-0">
            <div className="relative h-28 w-28 shrink-0">
              <svg
                viewBox="0 0 120 120"
                className="h-full w-full"
                role="img"
                aria-label={`Daily completion score ${scorePct}%`}
              >
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={chartTheme.ringTrack}
                  strokeWidth={10}
                />
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={ringStroke}
                  strokeWidth={10}
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90 60 60)"
                  style={{ transition: "stroke-dashoffset 300ms ease" }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
                  {scorePct}%
                </span>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  {score.completed_items}/{score.total_items} items
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent/10 px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                <Sparkles className="h-3 w-3" />
                {isToday ? "Today's Snapshot" : "Historical Snapshot"}
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {formattedDate}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-[220px]">
                {score.total_items === 0
                  ? "No due tasks or active habits recorded for this date."
                  : scorePct === 100
                    ? "Every scheduled item and routine completed."
                    : `${score.completed_items} of ${score.total_items} daily tasks & routines closed.`}
              </p>
            </div>
          </div>

          {/* Compact Stat Pills */}
          <div className="grid flex-1 gap-3 grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 min-w-0">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-950/60 p-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>Tasks Completed</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              </div>
              <div className="mt-1.5 text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {score.tasks_completed}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {score.tasks_open} open backlog
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-950/60 p-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>Habits Hit</span>
                <Flame className="h-3.5 w-3.5 text-sky-500" />
              </div>
              <div className="mt-1.5 text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {score.habits_done}/{score.habits_total}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {score.habits_frozen > 0
                  ? `${score.habits_frozen} frozen · ${habits_breakdown.completion_pct}%`
                  : `${habits_breakdown.completion_pct}% adherence`}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-950/60 p-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>Focus Logged</span>
                <Clock className="h-3.5 w-3.5 text-accent" />
              </div>
              <div className="mt-1.5 text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {formatDurationMinutes(score.focus_minutes)}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {focus_blocks.total_sessions}{" "}
                {focus_blocks.total_sessions === 1 ? "session" : "sessions"}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-950/60 p-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>50m Sprint Wins</span>
                <Zap className="h-3.5 w-3.5 text-amber-500" />
              </div>
              <div className="mt-1.5 text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {score.sprints_beaten}/{score.sprints_total}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Beat-the-clock wins
              </div>
            </div>

            <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-950/60 p-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>Reading Pages</span>
                <BookOpen className="h-3.5 w-3.5 text-violet-500" />
              </div>
              <div className="mt-1.5 text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {score.pages_read}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {reading.books_touched}{" "}
                {reading.books_touched === 1 ? "book" : "books"} touched
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Middle Row: Focus Blocks & Office 50-10 + Self-Grooming & Habit Breakdown */}
      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* Focus Blocks & Office 50-10 Breakdown Card */}
        <section
          aria-label="Focus Blocks and Office 50-10 Breakdown"
          className="lg:col-span-7 min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-accent" />
                Focus Blocks &amp; Office {office_summary.work_minutes}-
                {office_summary.break_minutes}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {formatDurationMinutes(focus_blocks.total_minutes)} across{" "}
                {focus_blocks.total_sessions}{" "}
                {focus_blocks.total_sessions === 1 ? "session" : "sessions"} ·{" "}
                {focus_blocks.sprints_beaten} 50m{" "}
                {focus_blocks.sprints_beaten === 1 ? "sprint" : "sprints"} beaten
              </p>
            </div>
            {isToday && (
              <button
                type="button"
                onClick={() => onNavigateSection("today")}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-accent hover:text-accent transition-colors"
              >
                Open Focus Timer
              </button>
            )}
          </div>

          {/* Office 50-10 5h Target Meter */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-950/60 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                Office 50-10 Target:{" "}
                <span className="text-accent">
                  {office_summary.completed_cycles}/
                  {office_summary.target_cycles} cycles
                </span>
              </div>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                  office_summary.is_target_met
                    ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : office_summary.reminder_level === "behind"
                      ? "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      : "border-accent/25 bg-accent/10 text-accent"
                }`}
              >
                {office_summary.logged_work_minutes}/
                {office_summary.target_work_minutes}m · {officePct}%
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-surface-850">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  office_summary.is_target_met ? "bg-emerald-500" : "bg-accent"
                }`}
                style={{ width: `${officePct}%` }}
              />
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {office_summary.reminder_message}
            </p>
          </div>

          {/* Focus Minutes by Mode BarChart */}
          <div className="min-w-0 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Minutes by Timer Mode
              </span>
              {!hasFocusMinutes && (
                <span className="text-[11px]">No focus blocks logged</span>
              )}
            </div>
            <div className="w-full min-w-0" style={{ height: 210 }}>
              <ResponsiveContainer width="100%" height={210}>
                <BarChart
                  data={focus_blocks.by_mode}
                  margin={{ top: 8, right: 8, left: -10, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={chartTheme.gridColor}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={chartTheme.axisTickStyle}
                    stroke={chartTheme.axisStroke}
                    tickLine={false}
                    interval={0}
                  />
                  <YAxis
                    allowDecimals={false}
                    domain={[
                      0,
                      (dataMax: number) =>
                        Math.max(50, Math.ceil(dataMax / 10) * 10),
                    ]}
                    tick={chartTheme.axisTickStyle}
                    stroke={chartTheme.axisStroke}
                    tickLine={false}
                    unit="m"
                  />
                  <Tooltip
                    cursor={{ fill: chartTheme.cursorFill }}
                    content={<FocusModeTooltip chartTheme={chartTheme} />}
                  />
                  <Bar
                    dataKey="minutes"
                    name="Focus Minutes"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={44}
                  >
                    {focus_blocks.by_mode.map((entry) => (
                      <Cell
                        key={entry.mode}
                        fill={getModeColor(entry.mode, chartTheme)}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Logged Focus Sessions */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Session Log ({focus_blocks.sessions.length})
            </h4>

            {focus_blocks.sessions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                No focus sessions recorded for {formattedDate}.
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto pr-1 space-y-2">
                {focus_blocks.sessions.map((session) => (
                  <div
                    key={session.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-surface-950/50 px-3 py-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                          {session.mode_label}
                        </span>
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {session.label || session.mode_label}
                        </span>
                        {session.beat_timebox && (
                          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            Beat 50m
                          </span>
                        )}
                        {session.status === "interrupted" && (
                          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            Interrupted
                          </span>
                        )}
                      </div>
                      {(session.task_title || session.goal_title) && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {session.task_title
                            ? `Task: ${session.task_title}`
                            : ""}
                          {session.task_title && session.goal_title
                            ? " · "
                            : ""}
                          {session.goal_title
                            ? `Goal: ${session.goal_title}`
                            : ""}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0 text-right">
                      <span className="text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatDurationMinutes(session.actual_minutes)}
                      </span>
                      {session.is_office_cycle &&
                        session.office_cycle_number !== null && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                            Cycle #{session.office_cycle_number}
                          </div>
                        )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Self-Grooming & Habit Time-of-Day Breakdown Card */}
        <section
          aria-label="Self-Grooming and Habit Time-of-Day Breakdown"
          className="lg:col-span-5 min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Flame className="h-4 w-4 text-accent" />
                Self-Grooming &amp; Habits
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {habits_breakdown.done}/{habits_breakdown.total} completed (
                {habits_breakdown.completion_pct}%)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection("habits")}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-accent hover:text-accent transition-colors"
            >
              Open Habits
            </button>
          </div>

          {/* Grooming vs General Split */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-950/60 p-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Grooming Routines
              </div>
              <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {habits_breakdown.grooming_done}/
                {habits_breakdown.grooming_total}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-950/60 p-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                General Habits
              </div>
              <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {habits_breakdown.other_done}/{habits_breakdown.other_total}
              </div>
            </div>
          </div>

          {/* 4 Time-of-Day Progress Rows */}
          <div className="space-y-2.5">
            {TIME_OF_DAY_META.map(({ key, label }) => {
              const bucket = habits_breakdown.by_time_of_day[key];
              const pct = clampPct(bucket.completion_pct);
              return (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                      <span>{label}</span>
                      {bucket.frozen > 0 && (
                        <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
                          {bucket.frozen} frozen
                        </span>
                      )}
                    </div>
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {bucket.done}/{bucket.total} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-surface-850">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        pct >= 100 && bucket.total > 0
                          ? "bg-emerald-500"
                          : "bg-accent"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Per-Habit Status Pills */}
          <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-slate-800">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Habit Status ({habits_breakdown.items.length})
            </h4>

            {habits_breakdown.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                No active habits tracked yet.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto pr-1">
                {habits_breakdown.items.map((item) => {
                  const statusKey = item.status ?? "pending";
                  const statusMeta = HABIT_STATUS_META[statusKey];
                  return (
                    <span
                      key={item.id}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${statusMeta.className}`}
                      title={`${item.title} (${item.time_of_day}) — ${statusMeta.label}`}
                    >
                      {item.pillar_color && (
                        <span
                          className="h-1.5 w-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.pillar_color }}
                        />
                      )}
                      <span className="truncate max-w-[150px]">
                        {item.title}
                      </span>
                      <span className="opacity-75 text-[10px]">
                        · {statusMeta.label}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Row: Reading Pages, Mood/Energy Check-in & Completed Tasks */}
      <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3 items-start">
        {/* Reading Card */}
        <section
          aria-label="Daily Reading Log"
          className="min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-accent" />
                Reading Today
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {reading.pages_read} pages · {reading.books_touched} touched ·{" "}
                {reading.books_completed} finished
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSection("bookshelf")}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-accent hover:text-accent transition-colors shrink-0"
            >
              Open Bookshelf
            </button>
          </div>

          {reading.entries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No reading pages logged on {formattedDate}.
            </div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {reading.entries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-surface-950/50 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: entry.cover_color }}
                      />
                      <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {entry.book_title}
                      </span>
                    </div>
                    <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                      +{entry.pages_read}p
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">{entry.author || "Book"}</span>
                    <span className="tabular-nums">p.{entry.page_after}</span>
                  </div>
                  {entry.note.trim() && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                      {entry.note}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Mood & Energy Check-In Card */}
        <section
          aria-label="Daily Mood and Energy Check-in"
          className="min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <HeartHandshake className="h-4 w-4 text-accent" />
              Mood &amp; Energy
            </h3>
            {data.checkin && (
              <span className="rounded-full border border-accent/25 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
                Checked In
              </span>
            )}
          </div>

          {data.checkin ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3">
                  <div className="flex items-center justify-between text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    <span>Mood</span>
                    <HeartHandshake className="h-3.5 w-3.5" />
                  </div>
                  <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                    {data.checkin.mood_score}/5
                  </div>
                  <div className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    {MOOD_LABELS[data.checkin.mood_score] ?? "Steady"}
                  </div>
                </div>

                <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3">
                  <div className="flex items-center justify-between text-[11px] font-medium text-amber-700 dark:text-amber-300">
                    <span>Energy</span>
                    <BatteryCharging className="h-3.5 w-3.5" />
                  </div>
                  <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                    {data.checkin.energy_score}/5
                  </div>
                  <div className="text-xs font-medium text-amber-700 dark:text-amber-300">
                    {ENERGY_LABELS[data.checkin.energy_score] ?? "Moderate"}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-950/60 p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Reflection
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                  {data.checkin.reflection.trim()
                    ? data.checkin.reflection
                    : "No written reflection saved for this check-in."}
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-6 text-center space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isToday
                  ? "No mood or energy check-in logged yet today."
                  : `No check-in was logged for ${formattedDate}.`}
              </p>
              {isToday && (
                <button
                  type="button"
                  onClick={() => onNavigateSection("today")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 transition-opacity"
                >
                  Log Today&apos;s Check-In
                </button>
              )}
            </div>
          )}
        </section>

        {/* Completed Tasks Card */}
        <section
          aria-label="Completed Tasks on Selected Date"
          className="lg:col-span-2 xl:col-span-1 min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ListChecks className="h-4 w-4 text-accent" />
                Completed Tasks
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {data.tasks_completed_list.length} completed ·{" "}
                {score.tasks_open} remaining open
              </p>
            </div>
            {isToday && (
              <button
                type="button"
                onClick={() => onNavigateSection("today")}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-accent hover:text-accent transition-colors shrink-0"
              >
                Open Tasks
              </button>
            )}
          </div>

          {data.tasks_completed_list.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No tasks marked completed on {formattedDate}.
            </div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {data.tasks_completed_list.map((task) => (
                <div
                  key={task.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-surface-950/50 p-3 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {task.title}
                    </span>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${PRIORITY_BADGE_CLASSES[task.priority]}`}
                    >
                      {task.priority}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {task.pillar_name && (
                      <span className="inline-flex items-center gap-1">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor: task.pillar_color ?? accentColor,
                          }}
                        />
                        {task.pillar_name}
                      </span>
                    )}
                    {task.goal_title && (
                      <span className="truncate max-w-[140px]">
                        · {task.goal_title}
                      </span>
                    )}
                    {task.beat_timebox && (
                      <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Beat 50m
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
