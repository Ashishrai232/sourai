import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Flame,
  Moon,
  Snowflake,
  Sparkles,
  Sun,
  Sunrise,
  X,
  type LucideIcon,
} from "lucide-react";
import { ApiError } from "../api/client";
import type {
  HabitLogStatus,
  HabitsSummary,
  HabitTimeOfDay,
  HabitWithStats,
} from "../types/sourai";

export interface TodayRoutinesCardProps {
  habits: HabitWithStats[];
  summary: HabitsSummary | null;
  busyHabitId: number | null;
  onToggleHabit: (habitId: number, status?: HabitLogStatus) => Promise<void>;
  onOpenHabits: () => void;
}

interface BlockMeta {
  key: HabitTimeOfDay;
  label: string;
  icon: LucideIcon;
  iconClass: string;
}

const ROUTINE_BLOCKS: BlockMeta[] = [
  {
    key: "morning",
    label: "Morning",
    icon: Sunrise,
    iconClass: "text-amber-500 dark:text-amber-300",
  },
  {
    key: "afternoon",
    label: "Afternoon",
    icon: Sun,
    iconClass: "text-sky-500 dark:text-sky-300",
  },
  {
    key: "evening",
    label: "Evening",
    icon: Moon,
    iconClass: "text-indigo-500 dark:text-indigo-300",
  },
  {
    key: "anytime",
    label: "Anytime",
    icon: Sparkles,
    iconClass: "text-emerald-500 dark:text-emerald-300",
  },
];

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    return err.message;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

export function TodayRoutinesCard({
  habits,
  summary,
  busyHabitId,
  onToggleHabit,
  onOpenHabits,
}: TodayRoutinesCardProps) {
  const [toggleError, setToggleError] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const map: Record<HabitTimeOfDay, HabitWithStats[]> = {
      morning: [],
      afternoon: [],
      evening: [],
      anytime: [],
    };
    for (const habit of habits) {
      map[habit.time_of_day].push(habit);
    }
    return map;
  }, [habits]);

  const totalCount = summary?.total ?? habits.length;
  const completedCount =
    summary?.completed_today ??
    habits.filter((h) => h.today_status === "completed").length;
  const frozenCount =
    summary?.frozen_today ??
    habits.filter((h) => h.today_status === "freeze").length;
  const doneCount = summary?.done_today ?? completedCount + frozenCount;
  const completionPct =
    summary?.completion_pct ??
    (totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0);

  const handleToggle = async (habitId: number, status: HabitLogStatus) => {
    setToggleError(null);
    try {
      await onToggleHabit(habitId, status);
    } catch (err) {
      setToggleError(
        extractErrorMessage(err, "Could not update routine status.")
      );
    }
  };

  return (
    <section
      aria-label="Self-Grooming & Daily Routines"
      className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 backdrop-blur-md p-4 sm:p-5 space-y-4 sourai-card"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                Self-Grooming &amp; Routines
              </h2>
              <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                {completedCount}/{totalCount}
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                  completionPct >= 100 && totalCount > 0
                    ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "border-accent/25 bg-accent/10 text-accent"
                }`}
              >
                {completionPct}%
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              1-tap checkoffs across Morning, Afternoon &amp; Evening
              {frozenCount > 0 ? ` · ${frozenCount} frozen` : ""}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenHabits}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent transition-colors"
        >
          <span>Manage Routines</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {toggleError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{toggleError}</span>
          </div>
          <button
            type="button"
            onClick={() => setToggleError(null)}
            aria-label="Dismiss routine error"
            className="rounded p-0.5 hover:bg-rose-500/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Empty state vs Grouped blocks */}
      {habits.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-850/50 p-5 text-center space-y-2.5">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
            No routines in this block yet.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Add Morning, Afternoon, or Evening self-grooming checkoffs in the
            Habits &amp; Grooming view.
          </p>
          <button
            type="button"
            onClick={onOpenHabits}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-90 transition-opacity"
          >
            <span>Set Up Routines</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {ROUTINE_BLOCKS.map((block) => {
            const items = grouped[block.key];
            if (items.length === 0) {
              return null;
            }
            const BlockIcon = block.icon;
            const blockDone = items.filter(
              (h) =>
                h.today_status === "completed" || h.today_status === "freeze"
            ).length;

            return (
              <div key={block.key} className="space-y-1.5">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-1.5">
                    <BlockIcon className={`h-3.5 w-3.5 ${block.iconClass}`} />
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      {block.label}
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    {blockDone}/{items.length}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {items.map((habit) => {
                    const isCompleted = habit.today_status === "completed";
                    const isFrozen = habit.today_status === "freeze";
                    const isBusy = busyHabitId === habit.id;
                    const canFreeze =
                      !isCompleted && !isFrozen && habit.streak_freezes > 0;

                    return (
                      <div
                        key={habit.id}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/70 dark:bg-surface-850/55 px-3 py-2 transition-all hover:border-slate-300 dark:hover:border-white/[0.12]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleToggle(habit.id, "completed")
                            }
                            aria-pressed={isCompleted}
                            aria-label={
                              isCompleted
                                ? `Unmark ${habit.title}`
                                : `Complete ${habit.title}`
                            }
                            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-all ${
                              isCompleted
                                ? "border-emerald-500 bg-emerald-500 text-white shadow-[0_0_10px_rgba(16,185,129,0.45)]"
                                : isFrozen
                                  ? "border-sky-500/60 bg-sky-500/15 text-sky-600 dark:text-sky-300"
                                  : "border-slate-300 dark:border-slate-600 bg-white dark:bg-surface-900 hover:border-accent hover:bg-accent/10"
                            } disabled:opacity-50`}
                          >
                            {isCompleted ? (
                              <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                            ) : isFrozen ? (
                              <Snowflake className="h-3.5 w-3.5" />
                            ) : null}
                          </button>

                          {habit.pillar_color && (
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{ backgroundColor: habit.pillar_color }}
                              title={habit.pillar_name ?? undefined}
                              aria-hidden="true"
                            />
                          )}

                          <span
                            className={`truncate text-xs sm:text-sm font-medium ${
                              isCompleted
                                ? "text-emerald-700 dark:text-emerald-300 line-through decoration-emerald-500/40"
                                : isFrozen
                                  ? "text-sky-700 dark:text-sky-300"
                                  : "text-slate-800 dark:text-slate-100"
                            }`}
                          >
                            {habit.title}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                              habit.week_target_met
                                ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {habit.week_effective}/{habit.weekly_target} wk
                          </span>

                          {habit.current_streak_weeks > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-300 tabular-nums">
                              <Flame className="h-3 w-3" />
                              {habit.current_streak_weeks}w
                            </span>
                          )}

                          {(isFrozen || canFreeze) && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleToggle(habit.id, "freeze")
                              }
                              aria-pressed={isFrozen}
                              aria-label={
                                isFrozen
                                  ? `Undo freeze for ${habit.title}`
                                  : `Freeze ${habit.title} for today`
                              }
                              title={
                                isFrozen
                                  ? "Undo freeze and restore 1 freeze"
                                  : `Use 1 streak freeze (${habit.streak_freezes} left)`
                              }
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-lg border transition-colors ${
                                isFrozen
                                  ? "border-sky-500/50 bg-sky-500/15 text-sky-600 dark:text-sky-300 hover:bg-sky-500/25"
                                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-500 dark:text-slate-400 hover:border-sky-500/40 hover:text-sky-500"
                              } disabled:opacity-50`}
                            >
                              <Snowflake className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
