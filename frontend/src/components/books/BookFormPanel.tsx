import { useState, type FormEvent } from "react";
import { AlertCircle, Check, Star, X } from "lucide-react";
import { normalizeHexColor } from "../../api/client";
import type {
  Book,
  BookCreate,
  BookShelfStatus,
  Pillar,
} from "../../types/sourai";

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const MAX_PAGES = 50000;

export interface CoverColorPreset {
  name: string;
  hex: string;
}

export const COVER_COLOR_PRESETS: readonly CoverColorPreset[] = [
  { name: "Indigo Cloth", hex: "#6366f1" },
  { name: "Emerald Linen", hex: "#10b981" },
  { name: "Amber Ochre", hex: "#f59e0b" },
  { name: "Crimson Velvet", hex: "#f43f5e" },
  { name: "Cobalt Sky", hex: "#0ea5e9" },
  { name: "Plum Dusk", hex: "#a855f7" },
  { name: "Terracotta", hex: "#ea580c" },
  { name: "Slate Charcoal", hex: "#475569" },
] as const;

export const BOOK_SHELF_OPTIONS: readonly {
  value: BookShelfStatus;
  label: string;
}[] = [
  { value: "reading", label: "Reading Now" },
  { value: "to_read", label: "To-Read" },
  { value: "completed", label: "Completed" },
  { value: "paused", label: "Paused" },
] as const;

export interface BookFormState {
  title: string;
  author: string;
  status: BookShelfStatus;
  total_pages: string;
  current_page: string;
  pillar_id: string;
  cover_color: string;
  rating: number | null;
  started_date: string;
  completed_date: string;
  takeaways: string;
}

/** Pick white or dark slate text based on sRGB perceived brightness of a hex color. */
export function getContrastTextColor(hex: string): string {
  const normalized = normalizeHexColor(hex);
  const r = Number.parseInt(normalized.slice(1, 3), 16);
  const g = Number.parseInt(normalized.slice(3, 5), 16);
  const b = Number.parseInt(normalized.slice(5, 7), 16);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness >= 160 ? "#0f172a" : "#ffffff";
}

export function findDefaultReadingPillarId(pillars: Pillar[]): number | null {
  const match = pillars.find((p) => {
    const haystack = `${p.slug} ${p.name}`.toLowerCase();
    return (
      haystack.includes("mind") ||
      haystack.includes("read") ||
      haystack.includes("learn")
    );
  });
  return match ? match.id : null;
}

export function createInitialBookFormState(
  defaultStatus: BookShelfStatus = "to_read",
  defaultPillarId: number | null = null
): BookFormState {
  return {
    title: "",
    author: "",
    status: defaultStatus,
    total_pages: "",
    current_page: "0",
    pillar_id: defaultPillarId !== null ? String(defaultPillarId) : "",
    cover_color: COVER_COLOR_PRESETS[0].hex,
    rating: null,
    started_date: "",
    completed_date: "",
    takeaways: "",
  };
}

export function bookToFormState(book: Book): BookFormState {
  return {
    title: book.title,
    author: book.author,
    status: book.status,
    total_pages: book.total_pages > 0 ? String(book.total_pages) : "0",
    current_page: String(book.current_page),
    pillar_id: book.pillar_id !== null ? String(book.pillar_id) : "",
    cover_color: normalizeHexColor(book.cover_color || COVER_COLOR_PRESETS[0].hex),
    rating: book.rating,
    started_date: book.started_date ?? "",
    completed_date: book.completed_date ?? "",
    takeaways: book.takeaways ?? "",
  };
}

export interface BookFormPanelProps {
  mode: "create" | "edit";
  form: BookFormState;
  pillars: Pillar[];
  submitting: boolean;
  onChange: (next: BookFormState) => void;
  onSubmit: (payload: BookCreate) => Promise<void> | void;
  onCancel: () => void;
}

function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return 0;
  }
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const value = Number.parseInt(trimmed, 10);
  if (Number.isNaN(value) || value < 0 || value > MAX_PAGES) {
    return null;
  }
  return value;
}

export function BookFormPanel({
  mode,
  form,
  pillars,
  submitting,
  onChange,
  onSubmit,
  onCancel,
}: BookFormPanelProps) {
  const [validationError, setValidationError] = useState<string | null>(null);

  const normalizedColor = HEX_COLOR_RE.test(form.cover_color.trim())
    ? normalizeHexColor(form.cover_color)
    : COVER_COLOR_PRESETS[0].hex;

  const updateForm = (patch: Partial<BookFormState>) => {
    if (validationError) {
      setValidationError(null);
    }
    onChange({ ...form, ...patch });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = form.title.trim();
    if (!trimmedTitle) {
      setValidationError("Book title is required.");
      return;
    }
    if (trimmedTitle.length > 200) {
      setValidationError("Book title must be 200 characters or fewer.");
      return;
    }

    const trimmedAuthor = form.author.trim();
    if (trimmedAuthor.length > 150) {
      setValidationError("Author name must be 150 characters or fewer.");
      return;
    }

    const totalPages = parseNonNegativeInt(form.total_pages);
    if (totalPages === null) {
      setValidationError(`Total pages must be a whole number between 0 and ${MAX_PAGES}.`);
      return;
    }

    const currentPage = parseNonNegativeInt(form.current_page);
    if (currentPage === null) {
      setValidationError(`Current page must be a whole number between 0 and ${MAX_PAGES}.`);
      return;
    }

    if (totalPages > 0 && currentPage > totalPages) {
      setValidationError(
        `Current page (${currentPage}) cannot exceed total pages (${totalPages}).`
      );
      return;
    }

    const colorTrimmed = form.cover_color.trim();
    if (!HEX_COLOR_RE.test(colorTrimmed)) {
      setValidationError("Enter a valid hex cover color (for example, #6366f1).");
      return;
    }

    const trimmedTakeaways = form.takeaways.trim();
    if (trimmedTakeaways.length > 5000) {
      setValidationError("Key takeaways must be 5000 characters or fewer.");
      return;
    }

    setValidationError(null);
    const payload: BookCreate = {
      title: trimmedTitle,
      author: trimmedAuthor,
      status: form.status,
      total_pages: totalPages,
      current_page: currentPage,
      pillar_id: form.pillar_id ? Number(form.pillar_id) : null,
      cover_color: normalizeHexColor(colorTrimmed),
      rating: form.rating,
      started_date: form.started_date.trim() ? form.started_date.trim() : null,
      completed_date: form.completed_date.trim()
        ? form.completed_date.trim()
        : null,
      takeaways: trimmedTakeaways,
    };

    await onSubmit(payload);
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      noValidate
      className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-surface-850/80 p-4 space-y-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          {mode === "create" ? "Add Book to Bookshelf" : "Edit Book"}
        </h3>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close book form"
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
        <div>
          <label
            htmlFor={`book-title-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Book Title *
          </label>
          <input
            id={`book-title-${mode}`}
            type="text"
            value={form.title}
            onChange={(e) => updateForm({ title: e.target.value })}
            placeholder="e.g. Deep Work"
            maxLength={200}
            required
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={`book-author-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Author
          </label>
          <input
            id={`book-author-${mode}`}
            type="text"
            value={form.author}
            onChange={(e) => updateForm({ author: e.target.value })}
            placeholder="e.g. Cal Newport"
            maxLength={150}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label
            htmlFor={`book-status-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Shelf Status
          </label>
          <select
            id={`book-status-${mode}`}
            value={form.status}
            onChange={(e) =>
              updateForm({ status: e.target.value as BookShelfStatus })
            }
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-accent focus:outline-none"
          >
            {BOOK_SHELF_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={`book-pillar-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Life Pillar
          </label>
          <select
            id={`book-pillar-${mode}`}
            value={form.pillar_id}
            onChange={(e) => updateForm({ pillar_id: e.target.value })}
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
          <label
            htmlFor={`book-total-pages-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Total Pages (0–{MAX_PAGES})
          </label>
          <input
            id={`book-total-pages-${mode}`}
            type="number"
            min={0}
            max={MAX_PAGES}
            step={1}
            value={form.total_pages}
            onChange={(e) => updateForm({ total_pages: e.target.value })}
            placeholder="e.g. 304"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white tabular-nums placeholder:text-slate-400 focus:border-accent focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor={`book-current-page-${mode}`}
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Current Page
          </label>
          <input
            id={`book-current-page-${mode}`}
            type="number"
            min={0}
            max={MAX_PAGES}
            step={1}
            value={form.current_page}
            onChange={(e) => updateForm({ current_page: e.target.value })}
            placeholder="0"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white tabular-nums placeholder:text-slate-400 focus:border-accent focus:outline-none"
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Cover spine color picker */}
        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Cover &amp; Spine Color
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="radiogroup"
              aria-label="Cover color presets"
              className="flex flex-wrap items-center gap-2"
            >
              {COVER_COLOR_PRESETS.map((preset) => {
                const selected =
                  normalizedColor === preset.hex.toLowerCase();
                const checkColor = getContrastTextColor(preset.hex);
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={preset.name}
                    title={`${preset.name} (${preset.hex})`}
                    onClick={() => updateForm({ cover_color: preset.hex })}
                    style={{ backgroundColor: preset.hex }}
                    className={`relative inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-transform ${
                      selected
                        ? "border-white dark:border-slate-900 ring-2 ring-accent ring-offset-2 ring-offset-slate-50 dark:ring-offset-surface-850 scale-105"
                        : "border-black/15 dark:border-white/15 hover:scale-105"
                    }`}
                  >
                    {selected && (
                      <Check
                        className="h-4 w-4 stroke-[2.75]"
                        style={{ color: checkColor }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-1">
              <input
                type="color"
                aria-label="Custom cover color swatch"
                value={normalizedColor}
                onChange={(e) => updateForm({ cover_color: e.target.value })}
                className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <input
                type="text"
                aria-label="Custom cover hex color"
                value={form.cover_color}
                onChange={(e) => updateForm({ cover_color: e.target.value })}
                placeholder="#6366f1"
                maxLength={7}
                className="w-20 bg-transparent text-xs font-mono text-slate-800 dark:text-slate-200 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Rating + Dates */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Rating (1–5 ★)
            </span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => {
                const filled = form.rating !== null && star <= form.rating;
                return (
                  <button
                    key={star}
                    type="button"
                    onClick={() =>
                      updateForm({
                        rating: form.rating === star ? null : star,
                      })
                    }
                    aria-pressed={filled}
                    aria-label={`Set rating ${star} star${star === 1 ? "" : "s"}`}
                    className="rounded-md p-1 hover:bg-slate-200/70 dark:hover:bg-surface-800 transition-colors"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        filled
                          ? "fill-amber-400 text-amber-400"
                          : "text-slate-300 dark:text-slate-600"
                      }`}
                    />
                  </button>
                );
              })}
              {form.rating !== null && (
                <button
                  type="button"
                  onClick={() => updateForm({ rating: null })}
                  className="ml-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor={`book-started-${mode}`}
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Started Date
            </label>
            <input
              id={`book-started-${mode}`}
              type="date"
              value={form.started_date}
              onChange={(e) => updateForm({ started_date: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white tabular-nums focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor={`book-completed-${mode}`}
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Completed Date
            </label>
            <input
              id={`book-completed-${mode}`}
              type="date"
              value={form.completed_date}
              onChange={(e) => updateForm({ completed_date: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white tabular-nums focus:border-accent focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div>
        <label
          htmlFor={`book-takeaways-${mode}`}
          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
        >
          Key Takeaways &amp; Notes
        </label>
        <textarea
          id={`book-takeaways-${mode}`}
          rows={3}
          value={form.takeaways}
          onChange={(e) => updateForm({ takeaways: e.target.value })}
          placeholder="Capture memorable ideas, quotes, or action items from this book..."
          maxLength={5000}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none resize-y"
        />
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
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
                ? "Save Book"
                : "Save Changes"}
          </span>
        </button>
      </div>
    </form>
  );
}
