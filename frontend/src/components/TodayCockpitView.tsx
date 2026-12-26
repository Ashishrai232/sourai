import React, { useState } from "react";
import {
  BatteryCharging,
  Briefcase,
  CheckCircle2,
  HeartHandshake,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import type { FocusTimerController } from "../hooks/useFocusTimer";
import type {
  CockpitData,
  DailyCheckin,
  DailyCheckinUpsert,
  GoalSummary,
  HabitLogStatus,
  Pillar,
  Settings,
  TaskCreate,
  TaskUpdate,
} from "../types/sourai";
import { DailyCheckinCard } from "./DailyCheckinCard";
import { FocusTimerPanel } from "./FocusTimerPanel";
import { TodayRoutinesCard } from "./TodayRoutinesCard";
import { TodoPanel } from "./TodoPanel";

export interface TodayCockpitViewProps {
  cockpit: CockpitData | null;
  loading: boolean;
  date: string;
  pillars: Pillar[];
  goals: GoalSummary[];
  settings: Settings | null;
  recentCheckins: DailyCheckin[];
  timer: FocusTimerController;
  busyHabitId: number | null;
  savingCheckin: boolean;
  checkinSectionRef?: React.RefObject<HTMLDivElement>;
  quickAddInputRef?: React.RefObject<HTMLInputElement>;
  onApplyStarterPack?: (packIds?: string[]) => Promise<void>;
  onBrowseTemplates?: () => void;
  applyingTemplates?: boolean;
  onCreateTask: (payload: TaskCreate) => Promise<void>;
  onUpdateTask: (id: number, patch: TaskUpdate) => Promise<void>;
  onToggleTask: (id: number) => Promise<void>;
  onDeleteTask: (id: number) => Promise<void>;
  onToggleHabit: (habitId: number, status?: HabitLogStatus) => Promise<void>;
  onOpenHabits: () => void;
  onSaveCheckin: (payload: DailyCheckinUpsert) => Promise<void>;
  onToggleBrowserNotifications: (enabled: boolean) => Promise<void>;
  onDeleteSession?: (sessionId: number) => Promise<void>;
  onNavigateSettings: () => void;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(value)));
}

function getGreetingPrefix(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function MiniScoreRing({ pct }: { pct: number }) {
  const size = 44;
  const stroke = 4.5;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clampPct(pct) / 100);
  const done = pct >= 100;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="-rotate-90 shrink-0"
      aria-hidden="true"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={stroke}
        className="stroke-slate-200 dark:stroke-white/[0.08]"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        className={done ? "stroke-emerald-500" : "stroke-accent"}
      />
    </svg>
  );
}

export function TodayCockpitView({
  cockpit,
  loading,
  date,
  pillars,
  goals,
  settings,
  recentCheckins,
  timer,
  busyHabitId,
  savingCheckin,
  checkinSectionRef,
  quickAddInputRef,
  onApplyStarterPack,
  onBrowseTemplates,
  applyingTemplates = false,
  onCreateTask,
  onUpdateTask,
  onToggleTask,
  onDeleteTask,
  onToggleHabit,
  onOpenHabits,
  onSaveCheckin,
  onToggleBrowserNotifications,
  onDeleteSession,
  onNavigateSettings,
}: TodayCockpitViewProps) {
  const [dismissedStarterBanner, setDismissedStarterBanner] = useState(false);
  const [starterError, setStarterError] = useState<string | null>(null);

  if (loading && !cockpit) {
    return (
      <div
        className="space-y-5"
        aria-busy="true"
        aria-label="Loading Today Cockpit"
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((slot) => (
            <div
              key={slot}
              className="h-28 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 animate-pulse"
            >
              <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800 mb-3" />
              <div className="h-6 w-20 rounded bg-slate-200 dark:bg-slate-800 mb-3" />
              <div className="h-2 w-full rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>

        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-5">
            <div className="h-72 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 animate-pulse" />
            <div className="h-80 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 animate-pulse" />
          </div>
          <div className="lg:col-span-5 space-y-5">
            <div className="h-72 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 animate-pulse" />
            <div className="h-64 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  const score = cockpit?.score ?? {
    completed_items: 0,
    total_items: 0,
    score_pct: 0,
    tasks_completed_today: 0,
    tasks_open: 0,
    habits_completed_today: 0,
    habits_total: 0,
    sprints_beaten_today: 0,
    focus_minutes_today: 0,
  };

  const targetHours = settings?.office_target_hours ?? 5;
  const workMinutes = settings?.office_work_minutes ?? 50;
  const breakMinutes = settings?.office_break_minutes ?? 10;

  const officeSummary = cockpit?.office_summary ?? {
    date,
    target_hours: targetHours,
    work_minutes: workMinutes,
    break_minutes: breakMinutes,
    notifications_enabled: settings?.office_notifications_enabled ?? false,
    completed_cycles: 0,
    target_cycles: targetHours,
    target_work_minutes: targetHours * workMinutes,
    logged_work_seconds: 0,
    logged_work_minutes: 0,
    equivalent_office_hours: 0,
    remaining_cycles: targetHours,
    remaining_work_minutes: targetHours * workMinutes,
    progress_pct: 0,
    is_target_met: false,
    reminder_level: "active" as const,
    reminder_message: `${targetHours} office cycles remaining today.`,
  };

  const tasks = cockpit?.tasks ?? [];
  const habits = cockpit?.habits ?? [];
  const habitsSummary = cockpit?.habits_summary ?? null;
  const checkin = cockpit?.checkin ?? null;
  const recentSessions = cockpit?.recent_sessions ?? [];

  const scorePct = clampPct(score.score_pct);
  const officePct = clampPct(officeSummary.progress_pct);

  const handleLoadGroomingStarter = async () => {
    if (!onApplyStarterPack) {
      return;
    }
    setStarterError(null);
    try {
      await onApplyStarterPack(["grooming_daily"]);
    } catch (err) {
      setStarterError(
        err instanceof Error
          ? err.message
          : "Failed to load starter grooming pack."
      );
    }
  };

  const showStarterBanner =
    !loading &&
    !dismissedStarterBanner &&
    tasks.length === 0 &&
    habits.length === 0 &&
    Boolean(onApplyStarterPack || onBrowseTemplates);

  const handleJumpToCheckin = () => {
    checkinSectionRef?.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  };

  return (
    <div className="space-y-5">
      {/* Personal Ritual Greeting Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-accent">
            {date} · Daily Sanctuary
          </p>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            {getGreetingPrefix()} —{" "}
            <span className="text-slate-500 dark:text-slate-400 font-medium">
              {officeSummary.is_target_met
                ? "Office 5h target complete"
                : `${officeSummary.remaining_cycles} Office ${officeSummary.remaining_cycles === 1 ? "cycle" : "cycles"} left`}
            </span>
          </h2>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          <span>
            {score.tasks_completed_today} tasks · {score.habits_completed_today}{" "}
            routines · {score.focus_minutes_today}m focus
          </span>
        </div>
      </div>

      {/* F-pattern Top Summary Strip */}
      <section
        aria-label="Today Cockpit Summary Metrics"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* Card 1 — Today's Score with SVG ring */}
        <article className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/80 backdrop-blur-md p-4 flex flex-col justify-between gap-2.5 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Today&apos;s Score
            </span>
            <CheckCircle2 className="h-4 w-4 shrink-0 text-accent" />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
                {scorePct}%
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {score.completed_items}/{score.total_items} items ·{" "}
                {score.habits_completed_today} routines
              </p>
            </div>
            <MiniScoreRing pct={scorePct} />
          </div>
        </article>

        {/* Card 2 — Office 50-10 Target with 5-cycle dot capsules */}
        <article className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/80 backdrop-blur-md p-4 flex flex-col justify-between gap-2.5 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Office {officeSummary.work_minutes}-{officeSummary.break_minutes}{" "}
              Target
            </span>
            <Briefcase className="h-4 w-4 shrink-0 text-accent" />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
                {officeSummary.completed_cycles}/{officeSummary.target_cycles}h
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                  officeSummary.is_target_met
                    ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : officeSummary.reminder_level === "behind"
                      ? "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      : "border-accent/25 bg-accent/10 text-accent"
                }`}
              >
                {officeSummary.is_target_met
                  ? "Target Met"
                  : `${officeSummary.remaining_cycles} left`}
              </span>
            </div>

            <div className="flex items-center gap-1.5" aria-hidden="true">
              {Array.from({ length: Math.max(1, officeSummary.target_cycles) }).map(
                (_, idx) => (
                  <span
                    key={idx}
                    className={`h-2 flex-1 rounded-full transition-colors ${
                      idx < officeSummary.completed_cycles
                        ? officeSummary.is_target_met
                          ? "bg-emerald-500"
                          : "bg-accent"
                        : "bg-slate-200 dark:bg-white/[0.08]"
                    }`}
                  />
                )
              )}
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {officeSummary.logged_work_minutes}m /{" "}
              {officeSummary.target_work_minutes}m logged ({officePct}%)
            </p>
          </div>
        </article>

        {/* Card 3 — Focus & 50m Sprints */}
        <article className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/80 backdrop-blur-md p-4 flex flex-col justify-between gap-2.5 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Focus &amp; 50m Sprints
            </span>
            <Zap className="h-4 w-4 shrink-0 text-accent" />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
                {score.focus_minutes_today}m
              </span>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {score.sprints_beaten_today} beaten
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              {score.sprints_beaten_today} beat-the-clock{" "}
              {score.sprints_beaten_today === 1 ? "sprint" : "sprints"} won
            </p>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {score.tasks_open} open {score.tasks_open === 1 ? "task" : "tasks"}{" "}
              in queue
            </p>
          </div>
        </article>

        {/* Card 4 — Mood & Energy */}
        <article className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/80 backdrop-blur-md p-4 flex flex-col justify-between gap-2.5 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Mood &amp; Energy
            </span>
            <div className="flex items-center gap-1 text-accent">
              <HeartHandshake className="h-4 w-4" />
              <BatteryCharging className="h-4 w-4" />
            </div>
          </div>

          {checkin ? (
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
                  {checkin.mood_score}/5 · {checkin.energy_score}/5
                </span>
                <span className="rounded-full border border-accent/25 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
                  Logged
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                {checkin.reflection.trim()
                  ? checkin.reflection
                  : `Checked in for ${date}`}
              </p>
              <div className="grid grid-cols-2 gap-2 pt-0.5" aria-hidden="true">
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${(checkin.mood_score / 5) * 100}%` }}
                  />
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{ width: `${(checkin.energy_score / 5) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleJumpToCheckin}
                className="text-left text-lg font-bold tracking-tight text-accent hover:underline focus:outline-none"
              >
                Tap to check in
              </button>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Log your 1-tap mood &amp; energy score for {date}.
              </p>
            </div>
          )}
        </article>
      </section>

      {showStarterBanner && (
        <section
          aria-label="Optional starter templates"
          className="rounded-2xl border border-dashed border-accent/40 bg-accent/5 p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <span
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent"
              aria-hidden="true"
            >
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Fresh SOURAI workspace — optional starter packs ready
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Populate Morning/Evening self-grooming routines, Office 50-10
                sprint tasks, or a reading starter pack—or keep your blank
                slate.
              </p>
              {starterError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {starterError}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onApplyStarterPack && (
              <button
                type="button"
                onClick={handleLoadGroomingStarter}
                disabled={applyingTemplates}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 transition-opacity disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {applyingTemplates
                    ? "Loading..."
                    : "Load Self-Grooming Routine"}
                </span>
              </button>
            )}
            {onBrowseTemplates && (
              <button
                type="button"
                onClick={onBrowseTemplates}
                className="inline-flex items-center rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-surface-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-accent/40 hover:text-accent transition-colors"
              >
                Browse All Templates
              </button>
            )}
            <button
              type="button"
              onClick={() => setDismissedStarterBanner(true)}
              aria-label="Dismiss starter packs banner"
              title="Dismiss"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-surface-800 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {/* Responsive 2-Column F-Pattern Execution Grid */}
      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* Left/Primary Column: Focus Timer + To-Dos */}
        <div className="lg:col-span-7 space-y-5 min-w-0">
          <FocusTimerPanel
            timer={timer}
            settings={settings}
            officeSummary={officeSummary}
            tasks={tasks}
            goals={goals}
            recentSessions={recentSessions}
            onToggleBrowserNotifications={onToggleBrowserNotifications}
            onDeleteSession={onDeleteSession}
            onNavigateSettings={onNavigateSettings}
          />

          <TodoPanel
            tasks={tasks}
            pillars={pillars}
            goals={goals}
            todayDate={date}
            activeTimerTaskId={
              timer.status !== "idle" ? timer.linkedTaskId : null
            }
            quickAddInputRef={quickAddInputRef}
            onCreateTask={onCreateTask}
            onUpdateTask={onUpdateTask}
            onToggleTask={onToggleTask}
            onDeleteTask={onDeleteTask}
            onLaunchSprint={timer.startTaskSprint}
            onLaunchFocus={timer.startTaskFocus}
          />
        </div>

        {/* Right/Secondary Column: Self-Grooming Routines + Daily Check-in */}
        <div className="lg:col-span-5 space-y-5 min-w-0">
          <TodayRoutinesCard
            habits={habits}
            summary={habitsSummary}
            busyHabitId={busyHabitId}
            onToggleHabit={onToggleHabit}
            onOpenHabits={onOpenHabits}
          />

          <div ref={checkinSectionRef}>
            <DailyCheckinCard
              date={date}
              checkin={checkin}
              recentCheckins={recentCheckins}
              saving={savingCheckin}
              onSaveCheckin={onSaveCheckin}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
