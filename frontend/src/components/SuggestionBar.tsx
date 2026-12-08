import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import type { SectionId, SuggestionItem } from "../types/sourai";

export interface SuggestionBarProps {
  section: SectionId;
  suggestions: SuggestionItem[];
  loading: boolean;
  onAction: (targetSection: SectionId) => void;
  onActionItem?: (item: SuggestionItem) => void;
}

const SECTION_LABELS: Record<SectionId, string> = {
  today: "Today",
  habits: "Habits & Grooming",
  goals: "Goals",
  bookshelf: "Bookshelf",
  wants: "Wants",
  progress: "Progress",
  settings: "Settings",
};

const PRIORITY_STYLES: Record<SuggestionItem["priority"], string> = {
  high: "border-rose-500/30 bg-rose-500/15 text-rose-600 dark:text-rose-300",
  medium:
    "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  low: "border-slate-400/30 bg-slate-500/15 text-slate-600 dark:text-slate-300",
};

const MAX_VISIBLE = 2;

export function SuggestionBar({
  section,
  suggestions,
  loading,
  onAction,
  onActionItem,
}: SuggestionBarProps) {
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [offset, setOffset] = useState<number>(0);

  const visibleSuggestions = useMemo(
    () => suggestions.filter((item) => !dismissedIds.includes(item.id)),
    [suggestions, dismissedIds]
  );

  useEffect(() => {
    setOffset(0);
  }, [section]);

  useEffect(() => {
    const maxOffset = Math.max(0, visibleSuggestions.length - MAX_VISIBLE);
    if (offset > maxOffset) {
      setOffset(maxOffset);
    }
  }, [offset, visibleSuggestions.length]);

  const maxOffset = Math.max(0, visibleSuggestions.length - MAX_VISIBLE);
  const safeOffset = Math.min(offset, maxOffset);
  const displayed = visibleSuggestions.slice(
    safeOffset,
    safeOffset + MAX_VISIBLE
  );
  const canSwitch = visibleSuggestions.length > MAX_VISIBLE;

  const handleDismiss = (id: string) => {
    setDismissedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleRestoreSection = () => {
    const sectionIds = new Set(suggestions.map((item) => item.id));
    setDismissedIds((prev) => prev.filter((id) => !sectionIds.has(id)));
    setOffset(0);
  };

  const handlePrev = () => {
    setOffset((prev) => (prev <= 0 ? maxOffset : prev - 1));
  };

  const handleNext = () => {
    setOffset((prev) => (prev >= maxOffset ? 0 : prev + 1));
  };

  return (
    <section
      aria-label="SOURAI Suggestions"
      className="rounded-xl border border-accent/25 bg-accent/10 px-4 py-3 transition-colors"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="h-4 w-4 shrink-0 text-accent" />
          <h2 className="text-xs sm:text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
            SOURAI Suggestions
          </h2>
          <span className="rounded-full bg-accent/15 border border-accent/25 px-2 py-0.5 text-[11px] font-medium text-accent">
            {SECTION_LABELS[section]}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {canSwitch && (
            <div className="flex items-center gap-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mr-1">
                {safeOffset + 1}–{safeOffset + displayed.length} of{" "}
                {visibleSuggestions.length}
              </span>
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous suggestions"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white/80 dark:bg-surface-900/80 text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-accent transition-colors"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next suggestions"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white/80 dark:bg-surface-900/80 text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-accent transition-colors"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {suggestions.length > 0 && visibleSuggestions.length === 0 && (
            <button
              type="button"
              onClick={handleRestoreSection}
              className="inline-flex items-center gap-1 rounded-lg border border-accent/30 bg-white/80 dark:bg-surface-900/80 px-2.5 py-1 text-[11px] font-medium text-accent hover:bg-accent/15 transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
              Show dismissed
            </button>
          )}
        </div>
      </div>

      {loading && suggestions.length === 0 ? (
        <div
          className="grid gap-3 md:grid-cols-2"
          aria-busy="true"
          aria-label="Loading local suggestions"
        >
          {[0, 1].map((slot) => (
            <div
              key={slot}
              className="h-24 rounded-xl border border-slate-200/70 dark:border-slate-800/80 bg-white/60 dark:bg-surface-900/60 animate-pulse p-3"
            >
              <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800 mb-2" />
              <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-800 mb-2" />
              <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      ) : displayed.length > 0 ? (
        <div
          className={`grid gap-3 ${
            displayed.length > 1 ? "md:grid-cols-2" : "grid-cols-1"
          }`}
        >
          {displayed.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-surface-900/95 px-3.5 py-3 shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-accent truncate">
                      {item.badge}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${PRIORITY_STYLES[item.priority]}`}
                    >
                      {item.priority}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDismiss(item.id)}
                    aria-label={`Dismiss suggestion: ${item.title}`}
                    title="Dismiss for this session"
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-surface-800 dark:hover:text-slate-200 transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <h3 className="text-sm font-medium text-slate-900 dark:text-white leading-snug">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  {item.description}
                </p>
              </div>

              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    onActionItem
                      ? onActionItem(item)
                      : onAction(item.action_section)
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <span>{item.action_label}</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-600 dark:text-slate-300 py-1">
          {suggestions.length > 0
            ? "Suggestions hidden for this session. Use “Show dismissed” above anytime."
            : "No active local suggestions right now — local rule engine stands ready."}
        </p>
      )}
    </section>
  );
}
