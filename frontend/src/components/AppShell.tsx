import React from "react";
import {
  BarChart3,
  BookOpen,
  Clock,
  LayoutDashboard,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings as SettingsIcon,
  ShoppingBag,
  Sparkles,
  Sun,
  Target,
  type LucideIcon,
} from "lucide-react";
import type { NavSectionMeta, SectionId, ThemeMode } from "../types/sourai";

export interface NavSectionItem extends NavSectionMeta {
  icon: LucideIcon;
}

export const NAV_SECTIONS: NavSectionItem[] = [
  {
    id: "today",
    label: "Today",
    shortLabel: "Today",
    subtitle: "Daily cockpit, priority actions, and focus cadence",
    icon: LayoutDashboard,
  },
  {
    id: "habits",
    label: "Habits & Grooming",
    shortLabel: "Habits",
    subtitle: "Morning, afternoon & evening routines with forgiving weekly streaks",
    icon: Sparkles,
  },
  {
    id: "goals",
    label: "Goals",
    shortLabel: "Goals",
    subtitle: "Long-term pillars, milestones & 50-minute sprint targets",
    icon: Target,
  },
  {
    id: "bookshelf",
    label: "Bookshelf",
    shortLabel: "Books",
    subtitle: "Reading library, +pages pace tracking & takeaways",
    icon: BookOpen,
  },
  {
    id: "wants",
    label: "Wants",
    shortLabel: "Wants",
    subtitle: "Intentional wishlist with cooling-off timers & priority",
    icon: ShoppingBag,
  },
  {
    id: "progress",
    label: "Progress",
    shortLabel: "Progress",
    subtitle: "Daily, weekly, monthly & yearly analytics + 365-day heatmap",
    icon: BarChart3,
  },
  {
    id: "settings",
    label: "Settings",
    shortLabel: "Settings",
    subtitle: "Theme, accent color, life pillars & local SQLite status",
    icon: SettingsIcon,
  },
];

export interface AppShellProps {
  activeSection: SectionId;
  onSelectSection: (section: SectionId) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  isConnected: boolean;
  storageLabel?: string;
  officeTargetHours?: number;
  officeWorkMinutes?: number;
  officeBreakMinutes?: number;
  officeCompletedCycles?: number;
  officeProgressPct?: number;
  onClickOfficeBadge?: () => void;
  onOpenShortcuts?: () => void;
  children: React.ReactNode;
}

function SouraiEmblem() {
  return (
    <span
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent text-white shadow-sm shadow-accent/30"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polygon points="12 3 20 12 12 21 4 12 12 3" />
        <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
      </svg>
    </span>
  );
}

export function AppShell({
  activeSection,
  onSelectSection,
  theme,
  onToggleTheme,
  sidebarCollapsed,
  onToggleSidebar,
  isConnected,
  storageLabel,
  officeTargetHours = 5,
  officeWorkMinutes = 50,
  officeBreakMinutes = 10,
  officeCompletedCycles,
  officeProgressPct,
  onClickOfficeBadge,
  onOpenShortcuts,
  children,
}: AppShellProps) {
  const currentMeta =
    NAV_SECTIONS.find((item) => item.id === activeSection) ?? NAV_SECTIONS[0];

  const totalCycles = Math.max(1, Math.min(8, officeTargetHours));
  const doneCycles = Math.max(0, officeCompletedCycles ?? 0);

  return (
    <div className="min-h-screen flex bg-[#f6f7fb] text-slate-900 dark:bg-surface-950 dark:text-slate-100 sourai-aura">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r border-slate-200/80 dark:border-white/[0.06] bg-white/85 dark:bg-surface-900/85 backdrop-blur-xl transition-all duration-200 ${
          sidebarCollapsed ? "w-20" : "w-56"
        }`}
        aria-label="Primary navigation"
      >
        {/* Brand header */}
        <div
          className={`flex items-center h-16 px-3.5 border-b border-slate-200/80 dark:border-white/[0.06] ${
            sidebarCollapsed ? "justify-center gap-1" : "justify-between"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <SouraiEmblem />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="block text-sm font-bold tracking-[0.18em] text-slate-900 dark:text-white truncate">
                  SOURAI
                </span>
                <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Local Cockpit
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-surface-800 transition-colors"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* 7 Section Nav Items */}
        <nav className="flex-1 px-2.5 py-4 space-y-1 overflow-y-auto">
          {NAV_SECTIONS.map((section, index) => {
            const Icon = section.icon;
            const isActive = section.id === activeSection;
            return (
              <button
                key={section.id}
                type="button"
                onClick={() => onSelectSection(section.id)}
                title={sidebarCollapsed ? section.label : undefined}
                aria-label={section.label}
                aria-keyshortcuts={String(index + 1)}
                aria-current={isActive ? "page" : undefined}
                className={`relative w-full flex items-center rounded-xl transition-all duration-150 text-sm font-medium ${
                  sidebarCollapsed
                    ? "justify-center px-2 py-2.5"
                    : "gap-3 px-3 py-2.5"
                } ${
                  isActive
                    ? "bg-slate-100/95 dark:bg-surface-850 text-slate-900 dark:text-white border border-slate-200/90 dark:border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                    : "text-slate-600 dark:text-slate-400 border border-transparent hover:bg-slate-100/80 dark:hover:bg-white/[0.04] hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {isActive && !sidebarCollapsed && (
                  <span
                    className="absolute left-0 top-2.5 bottom-2.5 w-0.5 rounded-r-full bg-accent"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? "text-accent" : ""
                  }`}
                />
                {!sidebarCollapsed && (
                  <>
                    <span className="truncate">{section.label}</span>
                    <span
                      className="ml-auto text-[10px] font-mono text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>
                  </>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer connection + theme indicator */}
        <div className="p-3 border-t border-slate-200/80 dark:border-white/[0.06]">
          <div
            title={
              isConnected
                ? `${storageLabel ?? "Local SQLite Connected"} (${theme} mode)`
                : `Local SQLite Offline (${theme} mode)`
            }
            className={`flex items-center rounded-xl px-2.5 py-2 bg-slate-100/80 dark:bg-surface-850/80 border border-slate-200/80 dark:border-white/[0.06] ${
              sidebarCollapsed ? "justify-center" : "justify-between gap-2"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  isConnected
                    ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]"
                    : "bg-amber-500"
                }`}
                aria-hidden="true"
              />
              {!sidebarCollapsed && (
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                  {isConnected
                    ? (storageLabel ?? "SQLite Connected")
                    : "Local Offline"}
                </span>
              )}
            </div>
            {!sidebarCollapsed && (
              <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                {storageLabel ? "Local" : theme}
              </span>
            )}
          </div>
          {!sidebarCollapsed && (
            <p className="mt-2 px-1 text-center text-[11px] text-slate-400 dark:text-slate-500">
              Press{" "}
              <kbd className="rounded border border-slate-300/80 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 px-1 py-0.5 font-mono text-[10px]">
                ?
              </kbd>{" "}
              for shortcuts
            </p>
          )}
        </div>
      </aside>

      {/* Main workspace column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky top header */}
        <header className="sticky top-0 z-20 border-b border-slate-200/80 dark:border-white/[0.06] bg-white/80 dark:bg-surface-950/80 backdrop-blur-xl">
          <div className="max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="lg:hidden">
                <SouraiEmblem />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="lg:hidden text-xs font-bold tracking-[0.16em] text-accent">
                    SOURAI
                  </span>
                  <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
                    {currentMeta.label}
                  </h1>
                </div>
                <p className="hidden md:block text-xs text-slate-500 dark:text-slate-400 truncate">
                  {currentMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClickOfficeBadge ?? (() => onSelectSection("today"))}
                className={`hidden sm:inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium tabular-nums transition-all ${
                  officeCompletedCycles !== undefined &&
                  officeCompletedCycles >= officeTargetHours
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                    : officeCompletedCycles !== undefined &&
                        officeCompletedCycles > 0
                      ? "border-accent/35 bg-accent/10 text-accent hover:bg-accent/15"
                      : "border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-surface-900/90 text-slate-700 dark:text-slate-300 hover:border-accent/40 hover:text-accent"
                }`}
                title={
                  officeCompletedCycles !== undefined
                    ? `Office ${officeWorkMinutes}-${officeBreakMinutes} · ${officeCompletedCycles}/${officeTargetHours}h (${officeProgressPct ?? 0}%)`
                    : `Office ${officeWorkMinutes}-${officeBreakMinutes} rule · ${officeTargetHours}h daily target`
                }
              >
                <Clock
                  className={`h-3.5 w-3.5 ${
                    officeCompletedCycles !== undefined &&
                    officeCompletedCycles >= officeTargetHours
                      ? "text-emerald-500"
                      : "text-accent"
                  }`}
                />
                <span className="hidden lg:inline text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Office {officeWorkMinutes}-{officeBreakMinutes}
                </span>
                <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                  {Array.from({ length: totalCycles }).map((_, idx) => (
                    <span
                      key={idx}
                      className={`h-1.5 w-2.5 rounded-sm transition-colors ${
                        idx < doneCycles
                          ? doneCycles >= officeTargetHours
                            ? "bg-emerald-400"
                            : "bg-accent"
                          : "bg-slate-300 dark:bg-white/[0.1]"
                      }`}
                    />
                  ))}
                </span>
                <span className="font-mono text-[11px]">
                  {officeCompletedCycles !== undefined
                    ? `${officeCompletedCycles}/${officeTargetHours}`
                    : `${officeWorkMinutes}-${officeBreakMinutes}`}
                </span>
              </button>

              {onOpenShortcuts && (
                <button
                  type="button"
                  onClick={onOpenShortcuts}
                  aria-label="Keyboard shortcuts"
                  title="Keyboard shortcuts (?)"
                  className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-surface-900/90 text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent transition-colors text-sm font-semibold font-mono"
                >
                  ?
                </button>
              )}

              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={
                  theme === "dark"
                    ? "Switch to light mode"
                    : "Switch to dark mode"
                }
                title={
                  theme === "dark"
                    ? "Switch to light mode"
                    : "Switch to dark mode"
                }
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-surface-900/90 text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent transition-colors"
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Main section content */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-4 pb-24 lg:pb-8">
          <div className="max-w-[1220px] mx-auto">{children}</div>
        </main>
      </div>

      {/* Mobile & Tablet 7-section bottom navigation */}
      <nav
        aria-label="Mobile section navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200/80 dark:border-white/[0.08] bg-white/90 dark:bg-surface-900/90 backdrop-blur-xl"
      >
        <div className="grid grid-cols-7">
          {NAV_SECTIONS.map((section, index) => {
            const Icon = section.icon;
            const isActive = section.id === activeSection;
            return (
              <button
                key={section.id}
                type="button"
                onClick={() => onSelectSection(section.id)}
                aria-label={section.label}
                aria-keyshortcuts={String(index + 1)}
                aria-current={isActive ? "page" : undefined}
                className={`min-h-[52px] px-0.5 py-1.5 flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  isActive
                    ? "text-accent bg-accent/10"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="text-[10px] leading-tight font-medium truncate max-w-full">
                  {section.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
