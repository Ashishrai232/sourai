import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertCircle, CalendarClock, Gift, Sparkles, X } from "lucide-react";
import { ApiError, getLocalDateIso } from "../../api/client";
import type {
  Goal,
  Pillar,
  Want,
  WantCreate,
  WantPriority,
  WantStatus,
} from "../../types/sourai";

export const WANT_CATEGORY_PRESETS = [
  "Grooming & Style",
  "Books",
  "Tech & Gear",
  "Experiences",
  "Home & Environment",
  "General",
] as const;

export const WANT_CURRENCY_PRESETS = [
  "USD",
  "EUR",
  "GBP",
  "INR",
  "CAD",
  "AUD",
] as const;

export const WANT_PRIORITY_OPTIONS: ReadonlyArray<{
  value: WantPriority;
  label: string;
  activeClass: string;
}> = [
  {
    value: "high",
    label: "High",
    activeClass:
      "border-rose-500/50 bg-rose-500/15 text-rose-600 dark:text-rose-300",
  },
  {
    value: "medium",
    label: "Medium",
    activeClass:
      "border-amber-500/50 bg-amber-500/15 text-amber-600 dark:text-amber-300",
  },
  {
    value: "low",
    label: "Low",
    activeClass:
      "border-slate-400/60 bg-slate-500/15 text-slate-700 dark:text-slate-200",
  },
];

export const WANT_STATUS_OPTIONS: ReadonlyArray<{
  value: WantStatus;
  label: string;
  shortLabel: string;
}> = [
  {
    value: "waiting",
    label: "Cooling Off / Want",
    shortLabel: "Cooling Off",
  },
  {
    value: "approved",
    label: "Saved For / Ready",
    shortLabel: "Saved For",
  },
  {
    value: "purchased",
    label: "Acquired",
    shortLabel: "Acquired",
  },
  {
    value: "archived",
    label: "Skipped",
    shortLabel: "Skipped",
  },
];

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  const match = ISO_DATE_RE.exec(isoDate.trim());
  const base = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();
  if (Number.isNaN(base.getTime())) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + deltaDays);
    return getLocalDateIso(fallback);
  }
  base.setDate(base.getDate() + deltaDays);
  return getLocalDateIso(base);
}

function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(year, month - 1, day);
  return (
    dt.getFullYear() === year &&
    dt.getMonth() === month - 1 &&
    dt.getDate() === day
  );
}

function isPresetCurrency(code: string): boolean {
  const upper = code.trim().toUpperCase();
  return (WANT_CURRENCY_PRESETS as readonly string[]).includes(upper);
}

export interface WantFormState {
  title: string;
  category: string;
  estimated_cost: string;
  currency: string;
  priority: WantPriority;
  status: WantStatus;
  cooling_off_date: string;
  reward_goal_id: string;
  pillar_id: string;
  why_note: string;
  purchased_date: string;
}

export function createInitialWantFormState(todayDate: string): WantFormState {
  const safeToday = isValidIsoDate(todayDate)
    ? todayDate.trim()
    : getLocalDateIso();
  return {
    title: "",
    category: "General",
    estimated_cost: "",
    currency: "USD",
    priority: "medium",
    status: "waiting",
    cooling_off_date: addDaysToIsoDate(safeToday, 7),
    reward_goal_id: "",
    pillar_id: "",
    why_note: "",
    purchased_date: "",
  };
}

export function wantToFormState(want: Want): WantFormState {
  return {
    title: want.title,
    category: want.category || "General",
    estimated_cost:
      want.estimated_cost !== null && want.estimated_cost !== undefined
        ? String(want.estimated_cost)
        : "",
    currency: want.currency || "USD",
    priority: want.priority,
    status: want.status,
    cooling_off_date: want.cooling_off_date ?? "",
    reward_goal_id:
      want.reward_goal_id !== null ? String(want.reward_goal_id) : "",
    pillar_id: want.pillar_id !== null ? String(want.pillar_id) : "",
    why_note: want.why_note ?? "",
    purchased_date: want.purchased_date ?? "",
  };
}

export interface WantFormPanelProps {
  mode: "create" | "edit";
  initialWant?: Want | null;
  pillars: Pillar[];
  goals: Goal[];
  todayDate: string;
  submitting?: boolean;
  onSubmit: (payload: WantCreate) => Promise<void> | void;
  onCancel: () => void;
}

export function WantFormPanel({
  mode,
  initialWant = null,
  pillars,
  goals,
  todayDate,
  submitting = false,
  onSubmit,
  onCancel,
}: WantFormPanelProps) {
  const safeToday = isValidIsoDate(todayDate)
    ? todayDate.trim()
    : getLocalDateIso();

  const [form, setForm] = useState<WantFormState>(() =>
    mode === "edit" && initialWant
      ? wantToFormState(initialWant)
      : createInitialWantFormState(safeToday)
  );
  const [customCurrencyMode, setCustomCurrencyMode] = useState<boolean>(() => {
    const initialCurrency =
      mode === "edit" && initialWant ? initialWant.currency : "USD";
    return Boolean(initialCurrency && !isPresetCurrency(initialCurrency));
  });
  const [validationError, setValidationError] = useState<string | null>(null);
  const [internalSubmitting, setInternalSubmitting] = useState(false);

  useEffect(() => {
    if (mode === "edit" && initialWant) {
      const next = wantToFormState(initialWant);
      setForm(next);
      setCustomCurrencyMode(!isPresetCurrency(next.currency));
      setValidationError(null);
    }
  }, [mode, initialWant]);

  const linkableGoals = useMemo(() => {
    const currentGoalId =
      mode === "edit" && initialWant ? initialWant.reward_goal_id : null;
    const filtered = goals.filter(
      (g) =>
        g.status === "active" ||
        g.status === "completed" ||
        (currentGoalId !== null && g.id === currentGoalId)
    );
    return [...filtered].sort((a, b) => {
      if (a.status === b.status) {
        return a.title.localeCompare(b.title);
      }
      if (a.status === "active") return -1;
      if (b.status === "active") return 1;
      if (a.status === "completed") return -1;
      if (b.status === "completed") return 1;
      return a.title.localeCompare(b.title);
    });
  }, [goals, mode, initialWant]);

  const busy = submitting || internalSubmitting;
  const idPrefix = mode === "edit" && initialWant ? `edit-${initialWant.id}` : "create";

  const preset7 = addDaysToIsoDate(safeToday, 7);
  const preset14 = addDaysToIsoDate(safeToday, 14);
  const preset30 = addDaysToIsoDate(safeToday, 30);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = form.title.trim();
    if (!trimmedTitle) {
      setValidationError("Enter a title for this wishlist item.");
      return;
    }

    const trimmedCost = form.estimated_cost.trim();
    let parsedCost: number | null = null;
    if (trimmedCost !== "") {
      const numeric = Number(trimmedCost);
      if (!Number.isFinite(numeric) || numeric < 0) {
        setValidationError("Estimated cost must be a valid number 0 or higher.");
        return;
      }
      parsedCost = Math.round(numeric * 100) / 100;
    }

    const normalizedCurrency = form.currency.trim().toUpperCase();
    if (!normalizedCurrency || normalizedCurrency.length > 10) {
      setValidationError("Currency code must be between 1 and 10 characters.");
      return;
    }

    const trimmedCoolingOff = form.cooling_off_date.trim();
    if (trimmedCoolingOff !== "" && !isValidIsoDate(trimmedCoolingOff)) {
      setValidationError("Enter a valid cooling-off date (YYYY-MM-DD).");
      return;
    }

    const trimmedPurchasedDate = form.purchased_date.trim();
    if (
      form.status === "purchased" &&
      trimmedPurchasedDate !== "" &&
      !isValidIsoDate(trimmedPurchasedDate)
    ) {
      setValidationError("Enter a valid acquired date (YYYY-MM-DD).");
      return;
    }

    const payload: WantCreate = {
      title: trimmedTitle,
      category: form.category.trim() || "General",
      estimated_cost: parsedCost,
      currency: normalizedCurrency,
      priority: form.priority,
      status: form.status,
      cooling_off_date: trimmedCoolingOff !== "" ? trimmedCoolingOff : null,
      reward_goal_id: form.reward_goal_id ? Number(form.reward_goal_id) : null,
      pillar_id: form.pillar_id ? Number(form.pillar_id) : null,
      why_note: form.why_note.trim(),
      purchased_date:
        form.status === "purchased"
          ? trimmedPurchasedDate || safeToday
          : null,
    };

    setValidationError(null);
    setInternalSubmitting(true);
    try {
      await onSubmit(payload);
      if (mode === "create") {
        setForm(createInitialWantFormState(safeToday));
        setCustomCurrencyMode(false);
      }
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : err instanceof Error && err.message.trim()
            ? err.message
            : "Could not save wishlist item.";
      setValidationError(message);
    } finally {
      setInternalSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      noValidate
      className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-surface-850/90 p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-accent" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            {mode === "create"
              ? "Add Intentional Want / Wishlist Item"
              : "Edit Wishlist Item"}
          </h3>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close want form"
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

      {/* Title & Priority */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label
            htmlFor={`want-title-${idPrefix}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            What do you want? *
          </label>
          <input
            id={`want-title-${idPrefix}`}
            type="text"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="e.g. Aesop facial cleanser, Mechanical keyboard, Weekend trip"
            maxLength={200}
            required
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
          />
        </div>

        <div>
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Priority
          </span>
          <div
            role="group"
            aria-label="Want priority"
            className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 p-1"
          >
            {WANT_PRIORITY_OPTIONS.map((opt) => {
              const active = form.priority === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setForm({ ...form, priority: opt.value })}
                  aria-pressed={active}
                  className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? opt.activeClass
                      : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Category Presets + Custom Category */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor={`want-category-${idPrefix}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Category
          </label>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Pick a preset or type your own
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {WANT_CATEGORY_PRESETS.map((preset) => {
            const active =
              form.category.trim().toLowerCase() === preset.toLowerCase();
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setForm({ ...form, category: preset })}
                aria-pressed={active}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-accent bg-accent/15 text-accent"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-600 dark:text-slate-300 hover:border-accent/40"
                }`}
              >
                {preset}
              </button>
            );
          })}
        </div>

        <input
          id={`want-category-${idPrefix}`}
          type="text"
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
          placeholder="Or type a custom category (e.g. Wardrobe, Audio, Fitness)"
          maxLength={80}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
        />
      </div>

      {/* Cost, Currency, Status, Pillar */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label
            htmlFor={`want-cost-${idPrefix}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Estimated Cost
          </label>
          <input
            id={`want-cost-${idPrefix}`}
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            value={form.estimated_cost}
            onChange={(e) =>
              setForm({ ...form, estimated_cost: e.target.value })
            }
            placeholder="0.00 (optional)"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 tabular-nums focus:border-accent focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={`want-currency-${idPrefix}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Currency
          </label>
          {!customCurrencyMode ? (
            <select
              id={`want-currency-${idPrefix}`}
              value={
                isPresetCurrency(form.currency)
                  ? form.currency.toUpperCase()
                  : "__custom__"
              }
              onChange={(e) => {
                if (e.target.value === "__custom__") {
                  setCustomCurrencyMode(true);
                  setForm({ ...form, currency: "" });
                } else {
                  setForm({ ...form, currency: e.target.value });
                }
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-accent focus:outline-none"
            >
              {WANT_CURRENCY_PRESETS.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
              <option value="__custom__">Custom currency...</option>
            </select>
          ) : (
            <div className="flex items-center gap-1.5">
              <input
                id={`want-currency-${idPrefix}`}
                type="text"
                value={form.currency}
                onChange={(e) =>
                  setForm({ ...form, currency: e.target.value.toUpperCase() })
                }
                placeholder="e.g. JPY"
                maxLength={10}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm uppercase text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setCustomCurrencyMode(false);
                  if (!isPresetCurrency(form.currency)) {
                    setForm({ ...form, currency: "USD" });
                  }
                }}
                className="shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-accent/40"
              >
                Presets
              </button>
            </div>
          )}
        </div>

        <div>
          <label
            htmlFor={`want-status-${idPrefix}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Status
          </label>
          <select
            id={`want-status-${idPrefix}`}
            value={form.status}
            onChange={(e) => {
              const nextStatus = e.target.value as WantStatus;
              setForm({
                ...form,
                status: nextStatus,
                purchased_date:
                  nextStatus === "purchased" && !form.purchased_date
                    ? safeToday
                    : form.purchased_date,
              });
            }}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-accent focus:outline-none"
          >
            {WANT_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={`want-pillar-${idPrefix}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Life Pillar
          </label>
          <select
            id={`want-pillar-${idPrefix}`}
            value={form.pillar_id}
            onChange={(e) => setForm({ ...form, pillar_id: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-accent focus:outline-none"
          >
            <option value="">No pillar</option>
            {pillars.map((pillar) => (
              <option key={pillar.id} value={String(pillar.id)}>
                {pillar.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Cooling-off date + quick presets & Linked Reward Goal */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`want-cooling-off-${idPrefix}`}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <CalendarClock className="h-3.5 w-3.5 text-amber-500" />
              <span>Cooling-Off Target Date</span>
            </label>
            <div className="flex flex-wrap items-center gap-1">
              {[
                { label: "+7d", date: preset7 },
                { label: "+14d", date: preset14 },
                { label: "+30d", date: preset30 },
              ].map((preset) => {
                const active = form.cooling_off_date === preset.date;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      setForm({ ...form, cooling_off_date: preset.date })
                    }
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums transition-colors ${
                      active
                        ? "border-accent bg-accent/15 text-accent"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 text-slate-600 dark:text-slate-300 hover:border-accent/40"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setForm({ ...form, cooling_off_date: "" })}
                className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white transition-colors"
              >
                Clear
              </button>
            </div>
          </div>
          <input
            id={`want-cooling-off-${idPrefix}`}
            type="date"
            value={form.cooling_off_date}
            onChange={(e) =>
              setForm({ ...form, cooling_off_date: e.target.value })
            }
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white tabular-nums focus:border-accent focus:outline-none"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {form.cooling_off_date
              ? `Wait until ${form.cooling_off_date} before deciding to buy.`
              : "No cooling-off wait period set."}
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor={`want-reward-goal-${idPrefix}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            <Gift className="h-3.5 w-3.5 text-emerald-500" />
            <span>Linked Reward Goal (optional)</span>
          </label>
          <select
            id={`want-reward-goal-${idPrefix}`}
            value={form.reward_goal_id}
            onChange={(e) =>
              setForm({ ...form, reward_goal_id: e.target.value })
            }
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-accent focus:outline-none"
          >
            <option value="">No linked reward goal</option>
            {linkableGoals.map((goal) => {
              const statusHint =
                goal.status === "completed"
                  ? "Completed · Unlocked"
                  : goal.status === "active"
                    ? `Active · ${Math.round(goal.progress_pct)}%`
                    : goal.status;
              return (
                <option key={goal.id} value={String(goal.id)}>
                  {goal.title} ({statusHint})
                </option>
              );
            })}
          </select>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Unlock this want automatically when you complete the linked goal.
          </p>
        </div>
      </div>

      {form.status === "purchased" && (
        <div className="max-w-xs">
          <label
            htmlFor={`want-purchased-date-${idPrefix}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Acquired Date
          </label>
          <input
            id={`want-purchased-date-${idPrefix}`}
            type="date"
            value={form.purchased_date}
            onChange={(e) =>
              setForm({ ...form, purchased_date: e.target.value })
            }
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white tabular-nums focus:border-accent focus:outline-none"
          />
        </div>
      )}

      {/* Why I want it */}
      <div>
        <label
          htmlFor={`want-why-${idPrefix}`}
          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
        >
          Why I want it — what real value does this add?
        </label>
        <textarea
          id={`want-why-${idPrefix}`}
          rows={3}
          value={form.why_note}
          onChange={(e) => setForm({ ...form, why_note: e.target.value })}
          placeholder="Why I want it — what real value does this add?"
          maxLength={1000}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none resize-y"
        />
      </div>

      {/* Footer actions */}
      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-surface-800 disabled:opacity-50 transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy}
          className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          {busy
            ? mode === "create"
              ? "Adding..."
              : "Saving..."
            : mode === "create"
              ? "Add to Wishlist"
              : "Save Changes"}
        </button>
      </div>
    </form>
  );
}
