import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Database,
  Layers,
  Moon,
  ShoppingBag,
  Sparkles,
  Sun,
  Sunrise,
  Target,
  Timer,
  type LucideIcon,
} from "lucide-react";
import type {
  HealthStatus,
  Pillar,
  SectionId,
  Settings,
} from "../types/sourai";

export interface SectionPreviewProps {
  section: Exclude<SectionId, "settings">;
  pillars: Pillar[];
  settings: Settings | null;
  health: HealthStatus | null;
  onNavigate: (section: SectionId) => void;
}

interface ModuleSpec {
  title: string;
  phaseBadge: string;
  headline: string;
  summary: string;
  icon: LucideIcon;
  tables: string[];
  capabilities: { label: string; detail: string }[];
}

const MODULE_SPECS: Record<
  Exclude<SectionId, "today" | "settings">,
  ModuleSpec
> = {
  habits: {
    title: "Habits & Self-Grooming",
    phaseBadge: "Phase 2 Module",
    headline: "Morning, Afternoon & Evening Self-Grooming Routines",
    summary:
      "1-tap checkoffs grouped by time-of-day blocks with forgiving weekly consistency targets instead of brittle streaks.",
    icon: Sparkles,
    tables: ["habits", "habit_logs"],
    capabilities: [
      {
        label: "Time-Block Grouping",
        detail:
          "Morning, Afternoon, and Evening self-grooming routines tailored to your schedule.",
      },
      {
        label: "Forgiving Weekly Streaks",
        detail:
          "Hit weekly frequency targets (e.g., 5/7 days) with built-in streak freeze protection.",
      },
      {
        label: "Life Pillar Tagging",
        detail:
          "Every habit links to one of your active SQLite Life Pillars for balanced progress graphs.",
      },
    ],
  },
  goals: {
    title: "Goals & 50-Min Sprints",
    phaseBadge: "Phase 3 Module",
    headline: "Pillar Milestones & 1-Hour Goal in 50-Minute Sprints",
    summary:
      "Break multi-week personal goals into measurable milestones and launch 50-minute time-boxed sprints to beat the clock.",
    icon: Target,
    tables: ["goals", "milestones"],
    capabilities: [
      {
        label: "Automatic Milestone Progress",
        detail:
          "Completing sub-milestones rolls completion percentages up cleanly per Life Pillar.",
      },
      {
        label: "50-Min Sprint Time-Boxing",
        detail:
          "Tag 60-minute estimates with a strict 50-minute target and log beat-the-clock wins.",
      },
      {
        label: "Timer Integration",
        detail:
          "Launch any goal or sprint directly into the Focus Timer with session minutes logged.",
      },
    ],
  },
  bookshelf: {
    title: "Reading Bookshelf",
    phaseBadge: "Phase 3 Module",
    headline: "Reading Library, +Pages Logging & Takeaways",
    summary:
      "Track books across To-Read, Reading Now, and Completed states with quick page increments, reading pace, and personal notes.",
    icon: BookOpen,
    tables: ["books"],
    capabilities: [
      {
        label: "Quick +Pages Updates",
        detail:
          "Log daily pages read in seconds with automatic progress bar recalculation.",
      },
      {
        label: "Pace & Momentum",
        detail:
          "See pages-per-day velocity and active reading streak contributions in Progress.",
      },
      {
        label: "Captured Takeaways",
        detail:
          "Store concise key lessons and pillar tags permanently in local SQLite.",
      },
    ],
  },
  wants: {
    title: "Intentional Wants",
    phaseBadge: "Phase 3 Module",
    headline: "Mindful Wishlist with Cooling-Off Timers",
    summary:
      "Separate impulse buys from intentional rewards by recording cost, priority, personal 'why', and cooling-off target dates.",
    icon: ShoppingBag,
    tables: ["wants"],
    capabilities: [
      {
        label: "Cooling-Off Countdown",
        detail:
          "Hold purchases in a waiting period before promoting them to Ready or Acquired.",
      },
      {
        label: "Clarity on 'Why'",
        detail:
          "Document the real value and estimated cost so every purchase stays deliberate.",
      },
      {
        label: "Goal Reward Pairing",
        detail:
          "Tie meaningful rewards to completed Life Pillar goals and milestones.",
      },
    ],
  },
  progress: {
    title: "Multi-Horizon Progress",
    phaseBadge: "Phase 4 Module",
    headline: "Daily, Weekly, Monthly & Yearly Analytics + 365-Day Heatmap",
    summary:
      "SQL-aggregated productivity and self-grooming charts powered by Recharts and a custom 365-day GitHub-style activity heatmap.",
    icon: BarChart3,
    tables: ["tasks", "habits", "habit_logs", "focus_sessions", "daily_checkins"],
    capabilities: [
      {
        label: "Daily & Weekly Horizons",
        detail:
          "Completion rings, Office 50-10 focus totals, and 7-day grouped comparison bars.",
      },
      {
        label: "Monthly & Pillar Balance",
        detail:
          "Daily consistency trend lines paired with Life Pillar balance breakdowns.",
      },
      {
        label: "365-Day Activity Heatmap",
        detail:
          "Multi-year local SQLite history visualized in an interactive full-year matrix.",
      },
    ],
  },
};

function getDbBasename(dbPath?: string): string {
  if (!dbPath) {
    return "organizer.db";
  }
  const segments = dbPath.split(/[/\\]/).filter(Boolean);
  return segments[segments.length - 1] ?? "organizer.db";
}

function ActivePillarChips({
  pillars,
  onNavigate,
}: {
  pillars: Pillar[];
  onNavigate: (section: SectionId) => void;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-accent" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Active Life Pillars{" "}
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              ({pillars.length})
            </span>
          </h3>
        </div>
        <button
          type="button"
          onClick={() => onNavigate("settings")}
          className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
        >
          <span>Manage in Settings</span>
          <ArrowRight className="h-3 w-3" />
        </button>
      </div>

      {pillars.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {pillars.map((pillar) => (
            <span
              key={pillar.id}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-surface-850 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200"
            >
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: pillar.color }}
                aria-hidden="true"
              />
              <span>{pillar.name}</span>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Connect the local SQLite backend to view your Life Pillars.
        </p>
      )}
    </div>
  );
}

export function SectionPreview({
  section,
  pillars,
  settings,
  health,
  onNavigate,
}: SectionPreviewProps) {
  const officeTargetHours = settings?.office_target_hours ?? 5;
  const officeWorkMinutes = settings?.office_work_minutes ?? 50;
  const officeBreakMinutes = settings?.office_break_minutes ?? 10;
  const dbBasename = getDbBasename(health?.db_path);
  const availableTables = new Set(health?.tables ?? []);

  if (section === "today") {
    return (
      <div className="space-y-5">
        {/* Top F-pattern summary metrics */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Today&apos;s Score
              </span>
              <span className="rounded-full border border-accent/25 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                Phase 2 Ready
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              0%
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Combined task, grooming &amp; check-in completion activates in Phase 2.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Office 50-10 Target
              </span>
              <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                {officeWorkMinutes}/{officeBreakMinutes} rule
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              0 / {officeTargetHours}h
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {officeTargetHours} hourly cycles of {officeWorkMinutes}m focus +{" "}
              {officeBreakMinutes}m break.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Active Life Pillars
              </span>
              <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                SQLite Live
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {pillars.length}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Persisted in <code className="font-mono">{dbBasename}</code>{" "}
              {health ? `(schema v${health.schema_version})` : ""}.
            </p>
          </div>
        </div>

        {/* Two-column F-pattern cockpit panels */}
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Timer className="h-4 w-4 text-accent" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    To-Dos &amp; Focus Timer
                  </h3>
                </div>
                <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Phase 2 Preview
                </span>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Your daily execution lane will pair 1-click To-Dos with a linked
                Focus Timer supporting Pomodoro, Office{" "}
                <span className="font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                  {officeWorkMinutes}-{officeBreakMinutes}
                </span>{" "}
                ({officeTargetHours}h daily target), and{" "}
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  50-minute sprints
                </span>{" "}
                for 1-hour goals.
              </p>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-surface-850/60 p-3">
                  <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                    <Clock className="h-3.5 w-3.5 text-accent" />
                    <span>Office 50-10 Mode</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {officeWorkMinutes}m work · {officeBreakMinutes}m break ·{" "}
                    {officeTargetHours}h goal
                  </p>
                </div>
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-surface-850/60 p-3">
                  <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                    <Target className="h-3.5 w-3.5 text-accent" />
                    <span>50-Min Sprint</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    60m estimate · 50m time-box
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                No fake placeholder tasks stored
              </span>
              <button
                type="button"
                onClick={() => onNavigate("settings")}
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
              >
                <span>Tune Focus Cadence</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-accent" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Self-Grooming Routine Blocks
                  </h3>
                </div>
                <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Phase 2 Preview
                </span>
              </div>

              <div className="space-y-2">
                {[
                  {
                    label: "Morning Routine",
                    icon: Sunrise,
                    note: "Skincare, hydration & morning reset block",
                  },
                  {
                    label: "Afternoon Check-In",
                    icon: Sun,
                    note: "Posture, movement & midday grooming pulse",
                  },
                  {
                    label: "Evening Wind-Down",
                    icon: Moon,
                    note: "Night grooming, reading & reflection check-in",
                  },
                ].map((block) => {
                  const BlockIcon = block.icon;
                  return (
                    <div
                      key={block.label}
                      className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-surface-850/60 px-3 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <BlockIcon className="h-3.5 w-3.5 shrink-0 text-accent" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                            {block.label}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {block.note}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400 shrink-0">
                        Slot ready
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                1-tap checkoffs arrive in Phase 2
              </span>
              <button
                type="button"
                onClick={() => onNavigate("settings")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:opacity-90 transition-opacity"
              >
                <span>Customize Pillars &amp; Theme</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </section>
        </div>

        <ActivePillarChips pillars={pillars} onNavigate={onNavigate} />
      </div>
    );
  }

  const spec = MODULE_SPECS[section];
  const SpecIcon = spec.icon;
  const readyTablesCount = spec.tables.filter((t) =>
    availableTables.has(t)
  ).length;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-xs font-medium text-accent">
                <SpecIcon className="h-3.5 w-3.5" />
                {spec.phaseBadge}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                <Database className="h-3 w-3 text-emerald-500" />
                {health
                  ? `${dbBasename} · Schema v${health.schema_version}`
                  : `${dbBasename} · Offline`}
              </span>
            </div>

            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-white pt-1">
              {spec.headline}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {spec.summary}
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {spec.capabilities.map((cap) => (
            <div
              key={cap.label}
              className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-surface-850/80 p-4 space-y-1.5"
            >
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                {cap.label}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {cap.detail}
              </p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800/80">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
            <span>
              SQLite schema ready{" "}
              <span className="tabular-nums font-medium text-slate-800 dark:text-slate-200">
                ({readyTablesCount}/{spec.tables.length} tables provisioned):
              </span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {spec.tables.map((table) => {
                const exists = availableTables.has(table);
                return (
                  <code
                    key={table}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-mono ${
                      exists
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20"
                        : "bg-slate-100 dark:bg-surface-850 text-slate-500 dark:text-slate-400"
                    }`}
                  >
                    {table}
                  </code>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate("today")}
            className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
          >
            <span>Back to Today Cockpit</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </section>

      <ActivePillarChips pillars={pillars} onNavigate={onNavigate} />
    </div>
  );
}
