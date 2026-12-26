---
phase: 5
plan: 3
wave: 1
depends_on: []
files_modified:
  - frontend/src/types/sourai.ts
  - frontend/src/api/client.ts
  - frontend/src/hooks/useKeyboardShortcuts.ts
  - frontend/src/components/KeyboardShortcutsModal.tsx
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "frontend/src/types/sourai.ts defines complete Phase 5 TypeScript contracts for JSON backup/restore, starter templates, and additive SuggestionActionIntent values ('open_backup' | 'open_templates')."
    - "frontend/src/api/client.ts exposes exportBackup, validateBackup, importBackup, getTemplates, and applyTemplates matching the backend REST contract."
    - "useKeyboardShortcuts safely handles 1-7 navigation, 'n' quick-add task, 't' / Space timer toggle, '?' help overlay, and Escape close while ignoring inputs/textareas/selects/contentEditable elements and modifier keys."
    - "KeyboardShortcutsModal renders an accessible dark/light-aware shortcut reference dialog driven from SHORTCUT_DEFINITIONS."
  artifacts:
    - "frontend/src/types/sourai.ts updated with Backup* and Template* types."
    - "frontend/src/api/client.ts updated with 5 Phase 5 API methods."
    - "frontend/src/hooks/useKeyboardShortcuts.ts exports SHORTCUT_DEFINITIONS and useKeyboardShortcuts."
    - "frontend/src/components/KeyboardShortcutsModal.tsx exports KeyboardShortcutsModal."
  key_links:
    - "KeyboardShortcutsModal reads SHORTCUT_DEFINITIONS directly from useKeyboardShortcuts.ts so rendered hints never drift from actual bindings."
    - "api.validateBackup parses structured HTTP 400 validation errors into BackupValidationResult with valid=false and errors[] for inline preview."
---

# Plan 5.3: Frontend Phase 5 Types, API Client & Keyboard Shortcuts Foundation

## Objective
Add the TypeScript contracts, typed REST client methods for JSON backup/restore and starter templates, and the reusable `useKeyboardShortcuts` hook + `KeyboardShortcutsModal` component so Wave 2/3 UI integration stays strictly typed and modular.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- frontend/src/types/sourai.ts
- frontend/src/api/client.ts
- frontend/src/components/AppShell.tsx

## Tasks

<task type="auto">
  <name>Add Phase 5 Backup, Template & SuggestionActionIntent types to sourai.ts</name>
  <files>
    frontend/src/types/sourai.ts
  </files>
  <action>
    Update `frontend/src/types/sourai.ts` additively (do NOT break or rename any existing Phase 1–4 types):

    Steps:
    1. Append `"open_backup"` and `"open_templates"` to `SuggestionActionIntent`.
    2. Add backup types at the end of the file:
       - `BackupTableName`: union of `"settings" | "pillars" | "goals" | "milestones" | "tasks" | "habits" | "habit_logs" | "focus_sessions" | "books" | "book_logs" | "wants" | "daily_checkins"`.
       - `BackupTableCounts`: `Record<BackupTableName, number>`.
       - `BackupSnapshot`: `{ app: string; schema_version: number; exported_at: string; counts: BackupTableCounts; data: Record<BackupTableName, Array<Record<string, unknown>>> }`.
       - `BackupValidationResult`: `{ valid: boolean; dry_run: boolean; mode?: "replace"; schema_version?: number; exported_at?: string | null; counts?: BackupTableCounts; warnings: string[]; errors: string[]; message?: string }`.
       - `BackupImportResult`: `{ valid: boolean; dry_run: false; restored: boolean; mode: "replace"; schema_version: number; current_schema_version: number; exported_at: string | null; counts: BackupTableCounts; total_rows: number; warnings: string[]; restored_at: string }`.
    3. Add starter template types:
       - `TemplateEntityCounts`: `{ habits: number; goals: number; milestones: number; tasks: number; books: number; wants: number }`.
       - `StarterTemplatePack`: `{ id: string; title: string; description: string; category: string; icon: string; pillar_slug: string; item_counts: TemplateEntityCounts; preview_items: string[]; items_total: number; items_existing: number; is_applied: boolean }`.
       - `TemplatesListResponse`: `{ date: string; packs: StarterTemplatePack[]; total_packs: number; applied_packs: number }`.
       - `TemplateApplyPayload`: `{ pack_id?: string; pack_ids?: string[]; apply_all?: boolean; date?: string }`.
       - `TemplateApplyResult`: `{ date: string; applied_pack_ids: string[]; created: TemplateEntityCounts; skipped: TemplateEntityCounts; created_total: number; skipped_total: number; packs: StarterTemplatePack[] }`.
  </action>
  <verify>
    cd frontend && npm run typecheck
  </verify>
  <done>
    All Phase 5 types exist in `frontend/src/types/sourai.ts` and `npm run typecheck` exits 0 with zero errors.
  </done>
</task>

<task type="auto">
  <name>Add Backup & Templates REST methods to frontend/src/api/client.ts</name>
  <files>
    frontend/src/api/client.ts
  </files>
  <action>
    Import the new Phase 5 types in `frontend/src/api/client.ts` and add 5 methods to the `api` object:

    Steps:
    1. `async exportBackup(): Promise<{ snapshot: BackupSnapshot; filename: string }>`:
       Call `fetch("/api/backup/export", { method: "GET" })` directly (so we can read `Content-Disposition`). Throw `ApiError` on network failure or `!res.ok` (parsing JSON error message if present). Extract filename via regex `/filename="?([^";]+)"?/i` with fallback `` `sourai-backup-${getLocalDateIso()}.json` ``. Parse JSON as `BackupSnapshot` and return `{ snapshot, filename }`.
    2. `async validateBackup(payload: unknown): Promise<BackupValidationResult>`:
       Call `fetch("/api/backup/import?dry_run=1", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })`. Throw `ApiError` only for network failures or `5xx`/`413` responses. If `res.status === 400`, parse JSON body and return `{ valid: false, dry_run: true, warnings: [], errors: Array.isArray(body.errors) ? body.errors : [body.message ?? "Invalid backup file."], message: body.message }`. On `res.ok`, return parsed `BackupValidationResult`.
    3. `importBackup(payload: unknown): Promise<BackupImportResult>`:
       Use existing `request<BackupImportResult>("/api/backup/import", { method: "POST", body: JSON.stringify(payload) })`.
    4. `getTemplates(date: string = getLocalDateIso()): Promise<TemplatesListResponse>`:
       Use `request<TemplatesListResponse>(`/api/templates?${new URLSearchParams({ date }).toString()}`)`.
    5. `applyTemplates(payload: TemplateApplyPayload): Promise<TemplateApplyResult>`:
       Use `request<TemplateApplyResult>("/api/templates/apply", { method: "POST", body: JSON.stringify({ date: payload.date ?? getLocalDateIso(), ...payload }) })`.

    AVOID: Silently swallowing `5xx` or network errors inside `validateBackup()` because unreachable API notices should still surface clearly.
  </action>
  <verify>
    cd frontend && npm run typecheck
  </verify>
  <done>
    All 5 methods are typed and exported from `api` in `frontend/src/api/client.ts`, and `npm run typecheck` exits 0.
  </done>
</task>

<task type="auto">
  <name>Create useKeyboardShortcuts hook and KeyboardShortcutsModal component</name>
  <files>
    frontend/src/hooks/useKeyboardShortcuts.ts
    frontend/src/components/KeyboardShortcutsModal.tsx
  </files>
  <action>
    Create two focused modules for global keyboard navigation (`NFR-03` UX polish):

    Steps:
    1. `frontend/src/hooks/useKeyboardShortcuts.ts`:
       - Export `ShortcutDefinition` (`{ keys: string[]; label: string; group: "Navigation" | "Daily Actions" | "General" }`) and `SHORTCUT_DEFINITIONS`:
         - `["1"]`..`["7"]`: Jump to Today, Habits & Grooming, Goals, Bookshelf, Wants, Progress, Settings
         - `["N"]`: Quick-add a task on Today
         - `["T"]`: Start / pause / resume Focus Timer
         - `["Space"]`: Toggle Focus Timer (when on Today)
         - `["?"]`: Toggle keyboard shortcuts guide
         - `["Esc"]`: Close open modal / dialog
       - Helper `isEditableTarget(target: EventTarget | null): boolean` returning `true` when `target instanceof HTMLElement` and matches `input`, `textarea`, `select`, or `target.isContentEditable` (or inside `[contenteditable="true"]`).
       - Helper `isInteractiveTarget(target: EventTarget | null): boolean` returning `true` for `button`, `a`, `summary`, `[role="button"]`, `[role="checkbox"]`, `[role="switch"]` (used to avoid hijacking `Space` when pressing buttons!).
       - Hook `useKeyboardShortcuts({ enabled = true, isModalOpen, activeSection, onSelectSection, onQuickAddTask, onToggleTimer, onToggleHelp, onCloseHelp })`:
         - Ignore events with `metaKey`, `ctrlKey`, or `altKey`.
         - Always allow `Escape` to call `onCloseHelp()` when `isModalOpen` is `true` (and return early).
         - Ignore all other shortcuts when `isEditableTarget(event.target)` is `true` or `event.repeat` is `true`.
         - `?` calls `event.preventDefault(); onToggleHelp();`.
         - Ignore navigation/action keys when `isModalOpen` is `true`.
         - `1`–`7` map to `["today", "habits", "goals", "bookshelf", "wants", "progress", "settings"]`.
         - `n` / `N` calls `event.preventDefault(); onQuickAddTask();`.
         - `t` / `T` calls `event.preventDefault(); onToggleTimer();`.
         - `event.code === "Space"` (or `event.key === " "`): only when `activeSection === "today"` and `!isInteractiveTarget(event.target)`, call `event.preventDefault(); onToggleTimer();`.
    2. `frontend/src/components/KeyboardShortcutsModal.tsx`:
       - Props: `{ open: boolean; onClose: () => void }`.
       - When `!open`, return `null`.
       - Render fixed fullscreen backdrop (`z-50`, click on backdrop closes) with accessible dialog container (`role="dialog"`, `aria-modal="true"`, `aria-labelledby="shortcuts-modal-title"`), `max-h-[85vh] overflow-y-auto`, dark/light Tailwind classes matching SOURAI (`bg-white dark:bg-surface-900 border-slate-200 dark:border-slate-800`), grouped rows from `SHORTCUT_DEFINITIONS`, styled `<kbd>` badges, and close button with `autoFocus`.

    AVOID: Binding `Space` unconditionally because pressing Space while focused on a checkbox/button or typing inside a task input would break accessibility and input flow.
    USE: `event.key === "?"` (handles Shift+/ cleanly across keyboard layouts) and `event.target` guards.
  </action>
  <verify>
    cd frontend && npm run typecheck
  </verify>
  <done>
    `useKeyboardShortcuts.ts` and `KeyboardShortcutsModal.tsx` compile strictly with `tsc --noEmit` with zero errors and safe editable/interactive element guards.
  </done>
</task>

## Must-Haves
- [ ] Phase 5 TypeScript contracts cover backup snapshots, validation results, import results, templates, and new suggestion intents.
- [ ] `api` exposes all 5 backup & template endpoints with clean `ApiError` and HTTP 400 dry-run error parsing.
- [ ] `useKeyboardShortcuts` and `KeyboardShortcutsModal` share `SHORTCUT_DEFINITIONS` and respect input/modal/interactive focus.

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] No regressions in tests
