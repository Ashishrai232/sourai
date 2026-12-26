import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  PauseCircle,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Star,
  StickyNote,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { normalizeHexColor } from "../../api/client";
import type {
  Book,
  BookProgressPayload,
  BookShelfStatus,
  BookUpdate,
} from "../../types/sourai";
import { getContrastTextColor } from "./BookFormPanel";

export interface BookCardProps {
  book: Book;
  isFocused?: boolean;
  onDismissFocus?: () => void;
  onEdit: (book: Book) => void;
  onUpdateBook: (id: number, patch: BookUpdate) => Promise<void>;
  onLogProgress: (id: number, payload: BookProgressPayload) => Promise<void>;
  onDeleteBook: (id: number) => Promise<void>;
}

const STATUS_BADGE_MAP: Record<
  BookShelfStatus,
  { label: string; badgeClass: string }
> = {
  reading: {
    label: "Reading Now",
    badgeClass:
      "border-accent/30 bg-accent/15 text-accent",
  },
  to_read: {
    label: "To-Read",
    badgeClass:
      "border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-300",
  },
  completed: {
    label: "Completed",
    badgeClass:
      "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
  paused: {
    label: "Paused",
    badgeClass:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
};

function getBookInitials(title: string): string {
  const words = title
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/[^a-zA-Z0-9]/g, ""))
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return "BK";
}

export function BookCard({
  book,
  isFocused = false,
  onDismissFocus,
  onEdit,
  onUpdateBook,
  onLogProgress,
  onDeleteBook,
}: BookCardProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const actionLockRef = useRef<boolean>(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [customPages, setCustomPages] = useState<string>("");
  const [localError, setLocalError] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [takeawaysDraft, setTakeawaysDraft] = useState<string>(book.takeaways);
  const [takeawaysSaved, setTakeawaysSaved] = useState<boolean>(false);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);

  useEffect(() => {
    setTakeawaysDraft(book.takeaways);
  }, [book.id, book.takeaways]);

  useEffect(() => {
    if (isFocused && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [isFocused]);

  const runAction = async (
    actionKey: string,
    fn: () => Promise<void>
  ): Promise<boolean> => {
    if (actionLockRef.current) {
      return false;
    }
    actionLockRef.current = true;
    setBusyAction(actionKey);
    setLocalError(null);
    try {
      await fn();
      return true;
    } catch {
      return false;
    } finally {
      actionLockRef.current = false;
      setBusyAction(null);
    }
  };

  const spineColor = normalizeHexColor(book.cover_color || "#6366f1");
  const coverTextColor = getContrastTextColor(spineColor);
  const initials = getBookInitials(book.title);
  const statusMeta = STATUS_BADGE_MAP[book.status];
  const pct = Math.min(100, Math.max(0, Math.round(book.progress_pct)));
  const isBusy = busyAction !== null;
  const canLogPages =
    book.status !== "completed" &&
    (book.total_pages === 0 || book.current_page < book.total_pages);
  const takeawaysDirty = takeawaysDraft.trim() !== book.takeaways.trim();

  const handleQuickLog = async (delta: number) => {
    await runAction(`log-${delta}`, async () => {
      await onLogProgress(book.id, { delta_pages: delta });
    });
  };

  const handleCustomLogSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (actionLockRef.current) {
      return;
    }
    const trimmed = customPages.trim();
    if (!/^\d+$/.test(trimmed)) {
      setLocalError("Enter a whole number of pages to log.");
      return;
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isNaN(parsed) || parsed < 1 || parsed > 50000) {
      setLocalError("Pages to log must be between 1 and 50000.");
      return;
    }
    const ok = await runAction("log-custom", async () => {
      await onLogProgress(book.id, { delta_pages: parsed });
    });
    if (ok) {
      setCustomPages("");
    }
  };

  const handleRatingClick = async (star: number) => {
    const nextRating = book.rating === star ? null : star;
    await runAction("rating", async () => {
      await onUpdateBook(book.id, { rating: nextRating });
    });
  };

  const handleStatusChange = async (nextStatus: BookShelfStatus) => {
    await runAction(`status-${nextStatus}`, async () => {
      await onUpdateBook(book.id, { status: nextStatus });
    });
  };

  const handleSaveTakeaways = async () => {
    if (takeawaysDraft.trim().length > 5000) {
      setLocalError("Takeaways must be 5000 characters or fewer.");
      return;
    }
    const ok = await runAction("takeaways", async () => {
      await onUpdateBook(book.id, { takeaways: takeawaysDraft.trim() });
    });
    if (ok) {
      setTakeawaysSaved(true);
      window.setTimeout(() => setTakeawaysSaved(false), 1800);
    }
  };

  const handleConfirmDelete = async () => {
    await runAction("delete", async () => {
      await onDeleteBook(book.id);
    });
  };

  return (
    <article
      ref={cardRef}
      className={`rounded-2xl border bg-white/90 dark:bg-surface-900/85 backdrop-blur-md p-4 space-y-3.5 transition-all sourai-card ${
        isFocused
          ? "border-accent ring-2 ring-accent shadow-md"
          : "border-slate-200/80 dark:border-white/[0.07] hover:border-slate-300 dark:hover:border-white/[0.14] hover:-translate-y-0.5"
      }`}
    >
      {/* Top section: Tactile cover/spine + metadata + interactive rating */}
      <div className="flex items-start gap-3.5">
        {/* Visual Cover & Spine Artwork */}
        <div
          aria-hidden="true"
          className="relative flex h-28 w-[74px] sm:w-20 shrink-0 flex-col justify-between overflow-hidden rounded-r-xl rounded-l-md shadow-md border border-black/15 dark:border-white/15 select-none"
          style={{
            backgroundColor: spineColor,
            color: coverTextColor,
            backgroundImage:
              "linear-gradient(135deg, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0) 50%, rgba(0,0,0,0.22) 100%)",
          }}
        >
          {/* Vertical Spine Ridge Effect */}
          <div
            className="pointer-events-none absolute inset-y-0 left-0 w-2.5"
            style={{
              backgroundImage:
                "linear-gradient(90deg, rgba(0,0,0,0.34) 0%, rgba(255,255,255,0.24) 55%, rgba(0,0,0,0.22) 100%)",
            }}
          />
          {/* Subtle page edge highlight on right */}
          <div className="pointer-events-none absolute inset-y-1 right-0 w-0.5 bg-white/30" />
          {/* Bookmark ribbon */}
          {book.status === "reading" && (
            <div
              className="pointer-events-none absolute top-0 right-2 w-2.5 h-5 bg-white/85 shadow-sm"
              style={{ clipPath: "polygon(0 0, 100% 0, 100% 100%, 50% 72%, 0 100%)" }}
            />
          )}

          <div className="relative pl-3.5 pr-1.5 pt-2">
            <div className="h-[1px] w-full bg-current opacity-30 mb-1.5" />
            <span className="block text-[9px] font-bold uppercase tracking-widest opacity-80 truncate">
              {book.status === "completed" ? "DONE" : "BOOK"}
            </span>
          </div>

          <div className="relative pl-3.5 pr-1.5 text-center">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-current/25 bg-black/10 text-xs font-extrabold tracking-tight">
              {initials}
            </span>
          </div>

          <div className="relative pl-3.5 pr-1.5 pb-1.5">
            <div className="h-[1px] w-full bg-current opacity-25 mb-1" />
            <span className="block text-right text-[10px] font-bold tabular-nums opacity-90">
              {pct}%
            </span>
          </div>
        </div>

        {/* Book Header, Badges & Interactive Rating */}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>

            {book.pillar_name && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: book.pillar_color ?? "#6366f1" }}
                  aria-hidden="true"
                />
                <span className="truncate max-w-[120px]">{book.pillar_name}</span>
              </span>
            )}

            {isFocused && (
              <button
                type="button"
                onClick={onDismissFocus}
                title="Dismiss highlight"
                className="inline-flex items-center gap-1 rounded-full bg-accent/15 border border-accent/30 px-2 py-0.5 text-[10px] font-semibold text-accent hover:bg-accent/25 transition-colors"
              >
                <Sparkles className="h-3 w-3" />
                <span>Suggested</span>
              </button>
            )}
          </div>

          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white leading-snug line-clamp-2">
              {book.title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {book.author ? `by ${book.author}` : "Author not specified"}
            </p>
          </div>

          {/* Interactive 1–5 Star Rating */}
          <div
            className="flex flex-wrap items-center gap-1"
            role="group"
            aria-label={`Rating for ${book.title}`}
          >
            {[1, 2, 3, 4, 5].map((star) => {
              const filled = book.rating !== null && star <= book.rating;
              return (
                <button
                  key={star}
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleRatingClick(star)}
                  aria-pressed={filled}
                  aria-label={`Rate ${book.title} ${star} star${
                    star === 1 ? "" : "s"
                  }`}
                  className="rounded-md p-0.5 hover:bg-slate-100 dark:hover:bg-surface-850 disabled:opacity-50 transition-colors"
                >
                  <Star
                    className={`h-4 w-4 ${
                      filled
                        ? "fill-amber-400 text-amber-400"
                        : "text-slate-300 dark:text-slate-600 hover:text-amber-300"
                    }`}
                  />
                </button>
              );
            })}
            <span className="ml-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
              {book.rating !== null ? `${book.rating}/5` : "Unrated"}
            </span>
          </div>
        </div>
      </div>

      {/* Progress Bar & Reading Pace */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-850/70 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
            {book.current_page} / {book.total_pages > 0 ? book.total_pages : "?"}{" "}
            pages
          </span>
          <div className="flex items-center gap-2 tabular-nums">
            {book.total_pages > 0 && book.remaining_pages > 0 && (
              <span className="text-slate-500 dark:text-slate-400">
                {book.remaining_pages} left
              </span>
            )}
            <span
              className={`font-semibold ${
                book.status === "completed" || pct >= 100
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-accent"
              }`}
            >
              {pct}%
            </span>
          </div>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-surface-900">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              book.status === "completed" || pct >= 100
                ? "bg-emerald-500"
                : "bg-accent"
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
          <span className="inline-flex items-center gap-1">
            <TrendingUp className="h-3.5 w-3.5 text-accent" />
            <span>{book.pages_per_day} pages/day</span>
          </span>

          {book.pages_read_today > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
              +{book.pages_read_today}p today
            </span>
          )}

          {book.status !== "completed" &&
            book.total_pages > 0 &&
            book.remaining_pages > 0 && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                {book.estimated_finish_date ? (
                  <span>
                    Est. finish: {book.estimated_finish_date}
                    {book.estimated_days_left !== null
                      ? ` (~${book.estimated_days_left}d left)`
                      : ""}
                  </span>
                ) : book.estimated_days_left !== null ? (
                  <span>~{book.estimated_days_left}d left</span>
                ) : (
                  <span>Log pages to estimate finish</span>
                )}
              </span>
            )}
        </div>
      </div>

      {/* Quick +10 / +25 / Custom +pages logger & Shelf transition */}
      {(canLogPages ||
        book.status === "to_read" ||
        book.status === "paused" ||
        book.status === "reading") && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {canLogPages ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleQuickLog(10)}
                aria-label={`Log +10 pages for ${book.title}`}
                className="inline-flex items-center gap-1 rounded-lg border border-accent/35 bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent hover:bg-accent hover:text-white disabled:opacity-50 transition-colors tabular-nums"
              >
                <Plus className="h-3 w-3" />
                <span>10p</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleQuickLog(25)}
                aria-label={`Log +25 pages for ${book.title}`}
                className="inline-flex items-center gap-1 rounded-lg border border-accent/35 bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent hover:bg-accent hover:text-white disabled:opacity-50 transition-colors tabular-nums"
              >
                <Plus className="h-3 w-3" />
                <span>25p</span>
              </button>

              <form
                onSubmit={(e) => void handleCustomLogSubmit(e)}
                className="inline-flex items-center gap-1"
              >
                <input
                  type="number"
                  min={1}
                  max={50000}
                  step={1}
                  disabled={isBusy}
                  value={customPages}
                  onChange={(e) => {
                    if (localError) {
                      setLocalError(null);
                    }
                    setCustomPages(e.target.value);
                  }}
                  placeholder="+pages"
                  aria-label={`Custom pages read for ${book.title}`}
                  className="w-[74px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2 py-1 text-xs text-slate-900 dark:text-white tabular-nums placeholder:text-slate-400 focus:border-accent focus:outline-none disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={isBusy || customPages.trim() === ""}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent disabled:opacity-50 transition-colors"
                >
                  {busyAction === "log-custom" ? "..." : "Log"}
                </button>
              </form>
            </div>
          ) : (
            <div />
          )}

          {/* Quick Shelf Transition Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(book.status === "to_read" || book.status === "paused") && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleStatusChange("reading")}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 disabled:opacity-50 transition-colors"
              >
                <Play className="h-3 w-3" />
                <span>Start Reading</span>
              </button>
            )}

            {book.status === "reading" && (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleStatusChange("paused")}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-amber-500/40 hover:text-amber-600 dark:hover:text-amber-300 disabled:opacity-50 transition-colors"
                >
                  <PauseCircle className="h-3.5 w-3.5" />
                  <span>Pause</span>
                </button>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleStatusChange("completed")}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50 transition-colors"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Mark Completed</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {localError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{localError}</span>
        </div>
      )}

      {/* Collapsed takeaway snippet if present */}
      {!drawerOpen && book.takeaways.trim().length > 0 && (
        <p className="rounded-lg border border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-surface-850/40 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            Takeaway:{" "}
          </span>
          {book.takeaways}
        </p>
      )}

      {/* Footer Actions: Takeaways & Logs Drawer Toggle + Edit + 2-Step Confirm Delete */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800/80 pt-2.5">
        <button
          type="button"
          onClick={() => setDrawerOpen((prev) => !prev)}
          aria-expanded={drawerOpen}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-accent/40 hover:text-accent transition-colors"
        >
          <StickyNote className="h-3.5 w-3.5" />
          <span>Takeaways &amp; Logs</span>
          {book.recent_logs.length > 0 && (
            <span className="rounded-full bg-slate-200/80 dark:bg-surface-900 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
              {book.recent_logs.length}
            </span>
          )}
          {drawerOpen ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onEdit(book)}
            aria-label={`Edit ${book.title}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-accent/50 hover:text-accent disabled:opacity-50 transition-colors"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Edit</span>
          </button>

          {confirmDelete ? (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleConfirmDelete()}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {busyAction === "delete" ? "Deleting..." : "Confirm"}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete ${book.title}`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2 py-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:border-rose-500/40 hover:bg-rose-500/10 disabled:opacity-50 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Expandable Key Takeaways & Recent Logs Drawer */}
      {drawerOpen && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-surface-850/70 p-3 space-y-3">
          {(book.started_date || book.completed_date) && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {book.started_date && <span>Started: {book.started_date}</span>}
              {book.completed_date && (
                <span>Completed: {book.completed_date}</span>
              )}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`takeaways-edit-${book.id}`}
                className="text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Key Takeaways &amp; Quotes
              </label>
              <div className="flex items-center gap-2">
                {takeawaysSaved && !takeawaysDirty && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                    <Check className="h-3 w-3" />
                    Saved
                  </span>
                )}
                <button
                  type="button"
                  disabled={isBusy || !takeawaysDirty}
                  onClick={() => void handleSaveTakeaways()}
                  className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40 transition-opacity"
                >
                  <Check className="h-3 w-3" />
                  <span>
                    {busyAction === "takeaways" ? "Saving..." : "Save Takeaways"}
                  </span>
                </button>
              </div>
            </div>

            <textarea
              id={`takeaways-edit-${book.id}`}
              rows={3}
              value={takeawaysDraft}
              onChange={(e) => {
                setTakeawaysSaved(false);
                if (localError) {
                  setLocalError(null);
                }
                setTakeawaysDraft(e.target.value);
              }}
              placeholder="Write your favorite insights, mental models, or quotes..."
              maxLength={5000}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none resize-y"
            />
          </div>

          <div className="space-y-1.5 border-t border-slate-200/80 dark:border-slate-800 pt-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <History className="h-3.5 w-3.5 text-slate-400" />
              <span>Recent Reading Logs</span>
            </div>

            {book.recent_logs.length === 0 ? (
              <p className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <BookOpen className="h-3.5 w-3.5 shrink-0" />
                <span>
                  No reading sessions logged yet. Tap +10p or +25p above.
                </span>
              </p>
            ) : (
              <ul className="space-y-1 max-h-36 overflow-y-auto pr-1">
                {book.recent_logs.map((log) => (
                  <li
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-surface-900 px-2.5 py-1.5 text-xs tabular-nums"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-600 dark:text-slate-300">
                        {log.log_date}
                      </span>
                      {log.note && (
                        <span className="text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                          · {log.note}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        +{log.pages_read}p
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        → p.{log.page_after}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
