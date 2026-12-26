import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  Hourglass,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { ApiError } from "../../api/client";
import type {
  Goal,
  Pillar,
  Want,
  WantCreate,
  WantPriority,
  WantsSummary,
  WantStatus,
  WantUpdate,
} from "../../types/sourai";
import { formatCurrencyAmount } from "./WantCard";
import { WANT_CATEGORY_PRESETS, WantFormPanel } from "./WantFormPanel";

export interface WantsViewProps {
  wants: Want[];
  summary: WantsSummary | null;
  pillars: Pillar[];
  goals: Goal[];
  loading: boolean;
  todayDate: string;
  focusedWantId?: number | null;
  onClearFocusedWant?: () => void;
  onRefresh: () => Promise<void> | void;
  onCreateWant: (payload: WantCreate) => Promise<void>;
  onUpdateWant: (id: number, patch: WantUpdate) => Promise<void>;
  onDeleteWant: (id: number) => Promise<void>;
}

type WantStatusTab = "active" | WantStatus | "all";
type PriorityFilter = "all" | WantPriority;

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    return err.message;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

function matchesStatusTab(want: Want, tab: WantStatusTab): boolean {
  if (tab === "all") return true;
  if (tab === "active") {
    return want.status === "waiting" || want.status === "approved";
  }
  return want.status === tab;
}

export function WantsView({
  wants,
  summary,
  pillars,
  goals,
  loading,
  todayDate,
  focusedWantId = null,
  onClearFocusedWant,
  onRefresh,
  onCreateWant,
  onUpdateWant,
  onDeleteWant,
}: WantsViewProps) {
  const [statusTab, setStatusTab] = useState<WantStatusTab>("active");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [pillarFilter, setPillarFilter] = useState<number | "all">("all");
  const [readyOnly, setReadyOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [editingWantId, setEditingWantId] = useState<number | null>(null);
  const [busyWantId, setBusyWantId] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Ensure a SuggestionBar-focused want is always visible regardless of prior filters.
  useEffect(() => {
    if (focusedWantId === null || focusedWantId === undefined) {
      return;
    }
    const target = wants.find((w) => w.id === focusedWantId);
    if (!target) {
      return;
    }
    if (!matchesStatusTab(target, statusTab)) {
      setStatusTab("all");
    }
    if (
      categoryFilter !== "all" &&
      target.category.trim().toLowerCase() !== categoryFilter.toLowerCase()
    ) {
      setCategoryFilter("all");
    }
    if (priorityFilter !== "all" && target.priority !== priorityFilter) {
      setPriorityFilter("all");
    }
    if (pillarFilter !== "all" && target.pillar_id !== pillarFilter) {
      setPillarFilter("all");
    }
    if (readyOnly && !target.is_ready_to_buy) {
      setReadyOnly(false);
    }
    if (searchQuery.trim() !== "") {
      setSearchQuery("");
    }
  }, [
    focusedWantId,
    wants,
    statusTab,
    categoryFilter,
    priorityFilter,
    pillarFilter,
    readyOnly,
    searchQuery,
  ]);

  const counts = useMemo(() => {
    const waiting =
      summary?.waiting ?? wants.filter((w) => w.status === "waiting").length;
    const approved =
      summary?.approved ?? wants.filter((w) => w.status === "approved").length;
    const purchased =
      summary?.purchased ??
      wants.filter((w) => w.status === "purchased").length;
    const archived =
      summary?.archived ?? wants.filter((w) => w.status === "archived").length;
    const total = summary?.total ?? wants.length;
    const active = waiting + approved;
    const ready =
      summary?.ready_count ?? wants.filter((w) => w.is_ready_to_buy).length;

    const fallbackActiveCost = wants
      .filter(
        (w) =>
          (w.status === "waiting" || w.status === "approved") &&
          w.estimated_cost !== null
      )
      .reduce((acc, w) => acc + (w.estimated_cost ?? 0), 0);

    const activeEstimatedCost =
      summary?.active_estimated_cost ?? fallbackActiveCost;

    const fallbackPurchasedCost = wants
      .filter((w) => w.status === "purchased" && w.estimated_cost !== null)
      .reduce((acc, w) => acc + (w.estimated_cost ?? 0), 0);

    const purchasedCost = summary?.purchased_cost ?? fallbackPurchasedCost;

    return {
      total,
      active,
      waiting,
      approved,
      purchased,
      archived,
      ready,
      activeEstimatedCost,
      purchasedCost,
    };
  }, [summary, wants]);

  const activeCostDisplay = useMemo(() => {
    const activeCurrenciesSet = new Set<string>();
    for (const want of wants) {
      if (
        (want.status === "waiting" || want.status === "approved") &&
        want.estimated_cost !== null &&
        want.estimated_cost !== undefined
      ) {
        const code = (want.currency || "USD").trim().toUpperCase();
        if (code) {
          activeCurrenciesSet.add(code);
        }
      }
    }
    const currencies = Array.from(activeCurrenciesSet);
    const total = counts.activeEstimatedCost;

    if (currencies.length === 0) {
      return {
        primary: formatCurrencyAmount(total, "USD"),
        note: "Add estimated costs to track budget",
        isMixed: false,
      };
    }

    if (currencies.length === 1) {
      const code = currencies[0];
      return {
        primary: formatCurrencyAmount(total, code),
        note: `Estimated across active items (${code})`,
        isMixed: false,
      };
    }

    const isWhole = Math.abs(total - Math.round(total)) < 0.005;
    const rawNumeric = total.toLocaleString("en-US", {
      minimumFractionDigits: isWhole ? 0 : 2,
      maximumFractionDigits: 2,
    });
    return {
      primary: rawNumeric,
      note: `Mixed currencies (${currencies.join(", ")})`,
      isMixed: true,
    };
  }, [wants, counts.activeEstimatedCost]);

  const categoryOptions = useMemo(() => {
    const seen = new Set<string>();
    const presetList: string[] = [];
    for (const preset of WANT_CATEGORY_PRESETS) {
      const key = preset.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        presetList.push(preset);
      }
    }

    const customList: string[] = [];
    for (const want of wants) {
      const trimmed = want.category.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        customList.push(trimmed);
      }
    }
    customList.sort((a, b) => a.localeCompare(b));

    return [...presetList, ...customList];
  }, [wants]);

  const filteredWants = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return wants.filter((want) => {
      if (!matchesStatusTab(want, statusTab)) {
        return false;
      }
      if (
        categoryFilter !== "all" &&
        want.category.trim().toLowerCase() !== categoryFilter.toLowerCase()
      ) {
        return false;
      }
      if (priorityFilter !== "all" && want.priority !== priorityFilter) {
        return false;
      }
      if (pillarFilter !== "all" && want.pillar_id !== pillarFilter) {
        return false;
      }
      if (readyOnly && !want.is_ready_to_buy) {
        return false;
      }
      if (query) {
        const haystack = [
          want.title,
          want.category,
          want.why_note,
          want.reward_goal_title ?? "",
          want.pillar_name ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) {
          return false;
        }
      }
      return true;
    });
  }, [
    wants,
    statusTab,
    categoryFilter,
    priorityFilter,
    pillarFilter,
    readyOnly,
    searchQuery,
  ]);

  const hasActiveFilters =
    statusTab !== "active" ||
    categoryFilter !== "all" ||
    priorityFilter !== "all" ||
    pillarFilter !== "all" ||
    readyOnly ||
    searchQuery.trim() !== "";

  const resetFilters = () => {
    setStatusTab("active");
    setCategoryFilter("all");
    setPriorityFilter("all");
    setPillarFilter("all");
    setReadyOnly(false);
    setSearchQuery("");
  };

  const handleRefreshClick = async () => {
    setActionError(null);
    setRefreshing(true);
    try {
      await onRefresh();
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to refresh wishlist."));
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreateSubmit = async (payload: WantCreate) => {
    setActionError(null);
    await onCreateWant(payload);
    setIsCreateOpen(false);
  };

  const handleEditSubmit = async (wantId: number, payload: WantCreate) => {
    setActionError(null);
    setBusyWantId(wantId);
    try {
      await onUpdateWant(wantId, payload);
      setEditingWantId(null);
    } finally {
      setBusyWantId(null);
    }
  };

  const handleTransitionStatus = async (
    want: Want,
    nextStatus: WantStatus
  ) => {
    setActionError(null);
    setBusyWantId(want.id);
    try {
      const patch: WantUpdate = {
        status: nextStatus,
        purchased_date:
          nextStatus === "purchased"
            ? want.purchased_date || todayDate
            : nextStatus === "waiting" || nextStatus === "approved"
              ? null
              : want.purchased_date,
      };
      await onUpdateWant(want.id, patch);
    } catch (err) {
      setActionError(
        extractErrorMessage(err, "Failed to update wishlist item status.")
      );
    } finally {
      setBusyWantId(null);
    }
  };

  const handleDeleteWant = async (wantId: number) => {
    setActionError(null);
    setBusyWantId(wantId);
    try {
      await onDeleteWant(wantId);
      if (editingWantId === wantId) {
        setEditingWantId(null);
      }
      if (focusedWantId === wantId) {
        onClearFocusedWant?.();
      }
    } catch (err) {
      setActionError(
        extractErrorMessage(err, "Failed to delete wishlist item.")
      );
    } finally {
      setBusyWantId(null);
    }
  };

  const statusTabs: ReadonlyArray<{
    id: WantStatusTab;
    label: string;
    count: number;
  }> = [
    { id: "active", label: "Active (Want & Saved)", count: counts.active },
    { id: "waiting", label: "Want / Cooling Off", count: counts.waiting },
    { id: "approved", label: "Saved For / Ready", count: counts.approved },
    { id: "purchased", label: "Acquired", count: counts.purchased },
    { id: "archived", label: "Skipped", count: counts.archived },
    { id: "all", label: "All", count: counts.total },
  ];

  return (
    <div className="space-y-5">
      {/* Top 4-Card Summary Strip */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-1.5 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Active Wishlist
            </span>
            <Sparkles className="h-4 w-4 text-accent" />
          </div>
          <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {counts.active}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {counts.waiting} cooling off · {counts.approved} saved for
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-1.5 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Ready to Acquire
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {counts.ready}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Cooling-off &amp; reward goal conditions met
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-1.5 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Active Total Cost
            </span>
            <Coins className="h-4 w-4 text-amber-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {activeCostDisplay.primary}
            </p>
            {activeCostDisplay.isMixed && (
              <span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                Mixed
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {activeCostDisplay.note}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-1.5 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Acquired / Mindful Skips
            </span>
            <ShoppingBag className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {counts.purchased}
            </p>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
              acquired · {counts.archived} skipped
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Impulse buys avoided count as intentional wins
          </p>
        </div>
      </div>

      {/* Filters & Controls Bar */}
      <section className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-3.5 sourai-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Status tabs */}
          <div
            role="tablist"
            aria-label="Filter wants by status"
            className="flex flex-wrap items-center gap-1.5"
          >
            {statusTabs.map((tab) => {
              const active = statusTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "border-accent bg-accent text-white shadow-sm"
                      : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-slate-200/80 dark:bg-surface-900 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Refresh & Primary Add Want CTA */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRefreshClick()}
              disabled={loading || refreshing}
              aria-label="Refresh wishlist"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-accent disabled:opacity-50 transition-colors"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  loading || refreshing ? "animate-spin" : ""
                }`}
              />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActionError(null);
                setEditingWantId(null);
                setIsCreateOpen((prev) => !prev);
              }}
              aria-expanded={isCreateOpen}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 transition-opacity"
            >
              <Plus className="h-4 w-4" />
              <span>Add Want</span>
              {isCreateOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 dark:border-slate-800/80 pt-3">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-slate-400 mr-1">
            <Tag className="h-3 w-3" />
            Category
          </span>
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            aria-pressed={categoryFilter === "all"}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
              categoryFilter === "all"
                ? "border-accent bg-accent/15 text-accent"
                : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
            }`}
          >
            All Categories
          </button>
          {categoryOptions.map((cat) => {
            const active = categoryFilter.toLowerCase() === cat.toLowerCase();
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(active ? "all" : cat)}
                aria-pressed={active}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-accent bg-accent/15 text-accent"
                    : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Priority, Ready Now toggle, Pillar, and Search */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 dark:border-slate-800/80 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Priority segmented filter */}
            <div
              role="group"
              aria-label="Filter by priority"
              className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 p-0.5"
            >
              {(
                [
                  { value: "all", label: "All Priority" },
                  { value: "high", label: "High" },
                  { value: "medium", label: "Medium" },
                  { value: "low", label: "Low" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPriorityFilter(opt.value)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    priorityFilter === opt.value
                      ? "bg-white dark:bg-surface-900 text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Ready Now toggle chip */}
            <button
              type="button"
              onClick={() => setReadyOnly((prev) => !prev)}
              aria-pressed={readyOnly}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                readyOnly
                  ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 text-slate-600 dark:text-slate-300 hover:border-emerald-500/40"
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Ready Now</span>
            </button>

            {pillars.length > 0 && (
              <select
                aria-label="Filter wants by pillar"
                value={pillarFilter === "all" ? "all" : String(pillarFilter)}
                onChange={(e) =>
                  setPillarFilter(
                    e.target.value === "all" ? "all" : Number(e.target.value)
                  )
                }
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 focus:border-accent focus:outline-none"
              >
                <option value="all">All Pillars</option>
                {pillars.map((pillar) => (
                  <option key={pillar.id} value={String(pillar.id)}>
                    {pillar.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Search input */}
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, category, why..."
              aria-label="Search wishlist items"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        {/* Collapsible Create Form */}
        {isCreateOpen && (
          <div className="pt-1">
            <WantFormPanel
              mode="create"
              pillars={pillars}
              goals={goals}
              todayDate={todayDate}
              onSubmit={handleCreateSubmit}
              onCancel={() => setIsCreateOpen(false)}
            />
          </div>
        )}
      </section>

      {/* Inline Error Alert Banner */}
      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Dismiss wishlist error"
            className="rounded-md p-1 hover:bg-rose-500/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Initial Loading State */}
      {loading && wants.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-8 text-center">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Loading your intentional wishlist...
          </p>
        </section>
      ) : null}

      {/* Zero-State when no wants exist */}
      {wants.length === 0 && !loading ? (
        <section className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-surface-900 p-8 text-center space-y-3">
          <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/15 text-accent">
            <Sparkles className="h-5 w-5" />
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Practice Intentional Spending with Cooling-Off Windows
          </h3>
          <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Park wants with a 7, 14, or 30-day cooling-off date, capture why
            they matter, and optionally link a Goal so completing meaningful
            work unlocks your reward.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                setEditingWantId(null);
                setIsCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 transition-opacity"
            >
              <Plus className="h-4 w-4" />
              <span>Add Your First Want</span>
            </button>
          </div>
        </section>
      ) : null}

      {/* Filtered Empty State */}
      {wants.length > 0 && filteredWants.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-6 text-center space-y-2">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No wishlist items match your active filters.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/10 transition-colors"
            >
              Reset Filters
            </button>
          )}
        </section>
      ) : null}

      {/* Wants 5-Column Ledger Table */}
      {filteredWants.length > 0 && (
        <section
          aria-label="Intentional Wants Ledger"
          className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 backdrop-blur-md overflow-hidden sourai-card"
        >
          {/* Ledger Column Header */}
          <div className="hidden md:grid grid-cols-12 items-center px-5 py-3 border-b border-slate-200/80 dark:border-white/[0.06] bg-slate-50/90 dark:bg-surface-850/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <div className="col-span-4">Item &amp; Category</div>
            <div className="col-span-2">Cooling-Off</div>
            <div className="col-span-3">Goal-Reward Unlock</div>
            <div className="col-span-1 text-right">Cost</div>
            <div className="col-span-2 text-right">Workflow</div>
          </div>

          {filteredWants.map((want) => {
            if (editingWantId === want.id) {
              return (
                <div
                  key={want.id}
                  className="p-4 border-b border-slate-100 dark:border-white/[0.05]"
                >
                  <WantFormPanel
                    mode="edit"
                    initialWant={want}
                    pillars={pillars}
                    goals={goals}
                    todayDate={todayDate}
                    submitting={busyWantId === want.id}
                    onSubmit={(payload) => handleEditSubmit(want.id, payload)}
                    onCancel={() => setEditingWantId(null)}
                  />
                </div>
              );
            }

            const isBusy = busyWantId === want.id;
            const isPurchased = want.status === "purchased";
            const isArchived = want.status === "archived";
            const coolingLeft = want.cooling_off_days_left ?? 0;

            return (
              <div
                key={want.id}
                data-want-id={want.id}
                className={`grid grid-cols-1 md:grid-cols-12 items-center gap-3 px-5 py-3.5 border-b border-slate-100 dark:border-white/[0.05] last:border-b-0 transition-colors hover:bg-slate-50/50 dark:hover:bg-white/[0.015] ${
                  focusedWantId === want.id ? "bg-accent/5 ring-1 ring-inset ring-accent/40" : ""
                } ${isArchived ? "opacity-75" : ""}`}
              >
                {/* Item & Category */}
                <div className="md:col-span-4 min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-sm font-semibold truncate ${
                        isPurchased
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-slate-900 dark:text-white"
                      }`}
                    >
                      {want.title}
                    </span>
                    {focusedWantId === want.id && onClearFocusedWant && (
                      <button
                        type="button"
                        onClick={onClearFocusedWant}
                        aria-label="Clear focused highlight"
                        className="text-accent hover:opacity-80"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">
                      {want.pillar_name ? `${want.pillar_name} · ` : ""}
                      {want.category || "General"}
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setActionError(null);
                        setIsCreateOpen(false);
                        setEditingWantId(want.id);
                      }}
                      aria-label={`Edit ${want.title}`}
                      className="text-slate-400 hover:text-accent transition-colors"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDeleteWant(want.id)}
                      aria-label={`Delete ${want.title}`}
                      className="text-slate-400 hover:text-rose-500 transition-colors"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {/* Cooling-Off Badge */}
                <div className="md:col-span-2">
                  {isPurchased || isArchived ? (
                    <span className="inline-flex items-center rounded-full border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-surface-850 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {want.purchased_date
                        ? `Acquired ${want.purchased_date}`
                        : "Closed"}
                    </span>
                  ) : !want.is_cooling_off_complete && coolingLeft > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                      <Hourglass className="h-3 w-3" />
                      {coolingLeft}d cooling off
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      Ready to Buy
                    </span>
                  )}
                </div>

                {/* Goal-Reward Unlock */}
                <div className="md:col-span-3 flex items-center gap-1.5 text-xs min-w-0">
                  {want.reward_goal_id ? (
                    want.is_reward_unlocked ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 truncate">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          Unlocked · {want.reward_goal_title}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 truncate">
                        <Lock className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {want.reward_goal_title}
                        </span>
                      </span>
                    )
                  ) : (
                    <span className="text-slate-500 dark:text-slate-400">
                      No goal lock · Timer only
                    </span>
                  )}
                </div>

                {/* Cost */}
                <div className="md:col-span-1 md:text-right font-mono text-xs font-semibold text-slate-900 dark:text-white tabular-nums">
                  {want.estimated_cost !== null
                    ? formatCurrencyAmount(want.estimated_cost, want.currency)
                    : "—"}
                </div>

                {/* Workflow Action */}
                <div className="md:col-span-2 flex items-center md:justify-end gap-1.5">
                  {isPurchased ? (
                    <span className="inline-flex items-center rounded-lg border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      Purchased
                    </span>
                  ) : isArchived ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleTransitionStatus(want, "waiting")}
                      className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-surface-850 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-accent"
                    >
                      Restore
                    </button>
                  ) : want.is_ready_to_buy || want.status === "approved" ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleTransitionStatus(want, "purchased")
                      }
                      className="rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                      Mark Purchased
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleTransitionStatus(want, "approved")
                      }
                      className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors disabled:opacity-50"
                    >
                      Waiting
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
