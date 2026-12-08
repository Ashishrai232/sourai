---
phase: 1
plan: 2
wave: 1
depends_on: []
files_modified:
  - frontend/package.json
  - frontend/vite.config.ts
  - frontend/tsconfig.json
  - frontend/tailwind.config.js
  - frontend/postcss.config.js
  - frontend/index.html
  - frontend/src/index.css
  - frontend/src/main.tsx
  - frontend/src/types/sourai.ts
  - frontend/src/api/client.ts
  - frontend/src/components/AppShell.tsx
  - frontend/src/App.tsx
autonomous: true
gap_closure: false
must_haves:
  truths:
    - "React 18 + TypeScript + Vite + Tailwind CSS + Lucide icons + Recharts install and build cleanly in frontend/ with zero TypeScript errors."
    - "Vite proxies /api requests to http://127.0.0.1:8000 for seamless local dev."
    - "SOURAI defaults to Dark mode and exposes dynamic CSS accent variables (--accent, --accent-rgb) compatible with Tailwind opacity utilities."
    - "Responsive AppShell renders a collapsible desktop sidebar and mobile bottom navigation covering all 7 SOURAI sections (Today, Habits & Grooming, Goals, Bookshelf, Wants, Progress, Settings)."
  artifacts:
    - "frontend/package.json pins React 18, TypeScript, Vite, Tailwind CSS v3, lucide-react, and recharts."
    - "frontend/vite.config.ts configures /api -> http://127.0.0.1:8000 proxy."
    - "frontend/src/types/sourai.ts and frontend/src/api/client.ts define strongly typed models and fetch wrappers matching Plan 1.1 REST contracts."
    - "frontend/src/components/AppShell.tsx implements responsive collapsible desktop sidebar, mobile bottom nav, SOURAI branding, and header theme toggle."
  key_links:
    - "frontend/src/api/client.ts calls /api/health, /api/settings, /api/pillars, and /api/suggestions."
    - "frontend/src/App.tsx applies dark/light class and --accent / --accent-rgb CSS variables onto document.documentElement and mounts AppShell."
---

# Plan 1.2: SOURAI Frontend Scaffold, Typed API Client & Responsive App Shell

## Objective
Scaffold the **SOURAI** frontend in `frontend/` using React 18, TypeScript, Vite, Tailwind CSS v3, Lucide icons, and Recharts, and build the responsive dark-default application shell with collapsible desktop navigation, mobile bottom navigation across all 7 life sections, dynamic accent color CSS tokens, and typed `/api/*` client integration.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- .gsd/REQUIREMENTS.md
- .gsd/DECISIONS.md
- .gsd/RESEARCH.md

## Tasks

<task type="auto">
  <name>Scaffold React 18 + TypeScript + Vite + Tailwind v3 frontend with dark-default theme tokens</name>
  <files>
    frontend/package.json
    frontend/vite.config.ts
    frontend/tsconfig.json
    frontend/tailwind.config.js
    frontend/postcss.config.js
    frontend/index.html
    frontend/src/index.css
    frontend/src/main.tsx
  </files>
  <action>
    Initialize the standalone `frontend/` workspace and install npm packages cleanly.

    Steps:
    1. Create `frontend/package.json`:
       - Name `"sourai-frontend"`, `"private": true`, `"type": "module"`.
       - Scripts: `"dev": "vite"`, `"typecheck": "tsc --noEmit"`, `"build": "vite build"`, `"preview": "vite preview"`.
       - Dependencies: `"react": "^18.3.1"`, `"react-dom": "^18.3.1"`, `"lucide-react": "^0.468.0"`, `"recharts": "^2.15.0"`.
       - DevDependencies: `"@types/react": "^18.3.12"`, `"@types/react-dom": "^18.3.1"`, `"@vitejs/plugin-react": "^4.3.4"`, `"autoprefixer": "^10.4.20"`, `"postcss": "^8.4.49"`, `"tailwindcss": "^3.4.17"`, `"typescript": "^5.6.3"`, `"vite": "^5.4.11"`.
    2. Create `frontend/vite.config.ts` using `@vitejs/plugin-react` and configuring `server.proxy`:
       - `"/api": { target: "http://127.0.0.1:8000", changeOrigin: false }`
       - Bind `host: "127.0.0.1"`, `port: 5173`.
    3. Create `frontend/tsconfig.json` targeting `"ES2020"`, `"jsx": "react-jsx"`, `"strict": true`, `"noUnusedLocals": true`, `"noUnusedParameters": true`, `"include": ["src", "vite.config.ts"]`.
    4. Create `frontend/tailwind.config.js` with `darkMode: "class"`, `content: ["./index.html", "./src/**/*.{ts,tsx}"]`, extending `theme.extend.colors`:
       - `accent: { DEFAULT: "rgb(var(--accent-rgb) / <alpha-value>)", solid: "var(--accent)" }`
       - Clean dark surface palette tokens (`surface: { 950: "#090b10", 900: "#0f131c", 850: "#151a26", 800: "#1b2232" }`).
       And create `frontend/postcss.config.js` (`tailwindcss`, `autoprefixer`).
    5. Create `frontend/index.html`:
       - `<html lang="en" class="dark">` (prevents white flash on dark-mode default).
       - Title `"SOURAI — Personal Organizer & Self-Grooming Cockpit"`.
       - Body classes for dark-first background/text (`bg-slate-50 text-slate-900 dark:bg-surface-950 dark:text-slate-100 antialiased`).
    6. Create `frontend/src/index.css`:
       - `@tailwind base; @tailwind components; @tailwind utilities;`
       - `:root { --accent: #6366f1; --accent-rgb: 99 102 241; color-scheme: dark; }`
       - `html:not(.dark) { color-scheme: light; }`
       - `.tabular-nums` helper & subtle scrollbar styling.
    7. Create `frontend/src/main.tsx` mounting `<App />` inside `React.StrictMode`.
    8. Run `npm --prefix frontend install` to generate `node_modules` and `package-lock.json` and confirm clean dependency resolution.

    AVOID: Installing React 19 with Recharts 2.x because of peer-dependency conflicts; AVOID comma-separated `--accent-rgb` (`99, 102, 241`) because Tailwind v3 `rgb(var(--accent-rgb) / <alpha-value>)` requires space-separated RGB (`99 102 241`); AVOID loading external Google Fonts CDN links at runtime because NFR-02 requires complete offline localhost operation.
    USE: React 18.3.1, Tailwind v3 `darkMode: 'class'`, space-separated `--accent-rgb`, and system/sans-mono font stacks.
  </action>
  <verify>
    npm --prefix frontend install
  </verify>
  <done>
    frontend/node_modules installs cleanly with zero peer dependency errors and all Vite/TS/Tailwind config files exist.
  </done>
</task>

<task type="auto">
  <name>Create TypeScript API client, accent/theme helpers, and responsive 7-section AppShell</name>
  <files>
    frontend/src/types/sourai.ts
    frontend/src/api/client.ts
    frontend/src/components/AppShell.tsx
    frontend/src/App.tsx
  </files>
  <action>
    Implement the typed frontend API layer, CSS theme/accent controller, and responsive SOURAI shell.

    Steps:
    1. Create `frontend/src/types/sourai.ts`:
       - `export type SectionId = "today" | "habits" | "goals" | "bookshelf" | "wants" | "progress" | "settings";`
       - `export type ThemeMode = "dark" | "light";`
       - `export interface HealthStatus { status: string; app: string; db_path: string; schema_version: number; tables: string[]; timestamp: string; }`
       - `export interface Settings { id: number; app_name: string; theme: ThemeMode; accent_color: string; sidebar_collapsed: boolean; office_target_hours: number; office_work_minutes: number; office_break_minutes: number; created_at: string; updated_at: string; }`
       - `export interface SettingsUpdate { theme?: ThemeMode; accent_color?: string; sidebar_collapsed?: boolean; office_target_hours?: number; office_work_minutes?: number; office_break_minutes?: number; }`
       - `export interface Pillar { id: number; name: string; slug: string; color: string; icon: string; sort_order: number; is_active: boolean; created_at: string; updated_at: string; }`
       - `export interface PillarCreate { name: string; color: string; icon?: string; sort_order?: number; }`
       - `export interface PillarUpdate { name?: string; color?: string; icon?: string; sort_order?: number; is_active?: boolean; }`
       - `export interface SuggestionItem { id: string; section: SectionId; title: string; description: string; badge: string; priority: "low" | "medium" | "high"; action_label: string; action_section: SectionId; }`
       - `export interface NavSectionMeta { id: SectionId; label: string; shortLabel: string; subtitle: string; }`
    2. Create `frontend/src/api/client.ts`:
       - Define `ApiError` class carrying `status` and `message`.
       - Implement `request<T>(path: string, init?: RequestInit): Promise<T>` calling `/api/...` (proxied to `127.0.0.1:8000` in Vite dev), parsing JSON, throwing `ApiError` with backend `message` on `!res.ok`.
       - Export `api` object:
         - `getHealth(): Promise<HealthStatus>`
         - `getSettings(): Promise<Settings>`
         - `updateSettings(patch: SettingsUpdate): Promise<Settings>`
         - `getPillars(includeInactive = false): Promise<Pillar[]>` (unwraps `res.pillars`)
         - `createPillar(payload: PillarCreate): Promise<Pillar>` (unwraps `res.pillar`)
         - `updatePillar(id: number, patch: PillarUpdate): Promise<Pillar>` (unwraps `res.pillar`)
         - `deletePillar(id: number): Promise<{ deleted: boolean; id: number }>`
         - `getSuggestions(section: SectionId): Promise<SuggestionItem[]>` (unwraps `res.suggestions`)
       - Also export `hexToSpaceRgb(hex: string): string` and `applyThemeAndAccent(theme: ThemeMode, accentColor: string): void` that toggles `document.documentElement.classList` (`dark` vs light) and sets `--accent` + `--accent-rgb` (`r g b`) on `document.documentElement.style`.
    3. Create `frontend/src/components/AppShell.tsx`:
       - Define `NAV_SECTIONS` in exact order:
         1. `today` (`Today`, icon `Sun` or `LayoutDashboard`)
         2. `habits` (`Habits & Grooming`, shortLabel `Habits`, icon `Sparkles`)
         3. `goals` (`Goals`, icon `Target`)
         4. `bookshelf` (`Bookshelf`, shortLabel `Books`, icon `BookOpen`)
         5. `wants` (`Wants`, icon `ShoppingBag`)
         6. `progress` (`Progress`, icon `BarChart3`)
         7. `settings` (`Settings`, icon `Settings`)
       - Desktop collapsible sidebar (`hidden md:flex flex-col` transitioning between `w-64` and `w-20`):
         - Brand header showing **SOURAI** wordmark + custom geometric emblem using `bg-accent` and collapse toggle button (`PanelLeftClose` / `PanelLeftOpen`, accessible `aria-label`).
         - 7 nav buttons with clear active accent highlight (`bg-accent/15 text-accent border border-accent/30`) and `title` tooltip when collapsed.
         - Bottom footer badge showing Local SQLite connection indicator (`Connected` / `Offline` dot) + active theme status.
       - Top workspace header (`sticky top-0`): current section title & subtitle, Office `50-10` target pill (`5h/day` preview), and quick Dark/Light mode toggle button (`Moon` / `Sun`) with accessible `aria-label`.
       - Mobile bottom navigation (`md:hidden fixed bottom-0 inset-x-0 z-30`): responsive 7-item grid (`grid-cols-7`) with `min-h-[48px]` touch targets so every one of the 7 sections (`Today`, `Habits`, `Goals`, `Books`, `Wants`, `Progress`, `Settings`) is 1 tap away on `375px` mobile screens without horizontal clipping.
       - Main content area with `pb-24 md:pb-8` clearing mobile nav.
    4. Create `frontend/src/App.tsx`:
       - Manage `activeSection`, `theme` (default `'dark'`), `accentColor` (default `'#6366f1'`), `sidebarCollapsed` (default `false`), `health` status, and `pillars` state, calling `applyThemeAndAccent(theme, accentColor)` via `useEffect`.
       - Fetch initial `getHealth()`, `getSettings()`, and `getPillars()` on mount cleanly (gracefully retaining local UI usability if API is temporarily unreachable during isolated frontend preview, while surfacing real error banners when calls fail).
       - Persist sidebar collapse and quick header theme toggle via `api.updateSettings(...)`.
       - Render clean section cards for the active section inside `<AppShell>` displaying live `health` status, active `pillars` chips, and current `theme`/`accentColor` preview (so all local state variables are actively rendered under `noUnusedLocals: true`; Plan 1.3 will plug in `<SuggestionBar />`, `<SectionPreview />`, and `<SettingsView />`).

    AVOID: Hardcoding hex colors in active indicators instead of `accent` Tailwind tokens (`bg-accent`, `text-accent`); AVOID hiding any of the 7 sections offscreen on mobile viewports.
    USE: Space-separated `--accent-rgb`, `aria-label` on icon buttons, and typed `api` helpers.
  </action>
  <verify>
    npm --prefix frontend run typecheck
    npm --prefix frontend run build
  </verify>
  <done>
    Both `npm --prefix frontend run typecheck` and `npm --prefix frontend run build` succeed with exit code 0, producing `frontend/dist/`.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] `frontend/` builds with zero TypeScript or Vite bundling errors (`frontend/dist/` generated).
- [ ] Responsive `AppShell` provides collapsible desktop sidebar + mobile bottom nav covering all 7 SOURAI sections (`Today`, `Habits & Grooming`, `Goals`, `Bookshelf`, `Wants`, `Progress`, `Settings`).
- [ ] Dark mode is default (`<html class="dark">`), with working Dark/Light toggle and CSS `--accent` / `--accent-rgb` dynamic theming.
- [ ] Typed API client in `frontend/src/api/client.ts` aligns 1:1 with Plan 1.1's `/api/*` REST endpoints.

## Success Criteria
- [ ] All 2 tasks verified passing
- [ ] Must-haves confirmed
- [ ] No unused variables or TypeScript strict-mode violations
