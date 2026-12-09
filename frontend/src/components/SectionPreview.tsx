import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Database,
  Layers,
} from "lucide-react";
import type {
  HealthStatus,
  Pillar,
  SectionId,
  Settings,
} from "../types/sourai";

export interface SectionPreviewProps {
  section?: SectionId;
  pillars: Pillar[];
  settings?: Settings | null;
  health: HealthStatus | null;
  onNavigate: (section: SectionId) => void;
}

const PROGRESS_TABLES = [
  "tasks",
  "habits",
  "habit_logs",
  "focus_sessions",
  "daily_checkins",
  "book_logs",
] as const;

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

/**
 * Placeholder preview for sections scheduled for Phase 4 (`progress`),
 * displaying live SQLite schema readiness and active Life Pillars.
 */
export function SectionPreview({
  section = "progress",
  pillars,
  settings = null,
  health,
  onNavigate,
}: SectionPreviewProps) {
  const officeTargetHours = settings?.office_target_hours ?? 5;
  const officeWorkMinutes = settings?.office_work_minutes ?? 50;
  const officeBreakMinutes = settings?.office_break_minutes ?? 10;
  const dbBasename = getDbBasename(health?.db_path);
  const availableTables = new Set(health?.tables ?? []);
  const readyTablesCount = PROGRESS_TABLES.filter((t) =>
    availableTables.has(t)
  ).length;
  const isProgress = section === "progress";

  const capabilities = [
    {
      label: "Daily & Weekly Horizons",
      detail: `Completion rings, Office ${officeWorkMinutes}-${officeBreakMinutes} (${officeTargetHours}h target) focus totals, and 7-day grouped comparison bars.`,
    },
    {
      label: "Monthly & Pillar Balance",
      detail:
        "Daily consistency trend lines paired with Life Pillar balance breakdowns and reading velocity.",
    },
    {
      label: "365-Day Activity Heatmap",
      detail:
        "Multi-year local SQLite history visualized in an interactive full-year matrix.",
    },
  ];

  return (
    <div className="space-y-5" data-preview-section={section}>
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-xs font-medium text-accent">
                <BarChart3 className="h-3.5 w-3.5" />
                {isProgress ? "Phase 4 Module" : "Module Preview"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                <Database className="h-3 w-3 text-emerald-500" />
                {health
                  ? `${dbBasename} · Schema v${health.schema_version}`
                  : `${dbBasename} · Offline`}
              </span>
            </div>

            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-white pt-1">
              {isProgress
                ? "Daily, Weekly, Monthly & Yearly Analytics + 365-Day Heatmap"
                : "Multi-Horizon Analytics Preview"}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              SQL-aggregated productivity, reading, and self-grooming charts
              powered by Recharts and a custom 365-day GitHub-style activity
              heatmap.
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {capabilities.map((cap) => (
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
                ({readyTablesCount}/{PROGRESS_TABLES.length} tables provisioned):
              </span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PROGRESS_TABLES.map((table) => {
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
