import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Gift,
  ListChecks,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import type {
  Goal,
  GoalStatus,
  Milestone,
  MilestoneCreate,
  MilestoneUpdate,
  Want,
} from "../../types/sourai";

export interface GoalCardProps {
  goal: Goal;
  linkedWants?: Want[];
  isTimerActiveForGoal?: boolean;
  isBusy?: boolean;
  onEdit: (goal: Goal) => void;
  onDelete: (goalId: number) => Promise<void>;
  onToggleStatus: (goal: Goal) => Promise<void>;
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

const STATUS_BADGE_MAP: Record<
  GoalStatus,
  { label: string; className: string }
> = {
  active: {
    label: "Active",
    className: "border-accent/30 bg-accent/10 text-accent",
  },
  completed: {
    label: "Completed",
    className:
      "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
  paused: {
    label: "Paused",
    className:
      "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  archived: {
    label: "Archived",
    className:
      "border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-surface-800 text-slate-600 dark:text-slate-400",
  },
};

function formatMetricNumber(value: number): string {
  if (Number.isInteger(value)) {
    return String(value);
  }
  return Number(value.toFixed(2)).toString();
}

function formatMetricLabel(goal: Goal): string | null {
  if (goal.metric_target === null || goal.metric_target <= 0) {
    return null;
  }
  const current = formatMetricNumber(goal.metric_current ?? 0);
  const target = formatMetricNumber(goal.metric_target);
  const unit = goal.metric_unit ? ` ${goal.metric_unit}` : "";
  return `${current}/${target}${unit}`;
}

function formatProgressSource(goal: Goal): string {
  switch (goal.progress_source) {
    case "milestones":
      return `${goal.milestones_completed}/${goal.milestones_total} milestones`;
    case "tasks":
      return `${goal.linked_tasks_completed}/${goal.linked_tasks_total} tasks`;
    case "metric":
      return formatMetricLabel(goal) ?? "Metric progress";
    case "manual":
      return "Manual override";
    case "status":
      return "Marked completed";
    case "none":
    default:
      return "No progress items yet";
  }
}

/**
 * Interactive Goal card with progress bar, linked tasks/focus/wants summary,
 * inline milestones CRUD, and direct Focus Timer / 50m sprint launching.
 */
export function GoalCard({
  goal,
  linkedWants = [],
  isTimerActiveForGoal = false,
  isBusy = false,
  onEdit,
  onDelete,
  onToggleStatus,
  onCreateMilestone,
  onUpdateMilestone,
  onToggleMilestone,
  onDeleteMilestone,
  onLaunchGoalSprint,
  onLaunchGoalFocus,
}: GoalCardProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);

  const [showMilestones, setShowMilestones] = useState(true);
  const [showLinkedTasks, setShowLinkedTasks] = useState(false);

  const [newMilestoneTitle, setNewMilestoneTitle] = useState("");
  const [addingMilestone, setAddingMilestone] = useState(false);
  const [milestoneFormError, setMilestoneFormError] = useState<string | null>(
    null
  );

  const [editingMilestoneId, setEditingMilestoneId] = useState<number | null>(
    null
  );
  const [editingMilestoneTitle, setEditingMilestoneTitle] = useState("");
  const [busyMilestoneIds, setBusyMilestoneIds] = useState<Set<number>>(
    () => new Set()
  );

  const progressPct = Math.max(0, Math.min(100, Math.round(goal.progress_pct)));
  const isCompleted = goal.status === "completed";
  const canLaunchFocus =
    goal.status !== "completed" && goal.status !== "archived";
  const isSprintGoal = Boolean(
    goal.is_sprint_50 || goal.timebox_minutes === 50
  );
  const sprintEstimate = goal.estimated_minutes ?? 60;
  const sprintTarget = goal.timebox_minutes ?? 50;

  const statusMeta = STATUS_BADGE_MAP[goal.status];
  const progressSourceLabel = formatProgressSource(goal);
  const secondaryMetricLabel =
    goal.progress_source !== "metric" ? formatMetricLabel(goal) : null;

  const rewardCount =
    linkedWants.length > 0 ? linkedWants.length : goal.reward_wants_count;
  const rewardTitles = linkedWants.map((want) => want.title);

  const cardDisabled = isBusy || deleting || togglingStatus;

  const setMilestoneBusy = (milestoneId: number, active: boolean) => {
    setBusyMilestoneIds((prev) => {
      const next = new Set(prev);
      if (active) {
        next.add(milestoneId);
      } else {
        next.delete(milestoneId);
      }
      return next;
    });
  };

  const handleEditClick = () => {
    setConfirmDelete(false);
    setEditingMilestoneId(null);
    onEdit(goal);
  };

  const handleDeleteConfirm = async () => {
    setDeleting(true);
    try {
      await onDelete(goal.id);
    } catch {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const handleStatusToggle = async () => {
    setConfirmDelete(false);
    setTogglingStatus(true);
    try {
      await onToggleStatus(goal);
    } catch {
      // Surfaced by parent alert banner
    } finally {
      setTogglingStatus(false);
    }
  };

  const handleMilestoneToggle = async (milestoneId: number) => {
    setMilestoneBusy(milestoneId, true);
    try {
      await onToggleMilestone(milestoneId);
    } catch {
      // Surfaced by parent alert banner
    } finally {
      setMilestoneBusy(milestoneId, false);
    }
  };

  const handleMilestoneDelete = async (milestoneId: number) => {
    if (editingMilestoneId === milestoneId) {
      setEditingMilestoneId(null);
    }
    setMilestoneBusy(milestoneId, true);
    try {
      await onDeleteMilestone(milestoneId);
    } catch {
      // Surfaced by parent alert banner
    } finally {
      setMilestoneBusy(milestoneId, false);
    }
  };

  const startEditingMilestone = (milestone: Milestone) => {
    setMilestoneFormError(null);
    setEditingMilestoneId(milestone.id);
    setEditingMilestoneTitle(milestone.title);
  };

  const handleMilestoneEditSubmit = async (
    e: FormEvent,
    milestone: Milestone
  ) => {
    e.preventDefault();
    const trimmed = editingMilestoneTitle.trim();
    if (!trimmed) {
      setMilestoneFormError("Milestone title cannot be empty.");
      return;
    }
    if (trimmed.length > 200) {
      setMilestoneFormError("Milestone title must be 200 characters or fewer.");
      return;
    }
    if (trimmed === milestone.title) {
      setEditingMilestoneId(null);
      return;
    }
    setMilestoneFormError(null);
    setMilestoneBusy(milestone.id, true);
    try {
      await onUpdateMilestone(milestone.id, { title: trimmed });
      setEditingMilestoneId(null);
    } catch {
      // Surfaced by parent alert banner
    } finally {
      setMilestoneBusy(milestone.id, false);
    }
  };

  const handleAddMilestoneSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newMilestoneTitle.trim();
    if (!trimmed) {
      setMilestoneFormError("Enter a milestone title first.");
      return;
    }
    if (trimmed.length > 200) {
      setMilestoneFormError("Milestone title must be 200 characters or fewer.");
      return;
    }
    setMilestoneFormError(null);
    setAddingMilestone(true);
    try {
      await onCreateMilestone(goal.id, { title: trimmed });
      setNewMilestoneTitle("");
      setShowMilestones(true);
    } catch {
      // Preserve input so user can retry on API failure
    } finally {
      setAddingMilestone(false);
    }
  };

  return (
    <article
      className={`rounded-2xl border bg-white/90 dark:bg-surface-900/85 backdrop-blur-md p-4 sm:p-5 space-y-4 transition-all sourai-card ${
        isTimerActiveForGoal
          ? "border-accent/50 shadow-accent-glow"
          : "border-slate-200/80 dark:border-white/[0.07] hover:border-slate-300 dark:hover:border-white/[0.14]"
      }`}
    >
      {/* Header & Action Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              className={`text-base font-semibold leading-snug ${
                isCompleted
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-slate-900 dark:text-white"
              }`}
            >
              {goal.title}
            </h3>

            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.className}`}
            >
              {statusMeta.label}
            </span>

            {goal.pillar_name && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: goal.pillar_color ?? "#6366f1" }}
                  aria-hidden="true"
                />
                <span>{goal.pillar_name}</span>
              </span>
            )}

            {goal.target_date && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                  goal.is_overdue
                    ? "border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                    : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 text-slate-600 dark:text-slate-300"
                }`}
              >
                {goal.is_overdue ? (
                  <AlertTriangle className="h-3 w-3" />
                ) : (
                  <Calendar className="h-3 w-3" />
                )}
                <span>
                  {goal.is_overdue
                    ? `Overdue · ${goal.target_date}`
                    : goal.target_date}
                </span>
              </span>
            )}

            {isSprintGoal && (
              <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent tabular-nums">
                <Zap className="h-3 w-3" />
                <span>
                  50m Sprint Goal ({sprintEstimate}m → {sprintTarget}m)
                </span>
              </span>
            )}

            {goal.beat_timebox && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <Zap className="h-3 w-3" />
                <span>Beat 50m ⚡</span>
              </span>
            )}

            {isTimerActiveForGoal && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/15 px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                <span className="h-2 w-2 rounded-full bg-accent animate-pulse" />
                <span>Timer Active</span>
              </span>
            )}
          </div>

          {goal.description && (
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {goal.description}
            </p>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
          {canLaunchFocus && !isTimerActiveForGoal && (
            <>
              {isSprintGoal ? (
                <button
                  type="button"
                  disabled={cardDisabled}
                  onClick={() => onLaunchGoalSprint(goal)}
                  className="inline-flex items-center gap-1 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-50 transition-opacity"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Start 50m Sprint</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={cardDisabled}
                    onClick={() => onLaunchGoalFocus(goal)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent disabled:opacity-50 transition-colors"
                  >
                    <Play className="h-3 w-3" />
                    <span>Focus</span>
                  </button>
                  <button
                    type="button"
                    disabled={cardDisabled}
                    onClick={() => onLaunchGoalSprint(goal)}
                    title="Launch a 50-minute Sprint for this goal"
                    className="inline-flex items-center gap-1 rounded-xl border border-accent/30 bg-accent/10 px-2.5 py-1.5 text-xs font-semibold text-accent hover:bg-accent/20 disabled:opacity-50 transition-colors"
                  >
                    <Zap className="h-3 w-3" />
                    <span>Start 50m Sprint</span>
                  </button>
                </>
              )}
            </>
          )}

          <button
            type="button"
            disabled={cardDisabled}
            onClick={() => void handleStatusToggle()}
            aria-label={
              isCompleted
                ? `Reopen goal ${goal.title}`
                : `Complete goal ${goal.title}`
            }
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
              isCompleted
                ? "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
            }`}
          >
            {isCompleted ? (
              <>
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{togglingStatus ? "Updating..." : "Reopen"}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{togglingStatus ? "Completing..." : "Complete"}</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={cardDisabled}
            onClick={handleEditClick}
            aria-label={`Edit goal ${goal.title}`}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-accent/50 hover:text-accent disabled:opacity-50 transition-colors"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Edit</span>
          </button>

          {confirmDelete ? (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteConfirm()}
                className="rounded-xl bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Confirm"}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(false)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={cardDisabled}
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete goal ${goal.title}`}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:border-rose-500/40 hover:bg-rose-500/10 disabled:opacity-50 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Progress Bar & Source */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-900 dark:text-white tabular-nums">
              {progressPct}%
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              {progressSourceLabel}
            </span>
          </div>
          {secondaryMetricLabel && (
            <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 tabular-nums">
              Target: {secondaryMetricLabel}
            </span>
          )}
        </div>

        <div
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${goal.title} progress`}
          className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-surface-850"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              progressPct >= 100 ? "bg-emerald-500" : "bg-accent"
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Linked Summary Strip */}
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
        {goal.linked_tasks_total > 0 ? (
          <button
            type="button"
            aria-expanded={showLinkedTasks}
            onClick={() => setShowLinkedTasks((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1 font-medium tabular-nums hover:border-accent/40 hover:text-accent transition-colors"
          >
            <ListChecks className="h-3.5 w-3.5 text-accent" />
            <span>
              {goal.linked_tasks_completed}/{goal.linked_tasks_total} linked
              task{goal.linked_tasks_total === 1 ? "" : "s"}
            </span>
            {showLinkedTasks ? (
              <ChevronUp className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )}
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-850/70 px-2.5 py-1 text-slate-500 dark:text-slate-400 tabular-nums">
            <ListChecks className="h-3.5 w-3.5" />
            <span>0/0 linked tasks</span>
          </span>
        )}

        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-850/70 px-2.5 py-1 tabular-nums">
          <Clock className="h-3.5 w-3.5 text-slate-400" />
          <span>
            {goal.focus_minutes_logged}m · {goal.focus_sessions_count} session
            {goal.focus_sessions_count === 1 ? "" : "s"}
          </span>
        </span>

        {(isSprintGoal || goal.sprints_beaten_count > 0) && (
          <span className="inline-flex items-center gap-1 rounded-lg border border-accent/25 bg-accent/10 px-2.5 py-1 font-medium text-accent tabular-nums">
            <Zap className="h-3.5 w-3.5" />
            <span>
              {goal.sprints_beaten_count} sprint win
              {goal.sprints_beaten_count === 1 ? "" : "s"}
            </span>
          </span>
        )}

        {rewardCount > 0 && (
          <span
            title={
              rewardTitles.length > 0
                ? `Linked reward wants: ${rewardTitles.join(", ")}`
                : undefined
            }
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium tabular-nums ${
              isCompleted
                ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
            }`}
          >
            <Gift className="h-3.5 w-3.5" />
            <span>
              {rewardCount} reward want{rewardCount === 1 ? "" : "s"}
              {rewardTitles.length > 0
                ? `: ${rewardTitles.slice(0, 2).join(", ")}${
                    rewardTitles.length > 2 ? ` +${rewardTitles.length - 2}` : ""
                  }`
                : ""}
              {isCompleted ? " · Unlocked" : ""}
            </span>
          </span>
        )}
      </div>

      {/* Expandable Linked Tasks Drawer */}
      {showLinkedTasks && goal.linked_tasks.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-850/70 p-3 space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Linked Tasks
          </p>
          <ul className="space-y-1">
            {goal.linked_tasks.map((task) => (
              <li
                key={task.id}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {task.is_completed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  ) : (
                    <Circle className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  )}
                  <span
                    className={`truncate ${
                      task.is_completed
                        ? "line-through text-slate-400 dark:text-slate-500"
                        : "text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    {task.title}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 text-[10px] tabular-nums">
                  {task.beat_timebox && (
                    <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-600 dark:text-emerald-300">
                      Beat 50m
                    </span>
                  )}
                  {task.due_date && (
                    <span className="text-slate-500 dark:text-slate-400">
                      {task.due_date}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Milestones Checklist & Inline Add/Edit */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-850/70 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-expanded={showMilestones}
            onClick={() => setShowMilestones((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-accent transition-colors"
          >
            <span>
              Milestones ({goal.milestones_completed}/{goal.milestones_total})
            </span>
            {showMilestones ? (
              <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            )}
          </button>

          {goal.milestones_total > 0 && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {Math.round(
                (goal.milestones_completed / goal.milestones_total) * 100
              )}
              % steps done
            </span>
          )}
        </div>

        {showMilestones && (
          <div className="space-y-2">
            {goal.milestones.length === 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Break this goal into concrete checkpoints below.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {goal.milestones.map((milestone) => {
                  const isMilestoneBusy =
                    cardDisabled || busyMilestoneIds.has(milestone.id);
                  const isEditingThis = editingMilestoneId === milestone.id;

                  return (
                    <li
                      key={milestone.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-surface-900 px-2.5 py-2"
                    >
                      {isEditingThis ? (
                        <form
                          onSubmit={(e) =>
                            void handleMilestoneEditSubmit(e, milestone)
                          }
                          className="flex flex-1 items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={editingMilestoneTitle}
                            onChange={(e) =>
                              setEditingMilestoneTitle(e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                setEditingMilestoneId(null);
                                setMilestoneFormError(null);
                              }
                            }}
                            aria-label={`Edit milestone title for ${milestone.title}`}
                            maxLength={200}
                            autoFocus
                            disabled={isMilestoneBusy}
                            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1 text-xs text-slate-900 dark:text-white focus:border-accent focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={isMilestoneBusy}
                            aria-label="Save milestone title"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-white hover:opacity-90 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isMilestoneBusy}
                            onClick={() => {
                              setEditingMilestoneId(null);
                              setMilestoneFormError(null);
                            }}
                            aria-label="Cancel editing milestone"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-white"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <button
                              type="button"
                              disabled={isMilestoneBusy}
                              onClick={() =>
                                void handleMilestoneToggle(milestone.id)
                              }
                              aria-pressed={milestone.is_completed}
                              aria-label={
                                milestone.is_completed
                                  ? `Mark milestone ${milestone.title} incomplete`
                                  : `Complete milestone ${milestone.title}`
                              }
                              className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition-colors disabled:opacity-50 disabled:cursor-wait ${
                                milestone.is_completed
                                  ? "text-emerald-500"
                                  : "text-slate-400 hover:text-accent"
                              }`}
                            >
                              {milestone.is_completed ? (
                                <CheckCircle2 className="h-4 w-4" />
                              ) : (
                                <Circle className="h-4 w-4" />
                              )}
                            </button>

                            <span
                              className={`text-xs truncate ${
                                milestone.is_completed
                                  ? "line-through text-slate-400 dark:text-slate-500"
                                  : "text-slate-800 dark:text-slate-200"
                              }`}
                            >
                              {milestone.title}
                            </span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {canLaunchFocus && !milestone.is_completed && (
                              <button
                                type="button"
                                disabled={isMilestoneBusy}
                                onClick={() =>
                                  onLaunchGoalSprint(goal, milestone.title)
                                }
                                title={`Launch 50m sprint for "${milestone.title}"`}
                                aria-label={`Start 50m sprint for milestone ${milestone.title}`}
                                className="inline-flex items-center gap-0.5 rounded-lg border border-accent/30 bg-accent/10 px-1.5 py-1 text-[10px] font-semibold text-accent hover:bg-accent/20 disabled:opacity-50 transition-colors"
                              >
                                <Zap className="h-2.5 w-2.5" />
                                <span>50m</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isMilestoneBusy}
                              onClick={() => startEditingMilestone(milestone)}
                              aria-label={`Edit milestone ${milestone.title}`}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-surface-800 hover:text-accent disabled:opacity-50 transition-colors"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>

                            <button
                              type="button"
                              disabled={isMilestoneBusy}
                              onClick={() =>
                                void handleMilestoneDelete(milestone.id)
                              }
                              aria-label={`Delete milestone ${milestone.title}`}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 disabled:opacity-50 transition-colors"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {milestoneFormError && (
              <p
                role="alert"
                className="text-[11px] font-medium text-rose-600 dark:text-rose-400"
              >
                {milestoneFormError}
              </p>
            )}

            <form
              onSubmit={(e) => void handleAddMilestoneSubmit(e)}
              className="flex items-center gap-2 pt-0.5"
            >
              <input
                type="text"
                value={newMilestoneTitle}
                onChange={(e) => {
                  setNewMilestoneTitle(e.target.value);
                  if (milestoneFormError) {
                    setMilestoneFormError(null);
                  }
                }}
                placeholder="Add milestone..."
                aria-label={`Add milestone to ${goal.title}`}
                maxLength={200}
                disabled={cardDisabled || addingMilestone}
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={
                  cardDisabled || addingMilestone || !newMilestoneTitle.trim()
                }
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent disabled:opacity-45 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{addingMilestone ? "Adding..." : "Add"}</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </article>
  );
}
