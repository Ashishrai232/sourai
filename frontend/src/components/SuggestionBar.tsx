import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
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

const PRIORITY_DOT: Record<SuggestionItem["priority"], string> = {
  high: "bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.75)]",
  medium: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.65)]",
  low: "bg-emerald-400",
};

const PRIORITY_STYLES: Record<SuggestionItem["priority"], string> = {
  high: "border-rose-500/30 bg-rose-500/12 text-rose-600 dark:text-rose-300",
  medium:
    "border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-300",
  low: "border-slate-400/30 bg-slate-500/12 text-slate-600 dark:text-slate-300",
};

export function SuggestionBar({
  section,
  suggestions,
  loading,
  onAction,
  onActionItem,
}: SuggestionBarProps) {
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [expanded, setExpanded] = useState<boolean>(false);

  const visibleSuggestions = useMemo(
    () => suggestions.filter((item) => !dismissedIds.includes(item.id)),
    [suggestions, dismissedIds]
  );

  useEffect(() => {
    setActiveIndex(0);
    setExpanded(false);
  }, [section]);

  useEffect(() => {
    if (visibleSuggestions.length === 0) {
      setActiveIndex(0);
      return;
    }
    if (activeIndex >= visibleSuggestions.length) {
      setActiveIndex(0);
    }
  }, [activeIndex, visibleSuggestions.length]);

  const safeIndex =
    visibleSuggestions.length > 0
      ? Math.min(activeIndex, visibleSuggestions.length - 1)
      : 0;
  const activeItem = visibleSuggestions[safeIndex] ?? null;
  const canStep = visibleSuggestions.length > 1;

  const handleDismiss = (id: string) => {
    setDismissedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleRestoreSection = () => {
    const sectionIds = new Set(suggestions.map((item) => item.id));
    setDismissedIds((prev) => prev.filter((id) => !sectionIds.has(id)));
    setActiveIndex(0);
  };

  const handlePrev = () => {
    if (visibleSuggestions.length === 0) return;
    setActiveIndex((prev) =>
      prev <= 0 ? visibleSuggestions.length - 1 : prev - 1
    );
  };

  const handleNext = () => {
    if (visibleSuggestions.length === 0) return;
    setActiveIndex((prev) =>
      prev >= visibleSuggestions.length - 1 ? 0 : prev + 1
    );
  };

  const triggerAction = (item: SuggestionItem) => {
    if (onActionItem) {
      onActionItem(item);
    } else {
      onAction(item.action_section);
    }
  };

  return (
    <section
      aria-label="SOURAI Suggestions"
      className="rounded-xl border border-slate-200/75 dark:border-white/[0.06] bg-white/65 dark:bg-surface-900/55 backdrop-blur-md px-3.5 py-2 transition-all"
    >
      {loading && suggestions.length === 0 ? (
        <div
          className="flex items-center justify-between gap-3 py-0.5 animate-pulse"
          aria-busy="true"
          aria-label="Loading local suggestions"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="h-6 w-6 rounded-lg bg-accent/15 shrink-0" />
            <div className="h-3.5 w-56 max-w-full rounded bg-slate-200 dark:bg-surface-800" />
          </div>
          <div className="h-7 w-24 rounded-lg bg-slate-200 dark:bg-surface-800 shrink-0" />
        </div>
      ) : activeItem ? (
        <>
          {/* Compact Responsive Coach Strip */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
            <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
              <span
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent/12 text-accent border border-accent/20 mt-0.5 sm:mt-0"
                aria-hidden="true"
              >
                <Sparkles className="h-3.5 w-3.5" />
              </span>

              <span
                className={`h-2 w-2 shrink-0 rounded-full mt-2 sm:mt-0 ${PRIORITY_DOT[activeItem.priority]}`}
                title={`${activeItem.priority} priority`}
              />

              <span className="hidden sm:inline-flex shrink-0 items-center rounded-md bg-accent/10 border border-accent/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent">
                {activeItem.badge}
              </span>

              <p className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 leading-snug line-clamp-2 lg:truncate min-w-0 flex-1">
                {activeItem.title}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => triggerAction(activeItem)}
                className="inline-flex items-center gap-1 rounded-xl bg-accent/12 hover:bg-accent/20 border border-accent/25 px-2.5 py-1 text-xs font-semibold text-accent transition-colors"
              >
                <span>{activeItem.action_label}</span>
                <ArrowRight className="h-3 w-3" />
              </button>

              {canStep && (
                <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-surface-850/80 p-0.5">
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label="Previous suggestions"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:text-accent transition-colors"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <span className="px-1 text-[10px] font-mono font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    {safeIndex + 1}/{visibleSuggestions.length}
                  </span>
                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label="Next suggestions"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:text-accent transition-colors"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                aria-expanded={expanded}
                aria-label={
                  expanded
                    ? "Collapse suggestion details"
                    : "Expand suggestion details"
                }
                title={expanded ? "Hide details" : "View all suggestions"}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-slate-400 hover:border-slate-200 dark:hover:border-white/[0.08] hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
              >
                {expanded ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => handleDismiss(activeItem.id)}
                aria-label={`Dismiss suggestion: ${activeItem.title}`}
                title="Dismiss for this session"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-slate-200 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Expandable Multi-Suggestion Drawer */}
          {expanded && (
            <div className="mt-2.5 pt-2.5 border-t border-slate-200/70 dark:border-white/[0.06] grid gap-2.5 md:grid-cols-2">
              {visibleSuggestions.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/75 dark:bg-surface-950/55 px-3.5 py-2.5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-accent truncate">
                          {item.badge}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${PRIORITY_STYLES[item.priority]}`}
                        >
                          {item.priority}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDismiss(item.id)}
                        aria-label={`Dismiss suggestion: ${item.title}`}
                        className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                    <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => triggerAction(item)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                    >
                      <span>{item.action_label}</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="flex items-center justify-between gap-2 py-0.5">
          <span className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Sparkles className="h-3.5 w-3.5 text-accent/70" />
            <span>
              {suggestions.length > 0
                ? "Suggestions hidden for this session."
                : "No active suggestions right now — SOURAI coach stands ready."}
            </span>
          </span>
          {suggestions.length > 0 && visibleSuggestions.length === 0 && (
            <button
              type="button"
              onClick={handleRestoreSection}
              className="inline-flex items-center gap-1 rounded-lg border border-accent/25 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent hover:bg-accent/15 transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
              Show dismissed
            </button>
          )}
        </div>
      )}
    </section>
  );
}
