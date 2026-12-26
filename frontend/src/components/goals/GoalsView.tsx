import { useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  PauseCircle,
  Plus,
  RefreshCw,
  Search,
  Target,
  Trophy,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { ApiError } from "../../api/client";
import type {
  Goal,
  GoalCreate,
  GoalStatus,
  GoalUpdate,
  MilestoneCreate,
  MilestoneUpdate,
  Pillar,
  Want,
} from "../../types/sourai";
import { GoalCard } from "./GoalCard";
import {
  GoalFormPanel,
  buildGoalCreatePayload,
  buildGoalUpdatePayload,
  createInitialGoalFormState,
  goalToFormState,
  type GoalFormState,
} from "./GoalFormPanel";

export interface GoalsViewProps {
  goals: Goal[];
  pillars: Pillar[];
  wants?: Want[];
  loading: boolean;
  activeTimerGoalId: number | null;
  onRefresh: () => Promise<void> | void;
  onCreateGoal: (payload: GoalCreate) => Promise<void>;
  onUpdateGoal: (id: number, patch: GoalUpdate) => Promise<void>;
  onDeleteGoal: (id: number) => Promise<void>;
  onCreateMilestone: (goalId: number, payload: MilestoneCreate) => Promise<void>;
  onUpdateMilestone: (
    milestoneId: number,
    patch: MilestoneUpdate
  ) => Promise<void>;
  onToggleMilestone: (milestoneId: number) => Promise<void>;
  onDeleteMilestone: (milestoneId: number) => Promise<void>;
  onLaunchGoalSprint: (goal: Goal, milestoneTitle?: string) => void;
  onLaunchGoalFocus: (goal: Goal, milestoneTitle?: string) => void;
}

type StatusFilter = GoalStatus | "all";

interface StatusTabMeta {
  id: StatusFilter;
  label: string;
  icon: LucideIcon;
}

const STATUS_TABS: StatusTabMeta[] = [
  { id: "active", label: "Active", icon: Target },
  { id: "completed", label: "Completed", icon: CheckCircle2 },
  { id: "paused", label: "Paused", icon: PauseCircle },
  { id: "archived", label: "Archived", icon: Archive },
  { id: "all", label: "All", icon: Layers },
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

/**
 * Goals & Milestones Manager view with multi-pillar filtering, 50m sprint launches,
 * automatic progress rollup, and full Goals + Milestones CRUD orchestration.
 */
export function GoalsView({
  goals,
  pillars,
  wants = [],
  loading,
  activeTimerGoalId,
  onRefresh,
  onCreateGoal,
  onUpdateGoal,
  onDeleteGoal,
  onCreateMilestone,
  onUpdateMilestone,
  onToggleMilestone,
  onDeleteMilestone,
  onLaunchGoalSprint,
  onLaunchGoalFocus,
}: GoalsViewProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [selectedPillarId, setSelectedPillarId] = useState<number | null>(null);
  const [sprintOnly, setSprintOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [createForm, setCreateForm] = useState<GoalFormState>(() =>
    createInitialGoalFormState()
  );
  const [creating, setCreating] = useState<boolean>(false);
  const [createValidationError, setCreateValidationError] = useState<
    string | null
  >(null);

  const [editingGoalId, setEditingGoalId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<GoalFormState>(() =>
    createInitialGoalFormState()
  );
  const [savingEdit, setSavingEdit] = useState<boolean>(false);
  const [editValidationError, setEditValidationError] = useState<string | null>(
    null
  );

  const [busyGoalId, setBusyGoalId] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const visiblePillars = useMemo(() => {
    const usedIds = new Set<number>();
    for (const goal of goals) {
      if (goal.pillar_id !== null) {
        usedIds.add(goal.pillar_id);
      }
    }
    return pillars.filter(
      (pillar) => pillar.is_active || usedIds.has(pillar.id)
    );
  }, [goals, pillars]);

  const activePillarFilter = useMemo(() => {
    if (selectedPillarId === null) {
      return null;
    }
    return visiblePillars.some((p) => p.id === selectedPillarId)
      ? selectedPillarId
      : null;
  }, [visiblePillars, selectedPillarId]);

  const wantsByGoalId = useMemo(() => {
    const map = new Map<number, Want[]>();
    for (const want of wants) {
      if (want.reward_goal_id === null) {
        continue;
      }
      const list = map.get(want.reward_goal_id);
      if (list) {
        list.push(want);
      } else {
        map.set(want.reward_goal_id, [want]);
      }
    }
    return map;
  }, [wants]);

  const summaryStats = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      active: 0,
      completed: 0,
      paused: 0,
      archived: 0,
      all: goals.length,
    };

    let overdueActiveCount = 0;
    let activeProgressSum = 0;
    let milestonesCompleted = 0;
    let milestonesTotal = 0;
    let totalFocusMinutes = 0;
    let sprintGoalsCount = 0;
    let totalSprintWins = 0;

    for (const goal of goals) {
      counts[goal.status] += 1;
      if (goal.status === "active") {
        activeProgressSum += Math.max(0, Math.min(100, goal.progress_pct));
        if (goal.is_overdue) {
          overdueActiveCount += 1;
        }
      }
      milestonesCompleted += goal.milestones_completed;
      milestonesTotal += goal.milestones_total;
      totalFocusMinutes += goal.focus_minutes_logged;
      if (goal.is_sprint_50 || goal.timebox_minutes === 50) {
        sprintGoalsCount += 1;
      }
      totalSprintWins += goal.sprints_beaten_count;
    }

    const avgActiveProgress =
      counts.active > 0 ? Math.round(activeProgressSum / counts.active) : 0;
    const totalFocusHours = (totalFocusMinutes / 60).toFixed(1);

    return {
      counts,
      overdueActiveCount,
      avgActiveProgress,
      milestonesCompleted,
      milestonesTotal,
      totalFocusHours,
      totalFocusMinutes,
      sprintGoalsCount,
      totalSprintWins,
    };
  }, [goals]);

  const filteredGoals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return goals.filter((goal) => {
      if (statusFilter !== "all" && goal.status !== statusFilter) {
        return false;
      }
      if (
        activePillarFilter !== null &&
        goal.pillar_id !== activePillarFilter
      ) {
        return false;
      }
      if (
        sprintOnly &&
        !(goal.is_sprint_50 || goal.timebox_minutes === 50)
      ) {
        return false;
      }
      if (q) {
        const matchesTitle = goal.title.toLowerCase().includes(q);
        const matchesDesc = goal.description.toLowerCase().includes(q);
        const matchesPillar = (goal.pillar_name ?? "")
          .toLowerCase()
          .includes(q);
        const matchesMilestone = goal.milestones.some((m) =>
          m.title.toLowerCase().includes(q)
        );
        const matchesTask = goal.linked_tasks.some((t) =>
          t.title.toLowerCase().includes(q)
        );
        if (
          !matchesTitle &&
          !matchesDesc &&
          !matchesPillar &&
          !matchesMilestone &&
          !matchesTask
        ) {
          return false;
        }
      }
      return true;
    });
  }, [goals, statusFilter, activePillarFilter, sprintOnly, searchQuery]);

  const editingGoal = useMemo(
    () =>
      editingGoalId !== null
        ? goals.find((g) => g.id === editingGoalId) ?? null
        : null,
    [goals, editingGoalId]
  );

  const isEditingGoalInFilteredList =
    editingGoal !== null &&
    filteredGoals.some((goal) => goal.id === editingGoal.id);

  const hasActiveFilters =
    statusFilter !== "all" ||
    activePillarFilter !== null ||
    sprintOnly ||
    searchQuery.trim() !== "";

  const resetFilters = (nextStatus: StatusFilter = "all") => {
    setStatusFilter(nextStatus);
    setSelectedPillarId(null);
    setSprintOnly(false);
    setSearchQuery("");
  };

  const openCreateForm = (sprintDefault = false) => {
    setActionError(null);
    setCreateValidationError(null);
    setEditingGoalId(null);
    setCreateForm(
      createInitialGoalFormState({
        is_sprint_50: sprintDefault,
        pillar_id:
          activePillarFilter !== null ? String(activePillarFilter) : "",
      })
    );
    setIsCreateOpen(true);
  };

  const handleRefreshClick = async () => {
    setActionError(null);
    setRefreshing(true);
    try {
      await onRefresh();
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to refresh goals."));
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const { payload, error } = buildGoalCreatePayload(createForm);
    if (error || !payload) {
      setCreateValidationError(error ?? "Please check your goal details.");
      return;
    }

    setCreateValidationError(null);
    setActionError(null);
    setCreating(true);
    try {
      await onCreateGoal(payload);
      const createdStatus = payload.status ?? "active";
      if (statusFilter !== "all" && statusFilter !== createdStatus) {
        setStatusFilter(createdStatus);
      }
      setCreateForm(createInitialGoalFormState());
      setIsCreateOpen(false);
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to create goal."));
    } finally {
      setCreating(false);
    }
  };

  const startEditingGoal = (goal: Goal) => {
    setActionError(null);
    setEditValidationError(null);
    setIsCreateOpen(false);
    setEditingGoalId(goal.id);
    setEditForm(goalToFormState(goal));
  };

  const handleEditSubmit = async (e: FormEvent, goalId: number) => {
    e.preventDefault();
    const { payload, error } = buildGoalUpdatePayload(editForm);
    if (error || !payload) {
      setEditValidationError(error ?? "Please check your goal details.");
      return;
    }

    setEditValidationError(null);
    setActionError(null);
    setSavingEdit(true);
    try {
      await onUpdateGoal(goalId, payload);
      setEditingGoalId(null);
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to update goal."));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteGoal = async (goalId: number) => {
    setActionError(null);
    setBusyGoalId(goalId);
    try {
      await onDeleteGoal(goalId);
      if (editingGoalId === goalId) {
        setEditingGoalId(null);
      }
    } catch (err) {
      const msg = extractErrorMessage(err, "Failed to delete goal.");
      setActionError(msg);
      throw err;
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleToggleGoalStatus = async (goal: Goal) => {
    setActionError(null);
    setBusyGoalId(goal.id);
    const nextStatus: GoalStatus =
      goal.status === "completed" ? "active" : "completed";
    try {
      await onUpdateGoal(goal.id, { status: nextStatus });
    } catch (err) {
      const msg = extractErrorMessage(err, "Failed to update goal status.");
      setActionError(msg);
      throw err;
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleCreateMilestone = async (
    goalId: number,
    payload: MilestoneCreate
  ) => {
    setActionError(null);
    try {
      await onCreateMilestone(goalId, payload);
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to add milestone."));
      throw err;
    }
  };

  const handleUpdateMilestone = async (
    milestoneId: number,
    patch: MilestoneUpdate
  ) => {
    setActionError(null);
    try {
      await onUpdateMilestone(milestoneId, patch);
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to update milestone."));
      throw err;
    }
  };

  const handleToggleMilestone = async (milestoneId: number) => {
    setActionError(null);
    try {
      await onToggleMilestone(milestoneId);
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to toggle milestone."));
      throw err;
    }
  };

  const handleDeleteMilestone = async (milestoneId: number) => {
    setActionError(null);
    try {
      await onDeleteMilestone(milestoneId);
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to delete milestone."));
      throw err;
    }
  };

  return (
    <div className="space-y-5">
      {/* Top 4-Card Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 space-y-1.5">
          <span className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Active Goals
          </span>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {summaryStats.counts.active}
            </p>
            {summaryStats.overdueActiveCount > 0 ? (
              <span className="rounded-full border border-rose-500/30 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
                {summaryStats.overdueActiveCount} overdue
              </span>
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                0 overdue
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summaryStats.counts.paused} paused · {summaryStats.counts.all}{" "}
            total
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Average Progress
            </span>
            <span className="rounded-full border border-accent/25 bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent tabular-nums">
              {summaryStats.avgActiveProgress}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-surface-850">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                summaryStats.avgActiveProgress >= 100 &&
                summaryStats.counts.active > 0
                  ? "bg-emerald-500"
                  : "bg-accent"
              }`}
              style={{ width: `${summaryStats.avgActiveProgress}%` }}
            />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summaryStats.milestonesCompleted}/{summaryStats.milestonesTotal}{" "}
            milestones completed
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Completed Goals
            </span>
            <Trophy className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {summaryStats.counts.completed}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summaryStats.totalFocusHours}h ({summaryStats.totalFocusMinutes}m)
            focus logged
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              50m Goal Sprints
            </span>
            <Zap className="h-4 w-4 text-accent" />
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {summaryStats.sprintGoalsCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summaryStats.totalSprintWins} beat-the-clock win
            {summaryStats.totalSprintWins === 1 ? "" : "s"}
          </p>
        </div>
      </div>

      {/* Controls & Filters Bar */}
      <section className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-3 sourai-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Status Tabs */}
          <div
            role="tablist"
            aria-label="Filter goals by status"
            className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 p-1"
          >
            {STATUS_TABS.map((tab) => {
              const TabIcon = tab.icon;
              const selected = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? "bg-accent text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <TabIcon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                      selected
                        ? "bg-white/20 text-white"
                        : "bg-slate-200/80 dark:bg-surface-800 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {summaryStats.counts[tab.id]}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search + Refresh + New Goal */}
          <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
            <div className="relative flex-1 sm:w-56 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search goals or milestones..."
                aria-label="Search goals"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 py-1.5 pl-8 pr-3 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleRefreshClick()}
              disabled={loading || refreshing}
              aria-label="Refresh goals"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-accent disabled:opacity-50 transition-colors"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  loading || refreshing ? "animate-spin" : ""
                }`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (isCreateOpen) {
                  setIsCreateOpen(false);
                } else {
                  openCreateForm(false);
                }
              }}
              aria-expanded={isCreateOpen}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 transition-opacity"
            >
              <Plus className="h-4 w-4" />
              <span>New Goal</span>
              {isCreateOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Life Pillar Pills + 50m Sprints Only Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800/80 pt-3">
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
            {visiblePillars.map((pillar) => {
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

          <button
            type="button"
            aria-pressed={sprintOnly}
            onClick={() => setSprintOnly((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
              sprintOnly
                ? "border-accent bg-accent/15 text-accent"
                : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-accent"
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span>50m Sprints Only</span>
          </button>
        </div>

        {/* Collapsible Create Form */}
        {isCreateOpen && (
          <GoalFormPanel
            mode="create"
            form={createForm}
            pillars={pillars}
            submitting={creating}
            validationError={createValidationError}
            onChange={(next) => {
              setCreateForm(next);
              if (createValidationError) {
                setCreateValidationError(null);
              }
            }}
            onSubmit={(e) => void handleCreateSubmit(e)}
            onCancel={() => {
              setIsCreateOpen(false);
              setCreateValidationError(null);
            }}
          />
        )}
      </section>

      {/* Inline API Error Banner */}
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
            aria-label="Dismiss goals error"
            className="rounded-md p-1 hover:bg-rose-500/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Fallback Edit Form when edited goal is outside current filter */}
      {editingGoal && !isEditingGoalInFilteredList && (
        <GoalFormPanel
          mode="edit"
          form={editForm}
          pillars={pillars}
          submitting={savingEdit}
          validationError={editValidationError}
          onChange={(next) => {
            setEditForm(next);
            if (editValidationError) {
              setEditValidationError(null);
            }
          }}
          onSubmit={(e) => void handleEditSubmit(e, editingGoal.id)}
          onCancel={() => {
            setEditingGoalId(null);
            setEditValidationError(null);
          }}
        />
      )}

      {/* Loading / Zero-State / Filtered Empty State / Goal Cards */}
      {loading && goals.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-8 text-center">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Loading goals and milestones...
          </p>
        </section>
      ) : goals.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-surface-900 p-8 text-center space-y-3">
          <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/15 text-accent">
            <Target className="h-5 w-5" />
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Set Your Multi-Pillar Goals &amp; Milestones
          </h3>
          <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Break big outcomes into concrete milestones, link daily tasks and
            reward wants, and tackle 1-hour goals in focused 50-minute sprints.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => openCreateForm(false)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 transition-opacity"
            >
              <Plus className="h-4 w-4" />
              <span>Create First Goal</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateForm(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-accent/30 bg-accent/10 px-4 py-2 text-xs font-semibold text-accent hover:bg-accent/20 transition-colors"
            >
              <Zap className="h-4 w-4" />
              <span>New 50m Sprint Goal</span>
            </button>
          </div>
        </section>
      ) : filteredGoals.length === 0 ? (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-6 text-center space-y-2.5">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No goals match your active filters.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Try switching status tabs or clearing your pillar, sprint, or search
            filters.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => resetFilters("all")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/10 transition-colors"
              >
                Show All Goals
              </button>
            )}
            <button
              type="button"
              onClick={() => openCreateForm(sprintOnly)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 transition-opacity"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Goal</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 items-start">
          {filteredGoals.map((goal) =>
            editingGoalId === goal.id ? (
              <div key={goal.id} className="lg:col-span-2">
                <GoalFormPanel
                  mode="edit"
                  form={editForm}
                  pillars={pillars}
                  submitting={savingEdit}
                  validationError={editValidationError}
                  onChange={(next) => {
                    setEditForm(next);
                    if (editValidationError) {
                      setEditValidationError(null);
                    }
                  }}
                  onSubmit={(e) => void handleEditSubmit(e, goal.id)}
                  onCancel={() => {
                    setEditingGoalId(null);
                    setEditValidationError(null);
                  }}
                />
              </div>
            ) : (
              <GoalCard
                key={goal.id}
                goal={goal}
                linkedWants={wantsByGoalId.get(goal.id)}
                isTimerActiveForGoal={activeTimerGoalId === goal.id}
                isBusy={busyGoalId === goal.id}
                onEdit={startEditingGoal}
                onDelete={handleDeleteGoal}
                onToggleStatus={handleToggleGoalStatus}
                onCreateMilestone={handleCreateMilestone}
                onUpdateMilestone={handleUpdateMilestone}
                onToggleMilestone={handleToggleMilestone}
                onDeleteMilestone={handleDeleteMilestone}
                onLaunchGoalSprint={onLaunchGoalSprint}
                onLaunchGoalFocus={onLaunchGoalFocus}
              />
            )
          )}
        </div>
      )}
    </div>
  );
}
