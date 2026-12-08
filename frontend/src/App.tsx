import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, RefreshCw, X } from "lucide-react";
import { api, applyThemeAndAccent, getLocalDateIso } from "./api/client";
import { AppShell } from "./components/AppShell";
import { HabitsView } from "./components/HabitsView";
import { MiniTimerBar } from "./components/MiniTimerBar";
import { SectionPreview } from "./components/SectionPreview";
import { SettingsView } from "./components/SettingsView";
import { SuggestionBar } from "./components/SuggestionBar";
import { TodayCockpitView } from "./components/TodayCockpitView";
import { useFocusTimer } from "./hooks/useFocusTimer";
import type {
  CockpitData,
  DailyCheckin,
  DailyCheckinUpsert,
  FocusSessionMutationResult,
  GoalSummary,
  HabitCreate,
  HabitLogStatus,
  HabitsSummary,
  HabitUpdate,
  HabitWithStats,
  HealthStatus,
  Pillar,
  PillarCreate,
  PillarUpdate,
  SectionId,
  Settings,
  SettingsUpdate,
  SuggestionItem,
  TaskCreate,
  TaskUpdate,
  ThemeMode,
} from "./types/sourai";

const DEFAULT_THEME: ThemeMode = "dark";
const DEFAULT_ACCENT = "#6366f1";

export function App() {
  const localToday = getLocalDateIso();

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

  const [cockpit, setCockpit] = useState<CockpitData | null>(null);
  const [cockpitLoading, setCockpitLoading] = useState<boolean>(true);
  const [habitsDate, setHabitsDate] = useState<string>(() => getLocalDateIso());
  const [habitsData, setHabitsData] = useState<{
    date: string;
    habits: HabitWithStats[];
    summary: HabitsSummary;
  } | null>(null);
  const [habitsLoading, setHabitsLoading] = useState<boolean>(false);
  const [goals, setGoals] = useState<GoalSummary[]>([]);
  const [recentCheckins, setRecentCheckins] = useState<DailyCheckin[]>([]);
  const [busyHabitId, setBusyHabitId] = useState<number | null>(null);
  const [savingCheckin, setSavingCheckin] = useState<boolean>(false);

  const checkinSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    applyThemeAndAccent(theme, accentColor);
  }, [theme, accentColor]);

  const refreshSuggestions = useCallback(
    async (section: SectionId, date: string = localToday) => {
      setSuggestionsLoading(true);
      try {
        const items = await api.getSuggestions(section, date);
        setSuggestions(items);
      } catch {
        setSuggestions([]);
      } finally {
        setSuggestionsLoading(false);
      }
    },
    [localToday]
  );

  const refreshCockpit = useCallback(
    async (date: string = localToday) => {
      try {
        const data = await api.getCockpit(date);
        setCockpit(data);
        setApiError(null);
      } catch (err) {
        setApiError(
          err instanceof Error
            ? err.message
            : "Unable to load Today Cockpit data."
        );
      } finally {
        setCockpitLoading(false);
      }
    },
    [localToday]
  );

  const loadHabitsForDate = useCallback(async (targetDate: string) => {
    setHabitsLoading(true);
    try {
      const data = await api.getHabits(targetDate);
      setHabitsData(data);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : "Unable to load habits for the selected date."
      );
    } finally {
      setHabitsLoading(false);
    }
  }, []);

  const loadBootstrapData = useCallback(async () => {
    setApiError(null);
    setCockpitLoading(true);

    const [
      healthRes,
      settingsRes,
      pillarsRes,
      cockpitRes,
      goalsRes,
      checkinsRes,
    ] = await Promise.allSettled([
      api.getHealth(),
      api.getSettings(),
      api.getPillars(),
      api.getCockpit(localToday),
      api.getGoals(),
      api.getCheckin(localToday),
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

    if (cockpitRes.status === "fulfilled") {
      setCockpit(cockpitRes.value);
    } else {
      errors.push(
        cockpitRes.reason instanceof Error
          ? cockpitRes.reason.message
          : "Unable to load Today Cockpit."
      );
    }
    setCockpitLoading(false);

    if (goalsRes.status === "fulfilled") {
      setGoals(goalsRes.value);
    }

    if (checkinsRes.status === "fulfilled") {
      setRecentCheckins(checkinsRes.value.recent);
    }

    if (errors.length > 0) {
      setApiError(errors[0]);
    }
  }, [localToday]);

  useEffect(() => {
    void loadBootstrapData();
  }, [loadBootstrapData]);

  useEffect(() => {
    let active = true;
    setSuggestionsLoading(true);
    api
      .getSuggestions(activeSection, localToday)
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
  }, [activeSection, localToday]);

  useEffect(() => {
    if (activeSection === "habits") {
      void loadHabitsForDate(habitsDate);
    }
  }, [activeSection, habitsDate, loadHabitsForDate]);

  const handleSessionLogged = useCallback(
    (result: FocusSessionMutationResult) => {
      setCockpit((prev) =>
        prev
          ? {
              ...prev,
              office_summary: result.office_summary,
              recent_sessions: [
                result.session,
                ...prev.recent_sessions.filter(
                  (item) => item.id !== result.session.id
                ),
              ],
              tasks: result.updated_task
                ? prev.tasks.map((task) =>
                    task.id === result.updated_task!.id
                      ? result.updated_task!
                      : task
                  )
                : prev.tasks,
            }
          : prev
      );
      void refreshCockpit(localToday);
      void refreshSuggestions(activeSection, localToday);
    },
    [activeSection, localToday, refreshCockpit, refreshSuggestions]
  );

  const timer = useFocusTimer({
    settings,
    officeSummary: cockpit?.office_summary ?? null,
    onSessionLogged: handleSessionLogged,
    onError: (message) => setApiError(message),
  });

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
        void refreshCockpit(localToday);
        void refreshSuggestions(activeSection, localToday);
      } finally {
        setSavingSettings(false);
      }
    },
    [activeSection, localToday, refreshCockpit, refreshSuggestions]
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

  const handleToggleBrowserNotifications = useCallback(
    async (enabled: boolean) => {
      await handleUpdateSettings({ office_notifications_enabled: enabled });
    },
    [handleUpdateSettings]
  );

  const handleCreatePillar = useCallback(
    async (payload: PillarCreate) => {
      const created = await api.createPillar(payload);
      setPillars((prev) =>
        [...prev, created].sort(
          (a, b) => a.sort_order - b.sort_order || a.id - b.id
        )
      );
      setApiError(null);
      void refreshCockpit(localToday);
      void refreshSuggestions(activeSection, localToday);
    },
    [activeSection, localToday, refreshCockpit, refreshSuggestions]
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
      void refreshCockpit(localToday);
      void refreshSuggestions(activeSection, localToday);
    },
    [activeSection, localToday, refreshCockpit, refreshSuggestions]
  );

  const handleDeletePillar = useCallback(
    async (id: number) => {
      await api.deletePillar(id);
      setPillars((prev) => prev.filter((item) => item.id !== id));
      setApiError(null);
      void refreshCockpit(localToday);
      void refreshSuggestions(activeSection, localToday);
    },
    [activeSection, localToday, refreshCockpit, refreshSuggestions]
  );

  const handleCreateTask = useCallback(
    async (payload: TaskCreate) => {
      await api.createTask(payload);
      await Promise.all([
        refreshCockpit(localToday),
        refreshSuggestions(activeSection, localToday),
      ]);
    },
    [activeSection, localToday, refreshCockpit, refreshSuggestions]
  );

  const handleUpdateTask = useCallback(
    async (id: number, patch: TaskUpdate) => {
      await api.updateTask(id, patch);
      await Promise.all([
        refreshCockpit(localToday),
        refreshSuggestions(activeSection, localToday),
      ]);
    },
    [activeSection, localToday, refreshCockpit, refreshSuggestions]
  );

  const handleToggleTask = useCallback(
    async (id: number) => {
      await api.toggleTask(id, localToday);
      await Promise.all([
        refreshCockpit(localToday),
        refreshSuggestions(activeSection, localToday),
      ]);
    },
    [activeSection, localToday, refreshCockpit, refreshSuggestions]
  );

  const handleDeleteTask = useCallback(
    async (id: number) => {
      await api.deleteTask(id);
      if (timer.linkedTaskId === id) {
        timer.setLinkedTaskId(null);
      }
      await Promise.all([
        refreshCockpit(localToday),
        refreshSuggestions(activeSection, localToday),
      ]);
    },
    [activeSection, localToday, refreshCockpit, refreshSuggestions, timer]
  );

  const syncHabitViews = useCallback(async () => {
    const syncJobs: Promise<unknown>[] = [
      refreshCockpit(localToday),
      refreshSuggestions(activeSection, localToday),
    ];
    if (activeSection === "habits" || habitsData !== null) {
      syncJobs.push(loadHabitsForDate(habitsDate));
    }
    await Promise.all(syncJobs);
  }, [
    activeSection,
    habitsData,
    habitsDate,
    loadHabitsForDate,
    localToday,
    refreshCockpit,
    refreshSuggestions,
  ]);

  const handleToggleHabit = useCallback(
    async (habitId: number, status?: HabitLogStatus, targetDate?: string) => {
      setBusyHabitId(habitId);
      try {
        await api.logHabit(habitId, {
          date: targetDate ?? localToday,
          status,
        });
        await syncHabitViews();
      } finally {
        setBusyHabitId(null);
      }
    },
    [localToday, syncHabitViews]
  );

  const handleCreateHabit = useCallback(
    async (payload: HabitCreate) => {
      await api.createHabit(payload);
      await syncHabitViews();
    },
    [syncHabitViews]
  );

  const handleUpdateHabit = useCallback(
    async (id: number, patch: HabitUpdate) => {
      await api.updateHabit(id, patch);
      await syncHabitViews();
    },
    [syncHabitViews]
  );

  const handleDeleteHabit = useCallback(
    async (id: number) => {
      await api.deleteHabit(id);
      await syncHabitViews();
    },
    [syncHabitViews]
  );

  const handleSaveCheckin = useCallback(
    async (payload: DailyCheckinUpsert) => {
      setSavingCheckin(true);
      try {
        await api.upsertCheckin(localToday, payload);
        const [checkinRes] = await Promise.allSettled([
          api.getCheckin(localToday),
          refreshCockpit(localToday),
          refreshSuggestions(activeSection, localToday),
        ]);
        if (checkinRes.status === "fulfilled") {
          setRecentCheckins(checkinRes.value.recent);
        }
      } finally {
        setSavingCheckin(false);
      }
    },
    [activeSection, localToday, refreshCockpit, refreshSuggestions]
  );

  const handleDeleteSession = useCallback(
    async (sessionId: number) => {
      await api.deleteFocusSession(sessionId);
      await Promise.all([
        refreshCockpit(localToday),
        refreshSuggestions(activeSection, localToday),
      ]);
    },
    [activeSection, localToday, refreshCockpit, refreshSuggestions]
  );

  const handleSuggestionActionItem = useCallback(
    (item: SuggestionItem) => {
      switch (item.action_intent) {
        case "start_office":
          setActiveSection("today");
          timer.startOfficeCycle();
          break;
        case "start_sprint": {
          const matchingTask =
            item.action_target_id !== null &&
            item.action_target_id !== undefined
              ? cockpit?.tasks.find((task) => task.id === item.action_target_id)
              : undefined;
          setActiveSection("today");
          if (matchingTask) {
            timer.startTaskSprint(matchingTask);
          } else {
            timer.selectMode("sprint_50");
          }
          break;
        }
        case "focus_checkin":
          setActiveSection("today");
          requestAnimationFrame(() => {
            if (checkinSectionRef.current) {
              checkinSectionRef.current.scrollIntoView({
                behavior: "smooth",
                block: "center",
              });
            } else {
              requestAnimationFrame(() => {
                checkinSectionRef.current?.scrollIntoView({
                  behavior: "smooth",
                  block: "center",
                });
              });
            }
          });
          break;
        default:
          setActiveSection(item.action_section);
          break;
      }
    },
    [cockpit?.tasks, timer]
  );

  const isConnected = health?.status === "ok";
  const displayedHabits =
    habitsData && habitsData.date === habitsDate
      ? habitsData.habits
      : habitsDate === localToday
        ? (cockpit?.habits ?? [])
        : [];
  const displayedHabitsSummary =
    habitsData && habitsData.date === habitsDate
      ? habitsData.summary
      : habitsDate === localToday
        ? (cockpit?.habits_summary ?? null)
        : null;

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
      officeCompletedCycles={cockpit?.office_summary.completed_cycles}
      officeProgressPct={cockpit?.office_summary.progress_pct}
      onClickOfficeBadge={() => setActiveSection("today")}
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
                  void refreshSuggestions(activeSection, localToday);
                  if (activeSection === "habits") {
                    void loadHabitsForDate(habitsDate);
                  }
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

        {activeSection !== "today" && timer.status !== "idle" && (
          <MiniTimerBar
            timer={timer}
            onOpenToday={() => setActiveSection("today")}
          />
        )}

        <SuggestionBar
          section={activeSection}
          suggestions={suggestions}
          loading={suggestionsLoading}
          onAction={setActiveSection}
          onActionItem={handleSuggestionActionItem}
        />

        {activeSection === "today" ? (
          <TodayCockpitView
            cockpit={cockpit}
            loading={cockpitLoading}
            date={localToday}
            pillars={pillars}
            goals={goals}
            settings={settings}
            recentCheckins={recentCheckins}
            timer={timer}
            busyHabitId={busyHabitId}
            savingCheckin={savingCheckin}
            checkinSectionRef={checkinSectionRef}
            onCreateTask={handleCreateTask}
            onUpdateTask={handleUpdateTask}
            onToggleTask={handleToggleTask}
            onDeleteTask={handleDeleteTask}
            onToggleHabit={(habitId, status) =>
              handleToggleHabit(habitId, status, localToday)
            }
            onOpenHabits={() => setActiveSection("habits")}
            onSaveCheckin={handleSaveCheckin}
            onToggleBrowserNotifications={handleToggleBrowserNotifications}
            onDeleteSession={handleDeleteSession}
            onNavigateSettings={() => setActiveSection("settings")}
          />
        ) : activeSection === "habits" ? (
          <HabitsView
            pillars={pillars}
            selectedDate={habitsDate}
            onChangeDate={setHabitsDate}
            habits={displayedHabits}
            summary={displayedHabitsSummary}
            loading={habitsLoading}
            onRefresh={() => loadHabitsForDate(habitsDate)}
            onToggleHabitLog={(habitId, status, date) =>
              handleToggleHabit(habitId, status, date ?? habitsDate)
            }
            onCreateHabit={handleCreateHabit}
            onUpdateHabit={handleUpdateHabit}
            onDeleteHabit={handleDeleteHabit}
          />
        ) : activeSection === "settings" ? (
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
