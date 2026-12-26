import { useMemo, useState, type KeyboardEvent } from "react";
import type { HeatmapDay, HeatmapLevel, ThemeMode } from "../../types/sourai";
import {
  HEATMAP_LEVEL_LABELS,
  formatDisplayDate,
  getHeatmapCellFill,
  getHeatmapCellStroke,
  parseIsoDateParts,
} from "./chartUtils";

export interface ActivityHeatmap365Props {
  year: number;
  days: HeatmapDay[];
  theme: ThemeMode;
  accentColor: string;
  selectedDate?: string;
  onSelectDay: (date: string) => void;
}

interface PositionedCell {
  day: HeatmapDay;
  col: number;
  row: number;
}

interface MonthHeader {
  month: number;
  label: string;
  col: number;
}

const MONTH_ABBR = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const WEEKDAY_LABELS: Array<{ row: number; label: string }> = [
  { row: 0, label: "Mon" },
  { row: 2, label: "Wed" },
  { row: 4, label: "Fri" },
];

const LEGEND_LEVELS: HeatmapLevel[] = [0, 1, 2, 3, 4];

const CELL_SIZE = 13;
const CELL_GAP = 3;
const CELL_STEP = CELL_SIZE + CELL_GAP;
const LEFT_MARGIN = 34;
const TOP_MARGIN = 22;
const RIGHT_PADDING = 8;
const BOTTOM_PADDING = 8;

/** Compute whole calendar day index relative to Jan 1 of `year` without UTC shift. */
function getDayOfYearIndex(isoDate: string, year: number): number | null {
  const [y, m, d] = parseIsoDateParts(isoDate);
  if (y !== year) {
    return null;
  }
  const jan1Utc = Date.UTC(year, 0, 1);
  const targetUtc = Date.UTC(y, m - 1, d);
  return Math.round((targetUtc - jan1Utc) / 86_400_000);
}

/**
 * Custom responsive SVG GitHub-style 365/366-day calendar heatmap.
 * Supports keyboard focus, rich activity summary strip, and Daily view drill-down.
 */
export function ActivityHeatmap365({
  year,
  days,
  theme,
  accentColor,
  selectedDate,
  onSelectDay,
}: ActivityHeatmap365Props) {
  const [activeDay, setActiveDay] = useState<HeatmapDay | null>(null);

  const { cells, monthHeaders, totalCols } = useMemo(() => {
    const jan1 = new Date(year, 0, 1, 12, 0, 0, 0);
    jan1.setFullYear(year, 0, 1);
    // Align rows so Monday = 0 .. Sunday = 6
    const startOffset = (jan1.getDay() + 6) % 7;

    const positioned: PositionedCell[] = [];
    let maxCol = 52;

    days.forEach((day, fallbackIndex) => {
      const computedIdx = getDayOfYearIndex(day.date, year);
      const dayIndex = computedIdx !== null ? computedIdx : fallbackIndex;
      if (dayIndex < 0) {
        return;
      }
      const gridPos = dayIndex + startOffset;
      const col = Math.floor(gridPos / 7);
      const row = gridPos % 7;
      if (col > maxCol) {
        maxCol = col;
      }
      positioned.push({ day, col, row });
    });

    const colsCount = maxCol + 1;
    const headers: MonthHeader[] = [];
    let lastHeaderCol = -99;

    const jan1Utc = Date.UTC(year, 0, 1);
    for (let monthIdx = 0; monthIdx < 12; monthIdx += 1) {
      const firstOfMonthUtc = Date.UTC(year, monthIdx, 1);
      const dayIndex = Math.round((firstOfMonthUtc - jan1Utc) / 86_400_000);
      const col = Math.floor((dayIndex + startOffset) / 7);
      // Guard against cramped overlap if Jan 1 lands very late in week 0
      if (col < colsCount && col - lastHeaderCol >= 2) {
        headers.push({
          month: monthIdx + 1,
          label: MONTH_ABBR[monthIdx],
          col,
        });
        lastHeaderCol = col;
      }
    }

    return {
      cells: positioned,
      monthHeaders: headers,
      totalCols: colsCount,
    };
  }, [days, year]);

  const svgWidth = LEFT_MARGIN + totalCols * CELL_STEP - CELL_GAP + RIGHT_PADDING;
  const svgHeight = TOP_MARGIN + 7 * CELL_STEP - CELL_GAP + BOTTOM_PADDING;
  const labelFill = theme === "dark" ? "#94a3b8" : "#64748b";
  const selectedStroke = theme === "dark" ? "#f8fafc" : "#0f172a";

  const handleCellKeyDown = (
    event: KeyboardEvent<SVGRectElement>,
    isoDate: string
  ) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelectDay(isoDate);
    }
  };

  if (cells.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-surface-950/60 px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
        No calendar activity data available for {year}.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto pb-1">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="block w-full min-w-[740px] h-auto select-none"
          role="img"
          aria-label={`${year} daily activity heatmap with ${cells.length} days`}
        >
          {/* Month headers */}
          {monthHeaders.map((header) => (
            <text
              key={header.month}
              x={LEFT_MARGIN + header.col * CELL_STEP}
              y={13}
              fill={labelFill}
              fontSize={10.5}
              fontWeight={500}
            >
              {header.label}
            </text>
          ))}

          {/* Weekday labels (Mon, Wed, Fri) */}
          {WEEKDAY_LABELS.map((item) => (
            <text
              key={item.row}
              x={LEFT_MARGIN - 8}
              y={TOP_MARGIN + item.row * CELL_STEP + CELL_SIZE / 2}
              textAnchor="end"
              dominantBaseline="central"
              fill={labelFill}
              fontSize={10}
              fontWeight={500}
            >
              {item.label}
            </text>
          ))}

          {/* Day cells */}
          {cells.map(({ day, col, row }) => {
            const x = LEFT_MARGIN + col * CELL_STEP;
            const y = TOP_MARGIN + row * CELL_STEP;
            const isSelected = selectedDate === day.date;
            const isHovered = activeDay?.date === day.date;
            const fill = getHeatmapCellFill(day.level, theme, accentColor);
            const defaultStroke = getHeatmapCellStroke(day.level, theme);
            const stroke = isSelected
              ? selectedStroke
              : isHovered
                ? accentColor
                : defaultStroke;
            const strokeWidth = isSelected ? 1.8 : isHovered ? 1.4 : 1;

            const ariaLabel = `${formatDisplayDate(day.date)}: ${day.tasks_completed} tasks, ${day.habits_done} habits, ${day.focus_minutes}m focus, ${day.pages_read} pages. Click to open Daily view.`;

            return (
              <rect
                key={day.date}
                x={x}
                y={y}
                width={CELL_SIZE}
                height={CELL_SIZE}
                rx={3.2}
                ry={3.2}
                fill={fill}
                stroke={stroke}
                strokeWidth={strokeWidth}
                role="button"
                tabIndex={0}
                aria-label={ariaLabel}
                aria-pressed={isSelected}
                data-date={day.date}
                data-level={day.level}
                className="cursor-pointer outline-none transition-[stroke,stroke-width] duration-100"
                onClick={() => onSelectDay(day.date)}
                onKeyDown={(e) => handleCellKeyDown(e, day.date)}
                onMouseEnter={() => setActiveDay(day)}
                onMouseLeave={() =>
                  setActiveDay((prev) => (prev?.date === day.date ? null : prev))
                }
                onFocus={() => setActiveDay(day)}
                onBlur={() =>
                  setActiveDay((prev) => (prev?.date === day.date ? null : prev))
                }
              />
            );
          })}
        </svg>
      </div>

      {/* Interactive Tooltip Summary Strip & Intensity Legend */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between border-t border-slate-100 dark:border-slate-800/80 pt-3">
        <div
          role="status"
          aria-live="polite"
          className="min-h-[28px] flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300"
        >
          {activeDay ? (
            <>
              <span
                className="inline-block h-3 w-3 shrink-0 rounded-[3px] border"
                style={{
                  backgroundColor: getHeatmapCellFill(
                    activeDay.level,
                    theme,
                    accentColor
                  ),
                  borderColor: getHeatmapCellStroke(activeDay.level, theme),
                }}
                aria-hidden="true"
              />
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {formatDisplayDate(activeDay.date)}
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                · {activeDay.tasks_completed} tasks · {activeDay.habits_done}{" "}
                habits · {activeDay.focus_minutes}m focus ·{" "}
                {activeDay.pages_read} pages ·{" "}
                <span className="text-accent font-medium">
                  Click to open Daily view
                </span>
              </span>
            </>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              Hover any day for details · Click a square to drill down into
              Daily view
            </span>
          )}
        </div>

        <div
          className="flex items-center gap-1.5 shrink-0 text-[11px] text-slate-500 dark:text-slate-400"
          aria-label="Heatmap intensity legend"
        >
          <span>Less</span>
          {LEGEND_LEVELS.map((level) => (
            <span
              key={level}
              title={HEATMAP_LEVEL_LABELS[level]}
              aria-label={`Level ${level}: ${HEATMAP_LEVEL_LABELS[level]}`}
              className="inline-block h-3 w-3 rounded-[3px] border"
              style={{
                backgroundColor: getHeatmapCellFill(level, theme, accentColor),
                borderColor: getHeatmapCellStroke(level, theme),
              }}
            />
          ))}
          <span>More</span>
        </div>
      </div>
    </div>
  );
}
