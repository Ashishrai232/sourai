import { useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Sparkles,
  Timer,
} from "lucide-react";
import { ApiError } from "../api/client";
import type {
  StarterTemplatePack,
  TemplateApplyResult,
  TemplateEntityCounts,
} from "../types/sourai";

export interface StarterTemplatesCardProps {
  packs: StarterTemplatePack[];
  loading?: boolean;
  onApplyTemplates: (opts: {
    pack_ids?: string[];
    apply_all?: boolean;
  }) => Promise<TemplateApplyResult>;
  onRefresh?: () => Promise<void> | void;
}

const COUNT_FIELDS: ReadonlyArray<{
  key: keyof TemplateEntityCounts;
  singular: string;
  plural: string;
}> = [
  { key: "habits", singular: "habit", plural: "habits" },
  { key: "goals", singular: "goal", plural: "goals" },
  { key: "milestones", singular: "milestone", plural: "milestones" },
  { key: "tasks", singular: "task", plural: "tasks" },
  { key: "books", singular: "book", plural: "books" },
  { key: "wants", singular: "want", plural: "wants" },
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

function getPackIcon(iconName: string) {
  switch (iconName) {
    case "timer":
      return Timer;
    case "book-open":
      return BookOpen;
    case "sparkles":
    default:
      return Sparkles;
  }
}

function formatCountPills(counts: TemplateEntityCounts): string[] {
  const pills: string[] = [];
  for (const field of COUNT_FIELDS) {
    const val = counts[field.key];
    if (typeof val === "number" && val > 0) {
      pills.push(`${val} ${val === 1 ? field.singular : field.plural}`);
    }
  }
  return pills;
}

export function StarterTemplatesCard({
  packs,
  loading = false,
  onApplyTemplates,
  onRefresh,
}: StarterTemplatesCardProps) {
  const [applyingAll, setApplyingAll] = useState(false);
  const [applyingPackId, setApplyingPackId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [applyResult, setApplyResult] = useState<TemplateApplyResult | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  const isBusy = applyingAll || applyingPackId !== null;
  const allApplied = packs.length > 0 && packs.every((pack) => pack.is_applied);
  const appliedCount = packs.filter((pack) => pack.is_applied).length;

  const handleApplyAll = async () => {
    if (isBusy || allApplied || packs.length === 0) {
      return;
    }
    setError(null);
    setApplyResult(null);
    setApplyingAll(true);
    try {
      const result = await onApplyTemplates({ apply_all: true });
      setApplyResult(result);
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          "Failed to apply starter template packs in SQLite."
        )
      );
    } finally {
      setApplyingAll(false);
    }
  };

  const handleApplyPack = async (packId: string) => {
    if (isBusy) {
      return;
    }
    setError(null);
    setApplyResult(null);
    setApplyingPackId(packId);
    try {
      const result = await onApplyTemplates({ pack_ids: [packId] });
      setApplyResult(result);
    } catch (err) {
      setError(
        extractErrorMessage(
          err,
          "Failed to apply starter template pack in SQLite."
        )
      );
    } finally {
      setApplyingPackId(null);
    }
  };

  const handleRefresh = async () => {
    if (!onRefresh || refreshing || isBusy) {
      return;
    }
    setError(null);
    setRefreshing(true);
    try {
      await onRefresh();
    } catch (err) {
      setError(
        extractErrorMessage(err, "Failed to refresh starter template packs.")
      );
    } finally {
      setRefreshing(false);
    }
  };

  const createdDetailPills = applyResult
    ? formatCountPills(applyResult.created)
    : [];

  return (
    <section
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-5"
      aria-labelledby="starter-templates-heading"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <Sparkles className="h-4 w-4 text-accent shrink-0 mt-1" />
          <div className="space-y-0.5 min-w-0">
            <h2
              id="starter-templates-heading"
              className="text-base font-semibold text-slate-900 dark:text-white"
            >
              Starter Self-Grooming &amp; Growth Templates
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Optional curated packs to jumpstart routines, focus sprints, and reading. Fully idempotent — existing items are skipped, so no duplicates are ever created.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {packs.length > 0 && (
            <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
              {appliedCount}/{packs.length} installed
            </span>
          )}
          {onRefresh && (
            <button
              type="button"
              disabled={refreshing || isBusy}
              onClick={() => void handleRefresh()}
              aria-label="Refresh starter templates"
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-850 p-2 text-slate-600 dark:text-slate-300 hover:border-accent/50 hover:text-accent disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
            </button>
          )}
          <button
            type="button"
            disabled={isBusy || allApplied || packs.length === 0 || (loading && packs.length === 0)}
            onClick={() => void handleApplyAll()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-surface-900"
          >
            {applyingAll ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : allApplied ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>
              {applyingAll
                ? "Applying All..."
                : allApplied
                  ? "All Packs Installed"
                  : "Apply All Starter Packs"}
            </span>
          </button>
        </div>
      </div>

      {/* Inline error */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Inline authoritative SQLite result banner */}
      {applyResult && !error && (
        <div
          aria-live="polite"
          className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            <span className="font-semibold tabular-nums">
              {applyResult.created_total}
            </span>{" "}
            {applyResult.created_total === 1 ? "item" : "items"} added,{" "}
            <span className="font-semibold tabular-nums">
              {applyResult.skipped_total}
            </span>{" "}
            already present.
          </span>
          {createdDetailPills.length > 0 && (
            <span className="flex flex-wrap items-center gap-1.5">
              {createdDetailPills.map((pill) => (
                <span
                  key={pill}
                  className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium tabular-nums"
                >
                  +{pill}
                </span>
              ))}
            </span>
          )}
        </div>
      )}

      {/* Loading skeleton */}
      {loading && packs.length === 0 ? (
        <div
          className="grid gap-4 md:grid-cols-3"
          aria-label="Loading starter template packs"
        >
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-850/50 p-4 space-y-3 animate-pulse"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="h-8 w-8 rounded-lg bg-slate-200 dark:bg-slate-700" />
                <div className="h-5 w-16 rounded-full bg-slate-200 dark:bg-slate-700" />
              </div>
              <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-3 w-full rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-3 w-4/5 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="pt-2 h-8 w-full rounded-xl bg-slate-200 dark:bg-slate-700" />
            </div>
          ))}
        </div>
      ) : packs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-surface-850/40 px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          No starter packs loaded yet.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {packs.map((pack) => {
            const Icon = getPackIcon(pack.icon);
            const countPills = formatCountPills(pack.item_counts);
            const visiblePreviews = pack.preview_items.slice(0, 3);
            const remainingCount = Math.max(
              pack.preview_items.length - visiblePreviews.length,
              pack.items_total - visiblePreviews.length,
              0
            );
            const isApplyingThis = applyingPackId === pack.id || applyingAll;
            const isPartial = !pack.is_applied && pack.items_existing > 0;

            return (
              <article
                key={pack.id}
                className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-surface-850/60 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/15 text-accent shrink-0">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  {pack.is_applied ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <Check className="h-3 w-3" />
                      Installed
                    </span>
                  ) : isPartial ? (
                    <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                      {pack.items_existing}/{pack.items_total} present
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Optional
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {pack.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {pack.description}
                  </p>
                </div>

                {countPills.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {countPills.map((label) => (
                      <span
                        key={label}
                        className="rounded-md border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-surface-900 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 tabular-nums"
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                )}

                {visiblePreviews.length > 0 && (
                  <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400 flex-1">
                    {visiblePreviews.map((item, idx) => (
                      <li
                        key={`${pack.id}-${item}-${idx}`}
                        className="flex items-start gap-1.5"
                      >
                        <span
                          className="mt-1.5 h-1 w-1 rounded-full bg-accent shrink-0"
                          aria-hidden="true"
                        />
                        <span className="line-clamp-1">{item}</span>
                      </li>
                    ))}
                    {remainingCount > 0 && (
                      <li className="pl-2.5 font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                        +{remainingCount} more
                      </li>
                    )}
                  </ul>
                )}

                <div className="pt-2 mt-auto">
                  {pack.is_applied ? (
                    <button
                      type="button"
                      disabled
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-not-allowed"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Installed</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleApplyPack(pack.id)}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-accent hover:text-accent disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      {isApplyingThis ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-accent" />
                      )}
                      <span>
                        {isApplyingThis
                          ? "Applying..."
                          : isPartial
                            ? "Verify / Fill Missing"
                            : "Apply Pack"}
                      </span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
