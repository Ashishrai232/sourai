import { Fragment } from "react";
import { Keyboard, X } from "lucide-react";
import {
  SHORTCUT_DEFINITIONS,
  type ShortcutGroup,
} from "../hooks/useKeyboardShortcuts";

const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  "Navigation",
  "Daily Actions",
  "General",
];

export interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export function KeyboardShortcutsModal({
  open,
  onClose,
}: KeyboardShortcutsModalProps) {
  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-modal-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-surface-900/95 backdrop-blur">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent"
              aria-hidden="true"
            >
              <Keyboard className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="shortcuts-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-white truncate"
              >
                Keyboard Shortcuts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Navigate SOURAI faster without leaving the keyboard
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            autoFocus
            aria-label="Close keyboard shortcuts"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-surface-800 focus:outline-none focus:ring-2 focus:ring-accent/60 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-5">
          {SHORTCUT_GROUPS.map((group) => {
            const items = SHORTCUT_DEFINITIONS.filter(
              (shortcut) => shortcut.group === group
            );
            if (items.length === 0) {
              return null;
            }
            return (
              <section key={group} aria-label={group}>
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                  {group}
                </h3>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-950/60">
                  {items.map((shortcut) => (
                    <li
                      key={`${shortcut.group}-${shortcut.keys.join("+")}`}
                      className="flex items-center justify-between gap-4 px-3.5 py-2.5"
                    >
                      <span className="text-sm text-slate-700 dark:text-slate-200">
                        {shortcut.label}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {shortcut.keys.map((keyLabel, index) => (
                          <Fragment key={`${keyLabel}-${index}`}>
                            {index > 0 && (
                              <span
                                className="text-xs text-slate-400 dark:text-slate-500"
                                aria-hidden="true"
                              >
                                +
                              </span>
                            )}
                            <kbd className="inline-flex min-w-[1.75rem] items-center justify-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-surface-850 px-2 py-0.5 text-xs font-mono font-semibold text-slate-800 dark:text-slate-100 shadow-sm">
                              {keyLabel}
                            </kbd>
                          </Fragment>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}

          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Shortcuts pause automatically while typing in inputs, textareas, or
            select menus. Pressing <kbd className="px-1 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 font-mono text-[11px]">Space</kbd>{" "}
            on buttons or checkboxes keeps its normal accessible behavior.
          </p>
        </div>
      </div>
    </div>
  );
}
