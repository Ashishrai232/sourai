import { Clock, Zap } from "lucide-react";

export interface TimerRingProps {
  clockDisplay: string;
  progressPct: number;
  phaseText: string;
  phaseClassName: string;
  isRunning: boolean;
  isPaused: boolean;
  isBreak: boolean;
  isOvertime: boolean;
  isSprint: boolean;
  isStopwatch: boolean;
  subLabel?: string;
}

const SIZE = 152;
const STROKE = 8;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Radial SVG progress ring centerpiece for SOURAI's Focus Timer & Office 50-10 clock.
 */
export function TimerRing({
  clockDisplay,
  progressPct,
  phaseText,
  phaseClassName,
  isRunning,
  isPaused,
  isBreak,
  isOvertime,
  isSprint,
  isStopwatch,
  subLabel,
}: TimerRingProps) {
  const clamped = Math.max(0, Math.min(100, progressPct));
  const visualPct = isStopwatch ? (isRunning ? 100 : 0) : clamped;
  const dashOffset = CIRCUMFERENCE * (1 - visualPct / 100);

  const strokeColor = isOvertime
    ? "#f59e0b"
    : isBreak
      ? "#10b981"
      : "var(--accent)";

  const glowColor = isOvertime
    ? "rgba(245, 158, 11, 0.35)"
    : isBreak
      ? "rgba(16, 185, 129, 0.35)"
      : "rgb(var(--accent-rgb) / 0.38)";

  return (
    <div className="relative flex flex-col items-center justify-center py-0.5">
      {/* Subtle breathing ambient aura while timer is active */}
      {isRunning && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute h-52 w-52 rounded-full blur-2xl animate-sourai-breathe"
          style={{ backgroundColor: glowColor }}
        />
      )}

      <div
        className="relative flex items-center justify-center"
        style={{ width: SIZE, height: SIZE }}
      >
        <svg
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className="-rotate-90 transform"
          aria-hidden="true"
        >
          {/* Base track */}
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            strokeWidth={STROKE}
            className="stroke-slate-200/80 dark:stroke-white/[0.07]"
          />

          {/* Progress arc */}
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke={strokeColor}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            className={
              isStopwatch && isRunning
                ? "transition-all duration-700 opacity-75"
                : "transition-[stroke-dashoffset] duration-500 ease-out"
            }
            style={{
              filter: isRunning ? `drop-shadow(0 0 8px ${glowColor})` : undefined,
            }}
          />
        </svg>

        {/* Centered countdown readout */}
        <div className="absolute inset-4 flex flex-col items-center justify-center text-center px-3">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tracking-wide ${phaseClassName}`}
          >
            {isSprint ? (
              <Zap className="h-3 w-3" />
            ) : (
              <Clock className="h-3 w-3" />
            )}
            <span className="truncate max-w-[130px]">{phaseText}</span>
          </span>

          <div
            aria-live="polite"
            className={`mt-1 font-mono text-[28px] sm:text-3xl font-bold tracking-tight leading-none tabular-nums ${
              isOvertime
                ? "text-amber-500 dark:text-amber-400"
                : isBreak
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-slate-900 dark:text-white"
            }`}
          >
            {clockDisplay}
          </div>

          <span className="mt-2 text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-[155px]">
            {isPaused
              ? "Paused"
              : subLabel?.trim()
                ? subLabel.trim()
                : isStopwatch
                  ? "Elapsed time"
                  : `${clamped}% elapsed`}
          </span>
        </div>
      </div>
    </div>
  );
}
