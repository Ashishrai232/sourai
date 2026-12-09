import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ListChecks,
  SlidersHorizontal,
  X,
  Zap,
} from "lucide-react";
import type {
  Goal,
  GoalCreate,
  GoalStatus,
  GoalUpdate,
  Pillar,
} from "../../types/sourai";

export interface GoalFormState {
  title: string;
  description: string;
  pillar_id: string;
  status: GoalStatus;
  target_date: string;
  is_sprint_50: boolean;
  metric_current: string;
  metric_target: string;
  metric_unit: string;
  progress_override: string;
  initial_milestones_text: string;
}

export interface GoalFormPanelProps {
  mode: "create" | "edit";
  form: GoalFormState;
  pillars: Pillar[];
  submitting: boolean;
  validationError?: string | null;
  onChange: (next: GoalFormState) => void;
  onSubmit: (e: FormEvent) => void;
  onCancel: () => void;
}

const GOAL_STATUS_OPTIONS: Array<{ value: GoalStatus; label: string }> = [
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "paused", label: "Paused" },
  { value: "archived", label: "Archived" },
];

const MAX_INITIAL_MILESTONES = 50;
const MAX_MILESTONE_TITLE_LEN = 200;

/**
 * Create a blank GoalFormState with optional field overrides (e.g. default sprint flag).
 */
export function createInitialGoalFormState(
  overrides: Partial<GoalFormState> = {}
): GoalFormState {
  return {
    title: "",
    description: "",
    pillar_id: "",
    status: "active",
    target_date: "",
    is_sprint_50: false,
    metric_current: "",
    metric_target: "",
    metric_unit: "",
    progress_override: "",
    initial_milestones_text: "",
    ...overrides,
  };
}

/**
 * Convert an existing Goal record into controlled GoalFormState for editing.
 */
export function goalToFormState(goal: Goal): GoalFormState {
  return {
    title: goal.title,
    description: goal.description ?? "",
    pillar_id: goal.pillar_id !== null ? String(goal.pillar_id) : "",
    status: goal.status,
    target_date: goal.target_date ?? "",
    is_sprint_50: Boolean(goal.is_sprint_50 || goal.timebox_minutes === 50),
    metric_current:
      goal.metric_current !== null ? String(goal.metric_current) : "",
    metric_target:
      goal.metric_target !== null ? String(goal.metric_target) : "",
    metric_unit: goal.metric_unit ?? "",
    progress_override:
      goal.progress_override !== null ? String(goal.progress_override) : "",
    initial_milestones_text: "",
  };
}

/**
 * Parse newline-separated initial milestone lines into trimmed non-empty titles.
 */
export function parseInitialMilestones(rawText: string): string[] {
  return rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

interface ParsedGoalFields {
  base: GoalUpdate;
  milestones: string[];
  error: string | null;
}

function parseOptionalNumber(
  raw: string,
  label: string,
  min: number,
  max: number,
  integerOnly: boolean
): { value: number | null; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: null, error: null };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return { value: null, error: `${label} must be a valid number.` };
  }
  if (integerOnly && !Number.isInteger(parsed)) {
    return { value: null, error: `${label} must be a whole number.` };
  }
  if (parsed < min || parsed > max) {
    return {
      value: null,
      error: `${label} must be between ${min} and ${max}.`,
    };
  }
  return { value: parsed, error: null };
}

function parseGoalFormFields(
  form: GoalFormState,
  includeMilestones: boolean
): ParsedGoalFields {
  const title = form.title.trim();
  if (!title) {
    return {
      base: {},
      milestones: [],
      error: "Please enter a goal title.",
    };
  }
  if (title.length > 200) {
    return {
      base: {},
      milestones: [],
      error: "Goal title must be 200 characters or fewer.",
    };
  }

  const description = form.description.trim();
  if (description.length > 2000) {
    return {
      base: {},
      milestones: [],
      error: "Goal description must be 2000 characters or fewer.",
    };
  }

  const pillarId = form.pillar_id ? Number.parseInt(form.pillar_id, 10) : null;
  if (form.pillar_id && (pillarId === null || Number.isNaN(pillarId))) {
    return {
      base: {},
      milestones: [],
      error: "Selected Life Pillar is invalid.",
    };
  }

  const metricCurrent = parseOptionalNumber(
    form.metric_current,
    "Current metric",
    0,
    1_000_000_000,
    false
  );
  if (metricCurrent.error) {
    return { base: {}, milestones: [], error: metricCurrent.error };
  }

  const metricTarget = parseOptionalNumber(
    form.metric_target,
    "Target metric",
    0.001,
    1_000_000_000,
    false
  );
  if (metricTarget.error) {
    return { base: {}, milestones: [], error: metricTarget.error };
  }

  const metricUnit = form.metric_unit.trim();
  if (metricUnit.length > 40) {
    return {
      base: {},
      milestones: [],
      error: "Metric unit must be 40 characters or fewer.",
    };
  }

  const progressOverride = parseOptionalNumber(
    form.progress_override,
    "Manual progress override",
    0,
    100,
    true
  );
  if (progressOverride.error) {
    return { base: {}, milestones: [], error: progressOverride.error };
  }

  const milestones = includeMilestones
    ? parseInitialMilestones(form.initial_milestones_text)
    : [];
  if (milestones.length > MAX_INITIAL_MILESTONES) {
    return {
      base: {},
      milestones: [],
      error: `Add at most ${MAX_INITIAL_MILESTONES} initial milestones at once.`,
    };
  }
  const longMilestone = milestones.find(
    (m) => m.length > MAX_MILESTONE_TITLE_LEN
  );
  if (longMilestone) {
    return {
      base: {},
      milestones: [],
      error: `Each milestone title must be ${MAX_MILESTONE_TITLE_LEN} characters or fewer.`,
    };
  }

  const base: GoalUpdate = {
    title,
    description,
    pillar_id: pillarId,
    status: form.status,
    target_date: form.target_date.trim() || null,
    is_sprint_50: form.is_sprint_50,
    estimated_minutes: form.is_sprint_50 ? 60 : null,
    timebox_minutes: form.is_sprint_50 ? 50 : null,
    progress_override: progressOverride.value,
    metric_current: metricCurrent.value,
    metric_target: metricTarget.value,
    metric_unit: metricUnit,
  };

  return { base, milestones, error: null };
}

/**
 * Validate and build a GoalCreate payload (including initial milestones) from form state.
 */
export function buildGoalCreatePayload(form: GoalFormState): {
  payload: GoalCreate | null;
  error: string | null;
} {
  const parsed = parseGoalFormFields(form, true);
  if (parsed.error) {
    return { payload: null, error: parsed.error };
  }
  const payload: GoalCreate = {
    title: parsed.base.title ?? "",
    description: parsed.base.description,
    pillar_id: parsed.base.pillar_id,
    status: parsed.base.status,
    target_date: parsed.base.target_date,
    is_sprint_50: parsed.base.is_sprint_50,
    estimated_minutes: parsed.base.estimated_minutes,
    timebox_minutes: parsed.base.timebox_minutes,
    progress_override: parsed.base.progress_override,
    metric_current: parsed.base.metric_current,
    metric_target: parsed.base.metric_target,
    metric_unit: parsed.base.metric_unit,
    ...(parsed.milestones.length > 0 ? { milestones: parsed.milestones } : {}),
  };
  return { payload, error: null };
}

/**
 * Validate and build a GoalUpdate payload from form state.
 */
export function buildGoalUpdatePayload(form: GoalFormState): {
  payload: GoalUpdate | null;
  error: string | null;
} {
  const parsed = parseGoalFormFields(form, false);
  if (parsed.error) {
    return { payload: null, error: parsed.error };
  }
  return { payload: parsed.base, error: null };
}

/**
 * Responsive create/edit form panel for SOURAI Goals, 50m sprints, metrics, and milestones.
 */
export function GoalFormPanel({
  mode,
  form,
  pillars,
  submitting,
  validationError,
  onChange,
  onSubmit,
  onCancel,
}: GoalFormPanelProps) {
  const hasAdvancedValues = Boolean(
    form.metric_current.trim() ||
      form.metric_target.trim() ||
      form.metric_unit.trim() ||
      form.progress_override.trim()
  );
  const [showAdvancedProgress, setShowAdvancedProgress] = useState<boolean>(
    () => mode === "edit" && hasAdvancedValues
  );

  const visiblePillars = pillars.filter(
    (pillar) => pillar.is_active || String(pillar.id) === form.pillar_id
  );
  const initialMilestoneItems =
    mode === "create"
      ? parseInitialMilestones(form.initial_milestones_text)
      : [];

  return (
    <form
      onSubmit={onSubmit}
      className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-surface-850/90 p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            {mode === "create" ? "Create Long-Term Goal" : "Edit Goal"}
          </h3>
          {form.is_sprint_50 && (
            <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent/15 px-2 py-0.5 text-[10px] font-semibold text-accent">
              <Zap className="h-3 w-3" />
              <span>60m → 50m Sprint</span>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onCancel}
          aria-label="Close goal form"
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-surface-800 hover:text-slate-800 dark:hover:text-white transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {validationError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label
            htmlFor={`goal-title-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Goal Title *
          </label>
          <input
            id={`goal-title-${mode}`}
            type="text"
            value={form.title}
            onChange={(e) => onChange({ ...form, title: e.target.value })}
            placeholder="e.g. Ship SOURAI v1.0 & polish personal workflows"
            maxLength={200}
            required
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor={`goal-desc-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Description / Outcome (optional)
          </label>
          <textarea
            id={`goal-desc-${mode}`}
            rows={2}
            value={form.description}
            onChange={(e) => onChange({ ...form, description: e.target.value })}
            placeholder="Define what success looks like and why this goal matters..."
            maxLength={2000}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label
            htmlFor={`goal-pillar-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Life Pillar
          </label>
          <select
            id={`goal-pillar-${mode}`}
            value={form.pillar_id}
            onChange={(e) => onChange({ ...form, pillar_id: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-accent focus:outline-none"
          >
            <option value="">General (No pillar)</option>
            {visiblePillars.map((pillar) => (
              <option key={pillar.id} value={String(pillar.id)}>
                {pillar.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={`goal-status-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Status
          </label>
          <select
            id={`goal-status-${mode}`}
            value={form.status}
            onChange={(e) =>
              onChange({
                ...form,
                status: e.target.value as GoalStatus,
              })
            }
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-accent focus:outline-none"
          >
            {GOAL_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={`goal-target-date-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Target Date (optional)
          </label>
          <input
            id={`goal-target-date-${mode}`}
            type="date"
            value={form.target_date}
            onChange={(e) => onChange({ ...form, target_date: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white tabular-nums focus:border-accent focus:outline-none"
          />
        </div>
      </div>

      {/* 50m Sprint Challenge Switch + Collapsible Metric/Override Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
        <button
          type="button"
          role="switch"
          aria-checked={form.is_sprint_50}
          onClick={() =>
            onChange({ ...form, is_sprint_50: !form.is_sprint_50 })
          }
          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
            form.is_sprint_50
              ? "border-accent/40 bg-accent/15 text-accent"
              : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-600 dark:text-slate-300 hover:border-accent/40"
          }`}
        >
          <Zap className="h-3.5 w-3.5" />
          <span>1-Hour Goal → 50m Sprint</span>
          <span className="rounded-full bg-black/10 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
            {form.is_sprint_50 ? "50m ON" : "OFF"}
          </span>
        </button>

        <button
          type="button"
          aria-expanded={showAdvancedProgress}
          onClick={() => setShowAdvancedProgress((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-accent transition-colors"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Metric Target &amp; Progress Override</span>
          {hasAdvancedValues && !showAdvancedProgress && (
            <span className="rounded-full bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
              Set
            </span>
          )}
          {showAdvancedProgress ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {form.is_sprint_50 && (
        <p className="rounded-xl border border-accent/25 bg-accent/10 px-3 py-2 text-[11px] text-slate-700 dark:text-slate-300">
          Time-box challenge active: estimated <span className="font-semibold tabular-nums">60m</span>{" "}
          target compressed into a strict <span className="font-semibold tabular-nums">50m</span> Focus Sprint (1h goal in 50m).
        </p>
      )}

      {/* Optional Metric Target + Manual Progress Override */}
      {showAdvancedProgress && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white/80 dark:bg-surface-900/80 p-3.5 space-y-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label
                htmlFor={`goal-metric-current-${mode}`}
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Metric Current
              </label>
              <input
                id={`goal-metric-current-${mode}`}
                type="number"
                min={0}
                step="any"
                value={form.metric_current}
                onChange={(e) =>
                  onChange({ ...form, metric_current: e.target.value })
                }
                placeholder="e.g. 12"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-1.5 text-sm text-slate-900 dark:text-white tabular-nums focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor={`goal-metric-target-${mode}`}
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Metric Target
              </label>
              <input
                id={`goal-metric-target-${mode}`}
                type="number"
                min={0.001}
                step="any"
                value={form.metric_target}
                onChange={(e) =>
                  onChange({ ...form, metric_target: e.target.value })
                }
                placeholder="e.g. 50"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-1.5 text-sm text-slate-900 dark:text-white tabular-nums focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor={`goal-metric-unit-${mode}`}
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Unit
              </label>
              <input
                id={`goal-metric-unit-${mode}`}
                type="text"
                value={form.metric_unit}
                onChange={(e) =>
                  onChange({ ...form, metric_unit: e.target.value })
                }
                placeholder="km, chapters, hours"
                maxLength={40}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-1.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor={`goal-progress-override-${mode}`}
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Manual Override (%)
              </label>
              <input
                id={`goal-progress-override-${mode}`}
                type="number"
                min={0}
                max={100}
                step={1}
                value={form.progress_override}
                onChange={(e) =>
                  onChange({ ...form, progress_override: e.target.value })
                }
                placeholder="Auto"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-1.5 text-sm text-slate-900 dark:text-white tabular-nums focus:border-accent focus:outline-none"
              />
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Leave Manual Override empty for automatic progress from milestones,
            linked tasks, or your metric target.
          </p>
        </div>
      )}

      {/* Initial Milestones (Create mode only) */}
      {mode === "create" && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="goal-initial-milestones"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <ListChecks className="h-3.5 w-3.5 text-accent" />
              <span>Initial Milestones (optional, one per line)</span>
            </label>
            {initialMilestoneItems.length > 0 && (
              <span className="rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold text-accent tabular-nums">
                {initialMilestoneItems.length} queued
              </span>
            )}
          </div>
          <textarea
            id="goal-initial-milestones"
            rows={3}
            value={form.initial_milestones_text}
            onChange={(e) =>
              onChange({ ...form, initial_milestones_text: e.target.value })
            }
            placeholder={"Define first steps, one per line:\nAudit baseline\nComplete 3 deep sprints\nReview & ship"}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-xs leading-relaxed text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
          />
        </div>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          disabled={submitting}
          onClick={onCancel}
          className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-surface-800 disabled:opacity-50 transition-colors"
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
              ? "Saving..."
              : mode === "create"
                ? "Create Goal"
                : "Save Changes"}
          </span>
        </button>
      </div>
    </form>
  );
}
