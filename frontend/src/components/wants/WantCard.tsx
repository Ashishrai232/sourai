import { useEffect, useRef, useState } from "react";
import {
  Archive,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Gift,
  Pencil,
  Quote,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Tag,
  Target,
  Trash2,
  X,
} from "lucide-react";
import type {
  GoalStatus,
  Want,
  WantPriority,
  WantStatus,
} from "../../types/sourai";

const PRIORITY_META: Record<
  WantPriority,
  { label: string; badgeClass: string }
> = {
  high: {
    label: "High",
    badgeClass:
      "border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300",
  },
  medium: {
    label: "Medium",
    badgeClass:
      "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300",
  },
  low: {
    label: "Low",
    badgeClass:
      "border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 text-slate-600 dark:text-slate-300",
  },
};

const STATUS_META: Record<
  WantStatus,
  { label: string; badgeClass: string }
> = {
  waiting: {
    label: "Cooling Off / Want",
    badgeClass:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  approved: {
    label: "Saved For / Ready",
    badgeClass:
      "border-accent/35 bg-accent/15 text-accent",
  },
  purchased: {
    label: "Acquired",
    badgeClass:
      "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  },
  archived: {
    label: "Skipped",
    badgeClass:
      "border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 text-slate-500 dark:text-slate-400",
  },
};

const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  active: "In Progress",
  completed: "Completed",
  paused: "Paused",
  archived: "Archived",
};

export function formatCurrencyAmount(amount: number, currency: string): string {
  const code = (currency || "USD").trim().toUpperCase();
  const isWhole = Math.abs(amount - Math.round(amount)) < 0.005;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: isWhole ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    const formattedNumber = amount.toLocaleString("en-US", {
      minimumFractionDigits: isWhole ? 0 : 2,
      maximumFractionDigits: 2,
    });
    return `${code} ${formattedNumber}`;
  }
}

export interface WantCardProps {
  want: Want;
  isFocused?: boolean;
  busy?: boolean;
  onClearFocus?: () => void;
  onTransitionStatus: (
    want: Want,
    nextStatus: WantStatus
  ) => Promise<void> | void;
  onEdit: (want: Want) => void;
  onDelete: (id: number) => Promise<void> | void;
}

export function WantCard({
  want,
  isFocused = false,
  busy = false,
  onClearFocus,
  onTransitionStatus,
  onEdit,
  onDelete,
}: WantCardProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isFocused && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [isFocused]);

  const priorityMeta = PRIORITY_META[want.priority];
  const statusMeta = STATUS_META[want.status];

  const isActiveWant =
    want.status === "waiting" || want.status === "approved";

  const formattedCost =
    want.estimated_cost !== null && want.estimated_cost !== undefined
      ? formatCurrencyAmount(want.estimated_cost, want.currency)
      : null;
  const currencyCode = (want.currency || "USD").trim().toUpperCase();
  const showCurrencySuffix =
    formattedCost !== null &&
    !formattedCost.toUpperCase().includes(currencyCode);

  const rewardGoalStatusLabel = want.reward_goal_status
    ? GOAL_STATUS_LABELS[want.reward_goal_status]
    : "In Progress";

  const handleConfirmDelete = async () => {
    await onDelete(want.id);
    setConfirmingDelete(false);
  };

  return (
    <article
      ref={cardRef}
      data-want-id={want.id}
      className={`rounded-2xl border bg-white/90 dark:bg-surface-900/85 backdrop-blur-md p-4 sm:p-5 flex flex-col justify-between gap-4 transition-all sourai-card ${
        isFocused
          ? "border-accent ring-2 ring-accent/70 shadow-lg shadow-accent/10"
          : want.is_reward_unlocked
            ? "border-emerald-500/45 shadow-[0_0_24px_-8px_rgba(16,185,129,0.4)]"
            : "border-slate-200/80 dark:border-white/[0.07] hover:border-slate-300 dark:hover:border-white/[0.14]"
      } ${want.status === "archived" ? "opacity-80" : ""}`}
    >
      <div className="space-y-3">
        {/* Focus callout when navigated from SuggestionBar */}
        {isFocused && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/30 bg-accent/10 px-3 py-1.5 text-xs text-accent">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Sparkles className="h-3.5 w-3.5" />
              Suggested item in focus
            </span>
            {onClearFocus && (
              <button
                type="button"
                onClick={onClearFocus}
                aria-label="Clear focused wishlist highlight"
                className="rounded-md p-0.5 hover:bg-accent/15"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Top header: Title, Cost, Edit/Delete */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <h3 className="text-base font-semibold leading-snug text-slate-900 dark:text-white break-words">
              {want.title}
            </h3>

            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${priorityMeta.badgeClass}`}
              >
                {priorityMeta.label} Priority
              </span>

              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </span>

              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                <Tag className="h-3 w-3 text-slate-400" />
                {want.category || "General"}
              </span>

              {want.pillar_name && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{
                      backgroundColor: want.pillar_color || "#6366f1",
                    }}
                    aria-hidden="true"
                  />
                  <span>{want.pillar_name}</span>
                </span>
              )}
            </div>
          </div>

          {/* Cost + Edit/Delete */}
          <div className="flex flex-col items-end gap-2 shrink-0">
            {formattedCost !== null ? (
              <div className="inline-flex items-baseline gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1 text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                <span>{formattedCost}</span>
                {showCurrencySuffix && (
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                    {currencyCode}
                  </span>
                )}
              </div>
            ) : (
              <span className="rounded-xl border border-slate-200/80 dark:border-slate-800 px-2 py-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                No cost set
              </span>
            )}
          </div>
        </div>

        {/* Cooling-off & Ready-to-buy & Reward Goal indicators */}
        <div className="flex flex-wrap items-center gap-2">
          {isActiveWant && want.cooling_off_date && (
            <>
              {want.cooling_off_days_left !== null &&
              want.cooling_off_days_left > 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300 tabular-nums">
                  <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Cooling off: {want.cooling_off_days_left}d left (until{" "}
                    {want.cooling_off_date})
                  </span>
                </span>
              ) : want.is_cooling_off_complete ? (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Cooling-off ended · Ready to decide</span>
                </span>
              ) : null}
            </>
          )}

          {want.is_ready_to_buy && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>Ready to Acquire</span>
            </span>
          )}

          {want.status === "purchased" && want.purchased_date && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 tabular-nums">
              <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
              <span>Acquired on {want.purchased_date}</span>
            </span>
          )}

          {want.reward_goal_title && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium ${
                want.is_reward_unlocked
                  ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                  : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 text-slate-700 dark:text-slate-300"
              }`}
            >
              {want.is_reward_unlocked ? (
                <>
                  <Gift className="h-3.5 w-3.5 shrink-0" />
                  <span>Reward Unlocked: {want.reward_goal_title}</span>
                </>
              ) : (
                <>
                  <Target className="h-3.5 w-3.5 shrink-0 text-accent" />
                  <span>
                    Linked Reward Goal: {want.reward_goal_title} (
                    {rewardGoalStatusLabel})
                  </span>
                </>
              )}
            </span>
          )}
        </div>

        {/* Why I Want It */}
        {want.why_note.trim() ? (
          <blockquote className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-850/70 px-3 py-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300 flex items-start gap-2">
            <Quote className="h-3.5 w-3.5 shrink-0 text-slate-400 mt-0.5" />
            <p className="whitespace-pre-line break-words">{want.why_note}</p>
          </blockquote>
        ) : (
          <p className="text-xs italic text-slate-400 dark:text-slate-500">
            No &ldquo;why I want it&rdquo; note yet — edit to capture why this
            matters.
          </p>
        )}
      </div>

      {/* Footer Quick Transitions + Edit/Delete */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {want.status === "waiting" && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onTransitionStatus(want, "approved")}
                className="inline-flex items-center gap-1 rounded-lg border border-accent/35 bg-accent/12 px-2.5 py-1 text-xs font-semibold text-accent hover:bg-accent/20 disabled:opacity-50 transition-colors"
              >
                <ArrowRight className="h-3.5 w-3.5" />
                <span>Move to Saved For</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onTransitionStatus(want, "purchased")}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 transition-colors"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>Mark Acquired</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onTransitionStatus(want, "archived")}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 disabled:opacity-50 transition-colors"
              >
                <Archive className="h-3.5 w-3.5" />
                <span>Skip</span>
              </button>
            </>
          )}

          {want.status === "approved" && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onTransitionStatus(want, "purchased")}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 transition-colors"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>Mark Acquired</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onTransitionStatus(want, "waiting")}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 disabled:opacity-50 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Back to Waiting</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onTransitionStatus(want, "archived")}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 disabled:opacity-50 transition-colors"
              >
                <Archive className="h-3.5 w-3.5" />
                <span>Skip</span>
              </button>
            </>
          )}

          {(want.status === "purchased" || want.status === "archived") && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onTransitionStatus(want, "waiting")}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-accent/40 hover:text-accent disabled:opacity-50 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reopen Want</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => onEdit(want)}
            aria-label={`Edit want ${want.title}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-accent disabled:opacity-50 transition-colors"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Edit</span>
          </button>

          {confirmingDelete ? (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDelete()}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 transition-colors"
              >
                {busy ? "Deleting..." : "Confirm"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmingDelete(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmingDelete(true)}
              aria-label={`Delete want ${want.title}`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:border-rose-500/40 hover:bg-rose-500/10 disabled:opacity-50 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
