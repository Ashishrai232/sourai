import { useEffect, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Calendar,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Grid3x3,
  RefreshCw,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { ApiError, api } from "../../api/client";
import type {
  AnalyticsRange,
  AnalyticsResponse,
  MonthlyAnalyticsResponse,
  SectionId,
  ThemeMode,
  YearlyAnalyticsResponse,
} from "../../types/sourai";
import {
  formatPeriodLabel,
  isCurrentPeriod,
  shiftPeriodDate,
} from "./chartUtils";
import { DailyAnalyticsView } from "./DailyAnalyticsView";
import { MonthlyAnalyticsView } from "./MonthlyAnalyticsView";
import { WeeklyAnalyticsView } from "./WeeklyAnalyticsView";
import { YearlyAnalyticsView } from "./YearlyAnalyticsView";

export interface ProgressViewProps {
  range: AnalyticsRange;
  selectedDate: string;
  todayDate: string;
  theme: ThemeMode;
  accentColor: string;
  refreshKey?: number;
  onChangeRange: (range: AnalyticsRange) => void;
  onChangeDate: (date: string) => void;
  onNavigateSection: (section: SectionId) => void;
}

const HORIZON_TABS: Array<{
  id: AnalyticsRange;
  label: string;
  icon: LucideIcon;
}> = [
  { id: "daily", label: "Daily", icon: CalendarDays },
  { id: "weekly", label: "Weekly", icon: BarChart3 },
  { id: "monthly", label: "Monthly", icon: TrendingUp },
  { id: "yearly", label: "Yearly", icon: Grid3x3 },
];

function extractErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    return err.message;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return "Unable to load progress analytics from local SQLite API.";
}

function ProgressSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading progress analytics"
      className="space-y-5"
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 space-y-3 animate-pulse"
          >
            <div className="flex items-center justify-between">
              <div className="h-3 w-24 rounded bg-slate-200 dark:bg-surface-800" />
              <div className="h-4 w-4 rounded bg-slate-200 dark:bg-surface-800" />
            </div>
            <div className="h-7 w-20 rounded bg-slate-200 dark:bg-surface-800" />
            <div className="h-3 w-36 rounded bg-slate-100 dark:bg-surface-850" />
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {[0, 1].map((idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-4 animate-pulse"
          >
            <div className="flex items-center justify-between">
              <div className="h-4 w-40 rounded bg-slate-200 dark:bg-surface-800" />
              <div className="h-4 w-16 rounded bg-slate-100 dark:bg-surface-850" />
            </div>
            <div className="h-56 w-full rounded-xl bg-slate-100 dark:bg-surface-850" />
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-3 animate-pulse">
        <div className="h-4 w-48 rounded bg-slate-200 dark:bg-surface-800" />
        <div className="h-28 w-full rounded-xl bg-slate-100 dark:bg-surface-850" />
      </div>
    </div>
  );
}

/**
 * Unified Progress analytics orchestrator for SOURAI's Daily, Weekly,
 * Monthly, and Yearly chart views with period navigation and drill-downs.
 */
export function ProgressView({
  range,
  selectedDate,
  todayDate,
  theme,
  accentColor,
  refreshKey = 0,
  onChangeRange,
  onChangeDate,
  onNavigateSection,
}: ProgressViewProps) {
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [weeklySupplementary, setWeeklySupplementary] = useState<{
    monthly: MonthlyAnalyticsResponse | null;
    yearly: YearlyAnalyticsResponse | null;
  }>({ monthly: null, yearly: null });
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const primaryPromise = api.getAnalytics(range, selectedDate);
    const supplementaryPromise =
      range === "weekly"
        ? Promise.allSettled([
            api.getAnalytics("monthly", selectedDate),
            api.getAnalytics("yearly", selectedDate),
          ])
        : Promise.resolve(null);

    Promise.all([primaryPromise, supplementaryPromise])
      .then(([res, extra]) => {
        if (!active) return;
        setAnalytics(res);
        if (extra && extra.length === 2) {
          setWeeklySupplementary({
            monthly: extra[0].status === "fulfilled" ? extra[0].value : null,
            yearly: extra[1].status === "fulfilled" ? extra[1].value : null,
          });
        }
      })
      .catch((err) => {
        if (active) {
          setError(extractErrorMessage(err));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [range, selectedDate, refreshKey, reloadNonce]);

  const matchingData =
    analytics !== null && analytics.range === range ? analytics : null;
  const isFreshMatch =
    matchingData !== null && matchingData.date === selectedDate;
  const periodLabel = isFreshMatch
    ? matchingData.period.label
    : formatPeriodLabel(range, selectedDate);
  const isTodayPeriod = isCurrentPeriod(range, selectedDate, todayDate);

  const handleDrillDownToDay = (dayIso: string) => {
    onChangeDate(dayIso);
    onChangeRange("daily");
  };

  const handleDrillDownToMonth = (monthStartIso: string) => {
    onChangeDate(monthStartIso);
    onChangeRange("monthly");
  };

  const renderActiveHorizon = () => {
    if (!matchingData) {
      return null;
    }

    switch (matchingData.range) {
      case "daily":
        return (
          <DailyAnalyticsView
            data={matchingData}
            theme={theme}
            accentColor={accentColor}
            isToday={selectedDate === todayDate}
            onNavigateSection={onNavigateSection}
          />
        );
      case "weekly":
        return (
          <WeeklyAnalyticsView
            data={matchingData}
            theme={theme}
            accentColor={accentColor}
            pillarBalance={weeklySupplementary.monthly?.pillar_balance}
            moodCorrelation={
              weeklySupplementary.monthly?.mood_focus_correlation ?? null
            }
            yearlyAnalytics={weeklySupplementary.yearly}
            onSelectDay={handleDrillDownToDay}
          />
        );
      case "monthly":
        return (
          <MonthlyAnalyticsView
            data={matchingData}
            theme={theme}
            accentColor={accentColor}
            onSelectDay={handleDrillDownToDay}
          />
        );
      case "yearly":
        return (
          <YearlyAnalyticsView
            data={matchingData}
            theme={theme}
            accentColor={accentColor}
            selectedDate={selectedDate}
            onSelectDay={handleDrillDownToDay}
            onSelectMonth={handleDrillDownToMonth}
          />
        );
    }
  };

  return (
    <div className="space-y-5" data-progress-horizon={range}>
      {/* Horizon switcher & period navigation control bar */}
      <section
        aria-label="Progress controls"
        className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 backdrop-blur-md p-4 space-y-3 sourai-card"
      >
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          {/* Horizon segmented tabs */}
          <div
            role="tablist"
            aria-label="Progress time horizons"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 p-1 self-start"
          >
            {HORIZON_TABS.map((tab) => {
              const TabIcon = tab.icon;
              const selected = range === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onChangeRange(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selected
                      ? "bg-accent text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <TabIcon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Period navigation bar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 p-1">
              <button
                type="button"
                aria-label="Previous period"
                title="Previous period"
                onClick={() =>
                  onChangeDate(shiftPeriodDate(range, selectedDate, -1))
                }
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-surface-900 hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <span
                data-testid="progress-period-label"
                className="px-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums whitespace-nowrap"
              >
                {periodLabel}
              </span>

              <button
                type="button"
                aria-label="Next period"
                title="Next period"
                onClick={() =>
                  onChangeDate(shiftPeriodDate(range, selectedDate, 1))
                }
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-surface-900 hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1.5">
              <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <input
                type="date"
                aria-label="Jump to analytics date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) {
                    onChangeDate(e.target.value);
                  }
                }}
                className="min-h-[26px] bg-transparent text-xs font-medium text-slate-800 dark:text-slate-200 tabular-nums focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={isTodayPeriod}
              onClick={() => onChangeDate(todayDate)}
              aria-label="Jump to Today"
              title={
                isTodayPeriod
                  ? "Already viewing the current period"
                  : "Jump to Today"
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                isTodayPeriod
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 cursor-default"
                  : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent"
              }`}
            >
              {isTodayPeriod ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Calendar className="h-3.5 w-3.5" />
              )}
              <span>{isTodayPeriod ? "Today" : "Jump to Today"}</span>
            </button>

            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              disabled={loading}
              aria-label="Refresh analytics"
              title="Refresh analytics"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-accent disabled:opacity-50 transition-colors"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>

        {/* Subtle range bounds + query latency line */}
        {isFreshMatch && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              Window:{" "}
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {matchingData.period.start_date}
              </span>
              {matchingData.period.end_date !== matchingData.period.start_date && (
                <>
                  {" "}
                  →{" "}
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {matchingData.period.end_date}
                  </span>
                </>
              )}
            </span>
            {typeof matchingData.query_ms === "number" && (
              <span className="font-mono tabular-nums">
                Local query · {matchingData.query_ms.toFixed(1)} ms
              </span>
            )}
          </div>
        )}
      </section>

      {/* Error alert */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-800 dark:text-rose-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-rose-500" />
            <div>
              <p className="font-medium">Unable to load {range} analytics</p>
              <p className="text-xs opacity-90 mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 px-3 py-1.5 text-xs font-medium hover:bg-rose-500/15 transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Content / Loading Skeleton */}
      {loading && !matchingData ? (
        <ProgressSkeleton />
      ) : matchingData ? (
        <div
          className={
            loading && !isFreshMatch
              ? "opacity-70 transition-opacity"
              : "transition-opacity"
          }
        >
          {renderActiveHorizon()}
        </div>
      ) : null}
    </div>
  );
}
