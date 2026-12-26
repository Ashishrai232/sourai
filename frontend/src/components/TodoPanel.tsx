import { useMemo, useState, type FormEvent, type RefObject } from "react";
import {
  AlertCircle,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Pencil,
  Play,
  Plus,
  Search,
  Target,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { ApiError } from "../api/client";
import type {
  GoalSummary,
  Pillar,
  Task,
  TaskCreate,
  TaskPriority,
  TaskSort,
  TaskUpdate,
} from "../types/sourai";

export interface TodoPanelProps {
  tasks: Task[];
  pillars: Pillar[];
  goals: GoalSummary[];
  todayDate: string;
  activeTimerTaskId: number | null;
  quickAddInputRef?: RefObject<HTMLInputElement>;
  onCreateTask: (payload: TaskCreate) => Promise<void>;
  onUpdateTask: (id: number, patch: TaskUpdate) => Promise<void>;
  onToggleTask: (id: number) => Promise<void>;
  onDeleteTask: (id: number) => Promise<void>;
  onLaunchSprint: (task: Task) => void;
  onLaunchFocus: (task: Task) => void;
}

type StatusTab = "open" | "all" | "completed" | "sprint_50";

interface PriorityMeta {
  label: string;
  weight: number;
  badgeClass: string;
}

const PRIORITY_META: Record<TaskPriority, PriorityMeta> = {
  urgent: {
    label: "Urgent",
    weight: 4,
    badgeClass:
      "border-rose-500/30 bg-rose-500/15 text-rose-700 dark:text-rose-300",
  },
  high: {
    label: "High",
    weight: 3,
    badgeClass:
      "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  medium: {
    label: "Medium",
    weight: 2,
    badgeClass: "border-accent/30 bg-accent/15 text-accent",
  },
  low: {
    label: "Low",
    weight: 1,
    badgeClass:
      "border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 text-slate-600 dark:text-slate-300",
  },
};

const PRIORITY_OPTIONS: TaskPriority[] = ["low", "medium", "high", "urgent"];

interface TaskFormState {
  title: string;
  notes: string;
  priority: TaskPriority;
  pillarId: string;
  goalId: string;
  dueDate: string;
  isSprint50: boolean;
}

function createEmptyFormState(): TaskFormState {
  return {
    title: "",
    notes: "",
    priority: "medium",
    pillarId: "",
    goalId: "",
    dueDate: "",
    isSprint50: false,
  };
}

function createEditFormState(task: Task): TaskFormState {
  return {
    title: task.title,
    notes: task.notes ?? "",
    priority: task.priority,
    pillarId: task.pillar_id !== null ? String(task.pillar_id) : "",
    goalId: task.goal_id !== null ? String(task.goal_id) : "",
    dueDate: task.due_date ?? "",
    isSprint50: task.is_sprint_50 || task.timebox_minutes !== null,
  };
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

function isSprintTask(task: Task): boolean {
  return task.is_sprint_50 || task.timebox_minutes !== null;
}

function compareDueDates(a: string | null, b: string | null): number {
  if (a && b) {
    return a.localeCompare(b);
  }
  if (a) {
    return -1;
  }
  if (b) {
    return 1;
  }
  return 0;
}

function compareTasks(a: Task, b: Task, sort: TaskSort): number {
  const aPriority = PRIORITY_META[a.priority]?.weight ?? 2;
  const bPriority = PRIORITY_META[b.priority]?.weight ?? 2;

  if (sort === "priority") {
    if (a.is_completed !== b.is_completed) {
      return a.is_completed ? 1 : -1;
    }
    if (bPriority !== aPriority) {
      return bPriority - aPriority;
    }
    const dueCmp = compareDueDates(a.due_date, b.due_date);
    if (dueCmp !== 0) {
      return dueCmp;
    }
    return b.id - a.id;
  }

  if (sort === "due_date") {
    if (a.is_completed !== b.is_completed) {
      return a.is_completed ? 1 : -1;
    }
    const dueCmp = compareDueDates(a.due_date, b.due_date);
    if (dueCmp !== 0) {
      return dueCmp;
    }
    if (bPriority !== aPriority) {
      return bPriority - aPriority;
    }
    return b.id - a.id;
  }

  if (sort === "created_at") {
    const createdCmp = b.created_at.localeCompare(a.created_at);
    return createdCmp !== 0 ? createdCmp : b.id - a.id;
  }

  // "smart": incomplete first, overdue/due soon & higher priority & sprint-tagged up front
  if (a.is_completed !== b.is_completed) {
    return a.is_completed ? 1 : -1;
  }
  if (bPriority !== aPriority) {
    return bPriority - aPriority;
  }
  const dueCmp = compareDueDates(a.due_date, b.due_date);
  if (dueCmp !== 0) {
    return dueCmp;
  }
  const aSprint = isSprintTask(a) ? 1 : 0;
  const bSprint = isSprintTask(b) ? 1 : 0;
  if (bSprint !== aSprint) {
    return bSprint - aSprint;
  }
  return b.id - a.id;
}

export function TodoPanel({
  tasks,
  pillars,
  goals,
  todayDate,
  activeTimerTaskId,
  quickAddInputRef,
  onCreateTask,
  onUpdateTask,
  onToggleTask,
  onDeleteTask,
  onLaunchSprint,
  onLaunchFocus,
}: TodoPanelProps) {
  const [draft, setDraft] = useState<TaskFormState>(() =>
    createEmptyFormState()
  );
  const [showDraftNotes, setShowDraftNotes] = useState<boolean>(false);
  const [creating, setCreating] = useState<boolean>(false);

  const [statusTab, setStatusTab] = useState<StatusTab>("open");
  const [pillarFilter, setPillarFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "all">(
    "all"
  );
  const [sortBy, setSortBy] = useState<TaskSort>("smart");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<TaskFormState>(() =>
    createEmptyFormState()
  );
  const [savingEdit, setSavingEdit] = useState<boolean>(false);

  const [expandedNoteIds, setExpandedNoteIds] = useState<Record<number, boolean>>(
    {}
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const activePillars = useMemo(
    () => pillars.filter((pillar) => pillar.is_active),
    [pillars]
  );

  const filterPillars = useMemo(() => {
    const usedIds = new Set(
      tasks
        .map((task) => task.pillar_id)
        .filter((id): id is number => id !== null)
    );
    return pillars.filter(
      (pillar) => pillar.is_active || usedIds.has(pillar.id)
    );
  }, [pillars, tasks]);

  const activeGoals = useMemo(
    () => goals.filter((goal) => goal.status === "active"),
    [goals]
  );

  const tabCounts = useMemo(() => {
    let open = 0;
    let completed = 0;
    let sprint50 = 0;
    for (const task of tasks) {
      if (task.is_completed) {
        completed += 1;
      } else {
        open += 1;
      }
      if (isSprintTask(task)) {
        sprint50 += 1;
      }
    }
    return {
      open,
      all: tasks.length,
      completed,
      sprint_50: sprint50,
    };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const pillarIdNum =
      pillarFilter === "all" ? null : Number.parseInt(pillarFilter, 10);

    return tasks
      .filter((task) => {
        if (statusTab === "open" && task.is_completed) {
          return false;
        }
        if (statusTab === "completed" && !task.is_completed) {
          return false;
        }
        if (statusTab === "sprint_50" && !isSprintTask(task)) {
          return false;
        }
        if (pillarIdNum !== null && task.pillar_id !== pillarIdNum) {
          return false;
        }
        if (priorityFilter !== "all" && task.priority !== priorityFilter) {
          return false;
        }
        if (query) {
          const haystack = [
            task.title,
            task.notes ?? "",
            task.pillar_name ?? "",
            task.goal_title ?? "",
          ]
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(query)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => compareTasks(a, b, sortBy));
  }, [tasks, statusTab, pillarFilter, priorityFilter, sortBy, searchQuery]);

  const handleCreateSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = draft.title.trim();
    if (!trimmedTitle) {
      setActionError("Please enter a task title.");
      return;
    }

    setActionError(null);
    setCreating(true);
    try {
      const payload: TaskCreate = {
        title: trimmedTitle,
        notes: draft.notes.trim(),
        priority: draft.priority,
        pillar_id: draft.pillarId ? Number.parseInt(draft.pillarId, 10) : null,
        goal_id: draft.goalId ? Number.parseInt(draft.goalId, 10) : null,
        due_date: draft.dueDate ? draft.dueDate : null,
        is_sprint_50: draft.isSprint50,
        estimated_minutes: draft.isSprint50 ? 60 : null,
        timebox_minutes: draft.isSprint50 ? 50 : null,
      };
      await onCreateTask(payload);
      setDraft((prev) => ({
        ...createEmptyFormState(),
        priority: prev.priority,
        pillarId: prev.pillarId,
      }));
      setShowDraftNotes(false);
    } catch (err) {
      setActionError(extractErrorMessage(err, "Could not create task."));
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (taskId: number) => {
    setActionError(null);
    setBusyTaskId(taskId);
    try {
      await onToggleTask(taskId);
    } catch (err) {
      setActionError(extractErrorMessage(err, "Could not update task status."));
    } finally {
      setBusyTaskId(null);
    }
  };

  const startEditing = (task: Task) => {
    setActionError(null);
    setConfirmDeleteId(null);
    setEditingTaskId(task.id);
    setEditForm(createEditFormState(task));
  };

  const cancelEditing = () => {
    setEditingTaskId(null);
  };

  const handleSaveEdit = async (event: FormEvent<HTMLFormElement>, id: number) => {
    event.preventDefault();
    const trimmedTitle = editForm.title.trim();
    if (!trimmedTitle) {
      setActionError("Task title cannot be empty.");
      return;
    }

    setActionError(null);
    setSavingEdit(true);
    try {
      const patch: TaskUpdate = {
        title: trimmedTitle,
        notes: editForm.notes.trim(),
        priority: editForm.priority,
        pillar_id: editForm.pillarId
          ? Number.parseInt(editForm.pillarId, 10)
          : null,
        goal_id: editForm.goalId ? Number.parseInt(editForm.goalId, 10) : null,
        due_date: editForm.dueDate ? editForm.dueDate : null,
        is_sprint_50: editForm.isSprint50,
        estimated_minutes: editForm.isSprint50 ? 60 : null,
        timebox_minutes: editForm.isSprint50 ? 50 : null,
      };
      await onUpdateTask(id, patch);
      setEditingTaskId(null);
    } catch (err) {
      setActionError(extractErrorMessage(err, "Could not save task changes."));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteConfirm = async (taskId: number) => {
    setActionError(null);
    setBusyTaskId(taskId);
    try {
      await onDeleteTask(taskId);
      setConfirmDeleteId(null);
      if (editingTaskId === taskId) {
        setEditingTaskId(null);
      }
    } catch (err) {
      setActionError(extractErrorMessage(err, "Could not delete task."));
    } finally {
      setBusyTaskId(null);
    }
  };

  const toggleNotesPreview = (taskId: number) => {
    setExpandedNoteIds((prev) => ({
      ...prev,
      [taskId]: !prev[taskId],
    }));
  };

  const statusTabs: { id: StatusTab; label: string; count: number }[] = [
    { id: "open", label: "Open", count: tabCounts.open },
    { id: "all", label: "All", count: tabCounts.all },
    { id: "completed", label: "Completed", count: tabCounts.completed },
    { id: "sprint_50", label: "50m Sprints", count: tabCounts.sprint_50 },
  ];

  const hasActiveFilters =
    pillarFilter !== "all" ||
    priorityFilter !== "all" ||
    searchQuery.trim() !== "";

  return (
    <section
      aria-label="To-Do Manager & 50-Minute Sprints"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4 sm:p-5 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <CheckSquare className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                Today&apos;s To-Dos &amp; 50m Sprints
              </h2>
              <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                {tabCounts.open} open
              </span>
              {tabCounts.sprint_50 > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent tabular-nums">
                  <Zap className="h-3 w-3" />
                  {tabCounts.sprint_50} sprints
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              1-tap completion, pillar &amp; goal tagging, or launch a 1h goal in
              50 mins
            </p>
          </div>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{actionError}</span>
          </span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Dismiss task error"
            className="rounded p-0.5 hover:bg-rose-500/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Quick-add form */}
      <form
        onSubmit={handleCreateSubmit}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-850/70 p-3 space-y-2.5"
      >
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            ref={quickAddInputRef}
            type="text"
            value={draft.title}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, title: e.target.value }))
            }
            placeholder="Add a task or 1-hour goal to tackle..."
            aria-label="New task title"
            disabled={creating}
            className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
          />
          <button
            type="submit"
            disabled={creating || !draft.title.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 transition-opacity disabled:opacity-50 shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{creating ? "Adding..." : "+ Add Task"}</span>
          </button>
        </div>

        {/* Compact option row */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={draft.priority}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                priority: e.target.value as TaskPriority,
              }))
            }
            aria-label="New task priority"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-accent focus:outline-none"
          >
            {PRIORITY_OPTIONS.map((priority) => (
              <option key={priority} value={priority}>
                Priority: {PRIORITY_META[priority].label}
              </option>
            ))}
          </select>

          <select
            value={draft.pillarId}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, pillarId: e.target.value }))
            }
            aria-label="New task pillar"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-accent focus:outline-none max-w-[180px]"
          >
            <option value="">Pillar: None</option>
            {activePillars.map((pillar) => (
              <option key={pillar.id} value={String(pillar.id)}>
                {pillar.name}
              </option>
            ))}
          </select>

          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-1">
            <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <input
              type="date"
              value={draft.dueDate}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, dueDate: e.target.value }))
              }
              aria-label="New task due date"
              className="bg-transparent text-xs text-slate-700 dark:text-slate-200 focus:outline-none"
            />
            {draft.dueDate !== todayDate && (
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({ ...prev, dueDate: todayDate }))
                }
                className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-accent hover:bg-accent/10"
              >
                Today
              </button>
            )}
          </div>

          <select
            value={draft.goalId}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, goalId: e.target.value }))
            }
            disabled={activeGoals.length === 0}
            aria-label="Link task to goal"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-accent focus:outline-none max-w-[190px] disabled:opacity-55"
          >
            <option value="">
              {activeGoals.length === 0 ? "Goal: None yet" : "Goal: None"}
            </option>
            {activeGoals.map((goal) => (
              <option key={goal.id} value={String(goal.id)}>
                {goal.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-pressed={draft.isSprint50}
            onClick={() =>
              setDraft((prev) => ({ ...prev, isSprint50: !prev.isSprint50 }))
            }
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              draft.isSprint50
                ? "border-accent bg-accent/15 text-accent font-semibold"
                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-600 dark:text-slate-300 hover:border-accent/50 hover:text-accent"
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span>1h Goal → 50m Sprint</span>
          </button>

          <button
            type="button"
            aria-expanded={showDraftNotes}
            onClick={() => setShowDraftNotes((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-accent/50 hover:text-accent transition-colors"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Notes</span>
          </button>
        </div>

        {showDraftNotes && (
          <textarea
            rows={2}
            value={draft.notes}
            onChange={(e) =>
              setDraft((prev) => ({ ...prev, notes: e.target.value }))
            }
            placeholder="Optional context, checklist, or definition of done..."
            aria-label="New task notes"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-accent focus:outline-none"
          />
        )}
      </form>

      {/* Filter & Sort toolbar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Task status filter"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-surface-850 p-1"
          >
            {statusTabs.map((tab) => {
              const isActive = statusTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setStatusTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    isActive
                      ? "bg-accent text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                      isActive
                        ? "bg-white/20 text-white"
                        : "bg-slate-200/80 dark:bg-surface-800 text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks..."
                aria-label="Search tasks"
                className="w-40 sm:w-48 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-850 pl-8 pr-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-accent focus:outline-none"
              />
            </div>

            <select
              value={pillarFilter}
              onChange={(e) => setPillarFilter(e.target.value)}
              aria-label="Filter by pillar"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-850 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-accent focus:outline-none max-w-[155px]"
            >
              <option value="all">All Pillars</option>
              {filterPillars.map((pillar) => (
                <option key={pillar.id} value={String(pillar.id)}>
                  {pillar.name}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as TaskPriority | "all")
              }
              aria-label="Filter by priority"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-850 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-accent focus:outline-none"
            >
              <option value="all">All Priorities</option>
              {PRIORITY_OPTIONS.map((priority) => (
                <option key={priority} value={priority}>
                  {PRIORITY_META[priority].label}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as TaskSort)}
              aria-label="Sort tasks"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-850 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-accent focus:outline-none"
            >
              <option value="smart">Sort: Smart</option>
              <option value="priority">Sort: Priority</option>
              <option value="due_date">Sort: Due Date</option>
              <option value="created_at">Sort: Newest</option>
            </select>
          </div>
        </div>
      </div>

      {/* Task List */}
      {filteredTasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-surface-850/40 px-4 py-7 text-center space-y-2">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            {tasks.length === 0
              ? "No tasks yet — add your first priority above."
              : "No tasks match the current filter."}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setPillarFilter("all");
                setPriorityFilter("all");
                setSearchQuery("");
                setStatusTab("all");
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-1 text-xs font-medium text-accent hover:border-accent/50"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <ul className="space-y-2" aria-label="Task list">
          {filteredTasks.map((task) => {
            const isEditing = editingTaskId === task.id;
            const isConfirmingDelete = confirmDeleteId === task.id;
            const isBusy = busyTaskId === task.id;
            const sprintTagged = isSprintTask(task);
            const sprintTarget = task.timebox_minutes ?? 50;
            const sprintEstimate = task.estimated_minutes ?? 60;
            const isRunningInTimer = activeTimerTaskId === task.id;
            const isOverdue =
              !task.is_completed &&
              task.due_date !== null &&
              task.due_date < todayDate;
            const isDueToday = task.due_date === todayDate;
            const hasNotes = Boolean(task.notes && task.notes.trim());
            const notesExpanded = Boolean(expandedNoteIds[task.id]);
            const priorityInfo = PRIORITY_META[task.priority];

            if (isEditing) {
              return (
                <li
                  key={task.id}
                  className="rounded-xl border border-accent/40 bg-slate-50 dark:bg-surface-850 p-3"
                >
                  <form
                    onSubmit={(e) => void handleSaveEdit(e, task.id)}
                    className="space-y-2.5"
                  >
                    <input
                      type="text"
                      value={editForm.title}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          title: e.target.value,
                        }))
                      }
                      aria-label={`Edit title for ${task.title}`}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-accent focus:outline-none"
                    />
                    <textarea
                      rows={2}
                      value={editForm.notes}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          notes: e.target.value,
                        }))
                      }
                      placeholder="Notes..."
                      aria-label={`Edit notes for ${task.title}`}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-accent focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={editForm.priority}
                        onChange={(e) =>
                          setEditForm((prev) => ({
                            ...prev,
                            priority: e.target.value as TaskPriority,
                          }))
                        }
                        aria-label="Edit task priority"
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200"
                      >
                        {PRIORITY_OPTIONS.map((p) => (
                          <option key={p} value={p}>
                            {PRIORITY_META[p].label}
                          </option>
                        ))}
                      </select>

                      <select
                        value={editForm.pillarId}
                        onChange={(e) =>
                          setEditForm((prev) => ({
                            ...prev,
                            pillarId: e.target.value,
                          }))
                        }
                        aria-label="Edit task pillar"
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 max-w-[165px]"
                      >
                        <option value="">No Pillar</option>
                        {filterPillars.map((pillar) => (
                          <option key={pillar.id} value={String(pillar.id)}>
                            {pillar.name}
                          </option>
                        ))}
                      </select>

                      <input
                        type="date"
                        value={editForm.dueDate}
                        onChange={(e) =>
                          setEditForm((prev) => ({
                            ...prev,
                            dueDate: e.target.value,
                          }))
                        }
                        aria-label="Edit task due date"
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200"
                      />

                      <select
                        value={editForm.goalId}
                        onChange={(e) =>
                          setEditForm((prev) => ({
                            ...prev,
                            goalId: e.target.value,
                          }))
                        }
                        aria-label="Edit task goal"
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 max-w-[175px]"
                      >
                        <option value="">No Goal</option>
                        {goals.map((goal) => (
                          <option key={goal.id} value={String(goal.id)}>
                            {goal.title}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        aria-pressed={editForm.isSprint50}
                        onClick={() =>
                          setEditForm((prev) => ({
                            ...prev,
                            isSprint50: !prev.isSprint50,
                          }))
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                          editForm.isSprint50
                            ? "border-accent bg-accent/15 text-accent font-semibold"
                            : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        <Zap className="h-3 w-3" />
                        <span>1h Goal → 50m Sprint</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={cancelEditing}
                        disabled={savingEdit}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
                      >
                        {savingEdit ? "Saving..." : "Save Changes"}
                      </button>
                    </div>
                  </form>
                </li>
              );
            }

            return (
              <li
                key={task.id}
                className={`rounded-xl border p-3 transition-colors ${
                  task.is_completed
                    ? "border-slate-200/80 dark:border-slate-800/80 bg-slate-50/60 dark:bg-surface-850/40"
                    : isRunningInTimer
                      ? "border-accent/50 bg-accent/5"
                      : "border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-850/70 hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                  {/* Left: checkbox + title + metadata */}
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggle(task.id)}
                      aria-label={
                        task.is_completed ? "Reopen task" : "Complete task"
                      }
                      aria-pressed={task.is_completed}
                      className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-all ${
                        task.is_completed
                          ? "border-emerald-500 bg-emerald-500 text-white"
                          : "border-slate-300 dark:border-slate-600 bg-white dark:bg-surface-900 text-transparent hover:border-accent"
                      } disabled:opacity-50`}
                    >
                      <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                    </button>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-sm font-medium break-words ${
                            task.is_completed
                              ? "line-through text-slate-400 dark:text-slate-500"
                              : "text-slate-900 dark:text-slate-100"
                          }`}
                        >
                          {task.title}
                        </span>
                        {hasNotes && (
                          <button
                            type="button"
                            onClick={() => toggleNotesPreview(task.id)}
                            aria-expanded={notesExpanded}
                            aria-label={
                              notesExpanded ? "Hide notes" : "Show notes"
                            }
                            className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-surface-800"
                          >
                            {notesExpanded ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )}
                            <span>Notes</span>
                          </button>
                        )}
                      </div>

                      {hasNotes && notesExpanded && (
                        <p className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-surface-900 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                          {task.notes}
                        </p>
                      )}

                      {/* Metadata chips */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${priorityInfo.badgeClass}`}
                        >
                          {priorityInfo.label}
                        </span>

                        {task.pillar_name && (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{
                                backgroundColor:
                                  task.pillar_color ?? "#6366f1",
                              }}
                            />
                            <span>{task.pillar_name}</span>
                          </span>
                        )}

                        {task.due_date && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                              isOverdue
                                ? "border-rose-500/30 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                : isDueToday
                                  ? "border-accent/30 bg-accent/10 text-accent"
                                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            <Calendar className="h-3 w-3" />
                            <span>
                              {isOverdue
                                ? `Overdue · ${task.due_date}`
                                : isDueToday
                                  ? "Today"
                                  : task.due_date}
                            </span>
                          </span>
                        )}

                        {task.goal_title && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                            <Target className="h-3 w-3 text-accent" />
                            <span className="max-w-[140px] truncate">
                              {task.goal_title}
                            </span>
                          </span>
                        )}

                        {sprintTagged && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent tabular-nums">
                            <Zap className="h-3 w-3" />
                            <span>
                              {sprintEstimate}m → {sprintTarget}m Sprint
                            </span>
                          </span>
                        )}

                        {task.is_completed && task.beat_timebox && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                            <Zap className="h-3 w-3" />
                            <span>Beat 50m Clock ⚡</span>
                          </span>
                        )}

                        {task.is_completed &&
                          sprintTagged &&
                          !task.beat_timebox &&
                          task.focus_minutes_logged > sprintTarget && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              <span>Overtime</span>
                            </span>
                          )}

                        {task.focus_minutes_logged > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                            <Clock className="h-3 w-3" />
                            <span>{task.focus_minutes_logged}m focused</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Timer launch + Edit + Delete */}
                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 pl-7 sm:pl-0">
                    {!task.is_completed &&
                      (isRunningInTimer ? (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent">
                          <span className="h-2 w-2 rounded-full bg-accent animate-pulse" />
                          <span>Running</span>
                        </span>
                      ) : sprintTagged ? (
                        <button
                          type="button"
                          onClick={() => onLaunchSprint(task)}
                          className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-white shadow-sm hover:opacity-95 transition-opacity"
                        >
                          <Zap className="h-3.5 w-3.5" />
                          <span>Start 50m Sprint</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onLaunchFocus(task)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent transition-colors"
                          >
                            <Play className="h-3 w-3" />
                            <span>Focus</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onLaunchSprint(task)}
                            title="Launch as 50-minute Sprint (1h goal in 50m)"
                            className="inline-flex items-center gap-1 rounded-lg border border-accent/30 bg-accent/10 px-2 py-1 text-xs font-semibold text-accent hover:bg-accent/20 transition-colors"
                          >
                            <Zap className="h-3 w-3" />
                            <span>50m Sprint</span>
                          </button>
                        </>
                      ))}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => startEditing(task)}
                      aria-label={`Edit task ${task.title}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-accent/50 hover:text-accent transition-colors disabled:opacity-50"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span className="hidden md:inline">Edit</span>
                    </button>

                    {isConfirmingDelete ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteConfirm(task.id)}
                          className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                        >
                          {isBusy ? "Deleting..." : "Confirm"}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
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
                        onClick={() => setConfirmDeleteId(task.id)}
                        aria-label={`Delete task ${task.title}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:border-rose-500/40 hover:bg-rose-500/10 transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
