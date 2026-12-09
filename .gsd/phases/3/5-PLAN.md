---
phase: 3
plan: 5
wave: 2
depends_on:
  - "2"
files_modified:
  - frontend/src/components/books/BookFormPanel.tsx
  - frontend/src/components/books/BookCard.tsx
  - frontend/src/components/books/BookshelfView.tsx
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "BookFormPanel supports creating and editing books across shelves (to_read, reading, completed, paused) with title, author, total_pages, current_page, pillar, cover color swatches, 1-5 star rating, started/completed dates, and key takeaways/notes."
    - "BookCard renders a visual cover/spine card UI with cover_color spine accent, progress bar, quick +10 / +25 / custom +pages progress buttons, automatic pages/day reading pace and estimated finish date, interactive 1-5 rating, and expandable key takeaways editor."
    - "BookshelfView displays reading summary metrics, shelf tabs (All, Reading Now, To-Read, Completed, Paused), pillar filter, search, and a visual shelf grid of BookCards."
  artifacts:
    - "frontend/src/components/books/BookFormPanel.tsx implements create/edit book form."
    - "frontend/src/components/books/BookCard.tsx implements visual cover/spine card with +pages logging, pace, rating, and takeaways."
    - "frontend/src/components/books/BookshelfView.tsx implements the Visual Bookshelf Tracker view."
  key_links:
    - "BookCard quick +10 / +25 / custom +pages buttons call onLogProgress(book.id, { delta_pages }) and display updated pages_per_day and estimated_finish_date."
    - "BookshelfView highlights focusedBookId when navigated from SuggestionBar."
---

# Plan 3.5: Visual Bookshelf Tracker UI (`REQ-08`)

## Objective
Build the modular **Visual Bookshelf Tracker** UI under `frontend/src/components/books/` (`BookFormPanel.tsx`, `BookCard.tsx`, `BookshelfView.tsx`) featuring shelves (`To-Read`, `Reading Now`, `Completed`, `Paused`), visual cover/spine cards, 1-tap `+10` / `+25` / custom `+pages` progress logging, automatic reading pace (`pages/day`) and estimated finish dates, 1–5 star ratings, and key takeaways/notes.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- frontend/src/types/sourai.ts
- frontend/src/api/client.ts
- frontend/src/components/HabitsView.tsx

## Tasks

<task type="auto">
  <name>Create frontend/src/components/books/BookFormPanel.tsx for adding and editing books</name>
  <files>
    frontend/src/components/books/BookFormPanel.tsx
  </files>
  <action>
    Create `frontend/src/components/books/BookFormPanel.tsx` for creating and editing books in the Visual Bookshelf.

    Steps:
    1. Export `BookFormState`, `createInitialBookFormState()`, `bookToFormState(book)`, `COVER_COLOR_PRESETS`, and `BookFormPanel`.
    2. Form fields:
       - `title` (required, max 200) and `author` (max 150).
       - `status` select (`to_read`, `reading`, `completed`, `paused`).
       - `total_pages` (number `0..50000`) and `current_page` (number `0..50000`, validated `<= total_pages` when `total_pages > 0`).
       - `pillar_id` select (defaults to Mind & Reading if desired or blank/General).
       - Visual `cover_color` swatch picker (6–8 curated spine colors + custom hex input).
       - Interactive 1–5 star `rating` selector (with clear/unset option).
       - `started_date` & `completed_date` optional date inputs.
       - `takeaways` textarea (key lessons & quotes, max 5000).
    3. Clean inline validation message if `current_page > total_pages > 0` before calling parent `onSubmit`.

    AVOID: Making direct API calls inside `BookFormPanel`; AVOID unreadable contrast on selected color swatches.
    USE: `COVER_COLOR_PRESETS` and clean dark/light Tailwind classes.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    BookFormPanel.tsx compiles cleanly under strict TypeScript and handles all Book fields.
  </done>
</task>

<task type="auto">
  <name>Create frontend/src/components/books/BookCard.tsx with visual cover/spine design, +pages logger, pace, and takeaways</name>
  <files>
    frontend/src/components/books/BookCard.tsx
  </files>
  <action>
    Create `frontend/src/components/books/BookCard.tsx` delivering the tactile Visual Bookshelf card (`REQ-08`).

    Steps:
    1. **Visual Cover / Spine Representation**:
       - Left/top tactile mini-book cover/spine artwork rendered with `book.cover_color` (vertical spine ridge effect, subtle gradient, book initials/title badge, shelf status pill, and Life Pillar chip).
       - Book title, author, and interactive 1–5 star rating row (1-click star update via `onUpdateBook(book.id, { rating })`).
       - Highlight ring (`ring-2 ring-accent`) when `isFocused` is true (e.g., opened from SuggestionBar).
    2. **Page Progress & Reading Pace**:
       - Progress bar (`book.progress_pct%`) + `tabular-nums` readout (`{book.current_page} / {book.total_pages || "?"} pages`).
       - Reading pace metrics (`tabular-nums`):
         - `{book.pages_per_day} pages/day`
         - `{book.pages_read_today}p today` (when > 0)
         - `Est. finish: {book.estimated_finish_date}` (or `"~{book.estimated_days_left}d left"`) when active with remaining pages!
    3. **Quick `+10` / `+25` / Custom `+pages` Progress Logger**:
       - Visible for non-completed books (or when `total_pages === 0` or `current_page < total_pages`):
         - 1-tap `+10p` button and `+25p` button (`onLogProgress(book.id, { delta_pages: 10 | 25 })`).
         - Inline custom `+pages` numeric input + `Log` button (`onLogProgress(book.id, { delta_pages: customPages })`).
       - Quick shelf transition buttons (`Start Reading` when `to_read`/`paused`, `Mark Completed` when `reading`).
    4. **Key Takeaways & Recent Logs Drawer**:
       - Expandable takeaways viewer/editor (inline save button calling `onUpdateBook(book.id, { takeaways })`) plus recent reading log dates/pages (`book.recent_logs`).
       - Edit and 2-step Confirm Delete buttons.

    AVOID: Allowing `+10` / `+25` clicks to produce double submissions while `busy` is true; AVOID awkward overflow on mobile 375px cards.
    USE: Clean flex/grid layout, `tabular-nums`, and accessible button `aria-label`s.
  </action>
  <verify>
    npm --prefix frontend run typecheck
  </verify>
  <done>
    BookCard.tsx compiles cleanly and renders visual cover/spine cards, quick +10/+25/custom +pages logging, reading pace/ETA, rating stars, and takeaways editor.
  </done>
</task>

<task type="auto">
  <name>Create frontend/src/components/books/BookshelfView.tsx with shelf tabs, summary metrics, and visual grid</name>
  <files>
    frontend/src/components/books/BookshelfView.tsx
  </files>
  <action>
    Create `frontend/src/components/books/BookshelfView.tsx` as the main Bookshelf section view.

    Steps:
    1. Export `BookshelfViewProps`:
       - `books: Book[]`, `summary: BooksSummary | null`, `pillars: Pillar[]`, `loading: boolean`
       - `focusedBookId?: number | null`, `onClearFocusedBook?: () => void`
       - `onRefresh: () => Promise<void> | void`
       - `onCreateBook: (payload: BookCreate) => Promise<void>`
       - `onUpdateBook: (id: number, patch: BookUpdate) => Promise<void>`
       - `onLogProgress: (id: number, payload: BookProgressPayload) => Promise<void>`
       - `onDeleteBook: (id: number) => Promise<void>`
    2. Top 4-Card Summary Strip (`grid gap-3 sm:grid-cols-2 xl:grid-cols-4`):
       - **Reading Now** (`reading` count + `to_read` queued count)
       - **Pages Today** (`pages_read_today` today + total pages read across library)
       - **Books Completed** (`completed` count + average star rating)
       - **Library Velocity** (average `pages_per_day` across active `reading` books)
    3. Shelf Tabs & Filters Bar:
       - Shelf tabs with counts: `Reading Now` (`reading`), `To-Read` (`to_read`), `Completed` (`completed`), `Paused` (`paused`), `All Books` (`all`) — default `"all"` (or `"reading"` if user prefers? Default `"all"` ensures newly added `to_read` or `completed` books are immediately visible too!).
       - Life Pillar filter pills + search input (`title`, `author`, `takeaways`) + Refresh button + `"Add Book"` CTA button.
       - Inline error alert banner for API errors.
    4. Visual Shelf Grid (`grid gap-4 md:grid-cols-2`) rendering `BookCard`s, plus inline `BookFormPanel` for create/edit and helpful empty-state prompt when empty.

    AVOID: Hiding newly created `to_read` books behind a filtered-out default tab (default to `"all"` so every shelf is immediately visible, while keeping 1-click shelf tabs!).
    USE: Consistent SOURAI card layout and `BookFormPanel` + `BookCard`.
  </action>
  <verify>
    npm --prefix frontend run typecheck && npm --prefix frontend run build
  </verify>
  <done>
    BookshelfView.tsx, BookCard.tsx, and BookFormPanel.tsx compile cleanly and Vite builds the bundle with zero TypeScript errors.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `BookshelfView` supports shelves (`to_read`, `reading`, `completed`, `paused`), visual cover/spine cards, and filtering/search.
- [ ] Quick `+10`, `+25`, and custom `+pages` progress logging updates page count, progress bar, reading pace (`pages/day`), and estimated finish date.
- [ ] Books support 1–5 star ratings and key takeaways persistence.

## Success Criteria
- [ ] All 3 tasks verified passing
- [ ] Must-haves confirmed
- [ ] `npm --prefix frontend run typecheck && npm --prefix frontend run build` exits 0
