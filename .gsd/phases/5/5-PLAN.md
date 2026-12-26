---
phase: 5
plan: 5
wave: 2
depends_on:
  - "3"
files_modified:
  - frontend/src/components/DataBackupCard.tsx
  - frontend/src/components/StarterTemplatesCard.tsx
  - frontend/src/components/SettingsView.tsx
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "DataBackupCard provides 1-click JSON export download, JSON file upload with client size/parse checks, automatic backend dry-run validation preview (schema version, exported_at, per-table counts, warnings, errors), explicit two-step replace confirmation, and clear feedback."
    - "StarterTemplatesCard displays all 3 curated packs with item breakdowns, applied/partial badges, per-pack install buttons, 'Apply All Starter Packs', and created/skipped feedback."
    - "SettingsView integrates both cards with anchor IDs ('data-backup-section' and 'starter-templates-section') and optional refs/callbacks so Settings compiles standalone before App.tsx wiring in Wave 3."
  artifacts:
    - "frontend/src/components/DataBackupCard.tsx exports DataBackupCard."
    - "frontend/src/components/StarterTemplatesCard.tsx exports StarterTemplatesCard."
    - "frontend/src/components/SettingsView.tsx embeds DataBackupCard and StarterTemplatesCard."
  key_links:
    - "DataBackupCard invokes api.exportBackup(), api.validateBackup(), and api.importBackup(), then triggers onRestoreComplete(result)."
    - "StarterTemplatesCard calls onApplyTemplates(packIds) or falls back to api.applyTemplates() when used standalone."
---

# Plan 5.5: Data & Backup Card, Starter Templates Card & SettingsView Integration

## Objective
Build the polished user-facing Data & Backup restore card (`REQ-14`) and Starter Self-Grooming & Growth Templates card (`REQ-15`) matching SOURAI's dark/light Tailwind design system, and integrate both into `SettingsView.tsx` with scroll anchor targets.

## Context
Load these files for context:
- .gsd/SPEC.md
- frontend/src/types/sourai.ts
- frontend/src/api/client.ts
- frontend/src/components/SettingsView.tsx

## Tasks

<task type="auto">
  <name>Create frontend/src/components/DataBackupCard.tsx</name>
  <files>
    frontend/src/components/DataBackupCard.tsx
  </files>
  <action>
    Create `frontend/src/components/DataBackupCard.tsx` providing a safe, frictionless backup export & validated restore experience:

    Steps:
    1. Props: `{ onRestoreComplete?: (result: BackupImportResult) => Promise<void> | void }`.
    2. **Export Backup**:
       - 1-click button `"Download JSON Backup"` calling `api.exportBackup()`.
       - Creates a `Blob` (`application/json;charset=utf-8`), creates a temporary `<a download={filename}>`, clicks it, removes it, and immediately calls `URL.revokeObjectURL(url)`.
       - Displays inline success summary showing filename, schema version, and total rows exported.
    3. **Import / Restore Backup**:
       - Hidden `<input type="file" accept=".json,application/json" />` triggered by a styled button/drop zone (supports drag-and-drop and keyboard focus!).
       - Rejects files > 25 MB client-side with a friendly error message.
       - Reads file via `file.text()`, parses with `JSON.parse()` (catching syntax errors cleanly), stores parsed payload + filename, and automatically calls `api.validateBackup(parsed)` to populate the **Validation Preview** panel.
       - Validation Preview renders:
         - If `valid === false`: rose alert listing all `errors[]` (up to 10 visible + overflow count), Restore button disabled.
         - If `valid === true`: emerald/accent preview card showing `schema_version`, `exported_at`, total rows, compact grid of per-table counts (all 12 tables with tabular-nums), any `warnings[]` (e.g. v1–v3 upgrade defaults applied), and an explicit warning: *"Restoring replaces all current local data in SQLite inside a single atomic transaction."*
       - **Two-step confirmation**: clicking `"Restore Backup"` reveals `"Confirm Replace All Data"` and `"Cancel"` buttons (preventing accidental 1-click overwrites). On confirm, calls `api.importBackup(parsed)`, awaits `onRestoreComplete?.(result)`, clears pending file state, and displays a green success banner showing total restored rows and `restored_at`.
       - Include a `"Clear Selection"` button to cancel the preview anytime.
    4. Use SOURAI styling (`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5`, `bg-accent`, `tabular-nums`, proper `aria-label` / `role="alert"` / `aria-live="polite"`).

    AVOID: Calling `api.importBackup()` immediately on file selection without showing a validation preview and explicit replace confirmation.
  </action>
  <verify>
    cd frontend && npm run typecheck
  </verify>
  <done>
    `DataBackupCard.tsx` compiles strictly with `tsc --noEmit` and handles export download, drag/drop or click upload, dry-run validation preview, error display, and two-step confirmed restore.
  </done>
</task>

<task type="auto">
  <name>Create frontend/src/components/StarterTemplatesCard.tsx</name>
  <files>
    frontend/src/components/StarterTemplatesCard.tsx
  </files>
  <action>
    Create `frontend/src/components/StarterTemplatesCard.tsx` rendering SOURAI's curated optional starter packs:

    Steps:
    1. Props:
       - `packs: StarterTemplatePack[]`
       - `loading?: boolean`
       - `onApplyTemplates: (opts: { pack_ids?: string[]; apply_all?: boolean }) => Promise<TemplateApplyResult>`
       - `onRefresh?: () => Promise<void> | void`
    2. Header with `Sparkles` icon, title `"Starter Self-Grooming & Growth Templates"`, subtitle explaining packs are optional and idempotent (no duplicates ever), and an `"Apply All Starter Packs"` primary button (disabled if all packs are already applied or busy).
    3. Responsive card grid (`grid gap-4 md:grid-cols-3`) rendering each pack:
       - Icon mapped safely by `pack.icon` (`sparkles` -> `Sparkles`, `timer` -> `Timer`, `book-open` -> `BookOpen`).
       - Status pill: `"Installed"` (emerald) if `pack.is_applied`, `"X/Y present"` (amber) if `pack.items_existing > 0`, else `"Optional"` (slate).
       - Title, description, compact count pills (`6 habits`, `1 goal`, `3 tasks`, `2 books`, `1 want`, etc. — hiding zero counts), and a concise preview list of item titles (up to 3 + `"+N more"`).
       - Action button: `"Apply Pack"` (or `"Verify / Fill Missing"` if partially applied, `"Installed"` disabled check if fully applied).
    4. Inline result banner after applying showing `created_total` item(s) added and `skipped_total` already present, plus inline error alert on failure.
    5. Loading skeleton state when `loading && packs.length === 0`.

    AVOID: Mutating local state optimistically before `onApplyTemplates` resolves because idempotent `created`/`skipped` counts must come authoritatively from SQLite.
  </action>
  <verify>
    cd frontend && npm run typecheck
  </verify>
  <done>
    `StarterTemplatesCard.tsx` compiles strictly with `tsc --noEmit` and renders all pack states, item counts, previews, and apply feedback cleanly.
  </done>
</task>

<task type="auto">
  <name>Integrate DataBackupCard and StarterTemplatesCard into SettingsView.tsx</name>
  <files>
    frontend/src/components/SettingsView.tsx
  </files>
  <action>
    Extend `frontend/src/components/SettingsView.tsx` cleanly without breaking existing Appearance, Office 50-10, Life Pillars, or Local Storage Diagnostics sections:

    Steps:
    1. Add **optional** props to `SettingsViewProps` (keeping Wave 2 `tsc --noEmit` green before Wave 3 wires `App.tsx`):
       - `templates?: StarterTemplatePack[];`
       - `templatesLoading?: boolean;`
       - `onApplyTemplates?: (opts: { pack_ids?: string[]; apply_all?: boolean }) => Promise<TemplateApplyResult>;`
       - `onRefreshTemplates?: () => Promise<void> | void;`
       - `onRestoreComplete?: (result: BackupImportResult) => Promise<void> | void;`
       - `backupSectionRef?: React.RefObject<HTMLDivElement>;`
       - `templatesSectionRef?: React.RefObject<HTMLDivElement>;`
    2. When `templates` / `onApplyTemplates` are omitted, import `api` from `../api/client` and pass `packs={templates ?? []}` plus `onApplyTemplates={onApplyTemplates ?? ((opts) => api.applyTemplates(opts))}` so Settings compiles and functions cleanly even before Wave 3 wires `App.tsx`. Ensure `StarterTemplatesCard` renders a clean empty-state note (`"No starter packs loaded yet."`) when `packs.length === 0 && !loading`.
    3. Place:
       - `<div id="data-backup-section" ref={backupSectionRef}>` wrapping `<DataBackupCard onRestoreComplete={onRestoreComplete} />` between Life Pillars Manager and Local Storage Diagnostics (or right after Local Storage Diagnostics — actually placing **Data & Backup** and **Starter Templates** right after Life Pillars Manager and before Diagnostics gives them prominent, logical flow).
       - `<div id="starter-templates-section" ref={templatesSectionRef}>` wrapping `<StarterTemplatesCard ... />` directly below Data & Backup.
    4. Preserve all existing `aria-label`s, form IDs, and dark/light styles in `SettingsView.tsx`.

    AVOID: Making the new `SettingsViewProps` required in this plan because `App.tsx` is updated in Plan 6 (Wave 3) and Plan 5 must pass `npm run typecheck` independently.
  </action>
  <verify>
    cd frontend && npm run typecheck && npm run build
  </verify>
  <done>
    `SettingsView.tsx` embeds both cards with scroll-target IDs/refs, and `npm run typecheck && npm run build` both exit 0 with zero errors.
  </done>
</task>

## Must-Haves
- [ ] `DataBackupCard` supports 1-click JSON export, dry-run validation preview with errors/warnings/counts, and confirmed atomic replace restore.
- [ ] `StarterTemplatesCard` renders curated packs with idempotent install buttons and created/skipped feedback.
- [ ] `SettingsView` integrates both cards cleanly while passing `typecheck` and `vite build`.

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] No regressions in frontend build
