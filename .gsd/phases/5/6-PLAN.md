---
phase: 5
plan: 6
wave: 3
depends_on:
  - "3"
  - "4"
  - "5"
files_modified:
  - frontend/src/components/AppShell.tsx
  - frontend/src/index.css
  - frontend/src/components/TodoPanel.tsx
  - frontend/src/components/TodayCockpitView.tsx
  - frontend/src/components/HabitsView.tsx
  - frontend/src/App.tsx
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "AppShell exposes a '?' Keyboard Shortcuts button in the sticky header, aria-keyshortcuts='1'..'7' on navigation items, and a subtle sidebar shortcut hint when expanded."
    - "frontend/src/index.css enforces crisp accessible focus-visible outlines and respects prefers-reduced-motion."
    - "Zero-state banners in TodayCockpitView (when tasks and habits are both empty) and HabitsView (when habits are empty) offer 1-click starter template onboarding without auto-populating data."
    - "App.tsx wires global keyboard shortcuts (1-7, n, t, Space, ?, Esc), KeyboardShortcutsModal, SettingsView Data & Backup + Starter Templates handlers, full post-restore state reload, and open_backup / open_templates suggestion intents."
  artifacts:
    - "frontend/src/components/AppShell.tsx updated with shortcuts trigger and aria-keyshortcuts."
    - "frontend/src/index.css updated with :focus-visible and reduced-motion rules."
    - "frontend/src/components/TodoPanel.tsx accepts optional quickAddInputRef."
    - "frontend/src/components/TodayCockpitView.tsx and HabitsView.tsx surface optional starter template onboarding CTAs."
    - "frontend/src/App.tsx connects all Phase 5 features end-to-end."
  key_links:
    - "App.tsx handleRestoreComplete reloads health, settings, theme/accent, pillars, cockpit, habits, goals, books, wants, checkins, templates, suggestions, and analyticsRefreshKey."
    - "App.tsx suggestion handler handles 'open_backup' and 'open_templates' by switching to Settings and smoothly scrolling to data-backup-section / starter-templates-section."
    - "App.tsx passes quickAddTaskInputRef to TodayCockpitView -> TodoPanel so pressing 'n' focuses the quick-add task input reliably."
---

# Plan 5.6: App Wiring, Zero-State Onboarding, Keyboard Shortcuts & A11y Polish (`REQ-14`, `REQ-15`, `NFR-03`)

## Objective
Wire all Phase 5 capabilities together across the SOURAI frontend: keyboard shortcuts + `?` help overlay in `AppShell`/`App`, full state synchronization after JSON restore or starter template apply, zero-state template banners in `TodayCockpitView` and `HabitsView`, suggestion intent scrolling to Data & Backup / Starter Templates, and responsive/accessibility polish in `index.css`.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/REQUIREMENTS.md
- frontend/src/hooks/useKeyboardShortcuts.ts
- frontend/src/components/KeyboardShortcutsModal.tsx
- frontend/src/components/AppShell.tsx
- frontend/src/index.css
- frontend/src/components/TodoPanel.tsx
- frontend/src/components/TodayCockpitView.tsx
- frontend/src/components/HabitsView.tsx
- frontend/src/components/SettingsView.tsx
- frontend/src/App.tsx

## Tasks

<task type="auto">
  <name>Add keyboard shortcuts trigger & a11y polish to AppShell.tsx and index.css</name>
  <files>
    frontend/src/components/AppShell.tsx
    frontend/src/index.css
  </files>
  <action>
    Polish navigation accessibility and global focus/motion behavior:

    Steps:
    1. In `frontend/src/components/AppShell.tsx`:
       - Add optional prop `onOpenShortcuts?: () => void`.
       - On each desktop sidebar button and mobile bottom-nav button (`index` `0..6`), add `aria-keyshortcuts={String(index + 1)}` and a subtle shortcut badge (`<span className="ml-auto text-[10px] font-mono text-slate-400 dark:text-slate-500">{index + 1}</span>`) when `!sidebarCollapsed` (keep hidden on mobile bottom nav so 7 tabs stay clean and uncrowded).
       - Add a compact `?` icon button (`Keyboard` icon or crisp `?` text with `aria-label="Keyboard shortcuts"`, `title="Keyboard shortcuts (?)"`) in the sticky header right beside the theme toggle (`hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-xl border ...`) so desktop/tablet users get 1-click access while the mobile header stays uncluttered.
       - Add a concise hint line inside the expanded sidebar footer above/below the SQLite status pill (`Press ? for shortcuts`) styled subtly so it doesn't add clutter.
    2. In `frontend/src/index.css`:
       - Add accessible `:focus-visible` styling (`outline: 2px solid var(--accent); outline-offset: 2px;`) inside `@layer base` so keyboard navigation stands out clearly in both dark and light modes.
       - Add `@media (prefers-reduced-motion: reduce)` rule damping excessive CSS animations/transitions gracefully for accessibility (`animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important;`).
       - Keep existing Tailwind directives, `--accent` vars, `.tabular-nums`, and scrollbar styles untouched.
  </action>
  <verify>
    cd frontend && npm run typecheck
  </verify>
  <done>
    `AppShell.tsx` exposes `?` shortcuts button and `aria-keyshortcuts="1".."7"`, `index.css` adds focus-visible and reduced-motion polish, and `typecheck` exits 0.
  </done>
</task>

<task type="auto">
  <name>Add quick-add ref forwarding & zero-state starter template CTAs in TodoPanel, TodayCockpitView, and HabitsView</name>
  <files>
    frontend/src/components/TodoPanel.tsx
    frontend/src/components/TodayCockpitView.tsx
    frontend/src/components/HabitsView.tsx
  </files>
  <action>
    Add lightweight, non-intrusive onboarding banners and keyboard quick-add ref support:

    Steps:
    1. In `frontend/src/components/TodoPanel.tsx`:
       - Add optional prop `quickAddInputRef?: React.RefObject<HTMLInputElement>`.
       - Attach `ref={quickAddInputRef}` to the `"New task title"` quick-add `<input>` inside the create form.
       - Keep all existing props, state, filters, and layout identical.
    2. In `frontend/src/components/TodayCockpitView.tsx`:
       - Add optional props:
         - `quickAddInputRef?: React.RefObject<HTMLInputElement>;`
         - `onApplyStarterPack?: (packIds?: string[]) => Promise<void>;`
         - `onBrowseTemplates?: () => void;`
         - `applyingTemplates?: boolean;`
       - Forward `quickAddInputRef` into `<TodoPanel ... />`.
       - When `!loading && tasks.length === 0 && habits.length === 0 && (onApplyStarterPack || onBrowseTemplates)`: render a sleek, dismissible (local state) zero-state onboarding strip above the execution grid (styled `rounded-2xl border border-dashed border-accent/40 bg-accent/5 p-4 flex flex-wrap items-center justify-between gap-3`):
         - Title: `"Fresh SOURAI workspace — optional starter packs ready"`
         - Description: `"Populate Morning/Evening self-grooming routines, Office 50-10 sprint tasks, or a reading starter pack—or keep your blank slate."`
         - Buttons: `"Load Self-Grooming Routine"` (calls `onApplyStarterPack(["grooming_daily"])`), `"Browse All Templates"` (calls `onBrowseTemplates()`), and an `"X"` dismiss button.
    3. In `frontend/src/components/HabitsView.tsx`:
       - Add optional props:
         - `onApplyGroomingTemplate?: () => Promise<void>;`
         - `onBrowseTemplates?: () => void;`
         - `applyingTemplates?: boolean;`
       - Inside the existing zero-state card (`habits.length === 0 && !loading`), add a button `"Load Starter Grooming Pack (6)"` calling `onApplyGroomingTemplate` (with disabled/loading label `"Loading..."`) and a subtle `"Browse Templates"` link button calling `onBrowseTemplates`. Show inline `actionError` if template apply fails.

    AVOID: Forcing users to install templates or hiding normal Add Task / Add Routine controls behind onboarding banners.
  </action>
  <verify>
    cd frontend && npm run typecheck
  </verify>
  <done>
    `TodoPanel` accepts `quickAddInputRef`, `TodayCockpitView` and `HabitsView` display optional non-intrusive zero-state starter template CTAs, and `typecheck` exits 0.
  </done>
</task>

<task type="auto">
  <name>Wire Phase 5 state, full post-restore sync, suggestion intents, and keyboard shortcuts in App.tsx</name>
  <files>
    frontend/src/App.tsx
  </files>
  <action>
    Connect all Phase 5 features cleanly in `frontend/src/App.tsx`:

    Steps:
    1. Add state:
       - `templates: StarterTemplatePack[]` (`[]`)
       - `templatesLoading: boolean` (`false`)
       - `applyingTemplates: boolean` (`false`)
       - `shortcutsModalOpen: boolean` (`false`)
       Add refs:
       - `quickAddTaskInputRef = useRef<HTMLInputElement>(null)`
       - `backupSectionRef = useRef<HTMLDivElement>(null)`
       - `templatesSectionRef = useRef<HTMLDivElement>(null)`
    2. Add `refreshTemplates(date = localToday)` calling `api.getTemplates(date)` and include `api.getTemplates(localToday)` in `loadBootstrapData()` (using `Promise.allSettled`, matching existing pattern!).
    3. Implement `handleApplyTemplates(opts: { pack_ids?: string[]; apply_all?: boolean }): Promise<TemplateApplyResult>`:
       - Sets `applyingTemplates = true` in try/finally.
       - Calls `api.applyTemplates({ ...opts, date: localToday })`.
       - Updates `templates` from `result.packs`.
       - Syncs all affected views in parallel: `refreshCockpit(localToday)`, `refreshGoals()`, `refreshBooks(localToday)`, `refreshWants(localToday)`, `loadHabitsForDate(habitsDate)` (if loaded or on habits), `refreshSuggestions(activeSection, localToday)`, and `bumpAnalyticsRefresh()`.
       - Returns `result` so `StarterTemplatesCard` can render exact `created_total` / `skipped_total`.
    4. Implement `handleRestoreComplete(_result: BackupImportResult)`:
       - Clears transient UI pointers (`setFocusedBookId(null)`, `setFocusedWantId(null)`, `timer.setLinkedTaskId(null)`, `timer.setLinkedGoalId(null)`).
       - Awaits `loadBootstrapData()`, refreshes `templates`, `loadHabitsForDate(habitsDate)` (if `habitsData !== null`), `refreshSuggestions(activeSection, localToday)`, and calls `bumpAnalyticsRefresh()`.
    5. Extend `handleSuggestionActionItem`:
       - `"open_backup"`: switch to `"settings"` and smoothly scroll to `backupSectionRef.current` (or `document.getElementById("data-backup-section")`) with double `requestAnimationFrame` fallback matching `focus_checkin`.
       - `"open_templates"`: switch to `"settings"` and smoothly scroll to `templatesSectionRef.current` (or `document.getElementById("starter-templates-section")`).
    6. Wire `useKeyboardShortcuts`:
       - `activeSection`, `isModalOpen: shortcutsModalOpen`
       - `onSelectSection: setActiveSection`
       - `onQuickAddTask`: switches to `"today"` and focuses `quickAddTaskInputRef.current` via double `requestAnimationFrame`.
       - `onToggleTimer`: toggles `timer.pause()` when `status === "running" || status === "overtime"`, `timer.resume()` when `status === "paused"`, else `timer.start()`.
       - `onToggleHelp: () => setShortcutsModalOpen((prev) => !prev)`
       - `onCloseHelp: () => setShortcutsModalOpen(false)`
    7. Pass new props to `<AppShell onOpenShortcuts={() => setShortcutsModalOpen(true)}>`, `<TodayCockpitView ... />`, `<HabitsView ... />`, `<SettingsView ... />`, and render `<KeyboardShortcutsModal open={shortcutsModalOpen} onClose={() => setShortcutsModalOpen(false)} />` outside/inside root wrapper.
    8. Also update the `Retry` button in the API notice banner to call `void refreshTemplates(localToday)` when `activeSection === "settings"`.

    AVOID: Leaving stale `timer.linkedTaskId` / `timer.linkedGoalId` or stale `habitsData` in memory after a full database restore.
  </action>
  <verify>
    cd frontend && npm run typecheck && npm run build
  </verify>
  <done>
    All Phase 5 UI features, keyboard shortcuts, suggestion intents, zero-state banners, and post-restore sync are wired in `App.tsx`, and `npm run typecheck && npm run build` exit 0 cleanly.
  </done>
</task>

## Must-Haves
- [ ] `1`–`7`, `n`, `t`, `Space`, `?`, and `Esc` keyboard shortcuts work safely without firing inside editable inputs.
- [ ] `AppShell` provides a `?` header button and `aria-keyshortcuts`; `index.css` provides `:focus-visible` and reduced-motion polish.
- [ ] Restoring a JSON backup reloads every App slice cleanly (settings/theme/accent, pillars, tasks, habits, goals, books, wants, check-ins, templates, suggestions, analytics).
- [ ] Zero-state onboarding banners in Today Cockpit and Habits allow 1-click optional starter template application.

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] Production frontend bundle builds cleanly with zero TypeScript errors
