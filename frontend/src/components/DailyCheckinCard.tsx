import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  BatteryCharging,
  Check,
  HeartHandshake,
  Save,
  X,
  type LucideIcon,
} from "lucide-react";
import { ApiError } from "../api/client";
import type { DailyCheckin, DailyCheckinUpsert } from "../types/sourai";

export interface DailyCheckinCardProps {
  date: string;
  checkin: DailyCheckin | null;
  recentCheckins?: DailyCheckin[];
  saving: boolean;
  onSaveCheckin: (payload: DailyCheckinUpsert) => Promise<void>;
}

interface ScoreOption {
  score: number;
  label: string;
}

const MOOD_OPTIONS: ScoreOption[] = [
  { score: 1, label: "Low" },
  { score: 2, label: "Tired" },
  { score: 3, label: "Steady" },
  { score: 4, label: "Good" },
  { score: 5, label: "Great" },
];

const ENERGY_OPTIONS: ScoreOption[] = [
  { score: 1, label: "Drained" },
  { score: 2, label: "Low" },
  { score: 3, label: "Moderate" },
  { score: 4, label: "High" },
  { score: 5, label: "Charged" },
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

function formatUpdatedTime(iso: string | undefined): string | null {
  if (!iso) {
    return null;
  }
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return null;
  }
  return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

interface ScoreScaleRowProps {
  title: string;
  icon: LucideIcon;
  options: ScoreOption[];
  selectedScore: number | null;
  disabled: boolean;
  onSelect: (score: number) => void;
}

function ScoreScaleRow({
  title,
  icon: Icon,
  options,
  selectedScore,
  disabled,
  onSelect,
}: ScoreScaleRowProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
          <Icon className="h-3.5 w-3.5 text-accent" />
          <span>{title}</span>
        </span>
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
          {selectedScore !== null ? `${selectedScore}/5` : "Tap to log"}
        </span>
      </div>

      <div
        className="grid grid-cols-5 gap-1.5"
        role="group"
        aria-label={`${title} 1 to 5 selector`}
      >
        {options.map((opt) => {
          const isSelected = selectedScore === opt.score;
          return (
            <button
              key={opt.score}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(opt.score)}
              aria-pressed={isSelected}
              aria-label={`${title} ${opt.score} ${opt.label}`}
              className={`flex flex-col items-center justify-center rounded-xl border px-1 py-2 text-center transition-all min-w-0 ${
                isSelected
                  ? "border-accent bg-accent text-white shadow-sm"
                  : "border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-surface-850 text-slate-700 dark:text-slate-300 hover:border-accent/50 hover:text-accent"
              } disabled:opacity-60`}
            >
              <span className="text-xs font-bold leading-none tabular-nums">
                {opt.score}
              </span>
              <span
                className={`mt-1 text-[10px] font-medium leading-tight tracking-tight whitespace-nowrap ${
                  isSelected
                    ? "text-white/90"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                {opt.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DailyCheckinCard({
  date,
  checkin,
  recentCheckins = [],
  saving,
  onSaveCheckin,
}: DailyCheckinCardProps) {
  const [reflectionDraft, setReflectionDraft] = useState<string>(
    checkin?.reflection ?? ""
  );
  const [noteSaved, setNoteSaved] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setReflectionDraft(checkin?.reflection ?? "");
  }, [checkin?.reflection, date]);

  useEffect(() => {
    setNoteSaved(false);
    setSaveError(null);
  }, [date]);

  const serverReflection = checkin?.reflection ?? "";
  const isNoteUnchanged = reflectionDraft === serverReflection;
  const updatedTimeLabel = formatUpdatedTime(checkin?.updated_at);
  const recentStrip = recentCheckins.slice(0, 5);

  const handleQuickScore = async (payload: DailyCheckinUpsert) => {
    setSaveError(null);
    try {
      await onSaveCheckin(payload);
    } catch (err) {
      setSaveError(
        extractErrorMessage(err, "Failed to save daily check-in.")
      );
    }
  };

  const handleNoteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isNoteUnchanged || saving) {
      return;
    }
    setSaveError(null);
    try {
      await onSaveCheckin({ reflection: reflectionDraft });
      setNoteSaved(true);
    } catch (err) {
      setSaveError(
        extractErrorMessage(err, "Failed to save daily reflection.")
      );
    }
  };

  return (
    <section
      aria-label="Daily Mood and Energy Check-In"
      className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 backdrop-blur-md p-4 sm:p-5 space-y-4 sourai-card"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
            Daily Check-In
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            1-tap mood &amp; energy log for {date}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {checkin ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-accent/25 bg-accent/10 px-2.5 py-0.5 text-[11px] font-semibold text-accent tabular-nums">
              M{checkin.mood_score}/E{checkin.energy_score}
            </span>
          ) : (
            <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Not logged yet
            </span>
          )}
        </div>
      </div>

      {saveError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{saveError}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveError(null)}
            aria-label="Dismiss check-in error"
            className="rounded p-0.5 hover:bg-rose-500/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 1-tap Mood & Energy rows */}
      <div className="space-y-3">
        <ScoreScaleRow
          title="Mood"
          icon={HeartHandshake}
          options={MOOD_OPTIONS}
          selectedScore={checkin?.mood_score ?? null}
          disabled={saving}
          onSelect={(score) => void handleQuickScore({ mood_score: score })}
        />

        <ScoreScaleRow
          title="Energy"
          icon={BatteryCharging}
          options={ENERGY_OPTIONS}
          selectedScore={checkin?.energy_score ?? null}
          disabled={saving}
          onSelect={(score) => void handleQuickScore({ energy_score: score })}
        />
      </div>

      {/* Quick daily reflection */}
      <form onSubmit={(e) => void handleNoteSubmit(e)} className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="daily-checkin-reflection"
            className="text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            Daily Reflection
          </label>
          <span className="text-[11px] text-slate-400 tabular-nums">
            {reflectionDraft.length}/1000
          </span>
        </div>

        <textarea
          id="daily-checkin-reflection"
          rows={2}
          maxLength={1000}
          value={reflectionDraft}
          onChange={(e) => {
            setReflectionDraft(e.target.value);
            setNoteSaved(false);
          }}
          placeholder="Quick note on today's focus, grooming, or mindset..."
          className="w-full resize-y rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-h-[20px]">
            {(noteSaved || (checkin !== null && isNoteUnchanged && serverReflection.length > 0)) && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 tabular-nums">
                <Check className="h-3 w-3" />
                <span>
                  Saved{updatedTimeLabel ? ` · ${updatedTimeLabel}` : ""}
                </span>
              </span>
            )}
            {!noteSaved && !checkin && updatedTimeLabel === null && (
              <span className="text-[11px] text-slate-400">
                Mood/energy taps save immediately.
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={isNoteUnchanged || saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? "Saving..." : "Save Note"}</span>
          </button>
        </div>
      </form>

      {/* Recent check-ins strip */}
      {recentStrip.length > 0 && (
        <div className="border-t border-slate-100 dark:border-slate-800/80 pt-3 space-y-1.5">
          <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Recent Check-Ins
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {recentStrip.map((entry) => {
              const isCurrent = entry.checkin_date === date;
              return (
                <span
                  key={entry.checkin_date}
                  title={
                    entry.reflection
                      ? `${entry.checkin_date}: ${entry.reflection}`
                      : `${entry.checkin_date}: Mood ${entry.mood_score}/5, Energy ${entry.energy_score}/5`
                  }
                  className={`inline-flex items-center rounded-lg border px-2 py-1 text-[11px] font-medium tabular-nums ${
                    isCurrent
                      ? "border-accent/40 bg-accent/15 text-accent"
                      : "border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-surface-850 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {entry.checkin_date.slice(5)} · M{entry.mood_score}/E
                  {entry.energy_score}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
