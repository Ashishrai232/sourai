import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { AlertCircle, RefreshCw, X } from "lucide-react";
import { api, applyThemeAndAccent, getLocalDateIso } from "./api/client";
import { AppShell } from "./components/AppShell";
import { BookshelfView } from "./components/books/BookshelfView";
import { GoalsView } from "./components/goals/GoalsView";
import { HabitsView } from "./components/HabitsView";
import { KeyboardShortcutsModal } from "./components/KeyboardShortcutsModal";
import { MiniTimerBar } from "./components/MiniTimerBar";
import { ProgressView } from "./components/progress/ProgressView";
import { SettingsView } from "./components/SettingsView";
import { SuggestionBar } from "./components/SuggestionBar";
import { ExpandedFocusOverlay } from "./components/timer/ExpandedFocusOverlay";
import { TodayCockpitView } from "./components/TodayCockpitView";
import { WantsView } from "./components/wants/WantsView";
import { useAmbientSound } from "./hooks/useAmbientSound";
import { useFocusTimer } from "./hooks/useFocusTimer";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import type {
  AnalyticsRange,
  BackupImportResult,
  Book,
  BookCreate,
  BookProgressPayload,
  BooksSummary,
  BookUpdate,
  CockpitData,
  DailyCheckin,
  DailyCheckinUpsert,
  FocusSessionMutationResult,
  Goal,
  GoalCreate,
  GoalUpdate,
  HabitCreate,
  HabitLogStatus,
  HabitsSummary,
  HabitUpdate,
  HabitWithStats,
  HealthStatus,
  MilestoneCreate,
  MilestoneUpdate,
  Pillar,
  PillarCreate,
  PillarUpdate,
  SectionId,
  Settings,
  SettingsUpdate,
  StarterTemplatePack,
  SuggestionActionIntent,
  SuggestionItem,
  TaskCreate,
  TaskUpdate,
  TemplateApplyResult,
  ThemeMode,
  Want,
  WantCreate,
  WantsSummary,
  WantUpdate,
} from "./types/sourai";

const DEFAULT_THEME: ThemeMode = "dark";
const DEFAULT_ACCENT = "#6366f1";

const PROGRESS_INTENT_RANGE: Partial<
  Record<SuggestionActionIntent, AnalyticsRange>
> = {
  open_progress_daily: "daily",
  open_progress_weekly: "weekly",
  open_progress_monthly: "monthly",
  open_progress_yearly: "yearly",
};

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
  const [goals, setGoals] = useState<Goal[]>([]);
  const [goalsLoading, setGoalsLoading] = useState<boolean>(true);
  const [books, setBooks] = useState<Book[]>([]);
  const [booksSummary, setBooksSummary] = useState<BooksSummary | null>(null);
  const [booksLoading, setBooksLoading] = useState<boolean>(true);
  const [wants, setWants] = useState<Want[]>([]);
  const [wantsSummary, setWantsSummary] = useState<WantsSummary | null>(null);
  const [wantsLoading, setWantsLoading] = useState<boolean>(true);
  const [focusedBookId, setFocusedBookId] = useState<number | null>(null);
  const [focusedWantId, setFocusedWantId] = useState<number | null>(null);
  const [recentCheckins, setRecentCheckins] = useState<DailyCheckin[]>([]);
  const [busyHabitId, setBusyHabitId] = useState<number | null>(null);
  const [savingCheckin, setSavingCheckin] = useState<boolean>(false);
  const [progressRange, setProgressRange] = useState<AnalyticsRange>("weekly");
  const [progressDate, setProgressDate] = useState<string>(() =>
    getLocalDateIso()
  );
  const [analyticsRefreshKey, setAnalyticsRefreshKey] = useState<number>(0);
  const [templates, setTemplates] = useState<StarterTemplatePack[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState<boolean>(false);
  const [applyingTemplates, setApplyingTemplates] = useState<boolean>(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState<boolean>(false);
  const [focusExpanded, setFocusExpanded] = useState<boolean>(false);

  const checkinSectionRef = useRef<HTMLDivElement>(null);
  const quickAddTaskInputRef = useRef<HTMLInputElement>(null);
  const backupSectionRef = useRef<HTMLDivElement>(null);
  const templatesSectionRef = useRef<HTMLDivElement>(null);

  const bumpAnalyticsRefresh = useCallback(() => {
    setAnalyticsRefreshKey((n) => n + 1);
  }, []);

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

  const refreshGoals = useCallback(async () => {
    try {
      const data = await api.getGoals(undefined);
      setGoals(data);
      setApiError(null);
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : "Unable to load goals data."
      );
    } finally {
      setGoalsLoading(false);
    }
  }, []);

  const refreshBooks = useCallback(
    async (date: string = localToday) => {
      try {
        const data = await api.getBooks(undefined, date);
        setBooks(data.books);
        setBooksSummary(data.summary);
        setApiError(null);
      } catch (err) {
        setApiError(
          err instanceof Error ? err.message : "Unable to load bookshelf data."
        );
      } finally {
        setBooksLoading(false);
      }
    },
    [localToday]
  );

  const refreshWants = useCallback(
    async (date: string = localToday) => {
      try {
        const data = await api.getWants(undefined, date);
        setWants(data.wants);
        setWantsSummary(data.summary);
        setApiError(null);
      } catch (err) {
        setApiError(
          err instanceof Error ? err.message : "Unable to load wishlist data."
        );
      } finally {
        setWantsLoading(false);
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

  const refreshTemplates = useCallback(
    async (date: string = localToday) => {
      setTemplatesLoading(true);
      try {
        const data = await api.getTemplates(date);
        setTemplates(data.packs);
      } catch (err) {
        setApiError(
          err instanceof Error
            ? err.message
            : "Unable to load starter templates."
        );
      } finally {
        setTemplatesLoading(false);
      }
    },
    [localToday]
  );

  const loadBootstrapData = useCallback(async () => {
    setApiError(null);
    setCockpitLoading(true);
    setGoalsLoading(true);
    setBooksLoading(true);
    setWantsLoading(true);
    setTemplatesLoading(true);

    const [
      healthRes,
      settingsRes,
      pillarsRes,
      cockpitRes,
      goalsRes,
      booksRes,
      wantsRes,
      checkinsRes,
      templatesRes,
    ] = await Promise.allSettled([
      api.getHealth(),
      api.getSettings(),
      api.getPillars(),
      api.getCockpit(localToday),
      api.getGoals(undefined),
      api.getBooks(undefined, localToday),
      api.getWants(undefined, localToday),
      api.getCheckin(localToday),
      api.getTemplates(localToday),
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
    } else {
      errors.push(
        goalsRes.reason instanceof Error
          ? goalsRes.reason.message
          : "Unable to load goals."
      );
    }
    setGoalsLoading(false);

    if (booksRes.status === "fulfilled") {
      setBooks(booksRes.value.books);
      setBooksSummary(booksRes.value.summary);
    } else {
      errors.push(
        booksRes.reason instanceof Error
          ? booksRes.reason.message
          : "Unable to load bookshelf."
      );
    }
    setBooksLoading(false);

    if (wantsRes.status === "fulfilled") {
      setWants(wantsRes.value.wants);
      setWantsSummary(wantsRes.value.summary);
    } else {
      errors.push(
        wantsRes.reason instanceof Error
          ? wantsRes.reason.message
          : "Unable to load wishlist."
      );
    }
    setWantsLoading(false);

    if (checkinsRes.status === "fulfilled") {
      setRecentCheckins(checkinsRes.value.recent);
    }

    if (templatesRes.status === "fulfilled") {
      setTemplates(templatesRes.value.packs);
    } else {
      errors.push(
        templatesRes.reason instanceof Error
          ? templatesRes.reason.message
          : "Unable to load starter templates."
      );
    }
    setTemplatesLoading(false);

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

  useEffect(() => {
    if (activeSection !== "bookshelf" && focusedBookId !== null) {
      setFocusedBookId(null);
    }
    if (activeSection !== "wants" && focusedWantId !== null) {
      setFocusedWantId(null);
    }
  }, [activeSection, focusedBookId, focusedWantId]);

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
      void refreshGoals();
      void refreshSuggestions(activeSection, localToday);
      bumpAnalyticsRefresh();
    },
    [
      activeSection,
      bumpAnalyticsRefresh,
      localToday,
      refreshCockpit,
      refreshGoals,
      refreshSuggestions,
    ]
  );

  const timer = useFocusTimer({
    settings,
    officeSummary: cockpit?.office_summary ?? null,
    onSessionLogged: handleSessionLogged,
    onError: (message) => setApiError(message),
  });
  const sound = useAmbientSound();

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
        bumpAnalyticsRefresh();
      } finally {
        setSavingSettings(false);
      }
    },
    [
      activeSection,
      bumpAnalyticsRefresh,
      localToday,
      refreshCockpit,
      refreshSuggestions,
    ]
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
      void refreshGoals();
      void refreshBooks(localToday);
      void refreshWants(localToday);
      void refreshSuggestions(activeSection, localToday);
      bumpAnalyticsRefresh();
    },
    [
      activeSection,
      bumpAnalyticsRefresh,
      localToday,
      refreshBooks,
      refreshCockpit,
      refreshGoals,
      refreshSuggestions,
      refreshWants,
    ]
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
      void refreshGoals();
      void refreshBooks(localToday);
      void refreshWants(localToday);
      void refreshSuggestions(activeSection, localToday);
      bumpAnalyticsRefresh();
    },
    [
      activeSection,
      bumpAnalyticsRefresh,
      localToday,
      refreshBooks,
      refreshCockpit,
      refreshGoals,
      refreshSuggestions,
      refreshWants,
    ]
  );

  const handleDeletePillar = useCallback(
    async (id: number) => {
      await api.deletePillar(id);
      setPillars((prev) => prev.filter((item) => item.id !== id));
      setApiError(null);
      void refreshCockpit(localToday);
      void refreshGoals();
      void refreshBooks(localToday);
      void refreshWants(localToday);
      void refreshSuggestions(activeSection, localToday);
      bumpAnalyticsRefresh();
    },
    [
      activeSection,
      bumpAnalyticsRefresh,
      localToday,
      refreshBooks,
      refreshCockpit,
      refreshGoals,
      refreshSuggestions,
      refreshWants,
    ]
  );

  const handleCreateTask = useCallback(
    async (payload: TaskCreate) => {
      await api.createTask(payload);
      await Promise.all([
        refreshCockpit(localToday),
        refreshGoals(),
        refreshSuggestions(activeSection, localToday),
      ]);
      bumpAnalyticsRefresh();
    },
    [
      activeSection,
      bumpAnalyticsRefresh,
      localToday,
      refreshCockpit,
      refreshGoals,
      refreshSuggestions,
    ]
  );

  const handleUpdateTask = useCallback(
    async (id: number, patch: TaskUpdate) => {
      await api.updateTask(id, patch);
      await Promise.all([
        refreshCockpit(localToday),
        refreshGoals(),
        refreshSuggestions(activeSection, localToday),
      ]);
      bumpAnalyticsRefresh();
    },
    [
      activeSection,
      bumpAnalyticsRefresh,
      localToday,
      refreshCockpit,
      refreshGoals,
      refreshSuggestions,
    ]
  );

  const handleToggleTask = useCallback(
    async (id: number) => {
      await api.toggleTask(id, localToday);
      await Promise.all([
        refreshCockpit(localToday),
        refreshGoals(),
        refreshSuggestions(activeSection, localToday),
      ]);
      bumpAnalyticsRefresh();
    },
    [
      activeSection,
      bumpAnalyticsRefresh,
      localToday,
      refreshCockpit,
      refreshGoals,
      refreshSuggestions,
    ]
  );

  const handleDeleteTask = useCallback(
    async (id: number) => {
      await api.deleteTask(id);
      if (timer.linkedTaskId === id) {
        timer.setLinkedTaskId(null);
      }
      await Promise.all([
        refreshCockpit(localToday),
        refreshGoals(),
        refreshSuggestions(activeSection, localToday),
      ]);
      bumpAnalyticsRefresh();
    },
    [
      activeSection,
      bumpAnalyticsRefresh,
      localToday,
      refreshCockpit,
      refreshGoals,
      refreshSuggestions,
      timer,
    ]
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
    bumpAnalyticsRefresh();
  }, [
    activeSection,
    bumpAnalyticsRefresh,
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
        bumpAnalyticsRefresh();
      } finally {
        setSavingCheckin(false);
      }
    },
    [
      activeSection,
      bumpAnalyticsRefresh,
      localToday,
      refreshCockpit,
      refreshSuggestions,
    ]
  );

  const syncGoalViews = useCallback(async () => {
    await Promise.all([
      refreshGoals(),
      refreshWants(localToday),
      refreshCockpit(localToday),
      refreshSuggestions(activeSection, localToday),
    ]);
    bumpAnalyticsRefresh();
  }, [
    activeSection,
    bumpAnalyticsRefresh,
    localToday,
    refreshCockpit,
    refreshGoals,
    refreshSuggestions,
    refreshWants,
  ]);

  const handleCreateGoal = useCallback(
    async (payload: GoalCreate) => {
      await api.createGoal(payload);
      await syncGoalViews();
    },
    [syncGoalViews]
  );

  const handleUpdateGoal = useCallback(
    async (id: number, patch: GoalUpdate) => {
      await api.updateGoal(id, patch);
      await syncGoalViews();
    },
    [syncGoalViews]
  );

  const handleDeleteGoal = useCallback(
    async (id: number) => {
      await api.deleteGoal(id);
      if (timer.linkedGoalId === id) {
        timer.setLinkedGoalId(null);
      }
      await syncGoalViews();
    },
    [syncGoalViews, timer]
  );

  const handleCreateMilestone = useCallback(
    async (goalId: number, payload: MilestoneCreate) => {
      await api.createMilestone(goalId, payload);
      await syncGoalViews();
    },
    [syncGoalViews]
  );

  const handleUpdateMilestone = useCallback(
    async (milestoneId: number, patch: MilestoneUpdate) => {
      await api.updateMilestone(milestoneId, patch);
      await syncGoalViews();
    },
    [syncGoalViews]
  );

  const handleToggleMilestone = useCallback(
    async (milestoneId: number) => {
      await api.toggleMilestone(milestoneId);
      await syncGoalViews();
    },
    [syncGoalViews]
  );

  const handleDeleteMilestone = useCallback(
    async (milestoneId: number) => {
      await api.deleteMilestone(milestoneId);
      await syncGoalViews();
    },
    [syncGoalViews]
  );

  const syncBookViews = useCallback(async () => {
    await Promise.all([
      refreshBooks(localToday),
      refreshSuggestions(activeSection, localToday),
    ]);
    bumpAnalyticsRefresh();
  }, [
    activeSection,
    bumpAnalyticsRefresh,
    localToday,
    refreshBooks,
    refreshSuggestions,
  ]);

  const handleCreateBook = useCallback(
    async (payload: BookCreate) => {
      await api.createBook(payload);
      await syncBookViews();
    },
    [syncBookViews]
  );

  const handleUpdateBook = useCallback(
    async (id: number, patch: BookUpdate) => {
      await api.updateBook(id, patch);
      await syncBookViews();
    },
    [syncBookViews]
  );

  const handleLogBookProgress = useCallback(
    async (id: number, payload: BookProgressPayload) => {
      await api.logBookProgress(id, payload);
      await syncBookViews();
    },
    [syncBookViews]
  );

  const handleDeleteBook = useCallback(
    async (id: number) => {
      await api.deleteBook(id);
      if (focusedBookId === id) {
        setFocusedBookId(null);
      }
      await syncBookViews();
    },
    [focusedBookId, syncBookViews]
  );

  const syncWantViews = useCallback(async () => {
    await Promise.all([
      refreshWants(localToday),
      refreshGoals(),
      refreshSuggestions(activeSection, localToday),
    ]);
  }, [activeSection, localToday, refreshGoals, refreshSuggestions, refreshWants]);

  const handleCreateWant = useCallback(
    async (payload: WantCreate) => {
      await api.createWant(payload);
      await syncWantViews();
    },
    [syncWantViews]
  );

  const handleUpdateWant = useCallback(
    async (id: number, patch: WantUpdate) => {
      await api.updateWant(id, patch);
      await syncWantViews();
    },
    [syncWantViews]
  );

  const handleDeleteWant = useCallback(
    async (id: number) => {
      await api.deleteWant(id);
      if (focusedWantId === id) {
        setFocusedWantId(null);
      }
      await syncWantViews();
    },
    [focusedWantId, syncWantViews]
  );

  const handleDeleteSession = useCallback(
    async (sessionId: number) => {
      await api.deleteFocusSession(sessionId);
      await Promise.all([
        refreshCockpit(localToday),
        refreshGoals(),
        refreshSuggestions(activeSection, localToday),
      ]);
      bumpAnalyticsRefresh();
    },
    [
      activeSection,
      bumpAnalyticsRefresh,
      localToday,
      refreshCockpit,
      refreshGoals,
      refreshSuggestions,
    ]
  );

  const scrollToSettingsSection = useCallback(
    (ref: RefObject<HTMLDivElement>, fallbackId: string) => {
      setActiveSection("settings");
      const scrollNow = () => {
        const target = ref.current ?? document.getElementById(fallbackId);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "center" });
          return true;
        }
        return false;
      };
      requestAnimationFrame(() => {
        if (!scrollNow()) {
          requestAnimationFrame(() => {
            scrollNow();
          });
        }
      });
    },
    []
  );

  const handleApplyTemplates = useCallback(
    async (opts: {
      pack_ids?: string[];
      apply_all?: boolean;
    }): Promise<TemplateApplyResult> => {
      setApplyingTemplates(true);
      try {
        const result = await api.applyTemplates({
          ...opts,
          date: localToday,
        });
        setTemplates(result.packs);
        const refreshes: Promise<unknown>[] = [
          refreshCockpit(localToday),
          refreshGoals(),
          refreshBooks(localToday),
          refreshWants(localToday),
          refreshSuggestions(activeSection, localToday),
        ];
        if (habitsData !== null || activeSection === "habits") {
          refreshes.push(loadHabitsForDate(habitsDate));
        }
        await Promise.allSettled(refreshes);
        bumpAnalyticsRefresh();
        return result;
      } finally {
        setApplyingTemplates(false);
      }
    },
    [
      activeSection,
      bumpAnalyticsRefresh,
      habitsData,
      habitsDate,
      loadHabitsForDate,
      localToday,
      refreshBooks,
      refreshCockpit,
      refreshGoals,
      refreshSuggestions,
      refreshWants,
    ]
  );

  const handleRestoreComplete = useCallback(
    async (_result: BackupImportResult) => {
      setFocusedBookId(null);
      setFocusedWantId(null);
      timer.setLinkedTaskId(null);
      timer.setLinkedGoalId(null);
      await loadBootstrapData();
      const postRefreshes: Promise<unknown>[] = [
        refreshTemplates(localToday),
        refreshSuggestions(activeSection, localToday),
      ];
      if (habitsData !== null) {
        postRefreshes.push(loadHabitsForDate(habitsDate));
      }
      await Promise.allSettled(postRefreshes);
      bumpAnalyticsRefresh();
    },
    [
      activeSection,
      bumpAnalyticsRefresh,
      habitsData,
      habitsDate,
      loadBootstrapData,
      loadHabitsForDate,
      localToday,
      refreshSuggestions,
      refreshTemplates,
      timer,
    ]
  );

  const handleQuickAddTask = useCallback(() => {
    setActiveSection("today");
    requestAnimationFrame(() => {
      if (quickAddTaskInputRef.current) {
        quickAddTaskInputRef.current.focus();
      } else {
        requestAnimationFrame(() => {
          quickAddTaskInputRef.current?.focus();
        });
      }
    });
  }, []);

  const handleToggleTimer = useCallback(() => {
    if (timer.status === "running" || timer.status === "overtime") {
      timer.pause();
    } else if (timer.status === "paused") {
      timer.resume();
    } else {
      timer.start();
    }
  }, [timer]);

  const handleToggleShortcutsHelp = useCallback(() => {
    setShortcutsModalOpen((prev) => !prev);
  }, []);

  const handleCloseShortcutsHelp = useCallback(() => {
    setShortcutsModalOpen(false);
  }, []);

  const handleToggleExpandFocus = useCallback(() => {
    setFocusExpanded((prev) => !prev);
  }, []);

  const handleCloseExpandFocus = useCallback(() => {
    setFocusExpanded(false);
  }, []);

  useKeyboardShortcuts({
    activeSection,
    isModalOpen: shortcutsModalOpen,
    isFocusExpanded: focusExpanded,
    onSelectSection: setActiveSection,
    onQuickAddTask: handleQuickAddTask,
    onToggleTimer: handleToggleTimer,
    onToggleExpandFocus: handleToggleExpandFocus,
    onCloseExpandFocus: handleCloseExpandFocus,
    onToggleHelp: handleToggleShortcutsHelp,
    onCloseHelp: handleCloseShortcutsHelp,
  });

  const handleSuggestionActionItem = useCallback(
    (item: SuggestionItem) => {
      const targetProgressRange = item.action_intent
        ? PROGRESS_INTENT_RANGE[item.action_intent]
        : undefined;
      if (targetProgressRange) {
        setProgressRange(targetProgressRange);
        setProgressDate(localToday);
        setActiveSection("progress");
        return;
      }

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
        case "start_goal_sprint": {
          const matchingGoal =
            item.action_target_id !== null &&
            item.action_target_id !== undefined
              ? goals.find((goal) => goal.id === item.action_target_id)
              : undefined;
          const targetSection: SectionId =
            item.action_section === "goals" ? "goals" : "today";
          setActiveSection(targetSection);
          if (matchingGoal) {
            timer.startGoalSprint(matchingGoal);
          } else {
            timer.selectMode("sprint_50");
          }
          break;
        }
        case "focus_goal":
          setActiveSection("goals");
          break;
        case "focus_book":
          setFocusedBookId(item.action_target_id ?? null);
          setActiveSection("bookshelf");
          break;
        case "focus_want":
          setFocusedWantId(item.action_target_id ?? null);
          setActiveSection("wants");
          break;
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
        case "open_backup":
          scrollToSettingsSection(backupSectionRef, "data-backup-section");
          break;
        case "open_templates":
          scrollToSettingsSection(
            templatesSectionRef,
            "starter-templates-section"
          );
          break;
        default:
          setActiveSection(item.action_section);
          break;
      }
    },
    [cockpit?.tasks, goals, localToday, scrollToSettingsSection, timer]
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
    <>
      <AppShell
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        theme={theme}
        onToggleTheme={() => void handleToggleTheme()}
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebar={() => void handleToggleSidebar()}
        isConnected={isConnected}
        storageLabel={
          health?.db_path === "Browser IndexedDB"
            ? "Browser Storage"
            : undefined
        }
        officeTargetHours={settings?.office_target_hours ?? 5}
        officeWorkMinutes={settings?.office_work_minutes ?? 50}
        officeBreakMinutes={settings?.office_break_minutes ?? 10}
        officeCompletedCycles={cockpit?.office_summary.completed_cycles}
        officeProgressPct={cockpit?.office_summary.progress_pct}
        onClickOfficeBadge={() => setActiveSection("today")}
        onOpenShortcuts={() => setShortcutsModalOpen(true)}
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
                  } else if (activeSection === "goals") {
                    void refreshGoals();
                  } else if (activeSection === "bookshelf") {
                    void refreshBooks(localToday);
                  } else if (activeSection === "wants") {
                    void refreshWants(localToday);
                  } else if (activeSection === "settings") {
                    void refreshTemplates(localToday);
                  } else if (activeSection === "progress") {
                    bumpAnalyticsRefresh();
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
            sound={sound}
            onOpenToday={() => setActiveSection("today")}
            onExpandFocus={() => setFocusExpanded(true)}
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
            sound={sound}
            busyHabitId={busyHabitId}
            savingCheckin={savingCheckin}
            checkinSectionRef={checkinSectionRef}
            quickAddInputRef={quickAddTaskInputRef}
            applyingTemplates={applyingTemplates}
            onApplyStarterPack={async (packIds) => {
              await handleApplyTemplates(
                packIds && packIds.length > 0
                  ? { pack_ids: packIds }
                  : { apply_all: true }
              );
            }}
            onBrowseTemplates={() =>
              scrollToSettingsSection(
                templatesSectionRef,
                "starter-templates-section"
              )
            }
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
            onExpandFocus={() => setFocusExpanded(true)}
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
            applyingTemplates={applyingTemplates}
            onApplyGroomingTemplate={async () => {
              await handleApplyTemplates({ pack_ids: ["grooming_daily"] });
            }}
            onBrowseTemplates={() =>
              scrollToSettingsSection(
                templatesSectionRef,
                "starter-templates-section"
              )
            }
          />
        ) : activeSection === "goals" ? (
          <GoalsView
            goals={goals}
            pillars={pillars}
            wants={wants}
            loading={goalsLoading}
            activeTimerGoalId={
              timer.status !== "idle" ? timer.linkedGoalId : null
            }
            onRefresh={refreshGoals}
            onCreateGoal={handleCreateGoal}
            onUpdateGoal={handleUpdateGoal}
            onDeleteGoal={handleDeleteGoal}
            onCreateMilestone={handleCreateMilestone}
            onUpdateMilestone={handleUpdateMilestone}
            onToggleMilestone={handleToggleMilestone}
            onDeleteMilestone={handleDeleteMilestone}
            onLaunchGoalSprint={timer.startGoalSprint}
            onLaunchGoalFocus={timer.startGoalFocus}
          />
        ) : activeSection === "bookshelf" ? (
          <BookshelfView
            books={books}
            summary={booksSummary}
            pillars={pillars}
            loading={booksLoading}
            focusedBookId={focusedBookId}
            onClearFocusedBook={() => setFocusedBookId(null)}
            onRefresh={() => refreshBooks(localToday)}
            onCreateBook={handleCreateBook}
            onUpdateBook={handleUpdateBook}
            onLogProgress={handleLogBookProgress}
            onDeleteBook={handleDeleteBook}
          />
        ) : activeSection === "wants" ? (
          <WantsView
            wants={wants}
            summary={wantsSummary}
            pillars={pillars}
            goals={goals}
            loading={wantsLoading}
            todayDate={localToday}
            focusedWantId={focusedWantId}
            onClearFocusedWant={() => setFocusedWantId(null)}
            onRefresh={() => refreshWants(localToday)}
            onCreateWant={handleCreateWant}
            onUpdateWant={handleUpdateWant}
            onDeleteWant={handleDeleteWant}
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
            templates={templates}
            templatesLoading={templatesLoading}
            onApplyTemplates={handleApplyTemplates}
            onRefreshTemplates={() => refreshTemplates(localToday)}
            onRestoreComplete={handleRestoreComplete}
            backupSectionRef={backupSectionRef}
            templatesSectionRef={templatesSectionRef}
          />
        ) : (
          <ProgressView
            range={progressRange}
            selectedDate={progressDate}
            todayDate={localToday}
            theme={theme}
            accentColor={accentColor}
            refreshKey={analyticsRefreshKey}
            onChangeRange={setProgressRange}
            onChangeDate={setProgressDate}
            onNavigateSection={setActiveSection}
          />
        )}
      </div>
      </AppShell>
      <ExpandedFocusOverlay
        isOpen={focusExpanded}
        onClose={handleCloseExpandFocus}
        timer={timer}
        sound={sound}
        officeSummary={cockpit?.office_summary ?? null}
        tasks={cockpit?.tasks ?? []}
        goals={goals}
        settings={settings}
      />
      <KeyboardShortcutsModal
        open={shortcutsModalOpen}
        onClose={handleCloseShortcutsHelp}
      />
    </>
  );
}

export default App;
