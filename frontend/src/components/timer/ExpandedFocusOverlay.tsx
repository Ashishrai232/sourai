import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  CheckCircle2,
  Maximize,
  Minimize,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Square,
  Target,
  Timer,
  X,
  Zap,
} from "lucide-react";
import type { AmbientSoundController } from "../../hooks/useAmbientSound";
import type { FocusTimerController } from "../../hooks/useFocusTimer";
import type {
  GoalSummary,
  OfficeSummary,
  Settings,
  Task,
} from "../../types/sourai";
import {
  CUSTOM_DURATION_PRESETS,
  FOCUS_MODE_OPTIONS,
  getCountdownProgressPct,
  getFocusModeLabel,
  getTimerClockDisplay,
  getTimerPhaseBadge,
} from "../FocusTimerPanel";
import { SoundscapeMixer } from "./SoundscapeMixer";
import { TimerRing } from "./TimerRing";

export interface ExpandedFocusOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  timer: FocusTimerController;
  sound: AmbientSoundController;
  officeSummary: OfficeSummary | null;
  tasks: Task[];
  goals: GoalSummary[];
  settings?: Settings | null;
}

function exitBrowserFullscreenSafe(): void {
  try {
    if (typeof document !== "undefined" && document.fullscreenElement) {
      const maybePromise = document.exitFullscreen?.();
      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch(() => {});
      }
    }
  } catch {
    // Ignore fullscreen exit errors in unsupported or restricted contexts.
  }
}

export function ExpandedFocusOverlay({
  isOpen,
  onClose,
  timer,
  sound,
  officeSummary,
  tasks,
  goals,
  settings = null,
}: ExpandedFocusOverlayProps) {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const fullscreenSupported =
    typeof document !== "undefined" &&
    typeof document.documentElement?.requestFullscreen === "function" &&
    document.fullscreenEnabled !== false;

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      exitBrowserFullscreenSafe();
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      exitBrowserFullscreenSafe();
    };
  }, []);

  useEffect(() => {
    if (!isOpen || typeof document === "undefined") {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  const handleClose = useCallback(() => {
    exitBrowserFullscreenSafe();
    onClose();
  }, [onClose]);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement?.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Gracefully ignore when browser blocks or does not support fullscreen.
    }
  }, []);

  const isTimerActive = timer.status !== "idle";
  const isRunning = timer.status === "running" || timer.status === "overtime";
  const isBreak = timer.phase === "break";
  const isTaskSprint =
    timer.mode === "sprint_50" && timer.linkedTaskId !== null;
  const isGoalSprint =
    timer.mode === "sprint_50" &&
    timer.linkedTaskId === null &&
    timer.linkedGoalId !== null;
  const isSprintOvertime =
    timer.mode === "sprint_50" &&
    (timer.status === "overtime" || timer.overtimeSeconds > 0);

  const officeWorkMinutes =
    officeSummary?.work_minutes ?? settings?.office_work_minutes ?? 50;
  const officeBreakMinutes =
    officeSummary?.break_minutes ?? settings?.office_break_minutes ?? 10;
  const targetCycles = Math.max(
    1,
    officeSummary?.target_cycles ??
      officeSummary?.target_hours ??
      settings?.office_target_hours ??
      5
  );
  const completedCycles = officeSummary?.completed_cycles ?? 0;
  const isTargetMet = officeSummary?.is_target_met ?? false;

  const selectableTasks = useMemo(
    () =>
      tasks.filter(
        (task) => !task.is_completed || task.id === timer.linkedTaskId
      ),
    [tasks, timer.linkedTaskId]
  );

  const selectableGoals = useMemo(
    () =>
      goals.filter(
        (goal) => goal.status === "active" || goal.id === timer.linkedGoalId
      ),
    [goals, timer.linkedGoalId]
  );

  const linkedTask = useMemo(
    () => tasks.find((task) => task.id === timer.linkedTaskId) ?? null,
    [tasks, timer.linkedTaskId]
  );

  const linkedGoal = useMemo(
    () => goals.find((goal) => goal.id === timer.linkedGoalId) ?? null,
    [goals, timer.linkedGoalId]
  );

  const phaseBadge = useMemo(
    () => getTimerPhaseBadge(timer, officeWorkMinutes, officeBreakMinutes),
    [
      timer.mode,
      timer.phase,
      timer.status,
      timer.customMinutes,
      officeWorkMinutes,
      officeBreakMinutes,
    ]
  );

  const clockDisplay = useMemo(
    () => getTimerClockDisplay(timer),
    [
      timer.mode,
      timer.status,
      timer.elapsedSeconds,
      timer.overtimeSeconds,
      timer.remainingSeconds,
    ]
  );

  const countdownProgressPct = useMemo(
    () => getCountdownProgressPct(timer),
    [
      timer.mode,
      timer.plannedSeconds,
      timer.elapsedSeconds,
      timer.status,
    ]
  );

  const handleTaskSelect = (value: string) => {
    if (!value) {
      timer.setLinkedTaskId(null);
      return;
    }
    const id = Number.parseInt(value, 10);
    if (Number.isNaN(id)) {
      return;
    }
    timer.setLinkedTaskId(id);
    const chosen = tasks.find((task) => task.id === id);
    if (chosen) {
      if (!timer.label.trim()) {
        timer.setLabel(chosen.title);
      }
      if (chosen.goal_id !== null && timer.linkedGoalId === null) {
        timer.setLinkedGoalId(chosen.goal_id);
      }
    }
  };

  const renderCompletionActions = (
    defaultLabel: string,
    isPausedState: boolean
  ) => {
    const sprintBtnClass = `inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm transition-colors disabled:opacity-50 ${
      isSprintOvertime
        ? "bg-amber-600 hover:bg-amber-500"
        : "bg-emerald-600 hover:bg-emerald-500"
    }`;

    if (isTaskSprint) {
      return (
        <button
          type="button"
          disabled={timer.saving}
          onClick={() => void timer.completeNow({ markTaskCompleted: true })}
          className={sprintBtnClass}
        >
          {isPausedState ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <Zap className="h-4 w-4" />
          )}
          <span>
            {timer.saving
              ? "Logging..."
              : isSprintOvertime
                ? "Finish & Log Overtime"
                : "Beat Clock & Complete Task"}
          </span>
        </button>
      );
    }

    if (isGoalSprint) {
      return (
        <>
          <button
            type="button"
            disabled={timer.saving}
            onClick={() => void timer.completeNow()}
            className={sprintBtnClass}
          >
            <Zap className="h-4 w-4" />
            <span>
              {timer.saving
                ? "Logging..."
                : isSprintOvertime
                  ? "Finish & Log Overtime"
                  : "Beat Clock & Log Goal Sprint"}
            </span>
          </button>
          <button
            type="button"
            disabled={timer.saving}
            onClick={() => void timer.completeNow({ markGoalCompleted: true })}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>Complete Goal</span>
          </button>
        </>
      );
    }

    return (
      <button
        type="button"
        disabled={timer.saving}
        onClick={() => void timer.completeNow()}
        className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-emerald-500 transition-colors disabled:opacity-50"
      >
        {isPausedState ? (
          <CheckCircle2 className="h-4 w-4" />
        ) : (
          <Square className="h-4 w-4" />
        )}
        <span>
          {timer.saving
            ? "Logging..."
            : isSprintOvertime
              ? "Finish & Log Overtime"
              : defaultLabel}
        </span>
      </button>
    );
  };

  if (!isOpen) {
    return null;
  }

  const auraStyle = isSprintOvertime
    ? { backgroundColor: "rgba(245, 158, 11, 0.16)" }
    : isBreak
      ? { backgroundColor: "rgba(16, 185, 129, 0.16)" }
      : { backgroundColor: "rgb(var(--accent-rgb) / 0.18)" };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Focus Sanctuary"
      className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden bg-[var(--light-canvas)] dark:bg-surface-950 text-slate-900 dark:text-slate-100 sourai-aura"
    >
      {/* Ambient Sanctuary Aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className={`absolute -top-32 left-1/2 -translate-x-1/2 h-[30rem] w-[48rem] max-w-full rounded-full blur-3xl transition-opacity duration-700 ${
            isRunning ? "animate-sourai-breathe opacity-90" : "opacity-50"
          }`}
          style={auraStyle}
        />
        <div
          className={`absolute -bottom-32 right-0 h-80 w-80 rounded-full blur-3xl transition-opacity duration-700 ${
            sound.isPlaying ? "opacity-60" : "opacity-30"
          }`}
          style={{ backgroundColor: "rgb(var(--accent-rgb) / 0.12)" }}
        />
      </div>

      <div className="relative mx-auto flex min-h-full w-full max-w-6xl flex-col justify-between gap-4 px-4 py-3.5 sm:px-6 sm:py-5">
        {/* Header Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-surface-900/80 backdrop-blur-md px-4 py-2.5 sourai-card">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <Timer className="h-4 w-4" />
            </span>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  Focus Sanctuary
                </h2>
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${phaseBadge.className}`}
                >
                  {phaseBadge.text}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Distraction-free deep work space
              </p>
            </div>

            {timer.mode === "office_50_10" && (
              <div
                aria-label={`Office 50-10 progress: ${completedCycles} of ${targetCycles} cycles`}
                className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/80 dark:bg-surface-850/80 px-2.5 py-1"
              >
                <Briefcase className="h-3.5 w-3.5 text-accent shrink-0" />
                <div className="flex items-center gap-1">
                  {Array.from({ length: targetCycles }).map((_, idx) => {
                    const isDone = idx < completedCycles;
                    const isCurrent =
                      !isDone &&
                      idx === completedCycles &&
                      timer.phase === "work" &&
                      timer.status !== "idle";
                    return (
                      <span
                        key={idx}
                        title={`Cycle ${idx + 1} (${officeWorkMinutes}m)`}
                        className={`inline-flex items-center justify-center rounded-md border px-1.5 py-0.5 text-[10px] font-mono font-semibold ${
                          isDone
                            ? isTargetMet
                              ? "border-emerald-500/40 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                              : "border-accent/40 bg-accent/20 text-accent"
                            : isCurrent
                              ? "border-accent/60 bg-accent/12 text-accent animate-pulse"
                              : "border-slate-200 dark:border-white/[0.08] bg-white/70 dark:bg-surface-900/70 text-slate-400 dark:text-slate-500"
                        }`}
                      >
                        C{idx + 1}
                      </span>
                    );
                  })}
                </div>
                <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300 tabular-nums pl-0.5">
                  {completedCycles}/{targetCycles}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 mr-1">
              <kbd className="rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                F
              </kbd>
              <span>or</span>
              <kbd className="rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                Esc
              </kbd>
              <span>to exit</span>
            </span>

            {fullscreenSupported && (
              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                aria-label={
                  isFullscreen ? "Exit browser fullscreen" : "Enter browser fullscreen"
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-850 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent transition-colors"
              >
                {isFullscreen ? (
                  <>
                    <Minimize className="h-3.5 w-3.5" />
                    <span>Exit Fullscreen</span>
                  </>
                ) : (
                  <>
                    <Maximize className="h-3.5 w-3.5" />
                    <span>Fullscreen</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleClose}
              aria-label="Exit expanded focus mode"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 px-3 py-1.5 text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              <span>Minimize</span>
            </button>
          </div>
        </header>

        {/* Main Stage */}
        <main className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center flex-1 my-auto">
          {/* Left/Center Hero: Timer Ring, Mode, Task Linker & Controls */}
          <section
            aria-label="Focus timer sanctuary controls"
            className="lg:col-span-7 rounded-3xl border border-slate-200/80 dark:border-white/[0.08] bg-white/90 dark:bg-surface-900/85 backdrop-blur-xl p-5 sm:p-6 flex flex-col items-center text-center gap-4 sourai-card min-w-0"
          >
            {timer.lastCompletionBanner && (
              <div
                role="status"
                className="w-full max-w-lg flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200 text-left"
              >
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  <span>{timer.lastCompletionBanner}</span>
                </span>
                <button
                  type="button"
                  onClick={timer.dismissBanner}
                  aria-label="Dismiss completion banner"
                  className="rounded p-0.5 hover:bg-emerald-500/20"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Mode Selector or Locked Active Mode Badge */}
            {!isTimerActive ? (
              <div className="w-full flex flex-col items-center gap-2">
                <div
                  role="tablist"
                  aria-label="Sanctuary timer mode"
                  className="flex flex-wrap items-center justify-center gap-1.5"
                >
                  {FOCUS_MODE_OPTIONS.map((opt) => {
                    const selected = timer.mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => timer.selectMode(opt.id)}
                        title={opt.shortHint}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold whitespace-nowrap transition-all ${
                          selected
                            ? "border-accent bg-accent text-white shadow-sm"
                            : "border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-surface-850 text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                {timer.mode === "custom" && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                      <span>Minutes:</span>
                      <input
                        type="number"
                        min={1}
                        max={240}
                        value={timer.customMinutes}
                        onChange={(e) =>
                          timer.setCustomMinutes(
                            Number.parseInt(e.target.value, 10)
                          )
                        }
                        aria-label="Sanctuary custom timer minutes"
                        className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1 text-xs font-semibold text-slate-900 dark:text-white tabular-nums focus:border-accent focus:outline-none"
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-1">
                      {CUSTOM_DURATION_PRESETS.map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => timer.setCustomMinutes(mins)}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-semibold tabular-nums transition-colors ${
                            timer.customMinutes === mins
                              ? "border-accent bg-accent/15 text-accent"
                              : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-600 dark:text-slate-300 hover:border-accent/50"
                          }`}
                        >
                          {mins}m
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/90 dark:bg-surface-850/90 px-3.5 py-1 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {getFocusModeLabel(timer.mode)}
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-500 dark:text-slate-400">
                  {timer.status === "paused"
                    ? "Paused"
                    : isSprintOvertime
                      ? "Overtime"
                      : isBreak
                        ? "Rest & Reset"
                        : "Session Locked"}
                </span>
              </div>
            )}

            {/* Large Radial Timer Ring */}
            <div className="my-2 sm:my-4 scale-105 sm:scale-[1.2] transition-transform">
              <TimerRing
                clockDisplay={clockDisplay}
                progressPct={countdownProgressPct}
                phaseText={phaseBadge.text}
                phaseClassName={phaseBadge.className}
                isRunning={isRunning}
                isPaused={timer.status === "paused"}
                isBreak={isBreak}
                isOvertime={isSprintOvertime}
                isSprint={timer.mode === "sprint_50"}
                isStopwatch={timer.mode === "stopwatch"}
                subLabel={timer.label}
              />
            </div>

            {isSprintOvertime && (
              <p className="text-xs font-medium text-amber-600 dark:text-amber-300">
                50m target elapsed — finish when ready to log overtime.
              </p>
            )}

            {/* Linked Task / Goal Badges + Session Label & Selectors */}
            <div className="w-full max-w-lg space-y-2.5 text-left">
              {(linkedTask || linkedGoal) && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {linkedTask && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-[11px] font-semibold text-accent max-w-full">
                      <CheckCircle2 className="h-3 w-3 shrink-0" />
                      <span className="truncate max-w-[220px]">
                        {linkedTask.title}
                      </span>
                    </span>
                  )}
                  {linkedGoal && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 max-w-full">
                      <Target className="h-3 w-3 shrink-0" />
                      <span className="truncate max-w-[220px]">
                        {linkedGoal.title}
                      </span>
                    </span>
                  )}
                </div>
              )}

              <input
                type="text"
                value={timer.label}
                onChange={(e) => timer.setLabel(e.target.value)}
                placeholder="What are you focusing on? (optional label)"
                aria-label="Sanctuary focus session label"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-950/80 px-3.5 py-2 text-xs sm:text-sm text-center text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-accent focus:outline-none"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={
                    timer.linkedTaskId !== null
                      ? String(timer.linkedTaskId)
                      : ""
                  }
                  onChange={(e) => handleTaskSelect(e.target.value)}
                  aria-label="Link sanctuary timer to task"
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-950/80 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-accent focus:outline-none min-w-0"
                >
                  <option value="">No linked task</option>
                  {selectableTasks.map((task) => (
                    <option key={task.id} value={String(task.id)}>
                      {task.title}
                      {task.is_sprint_50 || task.timebox_minutes
                        ? " (50m)"
                        : ""}
                    </option>
                  ))}
                </select>

                <select
                  value={
                    timer.linkedGoalId !== null
                      ? String(timer.linkedGoalId)
                      : ""
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    timer.setLinkedGoalId(
                      val ? Number.parseInt(val, 10) : null
                    );
                  }}
                  disabled={selectableGoals.length === 0}
                  aria-label="Link sanctuary timer to goal"
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-950/80 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-accent focus:outline-none disabled:opacity-55 min-w-0"
                >
                  <option value="">
                    {goals.length === 0
                      ? "No goals yet"
                      : selectableGoals.length === 0
                        ? "No active goals"
                        : "No linked goal"}
                  </option>
                  {selectableGoals.map((goal) => (
                    <option key={goal.id} value={String(goal.id)}>
                      {goal.title}
                      {goal.is_sprint_50 || goal.timebox_minutes === 50
                        ? " (50m)"
                        : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Primary Action Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {timer.status === "idle" && (
                <button
                  type="button"
                  disabled={timer.saving}
                  onClick={timer.start}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-accent px-6 py-3 text-sm font-semibold text-white shadow-sm hover:opacity-95 transition-opacity disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  <span>
                    {timer.mode === "office_50_10"
                      ? "Start Office Block"
                      : timer.mode === "sprint_50"
                        ? "Start 50m Sprint"
                        : "Start Focus"}
                  </span>
                </button>
              )}

              {isBreak && isTimerActive && (
                <>
                  {timer.status === "running" ? (
                    <button
                      type="button"
                      onClick={timer.pause}
                      className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-850 px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:border-accent/50"
                    >
                      <Pause className="h-4 w-4" />
                      <span>Pause Break</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={timer.resume}
                      className="inline-flex items-center justify-center gap-2 rounded-2xl bg-accent px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:opacity-95"
                    >
                      <Play className="h-4 w-4" />
                      <span>Resume Break</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={timer.skipBreak}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-500 transition-colors"
                  >
                    <SkipForward className="h-4 w-4" />
                    <span>Skip Break &amp; Ready Next Cycle</span>
                  </button>

                  <button
                    type="button"
                    onClick={timer.reset}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-850 px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-rose-500 transition-colors"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Reset</span>
                  </button>
                </>
              )}

              {!isBreak &&
                (timer.status === "running" || timer.status === "overtime") && (
                  <>
                    <button
                      type="button"
                      onClick={timer.pause}
                      className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-850 px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:border-accent/50"
                    >
                      <Pause className="h-4 w-4" />
                      <span>Pause</span>
                    </button>

                    {renderCompletionActions("Complete & Log", false)}

                    <button
                      type="button"
                      disabled={timer.saving}
                      onClick={timer.reset}
                      className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-850 px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-rose-500 transition-colors disabled:opacity-50"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>Reset</span>
                    </button>
                  </>
                )}

              {!isBreak && timer.status === "paused" && (
                <>
                  <button
                    type="button"
                    onClick={timer.resume}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-accent px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:opacity-95"
                  >
                    <Play className="h-4 w-4" />
                    <span>Resume</span>
                  </button>

                  {renderCompletionActions("Finish & Log", true)}

                  <button
                    type="button"
                    disabled={timer.saving}
                    onClick={timer.reset}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-850 px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-rose-500 transition-colors disabled:opacity-50"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Discard / Reset</span>
                  </button>
                </>
              )}
            </div>
          </section>

          {/* Right Soundscape Panel */}
          <aside
            aria-label="Ambient Soundscape Mixer"
            className="lg:col-span-5 rounded-3xl border border-slate-200/80 dark:border-white/[0.08] bg-white/90 dark:bg-surface-900/85 backdrop-blur-xl p-4 sm:p-5 sourai-card min-w-0 self-stretch flex flex-col justify-center"
          >
            <SoundscapeMixer sound={sound} />
          </aside>
        </main>
      </div>
    </div>
  );
}
