import { useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Snowflake,
  Sparkles,
  Sun,
  Sunrise,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { ApiError, getLocalDateIso } from "../api/client";
import type {
  HabitCreate,
  HabitLogStatus,
  HabitsSummary,
  HabitTimeOfDay,
  HabitUpdate,
  HabitWithStats,
  Pillar,
} from "../types/sourai";

export interface HabitsViewProps {
  pillars: Pillar[];
  selectedDate: string;
  onChangeDate: (date: string) => void;
  habits: HabitWithStats[];
  summary: HabitsSummary | null;
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  onToggleHabitLog: (
    habitId: number,
    status?: HabitLogStatus,
    date?: string
  ) => Promise<void>;
  onCreateHabit: (payload: HabitCreate) => Promise<void>;
  onUpdateHabit: (id: number, patch: HabitUpdate) => Promise<void>;
  onDeleteHabit: (id: number) => Promise<void>;
  onApplyGroomingTemplate?: () => Promise<void>;
  onBrowseTemplates?: () => void;
  applyingTemplates?: boolean;
}

interface TimeOfDayMeta {
  key: HabitTimeOfDay;
  label: string;
  subtitle: string;
  icon: LucideIcon;
  badgeClass: string;
}

const TIME_OF_DAY_GROUPS: TimeOfDayMeta[] = [
  {
    key: "morning",
    label: "Morning",
    subtitle: "Wake-up skincare, hydration & daily reset",
    icon: Sunrise,
    badgeClass:
      "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300",
  },
  {
    key: "afternoon",
    label: "Afternoon",
    subtitle: "Midday posture, movement & energy upkeep",
    icon: Sun,
    badgeClass:
      "border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-300",
  },
  {
    key: "evening",
    label: "Evening",
    subtitle: "Night grooming, hygiene & wind-down ritual",
    icon: Moon,
    badgeClass:
      "border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300",
  },
  {
    key: "anytime",
    label: "Anytime",
    subtitle: "Flexible habits completed anytime today",
    icon: Sparkles,
    badgeClass:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
  },
];

const WEEKLY_TARGET_OPTIONS = [1, 2, 3, 4, 5, 6, 7] as const;

type GroomingFilter = "all" | "grooming" | "other";

interface HabitFormState {
  title: string;
  description: string;
  time_of_day: HabitTimeOfDay;
  pillar_id: string;
  weekly_target: number;
  streak_freezes: number;
  is_grooming: boolean;
}

function createInitialFormState(
  timeOfDay: HabitTimeOfDay = "morning"
): HabitFormState {
  return {
    title: "",
    description: "",
    time_of_day: timeOfDay,
    pillar_id: "",
    weekly_target: 5,
    streak_freezes: 1,
    is_grooming: true,
  };
}

function habitToFormState(habit: HabitWithStats): HabitFormState {
  return {
    title: habit.title,
    description: habit.description,
    time_of_day: habit.time_of_day,
    pillar_id: habit.pillar_id !== null ? String(habit.pillar_id) : "",
    weekly_target: habit.weekly_target,
    streak_freezes: habit.streak_freezes,
    is_grooming: habit.is_grooming,
  };
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const parts = isoDate.split("-").map(Number);
  const year = parts[0] || new Date().getFullYear();
  const month = (parts[1] || 1) - 1;
  const day = parts[2] || 1;
  const dt = new Date(year, month, day);
  dt.setDate(dt.getDate() + deltaDays);
  return getLocalDateIso(dt);
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    return err.message;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

interface HabitFormPanelProps {
  mode: "create" | "edit";
  form: HabitFormState;
  pillars: Pillar[];
  submitting: boolean;
  onChange: (next: HabitFormState) => void;
  onSubmit: (e: FormEvent) => void;
  onCancel: () => void;
}

function HabitFormPanel({
  mode,
  form,
  pillars,
  submitting,
  onChange,
  onSubmit,
  onCancel,
}: HabitFormPanelProps) {
  const maxFreezes = mode === "create" ? 10 : 100;

  return (
    <form
      onSubmit={onSubmit}
      className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-surface-850/80 p-4 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          {mode === "create" ? "New Habit / Self-Grooming Routine" : "Edit Habit"}
        </h3>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close habit form"
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-surface-800 hover:text-slate-800 dark:hover:text-white transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor={`habit-title-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Routine / Habit Title *
          </label>
          <input
            id={`habit-title-${mode}`}
            type="text"
            value={form.title}
            onChange={(e) => onChange({ ...form, title: e.target.value })}
            placeholder="e.g. Morning skincare & cleanser"
            maxLength={120}
            required
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={`habit-desc-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Notes / Cue (optional)
          </label>
          <input
            id={`habit-desc-${mode}`}
            type="text"
            value={form.description}
            onChange={(e) => onChange({ ...form, description: e.target.value })}
            placeholder="e.g. Cleanser, vitamin C & SPF 50"
            maxLength={500}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label
            htmlFor={`habit-tod-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Time of Day
          </label>
          <select
            id={`habit-tod-${mode}`}
            value={form.time_of_day}
            onChange={(e) =>
              onChange({
                ...form,
                time_of_day: e.target.value as HabitTimeOfDay,
              })
            }
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-accent focus:outline-none"
          >
            {TIME_OF_DAY_GROUPS.map((group) => (
              <option key={group.key} value={group.key}>
                {group.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={`habit-pillar-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Life Pillar
          </label>
          <select
            id={`habit-pillar-${mode}`}
            value={form.pillar_id}
            onChange={(e) => onChange({ ...form, pillar_id: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-accent focus:outline-none"
          >
            <option value="">General (No pillar)</option>
            {pillars.map((pillar) => (
              <option key={pillar.id} value={String(pillar.id)}>
                {pillar.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Weekly Target (days/wk)
          </span>
          <div className="grid grid-cols-7 gap-1">
            {WEEKLY_TARGET_OPTIONS.map((num) => {
              const active = form.weekly_target === num;
              return (
                <button
                  key={num}
                  type="button"
                  onClick={() => onChange({ ...form, weekly_target: num })}
                  aria-pressed={active}
                  aria-label={`Weekly target ${num} days`}
                  className={`rounded-lg border py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                    active
                      ? "border-accent bg-accent text-white"
                      : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-700 dark:text-slate-300 hover:border-accent/50"
                  }`}
                >
                  {num}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label
            htmlFor={`habit-freezes-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Streak Freezes (0–{maxFreezes})
          </label>
          <input
            id={`habit-freezes-${mode}`}
            type="number"
            min={0}
            max={maxFreezes}
            step={1}
            value={form.streak_freezes}
            onChange={(e) => {
              const parsed = Number.parseInt(e.target.value, 10);
              onChange({
                ...form,
                streak_freezes: Number.isNaN(parsed)
                  ? 0
                  : Math.max(0, Math.min(maxFreezes, parsed)),
              });
            }}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white tabular-nums focus:border-accent focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          role="switch"
          aria-checked={form.is_grooming}
          onClick={() => onChange({ ...form, is_grooming: !form.is_grooming })}
          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
            form.is_grooming
              ? "border-accent/40 bg-accent/15 text-accent"
              : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-600 dark:text-slate-300"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Self-Grooming Routine</span>
          <span className="rounded-full bg-black/10 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold">
            {form.is_grooming ? "ON" : "OFF"}
          </span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-surface-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            <Check className="h-3.5 w-3.5" />
            <span>
              {submitting
                ? mode === "create"
                  ? "Adding..."
                  : "Saving..."
                : mode === "create"
                  ? "Save Routine"
                  : "Save Changes"}
            </span>
          </button>
        </div>
      </div>
    </form>
  );
}

export function HabitsView({
  pillars,
  selectedDate,
  onChangeDate,
  habits,
  summary,
  loading,
  onRefresh,
  onToggleHabitLog,
  onCreateHabit,
  onUpdateHabit,
  onDeleteHabit,
  onApplyGroomingTemplate,
  onBrowseTemplates,
  applyingTemplates = false,
}: HabitsViewProps) {
  const todayIso = getLocalDateIso();
  const yesterdayIso = shiftIsoDate(todayIso, -1);

  const [selectedPillarId, setSelectedPillarId] = useState<number | null>(null);
  const [groomingFilter, setGroomingFilter] = useState<GroomingFilter>("all");

  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [createForm, setCreateForm] = useState<HabitFormState>(() =>
    createInitialFormState("morning")
  );
  const [creating, setCreating] = useState<boolean>(false);

  const [editingHabitId, setEditingHabitId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<HabitFormState>(() =>
    createInitialFormState("morning")
  );
  const [savingEdit, setSavingEdit] = useState<boolean>(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [busyHabitKey, setBusyHabitKey] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const activePillarFilter = useMemo(() => {
    if (selectedPillarId === null) {
      return null;
    }
    return pillars.some((p) => p.id === selectedPillarId)
      ? selectedPillarId
      : null;
  }, [pillars, selectedPillarId]);

  const filteredHabits = useMemo(() => {
    return habits.filter((habit) => {
      if (activePillarFilter !== null && habit.pillar_id !== activePillarFilter) {
        return false;
      }
      if (groomingFilter === "grooming" && !habit.is_grooming) {
        return false;
      }
      if (groomingFilter === "other" && habit.is_grooming) {
        return false;
      }
      return true;
    });
  }, [habits, activePillarFilter, groomingFilter]);

  const groupedHabits = useMemo(() => {
    const groups: Record<HabitTimeOfDay, HabitWithStats[]> = {
      morning: [],
      afternoon: [],
      evening: [],
      anytime: [],
    };
    for (const habit of filteredHabits) {
      groups[habit.time_of_day].push(habit);
    }
    return groups;
  }, [filteredHabits]);

  const totalHabits = summary?.total ?? habits.length;
  const completedToday =
    summary?.completed_today ??
    habits.filter((h) => h.today_status === "completed").length;
  const frozenToday =
    summary?.frozen_today ??
    habits.filter((h) => h.today_status === "freeze").length;
  const doneToday = summary?.done_today ?? completedToday + frozenToday;
  const completionPct =
    summary?.completion_pct ??
    (totalHabits > 0 ? Math.round((doneToday / totalHabits) * 100) : 0);

  const weeklyTargetsMet = useMemo(
    () => habits.filter((h) => h.week_target_met).length,
    [habits]
  );

  const activeStreaksCount = useMemo(
    () => habits.filter((h) => h.current_streak_weeks >= 1).length,
    [habits]
  );

  const maxWeeklyStreak = useMemo(
    () =>
      habits.reduce(
        (acc, h) => Math.max(acc, h.current_streak_weeks),
        0
      ),
    [habits]
  );

  const openCreateForGroup = (timeOfDay: HabitTimeOfDay) => {
    setActionError(null);
    setEditingHabitId(null);
    setCreateForm(createInitialFormState(timeOfDay));
    setIsCreateOpen(true);
  };

  const handleRefreshClick = async () => {
    setActionError(null);
    setRefreshing(true);
    try {
      await onRefresh();
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to refresh habits."));
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = createForm.title.trim();
    if (!trimmedTitle) {
      setActionError("Enter a title for the habit or self-grooming routine.");
      return;
    }

    setActionError(null);
    setCreating(true);
    try {
      await onCreateHabit({
        title: trimmedTitle,
        description: createForm.description.trim(),
        time_of_day: createForm.time_of_day,
        pillar_id: createForm.pillar_id ? Number(createForm.pillar_id) : null,
        weekly_target: createForm.weekly_target,
        streak_freezes: createForm.streak_freezes,
        is_grooming: createForm.is_grooming,
      });
      setCreateForm(createInitialFormState(createForm.time_of_day));
      setIsCreateOpen(false);
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to create habit."));
    } finally {
      setCreating(false);
    }
  };

  const startEditing = (habit: HabitWithStats) => {
    setActionError(null);
    setConfirmDeleteId(null);
    setIsCreateOpen(false);
    setEditingHabitId(habit.id);
    setEditForm(habitToFormState(habit));
  };

  const handleEditSubmit = async (e: FormEvent, habitId: number) => {
    e.preventDefault();
    const trimmedTitle = editForm.title.trim();
    if (!trimmedTitle) {
      setActionError("Habit title cannot be empty.");
      return;
    }

    setActionError(null);
    setSavingEdit(true);
    try {
      await onUpdateHabit(habitId, {
        title: trimmedTitle,
        description: editForm.description.trim(),
        time_of_day: editForm.time_of_day,
        pillar_id: editForm.pillar_id ? Number(editForm.pillar_id) : null,
        weekly_target: editForm.weekly_target,
        streak_freezes: editForm.streak_freezes,
        is_grooming: editForm.is_grooming,
      });
      setEditingHabitId(null);
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to update habit."));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteConfirm = async (habitId: number) => {
    setActionError(null);
    setBusyHabitKey(`delete-${habitId}`);
    try {
      await onDeleteHabit(habitId);
      setConfirmDeleteId(null);
      if (editingHabitId === habitId) {
        setEditingHabitId(null);
      }
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to delete habit."));
    } finally {
      setBusyHabitKey(null);
    }
  };

  const handleLogToggle = async (
    habitId: number,
    status: HabitLogStatus,
    date: string
  ) => {
    const key = `log-${habitId}-${date}-${status}`;
    setActionError(null);
    setBusyHabitKey(key);
    try {
      await onToggleHabitLog(habitId, status, date);
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to log habit update."));
    } finally {
      setBusyHabitKey(null);
    }
  };

  const handleApplyGroomingTemplate = async () => {
    if (!onApplyGroomingTemplate) {
      return;
    }
    setActionError(null);
    try {
      await onApplyGroomingTemplate();
    } catch (err) {
      setActionError(
        extractErrorMessage(err, "Failed to load starter grooming pack.")
      );
    }
  };

  const hasActiveFilters =
    activePillarFilter !== null || groomingFilter !== "all";

  return (
    <div className="space-y-5">
      {/* Top 4-KPI Summary Strip */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-2 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {selectedDate === todayIso ? "Today's Adherence" : "Day Checkoffs"}
            </span>
            <span className="rounded-full bg-emerald-500/12 border border-emerald-500/25 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
              {completionPct}%
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {completedToday}
              <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                {" "}
                / {totalHabits}
              </span>
            </p>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              done today
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.07]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                completionPct >= 100 && totalHabits > 0
                  ? "bg-emerald-500"
                  : "bg-accent"
              }`}
              style={{ width: `${Math.min(100, Math.max(0, completionPct))}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-1.5 sourai-card">
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
            Weekly Targets Met
          </span>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {weeklyTargetsMet}
              <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                {" "}
                / {habits.length}
              </span>
            </p>
            <span className="text-[11px] text-emerald-600 dark:text-emerald-300 font-medium">
              Mon–Sun
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Completions + freezes count toward targets.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-1.5 sourai-card">
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
            Active Weekly Streaks
          </span>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {activeStreaksCount}
            </p>
            {maxWeeklyStreak > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-300 tabular-nums">
                <Flame className="h-3 w-3" />
                Best {maxWeeklyStreak}w
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Multi-week cadence preserved cleanly.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-1.5 sourai-card">
          <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
            Streak Freezes Bank
          </span>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-mono text-2xl font-bold text-sky-600 dark:text-sky-300 tabular-nums">
              {habits.reduce((sum, h) => sum + h.streak_freezes, 0)}
            </p>
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300 tabular-nums">
              <Snowflake className="h-3 w-3" />
              {frozenToday} used today
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Use on busy days to protect streaks.
          </p>
        </div>
      </div>

      {/* Controls & filters bar */}
      <section className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-3 sourai-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Date switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 p-0.5">
              <button
                type="button"
                onClick={() => onChangeDate(todayIso)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selectedDate === todayIso
                    ? "bg-accent text-white shadow-sm"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => onChangeDate(yesterdayIso)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selectedDate === yesterdayIso
                    ? "bg-accent text-white shadow-sm"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                Yesterday
              </button>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="date"
                aria-label="Habit tracking date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) {
                    onChangeDate(e.target.value);
                  }
                }}
                className="bg-transparent text-xs font-medium text-slate-800 dark:text-slate-200 tabular-nums focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleRefreshClick()}
              disabled={loading || refreshing}
              aria-label="Refresh habits"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-accent disabled:opacity-50 transition-colors"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  loading || refreshing ? "animate-spin" : ""
                }`}
              />
              <span>Refresh</span>
            </button>
          </div>

          {/* Primary Add button */}
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              setEditingHabitId(null);
              setIsCreateOpen((prev) => !prev);
            }}
            aria-expanded={isCreateOpen}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 transition-opacity"
          >
            <Plus className="h-4 w-4" />
            <span>New Routine / Habit</span>
            {isCreateOpen ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Grooming + Life Pillar filter pills */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800/80 pt-3">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 p-0.5">
            {(
              [
                { id: "all", label: "All Routines" },
                { id: "grooming", label: "Self-Grooming" },
                { id: "other", label: "Other Habits" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setGroomingFilter(opt.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  groomingFilter === opt.id
                    ? "bg-white dark:bg-surface-900 text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedPillarId(null)}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                activePillarFilter === null
                  ? "border-accent bg-accent/15 text-accent"
                  : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
              }`}
            >
              All Pillars
            </button>
            {pillars.map((pillar) => {
              const selected = activePillarFilter === pillar.id;
              return (
                <button
                  key={pillar.id}
                  type="button"
                  onClick={() =>
                    setSelectedPillarId(selected ? null : pillar.id)
                  }
                  aria-pressed={selected}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    selected
                      ? "border-accent bg-accent/15 text-slate-900 dark:text-white"
                      : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: pillar.color }}
                    aria-hidden="true"
                  />
                  <span>{pillar.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Collapsible Create form */}
        {isCreateOpen && (
          <HabitFormPanel
            mode="create"
            form={createForm}
            pillars={pillars}
            submitting={creating}
            onChange={setCreateForm}
            onSubmit={(e) => void handleCreateSubmit(e)}
            onCancel={() => setIsCreateOpen(false)}
          />
        )}
      </section>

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
            aria-label="Dismiss habit error"
            className="rounded-md p-1 hover:bg-rose-500/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Zero-state when no habits exist */}
      {habits.length === 0 && !loading ? (
        <section className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-surface-900 p-8 text-center space-y-3">
          <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/15 text-accent">
            <Sparkles className="h-5 w-5" />
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Build Your Morning, Afternoon &amp; Evening Routines
          </h3>
          <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Track daily self-grooming and consistency with forgiving Mon–Sun
            weekly targets and Streak Freezes so one missed day never erases
            your progress.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {onApplyGroomingTemplate && (
              <button
                type="button"
                onClick={handleApplyGroomingTemplate}
                disabled={applyingTemplates}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 transition-opacity disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {applyingTemplates
                    ? "Loading..."
                    : "Load Starter Grooming Pack (6)"}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openCreateForGroup("morning")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                onApplyGroomingTemplate
                  ? "border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 text-slate-700 dark:text-slate-200 hover:border-accent/40"
                  : "bg-accent text-white shadow-sm hover:opacity-90 transition-opacity"
              }`}
            >
              <Plus className="h-4 w-4" />
              <span>Add Morning Routine</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateForGroup("evening")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-accent/40 transition-colors"
            >
              <Moon className="h-3.5 w-3.5" />
              <span>Add Evening Routine</span>
            </button>
          </div>
          {onBrowseTemplates && (
            <div className="pt-1">
              <button
                type="button"
                onClick={onBrowseTemplates}
                className="text-xs font-medium text-accent hover:underline"
              >
                Browse Templates
              </button>
            </div>
          )}
        </section>
      ) : null}

      {/* Time-of-Day Habit Blocks */}
      {habits.length > 0 && filteredHabits.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-6 text-center space-y-2">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No routines match your active filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedPillarId(null);
              setGroomingFilter("all");
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/10 transition-colors"
          >
            Reset Filters
          </button>
        </section>
      ) : null}

      {habits.length > 0 && filteredHabits.length > 0 && (
        <div className="space-y-4">
          {TIME_OF_DAY_GROUPS.map((group) => {
            const items = groupedHabits[group.key];
            if (hasActiveFilters && items.length === 0) {
              return null;
            }
            const GroupIcon = group.icon;
            const groupDone = items.filter(
              (h) =>
                h.today_status === "completed" || h.today_status === "freeze"
            ).length;

            return (
              <section
                key={group.key}
                className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 backdrop-blur-md p-4 sm:p-5 space-y-3 sourai-card"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-xl border ${group.badgeClass}`}
                    >
                      <GroupIcon className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                          {group.label}
                        </h2>
                        <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                          {groupDone} / {items.length}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {group.subtitle}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openCreateForGroup(group.key)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add {group.label}</span>
                  </button>
                </div>

                {items.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400">
                    No {group.label.toLowerCase()} routines added yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {items.map((habit) => {
                      const isCompleted = habit.today_status === "completed";
                      const isFrozen = habit.today_status === "freeze";
                      const isEditing = editingHabitId === habit.id;
                      const isConfirmingDelete = confirmDeleteId === habit.id;
                      const isBusy =
                        busyHabitKey !== null &&
                        busyHabitKey.includes(`-${habit.id}-`);
                      const isDeleting = busyHabitKey === `delete-${habit.id}`;
                      const weekRatio = Math.min(
                        100,
                        Math.round(
                          (habit.week_effective /
                            Math.max(1, habit.weekly_target)) *
                            100
                        )
                      );

                      return (
                        <div
                          key={habit.id}
                          className="rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/70 dark:bg-surface-850/60 p-3.5 space-y-3 transition-all hover:border-slate-300 dark:hover:border-white/[0.12]"
                        >
                          {isEditing ? (
                            <HabitFormPanel
                              mode="edit"
                              form={editForm}
                              pillars={pillars}
                              submitting={savingEdit}
                              onChange={setEditForm}
                              onSubmit={(e) => void handleEditSubmit(e, habit.id)}
                              onCancel={() => setEditingHabitId(null)}
                            />
                          ) : (
                            <>
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                {/* Left: 1-tap checkoff + title + badges */}
                                <div className="flex items-start gap-3 min-w-0 flex-1">
                                  <button
                                    type="button"
                                    disabled={isBusy || isDeleting}
                                    onClick={() =>
                                      void handleLogToggle(
                                        habit.id,
                                        "completed",
                                        selectedDate
                                      )
                                    }
                                    aria-pressed={isCompleted}
                                    aria-label={
                                      isCompleted
                                        ? `Unmark ${habit.title} for ${selectedDate}`
                                        : `Check off ${habit.title} for ${selectedDate}`
                                    }
                                    className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-all ${
                                      isCompleted
                                        ? "border-emerald-500 bg-emerald-500 text-white shadow-[0_0_10px_rgba(16,185,129,0.45)]"
                                        : isFrozen
                                          ? "border-sky-500/60 bg-sky-500/15 text-sky-500 dark:text-sky-300"
                                          : "border-slate-300 dark:border-slate-600 bg-white dark:bg-surface-900 text-transparent hover:border-accent hover:bg-accent/10"
                                    } disabled:opacity-50`}
                                  >
                                    {isCompleted ? (
                                      <Check className="h-4 w-4 stroke-[2.5]" />
                                    ) : isFrozen ? (
                                      <Snowflake className="h-3.5 w-3.5" />
                                    ) : (
                                      <Check className="h-3.5 w-3.5 opacity-0" />
                                    )}
                                  </button>

                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span
                                        className={`text-sm font-semibold ${
                                          isCompleted
                                            ? "text-emerald-700 dark:text-emerald-300"
                                            : "text-slate-900 dark:text-white"
                                        }`}
                                      >
                                        {habit.title}
                                      </span>

                                      {habit.is_grooming && (
                                        <span className="inline-flex items-center gap-1 rounded-full border border-accent/25 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                                          Grooming
                                        </span>
                                      )}

                                      {habit.pillar_name && (
                                        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                          <span
                                            className="h-2 w-2 rounded-full shrink-0"
                                            style={{
                                              backgroundColor:
                                                habit.pillar_color ?? "#6366f1",
                                            }}
                                            aria-hidden="true"
                                          />
                                          {habit.pillar_name}
                                        </span>
                                      )}
                                    </div>

                                    {habit.description && (
                                      <p className="text-xs text-slate-500 dark:text-slate-400">
                                        {habit.description}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                {/* Right: Freeze toggle + Edit + Delete */}
                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={
                                      isBusy ||
                                      isDeleting ||
                                      (!isFrozen && habit.streak_freezes === 0)
                                    }
                                    onClick={() =>
                                      void handleLogToggle(
                                        habit.id,
                                        "freeze",
                                        selectedDate
                                      )
                                    }
                                    aria-pressed={isFrozen}
                                    aria-label={
                                      isFrozen
                                        ? `Undo streak freeze for ${habit.title}`
                                        : `Use streak freeze for ${habit.title}`
                                    }
                                    title={
                                      isFrozen
                                        ? "Click to undo freeze on this date and restore 1 freeze"
                                        : habit.streak_freezes === 0
                                          ? "No streak freezes remaining — edit habit to top up"
                                          : `Use 1 streak freeze for ${selectedDate} (${habit.streak_freezes} left)`
                                    }
                                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                                      isFrozen
                                        ? "border-sky-500/50 bg-sky-500/15 text-sky-600 dark:text-sky-300 hover:bg-sky-500/25"
                                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-600 dark:text-slate-300 hover:border-sky-500/40 hover:text-sky-600 dark:hover:text-sky-300"
                                    } disabled:opacity-40 disabled:cursor-not-allowed`}
                                  >
                                    <Snowflake className="h-3.5 w-3.5" />
                                    <span>
                                      {isFrozen
                                        ? "Frozen · Undo"
                                        : `${habit.streak_freezes} freeze${
                                            habit.streak_freezes === 1 ? "" : "s"
                                          }`}
                                    </span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isBusy || isDeleting}
                                    onClick={() => startEditing(habit)}
                                    aria-label={`Edit habit ${habit.title}`}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-accent/50 hover:text-accent transition-colors"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    <span className="hidden sm:inline">Edit</span>
                                  </button>

                                  {isConfirmingDelete ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={isDeleting}
                                        onClick={() =>
                                          void handleDeleteConfirm(habit.id)
                                        }
                                        className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                                      >
                                        {isDeleting ? "Deleting..." : "Confirm"}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isDeleting}
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => setConfirmDeleteId(habit.id)}
                                      aria-label={`Delete habit ${habit.title}`}
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:border-rose-500/40 hover:bg-rose-500/10 transition-colors"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Bottom row: 7-day Mon-Sun matrix + forgiving weekly progress + streak */}
                              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 dark:border-slate-800 pt-2.5">
                                {/* Mon-Sun 7-day dot matrix */}
                                <div
                                  className="flex items-center gap-1.5"
                                  role="group"
                                  aria-label={`Weekly Mon-Sun log matrix for ${habit.title}`}
                                >
                                  {habit.week_days.map((day) => {
                                    const dayCompleted =
                                      day.status === "completed";
                                    const dayFrozen = day.status === "freeze";
                                    const isSelectedDay =
                                      day.date === selectedDate;
                                    const dayBusy =
                                      busyHabitKey ===
                                      `log-${habit.id}-${day.date}-completed`;
                                    return (
                                      <button
                                        key={day.date}
                                        type="button"
                                        disabled={dayBusy || isDeleting}
                                        onClick={() =>
                                          void handleLogToggle(
                                            habit.id,
                                            "completed",
                                            day.date
                                          )
                                        }
                                        aria-pressed={dayCompleted}
                                        aria-label={`${habit.title} ${day.day_label} ${day.date}: ${
                                          day.status ?? "not logged"
                                        }`}
                                        title={`${day.day_label} (${day.date}): ${
                                          day.status ?? "Tap to check off"
                                        }`}
                                        className={`flex h-7 w-7 flex-col items-center justify-center rounded-lg border text-[11px] font-semibold transition-all ${
                                          dayCompleted
                                            ? "border-emerald-500 bg-emerald-500 text-white"
                                            : dayFrozen
                                              ? "border-sky-500/60 bg-sky-500/20 text-sky-600 dark:text-sky-300"
                                              : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-500 dark:text-slate-400 hover:border-accent/50 hover:text-accent"
                                        } ${
                                          isSelectedDay
                                            ? "ring-2 ring-accent/70 ring-offset-1 ring-offset-slate-50 dark:ring-offset-surface-850"
                                            : ""
                                        } disabled:opacity-50`}
                                      >
                                        {dayFrozen ? (
                                          <Snowflake className="h-3 w-3" />
                                        ) : (
                                          <span>{day.day_label.slice(0, 1)}</span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>

                                {/* Forgiving weekly target + streak badges */}
                                <div className="flex flex-wrap items-center gap-3">
                                  <div className="flex items-center gap-2">
                                    <div className="w-20 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                      <div
                                        className={`h-full rounded-full transition-all duration-300 ${
                                          habit.week_target_met
                                            ? "bg-emerald-500"
                                            : "bg-accent"
                                        }`}
                                        style={{ width: `${weekRatio}%` }}
                                      />
                                    </div>
                                    <span
                                      className={`text-xs font-semibold tabular-nums ${
                                        habit.week_target_met
                                          ? "text-emerald-600 dark:text-emerald-400"
                                          : "text-slate-700 dark:text-slate-300"
                                      }`}
                                    >
                                      {habit.week_effective}/{habit.weekly_target}{" "}
                                      this wk
                                    </span>
                                    {habit.week_target_met ? (
                                      <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                        Target met
                                      </span>
                                    ) : (
                                      <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                        {habit.week_remaining} left
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums ${
                                        habit.current_streak_weeks > 0
                                          ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300"
                                          : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-500 dark:text-slate-400"
                                      }`}
                                    >
                                      <Flame className="h-3.5 w-3.5" />
                                      {habit.current_streak_weeks}w streak
                                    </span>
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                      best {habit.best_streak_weeks}w
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
