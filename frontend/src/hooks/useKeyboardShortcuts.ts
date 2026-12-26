import { useEffect } from "react";
import type { SectionId } from "../types/sourai";

export type ShortcutGroup = "Navigation" | "Daily Actions" | "General";

export interface ShortcutDefinition {
  keys: string[];
  label: string;
  group: ShortcutGroup;
}

export const SECTION_ORDER: readonly SectionId[] = [
  "today",
  "habits",
  "goals",
  "bookshelf",
  "wants",
  "progress",
  "settings",
];

const SECTION_BY_KEY: Record<string, SectionId> = {
  "1": "today",
  "2": "habits",
  "3": "goals",
  "4": "bookshelf",
  "5": "wants",
  "6": "progress",
  "7": "settings",
};

export const SHORTCUT_DEFINITIONS: readonly ShortcutDefinition[] = [
  { keys: ["1"], label: "Jump to Today", group: "Navigation" },
  { keys: ["2"], label: "Jump to Habits & Grooming", group: "Navigation" },
  { keys: ["3"], label: "Jump to Goals", group: "Navigation" },
  { keys: ["4"], label: "Jump to Bookshelf", group: "Navigation" },
  { keys: ["5"], label: "Jump to Wants", group: "Navigation" },
  { keys: ["6"], label: "Jump to Progress", group: "Navigation" },
  { keys: ["7"], label: "Jump to Settings", group: "Navigation" },
  { keys: ["N"], label: "Quick-add a task on Today", group: "Daily Actions" },
  {
    keys: ["T"],
    label: "Start / pause / resume Focus Timer",
    group: "Daily Actions",
  },
  {
    keys: ["F"],
    label: "Toggle Expanded Focus Mode",
    group: "Daily Actions",
  },
  {
    keys: ["Space"],
    label: "Toggle Focus Timer (on Today or Focus Mode)",
    group: "Daily Actions",
  },
  {
    keys: ["?"],
    label: "Toggle keyboard shortcuts guide",
    group: "General",
  },
  {
    keys: ["Esc"],
    label: "Close open modal / Focus Mode",
    group: "General",
  },
];

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tagName = target.tagName.toLowerCase();
  if (tagName === "input" || tagName === "textarea" || tagName === "select") {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  return (
    target.closest('[contenteditable="true"], [contenteditable=""]') !== null
  );
}

export function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target.closest(
      'button, a, summary, [role="button"], [role="checkbox"], [role="switch"]'
    ) !== null
  );
}

export interface UseKeyboardShortcutsOptions {
  enabled?: boolean;
  isModalOpen: boolean;
  isFocusExpanded?: boolean;
  activeSection: SectionId;
  onSelectSection: (section: SectionId) => void;
  onQuickAddTask: () => void;
  onToggleTimer: () => void;
  onToggleExpandFocus?: () => void;
  onCloseExpandFocus?: () => void;
  onToggleHelp: () => void;
  onCloseHelp: () => void;
}

export function useKeyboardShortcuts({
  enabled = true,
  isModalOpen,
  isFocusExpanded = false,
  activeSection,
  onSelectSection,
  onQuickAddTask,
  onToggleTimer,
  onToggleExpandFocus,
  onCloseExpandFocus,
  onToggleHelp,
  onCloseHelp,
}: UseKeyboardShortcutsOptions): void {
  useEffect(() => {
    if (!enabled) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) {
        return;
      }

      if (event.key === "Escape") {
        if (isModalOpen) {
          event.preventDefault();
          onCloseHelp();
          return;
        }
        if (isFocusExpanded && onCloseExpandFocus) {
          event.preventDefault();
          onCloseExpandFocus();
        }
        return;
      }

      if (isEditableTarget(event.target) || event.repeat) {
        return;
      }

      if (event.key === "?") {
        event.preventDefault();
        onToggleHelp();
        return;
      }

      if (isModalOpen) {
        return;
      }

      const lowerKey = event.key.toLowerCase();
      if (lowerKey === "f" && onToggleExpandFocus) {
        event.preventDefault();
        onToggleExpandFocus();
        return;
      }

      const targetSection = SECTION_BY_KEY[event.key];
      if (targetSection) {
        event.preventDefault();
        onSelectSection(targetSection);
        return;
      }

      if (lowerKey === "n") {
        event.preventDefault();
        onQuickAddTask();
        return;
      }

      if (lowerKey === "t") {
        event.preventDefault();
        onToggleTimer();
        return;
      }

      if (
        (event.code === "Space" || event.key === " ") &&
        (activeSection === "today" || isFocusExpanded) &&
        !isInteractiveTarget(event.target)
      ) {
        event.preventDefault();
        onToggleTimer();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    enabled,
    isModalOpen,
    isFocusExpanded,
    activeSection,
    onSelectSection,
    onQuickAddTask,
    onToggleTimer,
    onToggleExpandFocus,
    onCloseExpandFocus,
    onToggleHelp,
    onCloseHelp,
  ]);
}
