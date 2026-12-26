import { useMemo, useState } from "react";
import {
  AlertCircle,
  Bell,
  BellOff,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Headphones,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Settings as SettingsIcon,
  SkipForward,
  Sparkles,
  Square,
  Target,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { ApiError } from "../api/client";
import type { AmbientSoundController } from "../hooks/useAmbientSound";
import type { FocusTimerController } from "../hooks/useFocusTimer";
import type {
  FocusSession,
  FocusSessionMode,
  GoalSummary,
  OfficeSummary,
  Settings,
  Task,
} from "../types/sourai";
import { SoundscapeMixer } from "./timer/SoundscapeMixer";
import { TimerRing } from "./timer/TimerRing";

export interface FocusTimerPanelProps {
  timer: FocusTimerController;
  sound?: AmbientSoundController;
  settings: Settings | null;
  officeSummary: OfficeSummary | null;
  tasks: Task[];
  goals: GoalSummary[];
  recentSessions: FocusSession[];
  onToggleBrowserNotifications: (enabled: boolean) => Promise<void>;
  onDeleteSession?: (sessionId: number) => Promise<void>;
  onNavigateSettings: () => void;
  onExpandFocus?: () => void;
}

export interface FocusModeOption {
  id: FocusSessionMode;
  label: string;
  shortHint: string;
}

export const FOCUS_MODE_OPTIONS: FocusModeOption[] = [
  { id: "office_50_10", label: "Office 50-10", shortHint: "50m / 10m" },
  { id: "sprint_50", label: "50m Sprint", shortHint: "1h goal" },
  { id: "pomodoro", label: "Pomodoro", shortHint: "25m / 5m" },
  { id: "custom", label: "Custom", shortHint: "1–240m" },
  { id: "stopwatch", label: "Stopwatch", shortHint: "Count up" },
];

export const CUSTOM_DURATION_PRESETS = [15, 30, 45, 90];

export function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatSessionTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return "";
  }
  return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function getFocusModeLabel(mode: FocusSessionMode): string {
  switch (mode) {
    case "office_50_10":
      return "Office 50-10";
    case "sprint_50":
      return "50m Sprint";
    case "pomodoro":
      return "Pomodoro";
    case "custom":
      return "Custom";
    case "stopwatch":
      return "Stopwatch";
  }
}

export function getTimerPhaseBadge(
  timer: Pick<FocusTimerController, "mode" | "phase" | "status" | "customMinutes">,
  officeWorkMinutes: number,
  officeBreakMinutes: number
): { text: string; className: string } {
  if (timer.mode === "office_50_10") {
    return timer.phase === "break"
      ? {
          text: `Office Break (${officeBreakMinutes}m)`,
          className:
            "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
        }
      : {
          text: `Office Work (${officeWorkMinutes}m)`,
          className: "border-accent/30 bg-accent/15 text-accent",
        };
  }
  if (timer.mode === "sprint_50") {
    return timer.status === "overtime"
      ? {
          text: "Sprint Overtime",
          className:
            "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300",
        }
      : {
          text: "50m Sprint · 1h Goal",
          className: "border-accent/30 bg-accent/15 text-accent",
        };
  }
  if (timer.mode === "pomodoro") {
    return timer.phase === "break"
      ? {
          text: "Pomodoro Break (5m)",
          className:
            "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
        }
      : {
          text: "Pomodoro Focus (25m)",
          className: "border-accent/30 bg-accent/15 text-accent",
        };
  }
  if (timer.mode === "custom") {
    return {
      text: `Custom (${timer.customMinutes}m)`,
      className: "border-accent/30 bg-accent/15 text-accent",
    };
  }
  return {
    text: "Stopwatch",
    className:
      "border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 text-slate-700 dark:text-slate-200",
  };
}

export function getTimerClockDisplay(
  timer: Pick<
    FocusTimerController,
    "mode" | "status" | "elapsedSeconds" | "overtimeSeconds" | "remainingSeconds"
  >
): string {
  if (timer.mode === "stopwatch") {
    return formatMmSs(timer.elapsedSeconds);
  }
  if (timer.mode === "sprint_50" && timer.status === "overtime") {
    return `+${formatMmSs(timer.overtimeSeconds)}`;
  }
  return formatMmSs(timer.remainingSeconds);
}

export function getCountdownProgressPct(
  timer: Pick<
    FocusTimerController,
    "mode" | "plannedSeconds" | "elapsedSeconds" | "status"
  >
): number {
  if (timer.mode === "stopwatch" || timer.plannedSeconds <= 0) {
    return 0;
  }
  if (timer.status === "overtime") {
    return 100;
  }
  return Math.min(
    100,
    Math.max(
      0,
      Math.round((timer.elapsedSeconds / timer.plannedSeconds) * 100)
    )
  );
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    return err.message;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

export function FocusTimerPanel({
  timer,
  sound,
  settings,
  officeSummary,
  tasks,
  goals,
  recentSessions,
  onToggleBrowserNotifications,
  onDeleteSession,
  onNavigateSettings,
  onExpandFocus,
}: FocusTimerPanelProps) {
  const [togglingAlerts, setTogglingAlerts] = useState<boolean>(false);
  const [alertNotice, setAlertNotice] = useState<string | null>(null);
  const [soundscapeOpen, setSoundscapeOpen] = useState<boolean>(false);
  const [sessionsExpanded, setSessionsExpanded] = useState<boolean>(false);
  const [deletingSessionId, setDeletingSessionId] = useState<number | null>(
    null
  );
  const [panelError, setPanelError] = useState<string | null>(null);

  const isTimerActive = timer.status !== "idle";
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
  const officeTargetHours =
    officeSummary?.target_hours ?? settings?.office_target_hours ?? 5;
  const targetCycles = Math.max(
    1,
    officeSummary?.target_cycles ?? officeTargetHours
  );
  const completedCycles = officeSummary?.completed_cycles ?? 0;
  const targetWorkMinutes =
    officeSummary?.target_work_minutes ?? targetCycles * officeWorkMinutes;
  const loggedWorkMinutes = officeSummary?.logged_work_minutes ?? 0;
  const isTargetMet = officeSummary?.is_target_met ?? false;
  const reminderMessage =
    officeSummary?.reminder_message ??
    `${completedCycles}/${targetCycles} Office cycles done today — ${targetWorkMinutes - loggedWorkMinutes}m remaining`;

  const alertsEnabled = Boolean(settings?.office_notifications_enabled);

  const selectableTasks = useMemo(() => {
    return tasks.filter(
      (task) => !task.is_completed || task.id === timer.linkedTaskId
    );
  }, [tasks, timer.linkedTaskId]);

  const selectableGoals = useMemo(() => {
    return goals.filter(
      (goal) => goal.status === "active" || goal.id === timer.linkedGoalId
    );
  }, [goals, timer.linkedGoalId]);

  const totalSessionMinutesToday = useMemo(() => {
    return recentSessions.reduce(
      (sum, session) => sum + (session.actual_minutes || 0),
      0
    );
  }, [recentSessions]);

  const handleToggleAlerts = async () => {
    setAlertNotice(null);
    setPanelError(null);
    setTogglingAlerts(true);
    try {
      if (alertsEnabled) {
        await onToggleBrowserNotifications(false);
        return;
      }

      const permission = await timer.requestNotificationPermission();
      await onToggleBrowserNotifications(true);
      if (permission === "denied") {
        setAlertNotice(
          "Browser permission is blocked in site settings — in-app Office 50-10 reminders remain active."
        );
      } else if (permission === "unsupported") {
        setAlertNotice(
          "Browser Notifications API is unavailable here — in-app Office 50-10 reminders remain active."
        );
      }
    } catch (err) {
      setPanelError(
        extractErrorMessage(err, "Could not update notification settings.")
      );
    } finally {
      setTogglingAlerts(false);
    }
  };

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

  const handleDeleteSessionClick = async (sessionId: number) => {
    if (!onDeleteSession) {
      return;
    }
    setPanelError(null);
    setDeletingSessionId(sessionId);
    try {
      await onDeleteSession(sessionId);
    } catch (err) {
      setPanelError(
        extractErrorMessage(err, "Could not delete focus session.")
      );
    } finally {
      setDeletingSessionId(null);
    }
  };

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

  const renderCompletionActions = (defaultLabel: string, isPausedState: boolean) => {
    const sprintBtnClass = `inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors disabled:opacity-50 ${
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
            <CheckCircle2 className="h-3.5 w-3.5" />
          ) : (
            <Zap className="h-3.5 w-3.5" />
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
            <Zap className="h-3.5 w-3.5" />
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
            className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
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
        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-500 transition-colors disabled:opacity-50"
      >
        {isPausedState ? (
          <CheckCircle2 className="h-3.5 w-3.5" />
        ) : (
          <Square className="h-3.5 w-3.5" />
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

  return (
    <section
      aria-label="Focus Timer & Office 50-10"
      className="h-full rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 backdrop-blur-md p-3.5 sm:p-4 flex flex-col justify-between gap-2.5 sourai-card"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Timer className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
              Focus Timer &amp; Office 50-10
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {officeTargetHours}h daily Office cadence ({officeWorkMinutes}m/
              {officeBreakMinutes}m) &amp; 50m sprints
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onExpandFocus && (
            <button
              type="button"
              onClick={onExpandFocus}
              aria-label="Expand Focus Mode"
              title="Open Focus Sanctuary (F)"
              className="inline-flex items-center gap-1.5 rounded-xl border border-accent/35 bg-accent/10 px-2.5 py-1.5 text-xs font-semibold text-accent hover:bg-accent/15 transition-colors"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span>Expand Focus</span>
            </button>
          )}

          <button
            type="button"
            onClick={onNavigateSettings}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent transition-colors"
          >
            <SettingsIcon className="h-3.5 w-3.5" />
            <span>Tune Cadence</span>
          </button>
        </div>
      </div>

      {/* Mode selector pills */}
      <div className="space-y-1.5">
        <div
          role="tablist"
          aria-label="Focus timer mode"
          className="flex flex-wrap items-center gap-1.5"
        >
          {FOCUS_MODE_OPTIONS.map((opt) => {
            const selected = timer.mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={selected}
                disabled={isTimerActive && !selected}
                onClick={() => timer.selectMode(opt.id)}
                title={opt.shortHint}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-all ${
                  selected
                    ? "border-accent bg-accent text-white shadow-sm"
                    : "border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-surface-850 text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-slate-900 dark:hover:text-white"
                } disabled:opacity-45 disabled:cursor-not-allowed`}
              >
                <span>{opt.label}</span>
                <span
                  className={`hidden 2xl:inline text-[10px] font-mono ${
                    selected ? "text-white/80" : "text-slate-400 dark:text-slate-500"
                  }`}
                >
                  {opt.shortHint}
                </span>
              </button>
            );
          })}
        </div>

        {isTimerActive && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Active timer locked to{" "}
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {getFocusModeLabel(timer.mode)}
            </span>{" "}
            — complete or reset to switch modes.
          </p>
        )}
      </div>

      {panelError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{panelError}</span>
          </span>
          <button
            type="button"
            onClick={() => setPanelError(null)}
            aria-label="Dismiss timer error"
            className="rounded p-0.5 hover:bg-rose-500/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {timer.lastCompletionBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200"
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

      {/* Main Hero: Radial Clock on Left + Office Cycle Strip, Linkers & Actions on Right */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.06] bg-gradient-to-b from-slate-50/90 to-white dark:from-surface-950/70 dark:to-surface-900/60 p-3 sm:p-3.5">
        <div className="flex flex-col md:flex-row md:items-center gap-4">
          <div className="shrink-0 flex flex-col items-center text-center space-y-1.5">
            <TimerRing
              clockDisplay={clockDisplay}
              progressPct={countdownProgressPct}
              phaseText={phaseBadge.text}
              phaseClassName={phaseBadge.className}
              isRunning={timer.status === "running" || timer.status === "overtime"}
              isPaused={timer.status === "paused"}
              isBreak={timer.phase === "break"}
              isOvertime={
                timer.mode === "sprint_50" && timer.status === "overtime"
              }
              isSprint={timer.mode === "sprint_50"}
              isStopwatch={timer.mode === "stopwatch"}
              subLabel={timer.label}
            />

            {timer.mode === "sprint_50" && timer.status === "overtime" && (
              <p className="text-xs font-medium text-amber-600 dark:text-amber-300">
                50m target elapsed — finish when ready to log overtime.
              </p>
            )}
          </div>

          <div className="flex-1 space-y-3 min-w-0">
            {/* Compact Office 50-10 Cycle Tracker (REQ-17) */}
            {timer.mode === "office_50_10" ? (
              <div
                aria-label="Office 50-10 daily progress"
                className="rounded-xl border border-slate-200/90 dark:border-white/[0.07] bg-white/80 dark:bg-surface-900/80 p-3 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <Briefcase className="h-3.5 w-3.5 text-accent shrink-0" />
                    {officeTargetHours}-Hour Office 50-10 Cycle
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                    {completedCycles}/{targetCycles} cycles · {loggedWorkMinutes}/
                    {targetWorkMinutes}m
                  </span>
                </div>

                <div
                  className="grid gap-1.5"
                  style={{
                    gridTemplateColumns: `repeat(${targetCycles}, minmax(0, 1fr))`,
                  }}
                  aria-label={`Office cycles progress: ${completedCycles} of ${targetCycles}`}
                >
                  {Array.from({ length: targetCycles }).map((_, idx) => {
                    const isDone = idx < completedCycles;
                    const isInProgress =
                      !isDone &&
                      idx === completedCycles &&
                      timer.mode === "office_50_10" &&
                      timer.phase === "work" &&
                      timer.status !== "idle";
                    return (
                      <div
                        key={idx}
                        title={`Hour ${idx + 1} (${officeWorkMinutes}m)`}
                        className={`flex items-center justify-center rounded-lg border py-1 text-[10px] font-mono font-semibold transition-all ${
                          isDone
                            ? isTargetMet
                              ? "border-emerald-500/40 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                              : "border-accent/40 bg-accent/18 text-accent"
                            : isInProgress
                              ? "border-accent/50 bg-accent/10 text-accent animate-pulse"
                              : "border-slate-200/80 dark:border-white/[0.06] bg-slate-50/70 dark:bg-surface-850/70 text-slate-400 dark:text-slate-500"
                        }`}
                      >
                        C{idx + 1} · {officeWorkMinutes}m
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400 leading-snug flex-1 min-w-[160px]">
                    {reminderMessage}
                  </span>
                  <button
                    type="button"
                    disabled={togglingAlerts}
                    onClick={() => void handleToggleAlerts()}
                    aria-pressed={alertsEnabled}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors shrink-0 ${
                      alertsEnabled
                        ? "border-accent/40 bg-accent/12 text-accent"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-accent/50"
                    }`}
                  >
                    {alertsEnabled ? (
                      <Bell className="h-3 w-3" />
                    ) : (
                      <BellOff className="h-3 w-3" />
                    )}
                    <span>
                      {togglingAlerts
                        ? "Saving..."
                        : alertsEnabled
                          ? "Alerts On"
                          : "Alerts Off"}
                    </span>
                  </button>
                </div>
                {alertNotice && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    {alertNotice}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-surface-900/70 px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 tabular-nums">
                  <Briefcase className="h-3.5 w-3.5 text-accent" />
                  <span>
                    Office 50-10:{" "}
                    <strong className="text-slate-900 dark:text-white">
                      {completedCycles}/{targetCycles} cycles
                    </strong>{" "}
                    ({loggedWorkMinutes}/{targetWorkMinutes}m)
                  </span>
                </span>
                {!isTimerActive && (
                  <button
                    type="button"
                    onClick={() => timer.selectMode("office_50_10")}
                    className="font-semibold text-accent hover:underline"
                  >
                    Switch to Office
                  </button>
                )}
              </div>
            )}

            {/* Custom duration selector */}
            {timer.mode === "custom" && timer.status === "idle" && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <span>Minutes:</span>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={timer.customMinutes}
                    onChange={(e) =>
                      timer.setCustomMinutes(Number.parseInt(e.target.value, 10))
                    }
                    aria-label="Custom timer minutes"
                    className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1 text-xs font-semibold text-slate-900 dark:text-white tabular-nums focus:border-accent focus:outline-none"
                  />
                </label>
                <div className="flex items-center gap-1">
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

            {/* Task & Goal Linker */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={timer.label}
                onChange={(e) => timer.setLabel(e.target.value)}
                placeholder="Focus session label (optional)..."
                aria-label="Focus session label"
                className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-accent focus:outline-none"
              />

              <select
                value={
                  timer.linkedTaskId !== null ? String(timer.linkedTaskId) : ""
                }
                onChange={(e) => handleTaskSelect(e.target.value)}
                aria-label="Link focus timer to task"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-accent focus:outline-none min-w-0"
              >
                <option value="">No linked task</option>
                {selectableTasks.map((task) => (
                  <option key={task.id} value={String(task.id)}>
                    {task.title}
                    {task.is_sprint_50 || task.timebox_minutes ? " (50m)" : ""}
                  </option>
                ))}
              </select>

              <select
                value={
                  timer.linkedGoalId !== null ? String(timer.linkedGoalId) : ""
                }
                onChange={(e) => {
                  const val = e.target.value;
                  timer.setLinkedGoalId(val ? Number.parseInt(val, 10) : null);
                }}
                disabled={selectableGoals.length === 0}
                aria-label="Link focus timer to goal"
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-accent focus:outline-none disabled:opacity-55 min-w-0"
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

            {/* Action controls */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {timer.status === "idle" && (
            <button
              type="button"
              disabled={timer.saving}
              onClick={timer.start}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:opacity-95 transition-opacity disabled:opacity-50"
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

          {timer.phase === "break" && timer.status !== "idle" && (
            <>
              {timer.status === "running" ? (
                <button
                  type="button"
                  onClick={timer.pause}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-accent/50"
                >
                  <Pause className="h-3.5 w-3.5" />
                  <span>Pause Break</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={timer.resume}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Resume Break</span>
                </button>
              )}

              <button
                type="button"
                onClick={timer.skipBreak}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors"
              >
                <SkipForward className="h-3.5 w-3.5" />
                <span>Skip Break &amp; Ready Next Cycle</span>
              </button>

              <button
                type="button"
                onClick={timer.reset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-500"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            </>
          )}

          {timer.phase === "work" &&
            (timer.status === "running" || timer.status === "overtime") && (
              <>
                <button
                  type="button"
                  onClick={timer.pause}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-accent/50"
                >
                  <Pause className="h-3.5 w-3.5" />
                  <span>Pause</span>
                </button>

                {renderCompletionActions("Complete & Log", false)}

                <button
                  type="button"
                  disabled={timer.saving}
                  onClick={timer.reset}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-500 disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              </>
            )}

          {timer.phase === "work" && timer.status === "paused" && (
            <>
              <button
                type="button"
                onClick={timer.resume}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Resume</span>
              </button>

              {renderCompletionActions("Finish & Log", true)}

              <button
                type="button"
                disabled={timer.saving}
                onClick={timer.reset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-500 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Discard / Reset</span>
              </button>
            </>
          )}
            </div>
          </div>
        </div>
      </div>

      {/* Compact Ambient Soundscape Drawer */}
      {sound && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-surface-850/50">
          <div className="flex items-center justify-between gap-2 px-3.5 py-2">
            <button
              type="button"
              onClick={() => setSoundscapeOpen((prev) => !prev)}
              aria-expanded={soundscapeOpen}
              className="flex flex-1 items-center gap-2 min-w-0 text-left py-0.5"
            >
              <Headphones className="h-3.5 w-3.5 text-accent shrink-0" />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                Ambient Soundscape
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums shrink-0 ${
                  sound.isPlaying
                    ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                    : sound.muted && sound.activeCount > 0
                      ? "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300"
                      : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-500 dark:text-slate-400"
                }`}
              >
                {sound.isPlaying
                  ? `${sound.activeCount} active`
                  : sound.muted && sound.activeCount > 0
                    ? `Muted (${sound.activeCount})`
                    : "Off"}
              </span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {sound.activeCount > 0 && (
                <button
                  type="button"
                  onClick={sound.toggleMute}
                  aria-label={
                    sound.muted ? "Unmute ambient sounds" : "Mute ambient sounds"
                  }
                  title={sound.muted ? "Unmute sounds" : "Mute sounds"}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-600 dark:text-slate-300 hover:border-accent/50 hover:text-accent transition-colors"
                >
                  {sound.muted ? (
                    <VolumeX className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setSoundscapeOpen((prev) => !prev)}
                aria-label={
                  soundscapeOpen
                    ? "Collapse ambient soundscape"
                    : "Expand ambient soundscape"
                }
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
              >
                {soundscapeOpen ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {soundscapeOpen && (
            <div className="border-t border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <SoundscapeMixer sound={sound} compact />
            </div>
          )}
        </div>
      )}

      {/* Today's Logged Focus Sessions */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-surface-850/50">
        <button
          type="button"
          onClick={() => setSessionsExpanded((prev) => !prev)}
          aria-expanded={sessionsExpanded}
          className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="h-3.5 w-3.5 text-accent shrink-0" />
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Today&apos;s Logged Focus Sessions
            </span>
            <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
              {recentSessions.length} · {totalSessionMinutesToday}m
            </span>
          </div>
          {sessionsExpanded ? (
            <ChevronUp className="h-4 w-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
          )}
        </button>

        {sessionsExpanded && (
          <div className="border-t border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
            {recentSessions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-1">
                No focus blocks logged yet today. Start an Office 50-10 cycle or
                50m sprint above.
              </p>
            ) : (
              <ul className="space-y-1.5" aria-label="Logged focus sessions">
                {recentSessions.map((session) => {
                  const sessionTitle =
                    session.label.trim() ||
                    session.task_title ||
                    session.goal_title ||
                    `${getFocusModeLabel(session.mode)} Session`;
                  const durationLabel =
                    session.actual_minutes > 0
                      ? `${session.actual_minutes}m`
                      : `${session.actual_seconds}s`;
                  const startedClock = formatSessionTime(session.started_at);
                  const isDeleting = deletingSessionId === session.id;

                  return (
                    <li
                      key={session.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-surface-900 px-2.5 py-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                          {getFocusModeLabel(session.mode)}
                        </span>

                        <span className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[200px]">
                          {sessionTitle}
                        </span>

                        {session.goal_title && (
                          <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <Target className="h-3 w-3 text-accent" />
                            <span className="truncate max-w-[110px]">
                              {session.goal_title}
                            </span>
                          </span>
                        )}

                        {session.is_office_cycle &&
                          session.office_cycle_number !== null && (
                            <span className="rounded-full border border-accent/30 bg-accent/10 px-1.5 py-0.5 text-[10px] font-semibold text-accent tabular-nums">
                              Office #{session.office_cycle_number}
                            </span>
                          )}

                        {session.beat_timebox && (
                          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            Beat 50m ⚡
                          </span>
                        )}

                        {session.status === "interrupted" && (
                          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                            Interrupted
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                          {durationLabel}
                        </span>
                        {startedClock && (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                            {startedClock}
                          </span>
                        )}
                        {onDeleteSession && (
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() =>
                              void handleDeleteSessionClick(session.id)
                            }
                            aria-label={`Delete focus session ${sessionTitle}`}
                            className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 transition-colors disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
