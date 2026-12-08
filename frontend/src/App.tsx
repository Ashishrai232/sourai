import { useCallback, useEffect, useState } from "react";
import { AlertCircle, RefreshCw, X } from "lucide-react";
import { api, applyThemeAndAccent } from "./api/client";
import { AppShell } from "./components/AppShell";
import { SectionPreview } from "./components/SectionPreview";
import { SettingsView } from "./components/SettingsView";
import { SuggestionBar } from "./components/SuggestionBar";
import type {
  HealthStatus,
  Pillar,
  PillarCreate,
  PillarUpdate,
  SectionId,
  Settings,
  SettingsUpdate,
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
  const [suggestionsLoading, setSuggestionsLoading] = useState<boolean>(false);
  const [savingSettings, setSavingSettings] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    applyThemeAndAccent(theme, accentColor);
  }, [theme, accentColor]);

  const refreshSuggestions = useCallback(async (section: SectionId) => {
    setSuggestionsLoading(true);
    try {
      const items = await api.getSuggestions(section);
      setSuggestions(items);
    } catch {
      setSuggestions([]);
    } finally {
      setSuggestionsLoading(false);
    }
  }, []);

  const loadBootstrapData = useCallback(async () => {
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
      applyThemeAndAccent(nextSettings.theme, nextSettings.accent_color);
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
  }, []);

  useEffect(() => {
    void loadBootstrapData();
  }, [loadBootstrapData]);

  useEffect(() => {
    let active = true;
    setSuggestionsLoading(true);
    api
      .getSuggestions(activeSection)
      .then((items) => {
        if (active) {
          setSuggestions(items);
        }
      })
      .catch(() => {
        if (active) {
          setSuggestions([]);
        }
      })
      .finally(() => {
        if (active) {
          setSuggestionsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [activeSection]);

  const handleUpdateSettings = useCallback(
    async (patch: SettingsUpdate) => {
      setSavingSettings(true);
      try {
        const updated = await api.updateSettings(patch);
        setSettings(updated);
        setTheme(updated.theme);
        setAccentColor(updated.accent_color);
        setSidebarCollapsed(updated.sidebar_collapsed);
        applyThemeAndAccent(updated.theme, updated.accent_color);
        setApiError(null);
        void refreshSuggestions(activeSection);
      } finally {
        setSavingSettings(false);
      }
    },
    [activeSection, refreshSuggestions]
  );

  const handleToggleTheme = async () => {
    const nextTheme: ThemeMode = theme === "dark" ? "light" : "dark";
    try {
      await handleUpdateSettings({ theme: nextTheme });
    } catch (err) {
      setApiError(
        err instanceof Error
          ? `Unable to persist theme change: ${err.message}`
          : "Unable to persist theme change to SQLite."
      );
    }
  };

  const handleToggleSidebar = async () => {
    const nextCollapsed = !sidebarCollapsed;
    try {
      await handleUpdateSettings({ sidebar_collapsed: nextCollapsed });
    } catch (err) {
      setSidebarCollapsed(nextCollapsed);
      setApiError(
        err instanceof Error
          ? `Sidebar updated locally, but failed to persist: ${err.message}`
          : "Sidebar updated locally, but failed to persist to SQLite."
      );
    }
  };

  const handleCreatePillar = useCallback(
    async (payload: PillarCreate) => {
      const created = await api.createPillar(payload);
      setPillars((prev) =>
        [...prev, created].sort(
          (a, b) => a.sort_order - b.sort_order || a.id - b.id
        )
      );
      setApiError(null);
      void refreshSuggestions(activeSection);
    },
    [activeSection, refreshSuggestions]
  );

  const handleUpdatePillar = useCallback(
    async (id: number, patch: PillarUpdate) => {
      const updated = await api.updatePillar(id, patch);
      setPillars((prev) =>
        prev
          .map((item) => (item.id === id ? updated : item))
          .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
      );
      setApiError(null);
      void refreshSuggestions(activeSection);
    },
    [activeSection, refreshSuggestions]
  );

  const handleDeletePillar = useCallback(
    async (id: number) => {
      await api.deletePillar(id);
      setPillars((prev) => prev.filter((item) => item.id !== id));
      setApiError(null);
      void refreshSuggestions(activeSection);
    },
    [activeSection, refreshSuggestions]
  );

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
      <div className="space-y-5">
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
                onClick={() => {
                  void loadBootstrapData();
                  void refreshSuggestions(activeSection);
                }}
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

        <SuggestionBar
          section={activeSection}
          suggestions={suggestions}
          loading={suggestionsLoading}
          onAction={setActiveSection}
        />

        {activeSection === "settings" ? (
          <SettingsView
            settings={settings}
            pillars={pillars}
            health={health}
            savingSettings={savingSettings}
            onUpdateSettings={handleUpdateSettings}
            onCreatePillar={handleCreatePillar}
            onUpdatePillar={handleUpdatePillar}
            onDeletePillar={handleDeletePillar}
          />
        ) : (
          <SectionPreview
            section={activeSection}
            pillars={pillars}
            settings={settings}
            health={health}
            onNavigate={setActiveSection}
          />
        )}
      </div>
    </AppShell>
  );
}

export default App;
