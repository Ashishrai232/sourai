import { ArrowUpRight, Check, Pause, Play, SkipForward } from "lucide-react";
import type { FocusTimerController } from "../hooks/useFocusTimer";

export interface MiniTimerBarProps {
  timer: FocusTimerController;
  onOpenToday: () => void;
}

function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getPhaseTitle(timer: FocusTimerController): string {
  if (timer.mode === "office_50_10") {
    return timer.phase === "break" ? "Office Break" : "Office Work";
  }
  if (timer.mode === "sprint_50") {
    return timer.status === "overtime" ? "Overtime" : "50m Sprint";
  }
  if (timer.mode === "pomodoro") {
    return timer.phase === "break" ? "Pomodoro Break" : "Pomodoro";
  }
  if (timer.mode === "custom") {
    return "Custom Focus";
  }
  return "Stopwatch";
}

export function MiniTimerBar({ timer, onOpenToday }: MiniTimerBarProps) {
  if (timer.status === "idle") {
    return null;
  }

  const isRunning = timer.status === "running" || timer.status === "overtime";
  const isOvertime =
    timer.mode === "sprint_50" && timer.status === "overtime";
  const isBreak = timer.phase === "break";

  const timeText =
    timer.mode === "stopwatch"
      ? formatMmSs(timer.elapsedSeconds)
      : isOvertime
        ? `+${formatMmSs(timer.overtimeSeconds)}`
        : formatMmSs(timer.remainingSeconds);

  const phaseTitle = getPhaseTitle(timer);
  const activeLabel = timer.label.trim() || "Focus session";

  const containerClasses = isOvertime
    ? "border-amber-500/45 bg-amber-500/10"
    : isBreak
      ? "border-emerald-500/40 bg-emerald-500/10"
      : "border-accent/40 bg-accent/10";

  const dotClasses = isOvertime
    ? "bg-amber-500 animate-pulse"
    : isBreak
      ? `bg-emerald-500 ${isRunning ? "animate-pulse" : ""}`
      : isRunning
        ? "bg-accent animate-pulse"
        : "bg-slate-400";

  return (
    <div
      role="region"
      aria-label="Active focus timer bar"
      className={`rounded-2xl border px-3.5 py-2.5 shadow-sm backdrop-blur-sm transition-colors ${containerClasses}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Status indicator, countdown, phase & label */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClasses}`}
            aria-hidden="true"
          />

          <span
            className={`font-mono text-sm sm:text-base font-bold tracking-tight tabular-nums shrink-0 ${
              isOvertime
                ? "text-amber-600 dark:text-amber-300"
                : isBreak
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-slate-900 dark:text-white"
            }`}
          >
            {timeText}
          </span>

          <span className="inline-flex items-center rounded-full border border-slate-300/70 dark:border-slate-700 bg-white/80 dark:bg-surface-900/80 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 shrink-0">
            {phaseTitle}
            {timer.status === "paused" ? " · Paused" : ""}
          </span>

          <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate min-w-0">
            {activeLabel}
          </span>
        </div>

        {/* Right: Quick controls */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {timer.status === "paused" ? (
            <button
              type="button"
              onClick={timer.resume}
              aria-label="Resume timer"
              className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-white hover:opacity-95 transition-opacity"
            >
              <Play className="h-3 w-3" />
              <span>Resume</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={timer.pause}
              aria-label="Pause timer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent transition-colors"
            >
              <Pause className="h-3 w-3" />
              <span>Pause</span>
            </button>
          )}

          <button
            type="button"
            disabled={timer.saving}
            onClick={() => void timer.completeNow()}
            aria-label={isBreak ? "Skip break" : "Complete timer session"}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors disabled:opacity-50"
          >
            {isBreak ? (
              <SkipForward className="h-3 w-3" />
            ) : (
              <Check className="h-3 w-3" />
            )}
            <span>
              {timer.saving ? "Saving..." : isBreak ? "Skip Break" : "Complete"}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenToday}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent transition-colors"
          >
            <span>Back to Today</span>
            <ArrowUpRight className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}
