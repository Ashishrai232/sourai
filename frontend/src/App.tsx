import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Database,
  Palette,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { api, applyThemeAndAccent } from "./api/client";
import { AppShell, NAV_SECTIONS } from "./components/AppShell";
import type {
  HealthStatus,
  Pillar,
  SectionId,
  Settings,
  SuggestionItem,
  ThemeMode,
} from "./types/sourai";

const DEFAULT_THEME: ThemeMode = "dark";
const DEFAULT_ACCENT = "#6366f1";

export function App() {
  const [activeSection, setActiveSection] = useState<SectionId>("today");
  const [theme, setTheme] = useState<ThemeMode>(DEFAULT_THEME);
  const [accentColor, setAccentColor] = useState<string>(DEFAULT_ACCENT);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    applyThemeAndAccent(theme, accentColor);
  }, [theme, accentColor]);

  const loadBootstrapData = useCallback(async () => {
    setIsLoading(true);
    setApiError(null);

    const [healthRes, settingsRes, pillarsRes] = await Promise.allSettled([
      api.getHealth(),
      api.getSettings(),
      api.getPillars(),
    ]);

    const errors: string[] = [];

    if (healthRes.status === "fulfilled") {
      setHealth(healthRes.value);
    } else {
      setHealth(null);
      errors.push(
        healthRes.reason instanceof Error
          ? healthRes.reason.message
          : "Health check failed."
      );
    }

    if (settingsRes.status === "fulfilled") {
      const nextSettings = settingsRes.value;
      setSettings(nextSettings);
      setTheme(nextSettings.theme);
      setAccentColor(nextSettings.accent_color);
      setSidebarCollapsed(nextSettings.sidebar_collapsed);
    } else {
      errors.push(
        settingsRes.reason instanceof Error
          ? settingsRes.reason.message
          : "Unable to load settings."
      );
    }

    if (pillarsRes.status === "fulfilled") {
      setPillars(pillarsRes.value);
    } else {
      errors.push(
        pillarsRes.reason instanceof Error
          ? pillarsRes.reason.message
          : "Unable to load life pillars."
      );
    }

    if (errors.length > 0) {
      setApiError(errors[0]);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadBootstrapData();
  }, [loadBootstrapData]);

  useEffect(() => {
    let cancelled = false;
    api
      .getSuggestions(activeSection)
      .then((items) => {
        if (!cancelled) {
          setSuggestions(items);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSuggestions([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeSection]);

  const handleToggleTheme = async () => {
    const nextTheme: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    try {
      const updated = await api.updateSettings({ theme: nextTheme });
      setSettings(updated);
      setTheme(updated.theme);
      setAccentColor(updated.accent_color);
      setApiError(null);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? `Theme switched locally, but failed to persist: ${err.message}`
          : "Theme switched locally, but failed to persist to SQLite."
      );
    }
  };

  const handleToggleSidebar = async () => {
    const nextCollapsed = !sidebarCollapsed;
    setSidebarCollapsed(nextCollapsed);
    try {
      const updated = await api.updateSettings({
        sidebar_collapsed: nextCollapsed,
      });
      setSettings(updated);
      setSidebarCollapsed(updated.sidebar_collapsed);
      setApiError(null);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? `Sidebar updated locally, but failed to persist: ${err.message}`
          : "Sidebar updated locally, but failed to persist to SQLite."
      );
    }
  };

  const activeMeta =
    NAV_SECTIONS.find((item) => item.id === activeSection) ?? NAV_SECTIONS[0];
  const isConnected = health?.status === "ok";

  return (
    <AppShell
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      theme={theme}
      onToggleTheme={() => void handleToggleTheme()}
      sidebarCollapsed={sidebarCollapsed}
      onToggleSidebar={() => void handleToggleSidebar()}
      isConnected={isConnected}
      officeTargetHours={settings?.office_target_hours ?? 5}
      officeWorkMinutes={settings?.office_work_minutes ?? 50}
      officeBreakMinutes={settings?.office_break_minutes ?? 10}
    >
      <div className="space-y-6">
        {apiError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-amber-500" />
              <div>
                <p className="font-medium">Local API notice</p>
                <p className="text-xs opacity-90 mt-0.5">{apiError}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void loadBootstrapData()}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 px-2.5 py-1 text-xs font-medium hover:bg-amber-500/15 transition-colors"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
              <button
                type="button"
                onClick={() => setApiError(null)}
                aria-label="Dismiss API notice"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg hover:bg-amber-500/15 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Contextual Suggestion Bar slot (REQ-16 scaffold) */}
        <section
          aria-label="Contextual Suggestion Bar"
          className="rounded-2xl border border-accent/25 bg-accent/10 p-4"
        >
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Suggestion Bar
              </h2>
              <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent">
                {activeMeta.shortLabel}
              </span>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Rule-based local engine
            </span>
          </div>

          {suggestions.length > 0 ? (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {suggestions.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-surface-900/90 p-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                        {item.badge}
                      </span>
                      <span className="text-[11px] uppercase text-slate-500 dark:text-slate-400">
                        {item.priority}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      {item.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSection(item.action_section)}
                    className="inline-flex items-center gap-1 self-start text-xs font-medium text-accent hover:underline"
                  >
                    <span>{item.action_label}</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {isConnected
                ? "No active suggestions returned for this view yet."
                : "Suggestion Bar will load deterministic local nudges once connected to the SQLite backend on port 8000."}
            </p>
          )}
        </section>

        {/* Active Section Overview + Life Pillars */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-accent">
                SOURAI Workspace · {activeMeta.id}
              </span>
              <h2 className="text-xl font-semibold text-slate-900 dark:text-white mt-1">
                {activeMeta.label}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                {activeMeta.subtitle}
              </p>
            </div>
            <span className="inline-flex items-center rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs font-medium text-accent">
              Phase 1 Shell Ready
            </span>
          </div>

          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Active Life Pillars ({pillars.length})
            </p>
            {pillars.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {pillars.map((pillar) => (
                  <span
                    key={pillar.id}
                    className="inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-surface-850 px-3 py-1 text-xs font-medium text-slate-800 dark:text-slate-200"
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
                {isLoading
                  ? "Loading seeded life pillars..."
                  : "Start the local Python backend to inspect seeded life pillars."}
              </p>
            )}
          </div>
        </section>

        {/* Diagnostics & Theme/Accent Preview Grid */}
        <div className="grid gap-4 md:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-accent" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Local SQLite &amp; API Health
                </h3>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  isConnected
                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isConnected ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
                {isConnected ? "Connected" : "Offline"}
              </span>
            </div>

            {health ? (
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-surface-850 p-3">
                  <dt className="text-slate-500 dark:text-slate-400">App</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {health.app}
                  </dd>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-surface-850 p-3">
                  <dt className="text-slate-500 dark:text-slate-400">
                    Schema Version
                  </dt>
                  <dd className="font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                    v{health.schema_version} ({health.tables.length} tables)
                  </dd>
                </div>
                <div className="col-span-2 rounded-xl bg-slate-50 dark:bg-surface-850 p-3">
                  <dt className="text-slate-500 dark:text-slate-400">
                    Database File
                  </dt>
                  <dd className="font-mono text-[11px] text-slate-800 dark:text-slate-200 mt-0.5 break-all">
                    {health.db_path}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isLoading
                  ? "Checking /api/health..."
                  : "Backend not detected on /api/health. Run backend on port 8000 to verify live SQLite persistence."}
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-accent" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Theme &amp; Accent Preview
                </h3>
              </div>
              <span className="text-xs font-medium capitalize text-slate-500 dark:text-slate-400">
                {theme} mode
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-surface-850 p-3">
                <p className="text-slate-500 dark:text-slate-400">
                  Active Accent
                </p>
                <div className="flex items-center gap-2 mt-1">
                  <span
                    className="h-4 w-4 rounded-md bg-accent border border-white/20 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {accentColor}
                  </span>
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-surface-850 p-3">
                <p className="text-slate-500 dark:text-slate-400">
                  Office Cadence
                </p>
                <p className="font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {settings?.office_work_minutes ?? 50}m /{" "}
                  {settings?.office_break_minutes ?? 10}m ·{" "}
                  {settings?.office_target_hours ?? 5}h
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Dynamic Tailwind <code className="text-accent">bg-accent</code>{" "}
                token active
              </span>
              <button
                type="button"
                onClick={() => void handleToggleTheme()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:opacity-90 transition-opacity"
              >
                Toggle {theme === "dark" ? "Light" : "Dark"}
              </button>
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}

export default App;
