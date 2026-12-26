import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BookMarked,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Plus,
  RefreshCw,
  Search,
  Star,
  TrendingUp,
  X,
} from "lucide-react";
import { ApiError } from "../../api/client";
import type {
  Book,
  BookCreate,
  BookProgressPayload,
  BookShelfStatus,
  BooksSummary,
  BookUpdate,
  Pillar,
} from "../../types/sourai";
import { BookCard } from "./BookCard";
import {
  BookFormPanel,
  bookToFormState,
  createInitialBookFormState,
  findDefaultReadingPillarId,
  type BookFormState,
} from "./BookFormPanel";

export interface BookshelfViewProps {
  books: Book[];
  summary: BooksSummary | null;
  pillars: Pillar[];
  loading: boolean;
  focusedBookId?: number | null;
  onClearFocusedBook?: () => void;
  onRefresh: () => Promise<void> | void;
  onCreateBook: (payload: BookCreate) => Promise<void>;
  onUpdateBook: (id: number, patch: BookUpdate) => Promise<void>;
  onLogProgress: (id: number, payload: BookProgressPayload) => Promise<void>;
  onDeleteBook: (id: number) => Promise<void>;
}

type ShelfTab = "all" | BookShelfStatus;

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    return err.message;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

export function BookshelfView({
  books,
  summary,
  pillars,
  loading,
  focusedBookId = null,
  onClearFocusedBook,
  onRefresh,
  onCreateBook,
  onUpdateBook,
  onLogProgress,
  onDeleteBook,
}: BookshelfViewProps) {
  const [shelfTab, setShelfTab] = useState<ShelfTab>("all");
  const [selectedPillarId, setSelectedPillarId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [createForm, setCreateForm] = useState<BookFormState>(() =>
    createInitialBookFormState("to_read", findDefaultReadingPillarId(pillars))
  );
  const [creating, setCreating] = useState<boolean>(false);

  const [editingBookId, setEditingBookId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<BookFormState>(() =>
    createInitialBookFormState("to_read")
  );
  const [savingEdit, setSavingEdit] = useState<boolean>(false);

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

  // Ensure a book navigated to from SuggestionBar is never hidden by active filters.
  useEffect(() => {
    if (focusedBookId === null || focusedBookId === undefined) {
      return;
    }
    const target = books.find((b) => b.id === focusedBookId);
    if (!target) {
      return;
    }
    if (shelfTab !== "all" && target.status !== shelfTab) {
      setShelfTab("all");
    }
    if (
      activePillarFilter !== null &&
      target.pillar_id !== activePillarFilter
    ) {
      setSelectedPillarId(null);
    }
    if (searchQuery.trim() !== "") {
      const q = searchQuery.trim().toLowerCase();
      const matches =
        target.title.toLowerCase().includes(q) ||
        target.author.toLowerCase().includes(q) ||
        target.takeaways.toLowerCase().includes(q);
      if (!matches) {
        setSearchQuery("");
      }
    }
  }, [focusedBookId, books, shelfTab, activePillarFilter, searchQuery]);

  const counts = useMemo(() => {
    const fallbackCounts = {
      all: books.length,
      reading: books.filter((b) => b.status === "reading").length,
      to_read: books.filter((b) => b.status === "to_read").length,
      completed: books.filter((b) => b.status === "completed").length,
      paused: books.filter((b) => b.status === "paused").length,
    };
    if (!summary) {
      return fallbackCounts;
    }
    return {
      all: summary.total,
      reading: summary.reading,
      to_read: summary.to_read,
      completed: summary.completed,
      paused: summary.paused,
    };
  }, [books, summary]);

  const pagesToday = useMemo(() => {
    if (summary) {
      return summary.pages_read_today;
    }
    return books.reduce((sum, b) => sum + b.pages_read_today, 0);
  }, [books, summary]);

  const totalPagesRead = useMemo(() => {
    if (summary) {
      return summary.total_pages_read;
    }
    return books.reduce((sum, b) => sum + b.current_page, 0);
  }, [books, summary]);

  const avgRating = useMemo(() => {
    if (summary) {
      return summary.avg_rating;
    }
    const rated = books.filter((b) => b.rating !== null);
    if (rated.length === 0) {
      return null;
    }
    const total = rated.reduce((sum, b) => sum + (b.rating ?? 0), 0);
    return Math.round((total / rated.length) * 10) / 10;
  }, [books, summary]);

  const velocityStats = useMemo(() => {
    const activeReading = books.filter((b) => b.status === "reading");
    if (activeReading.length === 0) {
      return { activeCount: 0, avgPagesPerDay: 0 };
    }
    const sumPace = activeReading.reduce((sum, b) => sum + b.pages_per_day, 0);
    const avgPagesPerDay = Math.round((sumPace / activeReading.length) * 10) / 10;
    return {
      activeCount: activeReading.length,
      avgPagesPerDay,
    };
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((book) => {
      if (shelfTab !== "all" && book.status !== shelfTab) {
        return false;
      }
      if (
        activePillarFilter !== null &&
        book.pillar_id !== activePillarFilter
      ) {
        return false;
      }
      if (q) {
        const matchesTitle = book.title.toLowerCase().includes(q);
        const matchesAuthor = book.author.toLowerCase().includes(q);
        const matchesTakeaways = book.takeaways.toLowerCase().includes(q);
        if (!matchesTitle && !matchesAuthor && !matchesTakeaways) {
          return false;
        }
      }
      return true;
    });
  }, [books, shelfTab, activePillarFilter, searchQuery]);

  const shelfTabs: readonly { id: ShelfTab; label: string; count: number }[] = [
    { id: "all", label: "All Books", count: counts.all },
    { id: "reading", label: "Reading Now", count: counts.reading },
    { id: "to_read", label: "To-Read", count: counts.to_read },
    { id: "completed", label: "Completed", count: counts.completed },
    { id: "paused", label: "Paused", count: counts.paused },
  ];

  const openCreateForm = (preferredStatus?: BookShelfStatus) => {
    setActionError(null);
    setEditingBookId(null);
    const defaultStatus =
      preferredStatus ?? (shelfTab !== "all" ? shelfTab : "to_read");
    const defaultPillar =
      activePillarFilter ?? findDefaultReadingPillarId(pillars);
    setCreateForm(createInitialBookFormState(defaultStatus, defaultPillar));
    setIsCreateOpen(true);
  };

  const handleRefreshClick = async () => {
    setActionError(null);
    setRefreshing(true);
    try {
      await onRefresh();
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to refresh bookshelf."));
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreateSubmit = async (payload: BookCreate) => {
    setActionError(null);
    setCreating(true);
    try {
      await onCreateBook(payload);
      setIsCreateOpen(false);
      setCreateForm(
        createInitialBookFormState(
          shelfTab !== "all" ? shelfTab : "to_read",
          activePillarFilter ?? findDefaultReadingPillarId(pillars)
        )
      );
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to add book."));
    } finally {
      setCreating(false);
    }
  };

  const handleStartEdit = (book: Book) => {
    setActionError(null);
    setIsCreateOpen(false);
    setEditingBookId(book.id);
    setEditForm(bookToFormState(book));
  };

  const handleEditSubmit = async (bookId: number, payload: BookCreate) => {
    setActionError(null);
    setSavingEdit(true);
    try {
      await onUpdateBook(bookId, payload);
      setEditingBookId(null);
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to update book."));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCardUpdateBook = async (id: number, patch: BookUpdate) => {
    setActionError(null);
    try {
      await onUpdateBook(id, patch);
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to update book."));
      throw err;
    }
  };

  const handleCardLogProgress = async (
    id: number,
    payload: BookProgressPayload
  ) => {
    setActionError(null);
    try {
      await onLogProgress(id, payload);
    } catch (err) {
      setActionError(
        extractErrorMessage(err, "Failed to log reading progress.")
      );
      throw err;
    }
  };

  const handleCardDeleteBook = async (id: number) => {
    setActionError(null);
    try {
      await onDeleteBook(id);
      if (editingBookId === id) {
        setEditingBookId(null);
      }
      if (focusedBookId === id) {
        onClearFocusedBook?.();
      }
    } catch (err) {
      setActionError(extractErrorMessage(err, "Failed to delete book."));
      throw err;
    }
  };

  const resetFilters = () => {
    setShelfTab("all");
    setSelectedPillarId(null);
    setSearchQuery("");
  };

  const hasActiveFilters =
    shelfTab !== "all" ||
    activePillarFilter !== null ||
    searchQuery.trim() !== "";

  return (
    <div className="space-y-5">
      {/* Top 4-Card Summary Strip */}
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-1.5 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Reading Now
            </span>
            <BookOpen className="h-4 w-4 text-accent" />
          </div>
          <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {counts.reading}
            <span className="font-sans text-xs font-normal text-slate-500 dark:text-slate-400">
              {" "}
              active
            </span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {counts.to_read} queued in To-Read · {counts.all} total
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-1.5 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Pages Today
            </span>
            <BookMarked className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {pagesToday}
            <span className="font-sans text-xs font-normal text-slate-500 dark:text-slate-400">
              {" "}
              pages
            </span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {totalPagesRead.toLocaleString()} total pages read across library
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-1.5 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Books Completed
            </span>
            <Star className="h-4 w-4 text-amber-400 fill-amber-400" />
          </div>
          <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {counts.completed}
            <span className="font-sans text-xs font-normal text-slate-500 dark:text-slate-400">
              {" "}
              finished
            </span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {avgRating !== null
              ? `Average rating ${avgRating.toFixed(1)} / 5 ★`
              : "Rate completed reads 1–5 ★"}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-1.5 sourai-card">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Library Velocity
            </span>
            <TrendingUp className="h-4 w-4 text-sky-500" />
          </div>
          <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {velocityStats.avgPagesPerDay}
            <span className="font-sans text-xs font-normal text-slate-500 dark:text-slate-400">
              {" "}
              pages/day
            </span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {velocityStats.activeCount > 0
              ? `Across ${velocityStats.activeCount} active reading book${
                  velocityStats.activeCount === 1 ? "" : "s"
                }`
              : "Start reading a book to measure pace"}
          </p>
        </div>
      </div>

      {/* Shelf Tabs, Search, Pillar Filters & Add Book Bar */}
      <section className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 space-y-3 sourai-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Shelf Tabs */}
          <div
            role="tablist"
            aria-label="Bookshelf shelves"
            className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 p-1"
          >
            {shelfTabs.map((tab) => {
              const active = shelfTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setShelfTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-accent text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-slate-200/80 dark:bg-surface-900 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search + Refresh + Add Book */}
          <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
            <div className="relative flex-1 sm:w-56 sm:flex-initial min-w-[170px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Search books by title, author, or takeaways"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, author, takeaways..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 pl-8 pr-7 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear book search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleRefreshClick()}
              disabled={loading || refreshing}
              aria-label="Refresh bookshelf"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-accent disabled:opacity-50 transition-colors"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  loading || refreshing ? "animate-spin" : ""
                }`}
              />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (isCreateOpen) {
                  setIsCreateOpen(false);
                } else {
                  openCreateForm();
                }
              }}
              aria-expanded={isCreateOpen}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:opacity-90 transition-opacity"
            >
              <Plus className="h-4 w-4" />
              <span>Add Book</span>
              {isCreateOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Life Pillar filter pills */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 dark:border-slate-800/80 pt-3">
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

        {/* Inline Create Book Form */}
        {isCreateOpen && (
          <BookFormPanel
            mode="create"
            form={createForm}
            pillars={pillars}
            submitting={creating}
            onChange={setCreateForm}
            onSubmit={handleCreateSubmit}
            onCancel={() => setIsCreateOpen(false)}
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
            aria-label="Dismiss bookshelf error"
            className="rounded-md p-1 hover:bg-rose-500/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Initial Loading Skeleton */}
      {loading && books.length === 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="h-56 animate-pulse rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-4"
            />
          ))}
        </div>
      )}

      {/* Empty Library State */}
      {!loading && books.length === 0 && (
        <section className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-surface-900 p-8 text-center space-y-3">
          <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-accent/15 text-accent">
            <BookOpen className="h-5 w-5" />
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Start Your Visual Bookshelf
          </h3>
          <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Organize books across To-Read, Reading Now, Completed, and Paused
            shelves. Log pages in 1 tap (+10p / +25p), track automatic
            pages/day pace and estimated finish dates, and save key takeaways.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => openCreateForm("reading")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 transition-opacity"
            >
              <Plus className="h-4 w-4" />
              <span>Add Book Reading Now</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateForm("to_read")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-accent/40 transition-colors"
            >
              <BookMarked className="h-3.5 w-3.5" />
              <span>Queue in To-Read</span>
            </button>
          </div>
        </section>
      )}

      {/* Filtered Empty State */}
      {books.length > 0 && filteredBooks.length === 0 && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-6 text-center space-y-2.5">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No books match your active shelf or search filters.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/10 transition-colors"
            >
              Reset Filters
            </button>
          )}
        </section>
      )}

      {/* Visual Shelf Grid */}
      {filteredBooks.length > 0 && shelfTab === "all" && !hasActiveFilters ? (
        <div className="space-y-6">
          {filteredBooks.some((b) => b.status === "reading") && (
            <section className="space-y-3" aria-label="Active Reading">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Active Reading
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Quick log updates pace &amp; finish projection
                </span>
              </div>
              <div className="grid gap-4 md:grid-cols-2 items-stretch">
                {filteredBooks
                  .filter((b) => b.status === "reading")
                  .map((book) =>
                    editingBookId === book.id ? (
                      <div key={book.id} className="md:col-span-2">
                        <BookFormPanel
                          mode="edit"
                          form={editForm}
                          pillars={pillars}
                          submitting={savingEdit}
                          onChange={setEditForm}
                          onSubmit={(payload) =>
                            handleEditSubmit(book.id, payload)
                          }
                          onCancel={() => setEditingBookId(null)}
                        />
                      </div>
                    ) : (
                      <BookCard
                        key={book.id}
                        book={book}
                        isFocused={focusedBookId === book.id}
                        onDismissFocus={onClearFocusedBook}
                        onEdit={handleStartEdit}
                        onUpdateBook={handleCardUpdateBook}
                        onLogProgress={handleCardLogProgress}
                        onDeleteBook={handleCardDeleteBook}
                      />
                    )
                  )}
              </div>
            </section>
          )}

          {filteredBooks.some((b) => b.status !== "reading") && (
            <section
              className="space-y-3"
              aria-label="Queued and Recently Finished"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Queued &amp; Recently Finished
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {filteredBooks.filter((b) => b.status !== "reading").length}{" "}
                  books
                </span>
              </div>
              <div className="grid gap-4 md:grid-cols-3 items-start">
                {filteredBooks
                  .filter((b) => b.status !== "reading")
                  .map((book) =>
                    editingBookId === book.id ? (
                      <div key={book.id} className="md:col-span-3">
                        <BookFormPanel
                          mode="edit"
                          form={editForm}
                          pillars={pillars}
                          submitting={savingEdit}
                          onChange={setEditForm}
                          onSubmit={(payload) =>
                            handleEditSubmit(book.id, payload)
                          }
                          onCancel={() => setEditingBookId(null)}
                        />
                      </div>
                    ) : (
                      <article
                        key={book.id}
                        className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 p-4 flex items-start gap-3.5 sourai-card transition-all hover:border-slate-300 dark:hover:border-white/[0.14]"
                      >
                        <div
                          className="w-2.5 self-stretch rounded-full shrink-0"
                          style={{
                            backgroundColor: book.cover_color || "#10b981",
                          }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-[10px] font-bold uppercase tracking-wider ${
                                book.status === "completed"
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : book.status === "paused"
                                    ? "text-amber-600 dark:text-amber-300"
                                    : "text-slate-500 dark:text-slate-400"
                              }`}
                            >
                              {book.status === "completed"
                                ? `Finished${book.completed_date ? ` · ${book.completed_date}` : ""}`
                                : book.status === "paused"
                                  ? "Paused"
                                  : "Queued"}
                            </span>
                            <div className="flex items-center gap-1">
                              {book.status === "to_read" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCardUpdateBook(book.id, {
                                      status: "reading",
                                    })
                                  }
                                  className="text-[11px] font-semibold text-accent hover:underline"
                                >
                                  Start
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleStartEdit(book)}
                                className="text-[11px] text-slate-400 hover:text-accent"
                              >
                                Edit
                              </button>
                            </div>
                          </div>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {book.title}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                            {book.author || "Unknown"} · {book.total_pages} pp
                          </p>
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-0.5 tabular-nums">
                            {book.rating !== null ? (
                              <span className="text-amber-500 font-semibold">
                                ★ {book.rating}.0
                              </span>
                            ) : (
                              <span>
                                {book.current_page}/{book.total_pages} pp
                              </span>
                            )}
                            <span>{book.progress_pct}%</span>
                          </div>
                        </div>
                      </article>
                    )
                  )}
              </div>
            </section>
          )}
        </div>
      ) : filteredBooks.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredBooks.map((book) => {
            if (editingBookId === book.id) {
              return (
                <div key={book.id} className="md:col-span-2">
                  <BookFormPanel
                    mode="edit"
                    form={editForm}
                    pillars={pillars}
                    submitting={savingEdit}
                    onChange={setEditForm}
                    onSubmit={(payload) => handleEditSubmit(book.id, payload)}
                    onCancel={() => setEditingBookId(null)}
                  />
                </div>
              );
            }

            return (
              <BookCard
                key={book.id}
                book={book}
                isFocused={focusedBookId === book.id}
                onDismissFocus={onClearFocusedBook}
                onEdit={handleStartEdit}
                onUpdateBook={handleCardUpdateBook}
                onLogProgress={handleCardLogProgress}
                onDeleteBook={handleCardDeleteBook}
              />
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
