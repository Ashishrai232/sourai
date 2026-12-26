import { useEffect, useState, type FormEvent, type RefObject } from "react";
import {
  AlertCircle,
  Bell,
  Check,
  Clock,
  Database,
  Layers,
  Moon,
  Palette,
  Pencil,
  Plus,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import {
  applyAtmosphere,
  ATMOSPHERE_PRESETS,
  getStoredAtmosphere,
  type AtmosphereId,
} from "../api/atmosphere";
import { api, ApiError, normalizeHexColor } from "../api/client";
import type {
  BackupImportResult,
  HealthStatus,
  Pillar,
  PillarCreate,
  PillarUpdate,
  Settings,
  SettingsUpdate,
  StarterTemplatePack,
  TemplateApplyResult,
  ThemeMode,
} from "../types/sourai";
import { DataBackupCard } from "./DataBackupCard";
import { StarterTemplatesCard } from "./StarterTemplatesCard";

export interface SettingsViewProps {
  settings: Settings | null;
  pillars: Pillar[];
  health: HealthStatus | null;
  savingSettings: boolean;
  onUpdateSettings: (patch: SettingsUpdate) => Promise<void>;
  onCreatePillar: (payload: PillarCreate) => Promise<void>;
  onUpdatePillar: (id: number, patch: PillarUpdate) => Promise<void>;
  onDeletePillar: (id: number) => Promise<void>;
  templates?: StarterTemplatePack[];
  templatesLoading?: boolean;
  onApplyTemplates?: (opts: {
    pack_ids?: string[];
    apply_all?: boolean;
  }) => Promise<TemplateApplyResult>;
  onRefreshTemplates?: () => Promise<void> | void;
  onRestoreComplete?: (result: BackupImportResult) => Promise<void> | void;
  backupSectionRef?: RefObject<HTMLDivElement>;
  templatesSectionRef?: RefObject<HTMLDivElement>;
}

const ACCENT_PRESETS: { name: string; hex: string }[] = [
  { name: "Indigo", hex: "#6366f1" },
  { name: "Emerald", hex: "#10b981" },
  { name: "Rose", hex: "#f43f5e" },
  { name: "Amber", hex: "#f59e0b" },
  { name: "Cyan", hex: "#06b6d4" },
  { name: "Violet", hex: "#8b5cf6" },
];

const HEX_STRICT_RE = /^#[0-9a-fA-F]{6}$/;

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    return err.message;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

export function SettingsView({
  settings,
  pillars,
  health,
  savingSettings,
  onUpdateSettings,
  onCreatePillar,
  onUpdatePillar,
  onDeletePillar,
  templates,
  templatesLoading = false,
  onApplyTemplates,
  onRefreshTemplates,
  onRestoreComplete,
  backupSectionRef,
  templatesSectionRef,
}: SettingsViewProps) {
  const currentTheme: ThemeMode = settings?.theme ?? "dark";
  const currentAccent = normalizeHexColor(settings?.accent_color ?? "#6366f1");
  const [atmosphere, setAtmosphere] = useState<AtmosphereId>(() =>
    getStoredAtmosphere()
  );

  const handleAtmosphereChange = (next: AtmosphereId) => {
    setAtmosphere(next);
    applyAtmosphere(next);
    setAppearanceSaved(
      `Atmosphere switched to ${
        ATMOSPHERE_PRESETS.find((p) => p.id === next)?.name ?? next
      }.`
    );
  };

  const [customHexInput, setCustomHexInput] = useState<string>(currentAccent);
  const [appearanceError, setAppearanceError] = useState<string | null>(null);
  const [appearanceSaved, setAppearanceSaved] = useState<string | null>(null);

  const [targetHours, setTargetHours] = useState<string>(
    String(settings?.office_target_hours ?? 5)
  );
  const [workMinutes, setWorkMinutes] = useState<string>(
    String(settings?.office_work_minutes ?? 50)
  );
  const [breakMinutes, setBreakMinutes] = useState<string>(
    String(settings?.office_break_minutes ?? 10)
  );
  const [cadenceError, setCadenceError] = useState<string | null>(null);
  const [cadenceSaved, setCadenceSaved] = useState<boolean>(false);
  const [togglingNotifications, setTogglingNotifications] =
    useState<boolean>(false);
  const [notificationNote, setNotificationNote] = useState<string | null>(null);

  const [newPillarName, setNewPillarName] = useState<string>("");
  const [newPillarColor, setNewPillarColor] = useState<string>("#6366f1");
  const [creatingPillar, setCreatingPillar] = useState<boolean>(false);

  const [editingPillarId, setEditingPillarId] = useState<number | null>(null);
  const [editPillarName, setEditPillarName] = useState<string>("");
  const [editPillarColor, setEditPillarColor] = useState<string>("#6366f1");
  const [busyPillarId, setBusyPillarId] = useState<number | null>(null);
  const [pillarError, setPillarError] = useState<string | null>(null);

  useEffect(() => {
    if (settings) {
      setCustomHexInput(normalizeHexColor(settings.accent_color));
      setTargetHours(String(settings.office_target_hours));
      setWorkMinutes(String(settings.office_work_minutes));
      setBreakMinutes(String(settings.office_break_minutes));
    }
  }, [settings]);

  const handleThemeChange = async (nextTheme: ThemeMode) => {
    setAppearanceError(null);
    setAppearanceSaved(null);
    try {
      await onUpdateSettings({ theme: nextTheme });
      setAppearanceSaved(
        `Theme switched to ${nextTheme === "dark" ? "Dark" : "Light"} mode.`
      );
    } catch (err) {
      setAppearanceError(
        extractErrorMessage(err, "Failed to update theme in SQLite.")
      );
    }
  };

  const handleAccentUpdate = async (rawHex: string) => {
    const cleaned = rawHex.trim().toLowerCase();
    if (!HEX_STRICT_RE.test(cleaned)) {
      setAppearanceError("Accent color must be a valid #RRGGBB hex value.");
      return;
    }
    setAppearanceError(null);
    setAppearanceSaved(null);
    setCustomHexInput(cleaned);
    try {
      await onUpdateSettings({ accent_color: cleaned });
      setAppearanceSaved(`Accent color saved (${cleaned}).`);
    } catch (err) {
      setAppearanceError(
        extractErrorMessage(err, "Failed to save accent color to SQLite.")
      );
    }
  };

  const handleCustomHexSubmit = (e: FormEvent) => {
    e.preventDefault();
    void handleAccentUpdate(customHexInput);
  };

  const handleCadenceSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCadenceError(null);
    setCadenceSaved(false);

    const parsedHours = Number(targetHours);
    const parsedWork = Number(workMinutes);
    const parsedBreak = Number(breakMinutes);

    if (!Number.isInteger(parsedHours) || parsedHours < 1 || parsedHours > 16) {
      setCadenceError("Daily office target hours must be a whole number (1–16).");
      return;
    }
    if (!Number.isInteger(parsedWork) || parsedWork < 5 || parsedWork > 120) {
      setCadenceError("Work block minutes must be a whole number (5–120).");
      return;
    }
    if (!Number.isInteger(parsedBreak) || parsedBreak < 1 || parsedBreak > 60) {
      setCadenceError("Break block minutes must be a whole number (1–60).");
      return;
    }

    try {
      await onUpdateSettings({
        office_target_hours: parsedHours,
        office_work_minutes: parsedWork,
        office_break_minutes: parsedBreak,
      });
      setCadenceSaved(true);
    } catch (err) {
      setCadenceError(
        extractErrorMessage(err, "Failed to save Office 50-10 settings.")
      );
    }
  };

  const handleToggleOfficeNotifications = async (nextVal: boolean) => {
    setCadenceError(null);
    setNotificationNote(null);
    setTogglingNotifications(true);
    try {
      let permissionStatus: NotificationPermission | "unsupported" =
        "unsupported";
      if (typeof window !== "undefined" && "Notification" in window) {
        permissionStatus = window.Notification.permission;
        if (nextVal && permissionStatus === "default") {
          permissionStatus = await window.Notification.requestPermission();
        }
      }
      await onUpdateSettings({ office_notifications_enabled: nextVal });
      if (nextVal) {
        if (permissionStatus === "denied") {
          setNotificationNote(
            "Saved to SQLite. Browser permission is blocked — in-app Office reminders stay active."
          );
        } else if (permissionStatus === "unsupported") {
          setNotificationNote(
            "Saved to SQLite. Browser Notification API is unavailable here — in-app reminders stay active."
          );
        } else {
          setNotificationNote("Office 50-10 browser reminders enabled.");
        }
      } else {
        setNotificationNote("Office 50-10 browser reminders disabled.");
      }
    } catch (err) {
      setCadenceError(
        extractErrorMessage(
          err,
          "Failed to update Office notification setting."
        )
      );
    } finally {
      setTogglingNotifications(false);
    }
  };

  const handleCreatePillarSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newPillarName.trim();
    if (!trimmed) {
      setPillarError("Enter a Life Pillar name before adding.");
      return;
    }
    if (trimmed.length > 60) {
      setPillarError("Life Pillar name must be 60 characters or fewer.");
      return;
    }

    setPillarError(null);
    setCreatingPillar(true);
    try {
      await onCreatePillar({
        name: trimmed,
        color: normalizeHexColor(newPillarColor),
      });
      setNewPillarName("");
    } catch (err) {
      setPillarError(extractErrorMessage(err, "Failed to create Life Pillar."));
    } finally {
      setCreatingPillar(false);
    }
  };

  const startEditingPillar = (pillar: Pillar) => {
    setPillarError(null);
    setEditingPillarId(pillar.id);
    setEditPillarName(pillar.name);
    setEditPillarColor(normalizeHexColor(pillar.color));
  };

  const cancelEditingPillar = () => {
    setEditingPillarId(null);
    setEditPillarName("");
    setEditPillarColor("#6366f1");
  };

  const handleSavePillarEdit = async (id: number) => {
    const trimmed = editPillarName.trim();
    if (!trimmed) {
      setPillarError("Pillar name cannot be empty.");
      return;
    }
    if (trimmed.length > 60) {
      setPillarError("Pillar name must be 60 characters or fewer.");
      return;
    }

    setPillarError(null);
    setBusyPillarId(id);
    try {
      await onUpdatePillar(id, {
        name: trimmed,
        color: normalizeHexColor(editPillarColor),
      });
      setEditingPillarId(null);
    } catch (err) {
      setPillarError(extractErrorMessage(err, "Failed to update Life Pillar."));
    } finally {
      setBusyPillarId(null);
    }
  };

  const handleDeletePillarClick = async (pillar: Pillar) => {
    setPillarError(null);
    setBusyPillarId(pillar.id);
    try {
      await onDeletePillar(pillar.id);
      if (editingPillarId === pillar.id) {
        cancelEditingPillar();
      }
    } catch (err) {
      setPillarError(extractErrorMessage(err, "Failed to delete Life Pillar."));
    } finally {
      setBusyPillarId(null);
    }
  };

  const onlyOnePillarLeft = pillars.length <= 1;

  return (
    <div className="space-y-6">
      {/* Row 1: Appearance & Office 50-10 */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Appearance & Theme */}
        <section className="rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 backdrop-blur-md p-5 space-y-5 sourai-card">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-accent" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Appearance &amp; Theme
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Persisted directly to SQLite settings.
                </p>
              </div>
            </div>
            <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-0.5 text-xs font-medium capitalize text-slate-600 dark:text-slate-300">
              {currentTheme}
            </span>
          </div>

          {appearanceError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{appearanceError}</span>
            </div>
          )}

          {appearanceSaved && !appearanceError && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              <Check className="h-4 w-4 shrink-0" />
              <span>{appearanceSaved}</span>
            </div>
          )}

          {/* Atmosphere Studio */}
          <div className="space-y-2">
            <span className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Atmosphere Studio
            </span>
            <div className="grid gap-2 sm:grid-cols-3">
              {ATMOSPHERE_PRESETS.map((preset) => {
                const isSelected = atmosphere === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleAtmosphereChange(preset.id)}
                    aria-pressed={isSelected}
                    className={`rounded-xl border p-2.5 text-left transition-all ${
                      isSelected
                        ? "border-accent bg-accent/12 ring-1 ring-accent"
                        : "border-slate-200/80 dark:border-white/[0.07] bg-slate-50/80 dark:bg-surface-850/70 hover:border-slate-300 dark:hover:border-white/[0.15]"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1.5" aria-hidden="true">
                      {preset.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="h-3 w-3 rounded-full border border-white/20"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white leading-tight">
                      {preset.name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                      {preset.tagline}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Theme toggle buttons */}
          <div className="space-y-2">
            <span className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Theme Mode
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => void handleThemeChange("dark")}
                aria-pressed={currentTheme === "dark"}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                  currentTheme === "dark"
                    ? "border-accent bg-accent/15 text-accent"
                    : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-surface-850 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                <Moon className="h-4 w-4" />
                <span>Dark Mode</span>
              </button>
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => void handleThemeChange("light")}
                aria-pressed={currentTheme === "light"}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                  currentTheme === "light"
                    ? "border-accent bg-accent/15 text-accent"
                    : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-surface-850 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                <Sun className="h-4 w-4" />
                <span>Light Mode</span>
              </button>
            </div>
          </div>

          {/* Accent Color presets + custom color picker */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Accent Color
              </span>
              <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                {currentAccent}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {ACCENT_PRESETS.map((preset) => {
                const isSelected = currentAccent === preset.hex;
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    disabled={savingSettings}
                    onClick={() => void handleAccentUpdate(preset.hex)}
                    aria-label={`Select ${preset.name} accent (${preset.hex})`}
                    aria-pressed={isSelected}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-all ${
                      isSelected
                        ? "border-accent bg-accent/10 text-slate-900 dark:text-white ring-1 ring-accent"
                        : "border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-surface-850 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700"
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full shrink-0 border border-black/10 dark:border-white/20"
                      style={{ backgroundColor: preset.hex }}
                      aria-hidden="true"
                    />
                    <span className="whitespace-nowrap">{preset.name}</span>
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={handleCustomHexSubmit}
              className="flex flex-wrap items-center gap-2.5 pt-1"
            >
              <label
                htmlFor="custom-accent-picker"
                className="text-xs text-slate-600 dark:text-slate-400"
              >
                Custom color:
              </label>
              <input
                id="custom-accent-picker"
                type="color"
                value={
                  HEX_STRICT_RE.test(customHexInput)
                    ? customHexInput
                    : currentAccent
                }
                onChange={(e) => {
                  const picked = e.target.value.toLowerCase();
                  setCustomHexInput(picked);
                  void handleAccentUpdate(picked);
                }}
                aria-label="Custom accent color picker"
                className="h-9 w-11 cursor-pointer rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent p-0.5"
              />
              <input
                type="text"
                value={customHexInput}
                onChange={(e) => setCustomHexInput(e.target.value)}
                aria-label="Custom accent hex value"
                placeholder="#6366f1"
                maxLength={7}
                className="w-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-white focus:border-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center rounded-xl bg-accent px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                Apply Hex
              </button>
            </form>
          </div>
        </section>

        {/* Office 50-10 & Focus Defaults */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-accent" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Office 50-10 &amp; Focus Defaults
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Hourly work/break cadence and 5-hour daily office target.
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-accent/25 bg-accent/10 px-2.5 py-0.5 text-xs font-medium text-accent tabular-nums whitespace-nowrap shrink-0">
                {workMinutes || 50}-{breakMinutes || 10} ·{" "}
                {targetHours || 5}h
              </span>
            </div>

            {cadenceError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{cadenceError}</span>
              </div>
            )}

            {cadenceSaved && !cadenceError && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                <Check className="h-4 w-4 shrink-0" />
                <span>Focus cadence saved to SQLite.</span>
              </div>
            )}

            <form
              id="office-cadence-form"
              onSubmit={(e) => void handleCadenceSubmit(e)}
              className="space-y-4"
            >
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="office-target-hours"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Daily Office Target (hrs)
                  </label>
                  <input
                    id="office-target-hours"
                    type="number"
                    min={1}
                    max={16}
                    step={1}
                    value={targetHours}
                    onChange={(e) => {
                      setTargetHours(e.target.value);
                      setCadenceSaved(false);
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-3 py-2 text-sm text-slate-900 dark:text-white tabular-nums focus:border-accent focus:outline-none"
                  />
                  <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                    Range: 1–16h (default 5h)
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="office-work-minutes"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Work Block (mins)
                  </label>
                  <input
                    id="office-work-minutes"
                    type="number"
                    min={5}
                    max={120}
                    step={1}
                    value={workMinutes}
                    onChange={(e) => {
                      setWorkMinutes(e.target.value);
                      setCadenceSaved(false);
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-3 py-2 text-sm text-slate-900 dark:text-white tabular-nums focus:border-accent focus:outline-none"
                  />
                  <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                    Range: 5–120m (default 50m)
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="office-break-minutes"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Break Reset (mins)
                  </label>
                  <input
                    id="office-break-minutes"
                    type="number"
                    min={1}
                    max={60}
                    step={1}
                    value={breakMinutes}
                    onChange={(e) => {
                      setBreakMinutes(e.target.value);
                      setCadenceSaved(false);
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-3 py-2 text-sm text-slate-900 dark:text-white tabular-nums focus:border-accent focus:outline-none"
                  />
                  <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                    Range: 1–60m (default 10m)
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Powers the header badge, Focus Timer &amp; 50-min sprint defaults.
                </span>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-50 transition-opacity"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Save Focus Cadence</span>
                </button>
              </div>
            </form>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-surface-850/70 px-3.5 py-3 space-y-1.5">
              <label
                htmlFor="office-notifications-toggle"
                className="flex items-start gap-2.5 cursor-pointer select-none"
              >
                <input
                  id="office-notifications-toggle"
                  type="checkbox"
                  checked={settings?.office_notifications_enabled ?? false}
                  disabled={savingSettings || togglingNotifications}
                  onChange={(e) =>
                    void handleToggleOfficeNotifications(e.target.checked)
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-accent focus:ring-accent"
                />
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-100">
                    <Bell className="h-3.5 w-3.5 text-accent shrink-0" />
                    <span>
                      Enable Browser Notification reminders (Office 50-10 cycles
                      &amp; daily target)
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                    Sends desktop alerts on work/break transitions and when
                    behind your daily Office target.
                  </span>
                </span>
              </label>
              {notificationNote && (
                <p className="text-[11px] font-medium text-accent pl-6">
                  {notificationNote}
                </p>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Row 2: Life Pillars Manager */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-accent" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Life Pillars Manager
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add, rename, recolor, or remove the Life Pillars used across tasks,
                habits, goals, and analytics.
              </p>
            </div>
          </div>
          <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums">
            {pillars.length} active
          </span>
        </div>

        {pillarError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{pillarError}</span>
            </div>
            <button
              type="button"
              onClick={() => setPillarError(null)}
              aria-label="Dismiss pillar error"
              className="rounded-md p-1 hover:bg-rose-500/15"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Pillar list */}
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          {pillars.map((pillar) => {
            const isEditing = editingPillarId === pillar.id;
            const isBusy = busyPillarId === pillar.id;
            return (
              <div
                key={pillar.id}
                className="flex flex-wrap items-center justify-between gap-3 bg-slate-50/50 dark:bg-surface-850/50 px-4 py-3"
              >
                {isEditing ? (
                  <div className="flex flex-1 flex-wrap items-center gap-2.5">
                    <input
                      type="color"
                      value={editPillarColor}
                      onChange={(e) =>
                        setEditPillarColor(e.target.value.toLowerCase())
                      }
                      aria-label={`Color for ${pillar.name}`}
                      className="h-8 w-10 cursor-pointer rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent p-0.5"
                    />
                    <input
                      type="text"
                      value={editPillarName}
                      onChange={(e) => setEditPillarName(e.target.value)}
                      maxLength={60}
                      aria-label={`Edit name for ${pillar.name}`}
                      className="min-w-[180px] flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-1.5 text-sm text-slate-900 dark:text-white focus:border-accent focus:outline-none"
                    />
                    <div className="flex items-center gap-1.5">
                      {ACCENT_PRESETS.map((swatch) => (
                        <button
                          key={swatch.hex}
                          type="button"
                          onClick={() => setEditPillarColor(swatch.hex)}
                          title={swatch.name}
                          aria-label={`Set color ${swatch.name}`}
                          className={`h-5 w-5 rounded-full border transition-transform ${
                            editPillarColor === swatch.hex
                              ? "scale-110 border-white ring-2 ring-accent"
                              : "border-black/15 dark:border-white/20"
                          }`}
                          style={{ backgroundColor: swatch.hex }}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSavePillarEdit(pillar.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Save</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={cancelEditingPillar}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-surface-800"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="h-3.5 w-3.5 rounded-full shrink-0 border border-black/10 dark:border-white/20"
                        style={{ backgroundColor: pillar.color }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {pillar.name}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {pillar.slug} · {pillar.color}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => startEditingPillar(pillar)}
                        aria-label={`Edit pillar ${pillar.name}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent transition-colors"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || onlyOnePillarLeft}
                        onClick={() => void handleDeletePillarClick(pillar)}
                        aria-label={`Delete pillar ${pillar.name}`}
                        title={
                          onlyOnePillarLeft
                            ? "At least one life pillar must remain"
                            : `Delete ${pillar.name}`
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:border-rose-500/40 hover:bg-rose-500/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}

          {pillars.length === 0 && (
            <p className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
              No active Life Pillars loaded yet.
            </p>
          )}
        </div>

        {/* Add Life Pillar inline form */}
        <form
          onSubmit={(e) => void handleCreatePillarSubmit(e)}
          className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-surface-850/60 p-4 space-y-3"
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Add Life Pillar
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={newPillarName}
              onChange={(e) => setNewPillarName(e.target.value)}
              placeholder="e.g. Creative Arts"
              maxLength={60}
              aria-label="New Life Pillar name"
              className="min-w-[200px] flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-accent focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={newPillarColor}
                onChange={(e) =>
                  setNewPillarColor(e.target.value.toLowerCase())
                }
                aria-label="New Life Pillar color"
                className="h-9 w-11 cursor-pointer rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent p-0.5"
              />
              <div className="hidden sm:flex items-center gap-1.5">
                {ACCENT_PRESETS.map((swatch) => (
                  <button
                    key={swatch.hex}
                    type="button"
                    onClick={() => setNewPillarColor(swatch.hex)}
                    title={swatch.name}
                    aria-label={`Choose ${swatch.name} for new pillar`}
                    className={`h-5 w-5 rounded-full border transition-transform ${
                      newPillarColor === swatch.hex
                        ? "scale-110 border-white ring-2 ring-accent"
                        : "border-black/15 dark:border-white/20"
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  />
                ))}
              </div>
            </div>
            <button
              type="submit"
              disabled={creatingPillar}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{creatingPillar ? "Adding..." : "Add Pillar"}</span>
            </button>
          </div>
          {onlyOnePillarLeft && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Note: SOURAI requires at least one active Life Pillar at all times.
            </p>
          )}
        </form>
      </section>

      {/* Row 3: Data & Backup */}
      <div
        id="data-backup-section"
        ref={backupSectionRef}
        className="scroll-mt-6"
      >
        <DataBackupCard onRestoreComplete={onRestoreComplete} />
      </div>

      {/* Row 4: Starter Templates */}
      <div
        id="starter-templates-section"
        ref={templatesSectionRef}
        className="scroll-mt-6"
      >
        <StarterTemplatesCard
          packs={templates ?? []}
          loading={templatesLoading}
          onApplyTemplates={
            onApplyTemplates ?? ((opts) => api.applyTemplates(opts))
          }
          onRefresh={onRefreshTemplates}
        />
      </div>

      {/* Row 5: Local Storage Diagnostics */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-accent" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Local Storage Diagnostics
            </h2>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
              health?.status === "ok"
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                health?.status === "ok" ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            {health?.status === "ok"
              ? health.db_path === "Browser IndexedDB"
                ? "Browser Storage Online"
                : "SQLite Online"
              : "Offline"}
          </span>
        </div>

        {health ? (
          <dl className="grid gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-xl bg-slate-50 dark:bg-surface-850 p-3.5 sm:col-span-2">
              <dt className="text-slate-500 dark:text-slate-400">
                {health.db_path === "Browser IndexedDB"
                  ? "Local Storage Engine"
                  : "SQLite Database Path"}
              </dt>
              <dd className="mt-1 font-mono text-[11px] text-slate-900 dark:text-slate-100 break-all">
                {health.db_path}
              </dd>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-surface-850 p-3.5">
              <dt className="text-slate-500 dark:text-slate-400">
                Schema &amp; Tables
              </dt>
              <dd className="mt-1 font-semibold text-slate-900 dark:text-white tabular-nums">
                v{health.schema_version} · {health.tables.length} tables
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Local Python SQLite API is currently unreachable on{" "}
            <code className="font-mono">/api/health</code>.
          </p>
        )}
      </section>
    </div>
  );
}
