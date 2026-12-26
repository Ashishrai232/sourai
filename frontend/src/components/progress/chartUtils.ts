import type { CSSProperties } from "react";
import {
  getLocalDateIso,
  hexToSpaceRgb,
  normalizeHexColor,
} from "../../api/client";
import type {
  AnalyticsRange,
  HeatmapLevel,
  ThemeMode,
} from "../../types/sourai";

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const DISPLAY_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

const MONTH_YEAR_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
});

/** Construct a local-noon Date to prevent UTC parsing or DST midnight drift. */
function createLocalDate(year: number, month: number, day: number): Date {
  const dt = new Date(2000, 0, 1, 12, 0, 0, 0);
  dt.setFullYear(year, month - 1, day);
  return dt;
}

/** Parse a YYYY-MM-DD string into validated [year, month, day] integers. */
export function parseIsoDateParts(isoDate: string): [number, number, number] {
  const match = ISO_DATE_RE.exec(isoDate.trim());
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (
      Number.isInteger(year) &&
      Number.isInteger(month) &&
      Number.isInteger(day) &&
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= 31
    ) {
      const probe = createLocalDate(year, month, day);
      if (
        probe.getFullYear() === year &&
        probe.getMonth() === month - 1 &&
        probe.getDate() === day
      ) {
        return [year, month, day];
      }
    }
  }
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()];
}

/** Shift a YYYY-MM-DD string by deltaDays using local calendar arithmetic. */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [year, month, day] = parseIsoDateParts(isoDate);
  const dt = createLocalDate(year, month, day + deltaDays);
  return getLocalDateIso(dt);
}

/** Shift a YYYY-MM-DD string by deltaMonths while clamping day to month length. */
export function shiftIsoMonth(isoDate: string, deltaMonths: number): string {
  const [year, month, day] = parseIsoDateParts(isoDate);
  const totalMonths = year * 12 + (month - 1) + deltaMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (((totalMonths % 12) + 12) % 12) + 1;
  const daysInTargetMonth = new Date(targetYear, targetMonth, 0).getDate();
  const clampedDay = Math.min(day, daysInTargetMonth);
  return getLocalDateIso(createLocalDate(targetYear, targetMonth, clampedDay));
}

/** Shift a YYYY-MM-DD string by deltaYears while clamping leap-day Feb 29 -> Feb 28. */
export function shiftIsoYear(isoDate: string, deltaYears: number): string {
  const [year, month, day] = parseIsoDateParts(isoDate);
  const targetYear = year + deltaYears;
  const daysInTargetMonth = new Date(targetYear, month, 0).getDate();
  const clampedDay = Math.min(day, daysInTargetMonth);
  return getLocalDateIso(createLocalDate(targetYear, month, clampedDay));
}

/** Shift an anchor date forward or backward by one analytics period unit. */
export function shiftPeriodDate(
  range: AnalyticsRange,
  isoDate: string,
  delta: -1 | 1 | number
): string {
  switch (range) {
    case "daily":
      return shiftIsoDate(isoDate, delta);
    case "weekly":
      return shiftIsoDate(isoDate, delta * 7);
    case "monthly":
      return shiftIsoMonth(isoDate, delta);
    case "yearly":
      return shiftIsoYear(isoDate, delta);
  }
}

/** Return the Monday-to-Sunday ISO bounds containing isoDate. */
export function getWeekBoundsIso(isoDate: string): {
  start: string;
  end: string;
} {
  const [year, month, day] = parseIsoDateParts(isoDate);
  const dt = createLocalDate(year, month, day);
  const mondayOffset = (dt.getDay() + 6) % 7;
  const start = shiftIsoDate(getLocalDateIso(dt), -mondayOffset);
  const end = shiftIsoDate(start, 6);
  return { start, end };
}

/** Determine whether selectedDate falls within todayIso's active analytics period. */
export function isCurrentPeriod(
  range: AnalyticsRange,
  selectedDate: string,
  todayIso: string = getLocalDateIso()
): boolean {
  const [sy, sm, sd] = parseIsoDateParts(selectedDate);
  const [ty, tm, td] = parseIsoDateParts(todayIso);

  switch (range) {
    case "daily":
      return sy === ty && sm === tm && sd === td;
    case "weekly": {
      const selectedBounds = getWeekBoundsIso(selectedDate);
      const todayBounds = getWeekBoundsIso(todayIso);
      return selectedBounds.start === todayBounds.start;
    }
    case "monthly":
      return sy === ty && sm === tm;
    case "yearly":
      return sy === ty;
  }
}

/** Format a YYYY-MM-DD date as a readable display date (e.g., "Wed, Dec 9, 2026"). */
export function formatDisplayDate(isoDate: string): string {
  const [year, month, day] = parseIsoDateParts(isoDate);
  return DISPLAY_DATE_FORMATTER.format(createLocalDate(year, month, day));
}

/** Format a YYYY-MM-DD date concisely (e.g., "Dec 9"). */
export function formatShortDate(isoDate: string): string {
  const [year, month, day] = parseIsoDateParts(isoDate);
  return SHORT_DATE_FORMATTER.format(createLocalDate(year, month, day));
}

/** Format a fallback period label locally before or alongside API responses. */
export function formatPeriodLabel(
  range: AnalyticsRange,
  isoDate: string
): string {
  const [year, month, day] = parseIsoDateParts(isoDate);
  switch (range) {
    case "daily":
      return formatDisplayDate(isoDate);
    case "weekly": {
      const bounds = getWeekBoundsIso(isoDate);
      return `${formatShortDate(bounds.start)} – ${formatShortDate(bounds.end)}`;
    }
    case "monthly":
      return MONTH_YEAR_FORMATTER.format(createLocalDate(year, month, day));
    case "yearly":
      return String(year);
  }
}

/** Format integer minutes cleanly (e.g., 150 -> "2h 30m", 45 -> "45m"). */
export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(minutes) ? minutes : 0));
  if (safe < 60) {
    return `${safe}m`;
  }
  const hours = Math.floor(safe / 60);
  const remaining = safe % 60;
  return remaining === 0 ? `${hours}h` : `${hours}h ${remaining}m`;
}

export interface ChartTheme {
  isDark: boolean;
  accent: string;
  accentRgb: string;
  accentSoft: string;
  gridColor: string;
  axisStroke: string;
  tickColor: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  tooltipMutedText: string;
  cursorFill: string;
  ringTrack: string;
  emerald: string;
  sky: string;
  amber: string;
  rose: string;
  violet: string;
  axisTickStyle: { fill: string; fontSize: number };
  tooltipContentStyle: CSSProperties;
  tooltipLabelStyle: CSSProperties;
  tooltipItemStyle: CSSProperties;
}

/** Build consistent Recharts colors and tooltip styles for dark/light themes. */
export function getChartTheme(
  theme: ThemeMode,
  accentColor: string
): ChartTheme {
  const isDark = theme === "dark";
  const accent = normalizeHexColor(accentColor);
  const accentRgb = hexToSpaceRgb(accent);
  const rgbComma = accentRgb.replace(/ /g, ", ");

  const gridColor = isDark
    ? "rgba(148, 163, 184, 0.14)"
    : "rgba(148, 163, 184, 0.35)";
  const axisStroke = isDark ? "rgba(148, 163, 184, 0.22)" : "#cbd5e1";
  const tickColor = isDark ? "#94a3b8" : "#475569";
  const tooltipBg = isDark
    ? "rgba(12, 16, 26, 0.9)"
    : "rgba(255, 255, 255, 0.94)";
  const tooltipBorder = isDark ? "rgba(255, 255, 255, 0.1)" : "#e2e8f0";
  const tooltipText = isDark ? "#f1f5f9" : "#0f172a";
  const tooltipMutedText = isDark ? "#94a3b8" : "#64748b";

  return {
    isDark,
    accent,
    accentRgb,
    accentSoft: `rgba(${rgbComma}, ${isDark ? 0.22 : 0.16})`,
    gridColor,
    axisStroke,
    tickColor,
    tooltipBg,
    tooltipBorder,
    tooltipText,
    tooltipMutedText,
    cursorFill: isDark
      ? "rgba(148, 163, 184, 0.08)"
      : "rgba(15, 23, 42, 0.05)",
    ringTrack: isDark
      ? "rgba(51, 65, 85, 0.5)"
      : "rgba(226, 232, 240, 0.9)",
    emerald: isDark ? "#34d399" : "#059669",
    sky: isDark ? "#38bdf8" : "#0284c7",
    amber: isDark ? "#fbbf24" : "#d97706",
    rose: isDark ? "#fb7185" : "#e11d48",
    violet: isDark ? "#a78bfa" : "#7c3aed",
    axisTickStyle: {
      fill: tickColor,
      fontSize: 11,
    },
    tooltipContentStyle: {
      backgroundColor: tooltipBg,
      borderColor: tooltipBorder,
      borderWidth: 1,
      borderStyle: "solid",
      borderRadius: "14px",
      backdropFilter: "blur(10px)",
      color: tooltipText,
      fontSize: "12px",
      padding: "8px 12px",
      boxShadow: isDark
        ? "0 12px 28px -8px rgba(2, 6, 23, 0.7)"
        : "0 12px 28px -8px rgba(15, 23, 42, 0.14)",
    },
    tooltipLabelStyle: {
      color: tooltipText,
      fontWeight: 600,
      marginBottom: "4px",
    },
    tooltipItemStyle: {
      color: tooltipMutedText,
      padding: "1px 0",
    },
  };
}

export const HEATMAP_LEVEL_LABELS: Record<HeatmapLevel, string> = {
  0: "No activity",
  1: "Light",
  2: "Steady",
  3: "Strong",
  4: "Peak",
};

export const HEATMAP_LEVEL_CLASSES: Record<HeatmapLevel, string> = {
  0: "bg-slate-200/80 dark:bg-slate-800/90",
  1: "bg-indigo-200 dark:bg-indigo-950/90",
  2: "bg-indigo-400 dark:bg-indigo-700/90",
  3: "bg-indigo-500 dark:bg-indigo-500",
  4: "bg-indigo-600 dark:bg-indigo-400",
};

function parseRgbTuple(hex: string): [number, number, number] {
  const [r, g, b] = hexToSpaceRgb(hex)
    .split(" ")
    .map((part) => Number.parseInt(part, 10));
  return [r || 99, g || 102, b || 241];
}

function blendRgb(
  base: [number, number, number],
  tint: [number, number, number],
  weight: number
): string {
  const w = Math.max(0, Math.min(1, weight));
  const r = Math.round(base[0] * (1 - w) + tint[0] * w);
  const g = Math.round(base[1] * (1 - w) + tint[1] * w);
  const b = Math.round(base[2] * (1 - w) + tint[2] * w);
  return `rgb(${r}, ${g}, ${b})`;
}

/** Compute an opaque, theme- and accent-aware fill color for heatmap cells (0..4). */
export function getHeatmapCellFill(
  level: HeatmapLevel,
  theme: ThemeMode,
  accentColor: string
): string {
  const isDark = theme === "dark";
  if (level === 0) {
    return isDark ? "rgba(255, 255, 255, 0.045)" : "#e2e8f0";
  }

  const normalizedAccent = normalizeHexColor(accentColor);
  const accentTuple = parseRgbTuple(normalizedAccent);
  const baseTuple: [number, number, number] = isDark
    ? [30, 41, 59]
    : [241, 245, 249];

  const weights: Record<Exclude<HeatmapLevel, 0>, number> = isDark
    ? { 1: 0.32, 2: 0.55, 3: 0.78, 4: 1 }
    : { 1: 0.28, 2: 0.52, 3: 0.76, 4: 1 };

  return blendRgb(baseTuple, accentTuple, weights[level]);
}

/** Return a subtle cell border stroke matching the active theme. */
export function getHeatmapCellStroke(
  level: HeatmapLevel,
  theme: ThemeMode
): string {
  if (theme === "dark") {
    return level === 0
      ? "rgba(51, 65, 85, 0.5)"
      : "rgba(255, 255, 255, 0.08)";
  }
  return level === 0
    ? "rgba(148, 163, 184, 0.32)"
    : "rgba(15, 23, 42, 0.08)";
}
