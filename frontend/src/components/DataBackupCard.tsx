import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Upload,
  X,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import type {
  BackupImportResult,
  BackupTableCounts,
  BackupTableName,
  BackupValidationResult,
} from "../types/sourai";

export interface DataBackupCardProps {
  onRestoreComplete?: (result: BackupImportResult) => Promise<void> | void;
}

const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
const MAX_VISIBLE_ERRORS = 10;

const BACKUP_TABLES: ReadonlyArray<{ key: BackupTableName; label: string }> = [
  { key: "settings", label: "Settings" },
  { key: "pillars", label: "Pillars" },
  { key: "goals", label: "Goals" },
  { key: "milestones", label: "Milestones" },
  { key: "tasks", label: "Tasks" },
  { key: "habits", label: "Habits" },
  { key: "habit_logs", label: "Habit Logs" },
  { key: "focus_sessions", label: "Focus Sessions" },
  { key: "books", label: "Books" },
  { key: "book_logs", label: "Book Logs" },
  { key: "wants", label: "Wants" },
  { key: "daily_checkins", label: "Check-ins" },
];

interface ExportFeedback {
  filename: string;
  schemaVersion: number;
  totalRows: number;
}

interface RestoreFeedback {
  filename: string;
  totalRows: number;
  restoredAt: string;
  warnings: string[];
  refreshError?: string;
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    return err.message;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

function sumCounts(counts?: BackupTableCounts): number {
  if (!counts) {
    return 0;
  }
  return BACKUP_TABLES.reduce((acc, table) => {
    const value = counts[table.key];
    return acc + (typeof value === "number" && Number.isFinite(value) ? value : 0);
  }, 0);
}

function formatTimestamp(raw: string | null | undefined): string {
  if (!raw) {
    return "Not specified";
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return raw;
  }
  return parsed.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DataBackupCard({ onRestoreComplete }: DataBackupCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const validationRequestIdRef = useRef(0);

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportFeedback, setExportFeedback] = useState<ExportFeedback | null>(
    null
  );

  const [isDragging, setIsDragging] = useState(false);
  const [validating, setValidating] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [selectedFilename, setSelectedFilename] = useState<string | null>(null);
  const [selectedFileSize, setSelectedFileSize] = useState<number | null>(null);
  const [pendingPayload, setPendingPayload] = useState<unknown>(null);
  const [validation, setValidation] = useState<BackupValidationResult | null>(
    null
  );
  const [confirmingRestore, setConfirmingRestore] = useState(false);
  const [restoreFeedback, setRestoreFeedback] =
    useState<RestoreFeedback | null>(null);

  const clearPendingSelection = () => {
    validationRequestIdRef.current += 1;
    setValidating(false);
    setSelectedFilename(null);
    setSelectedFileSize(null);
    setPendingPayload(null);
    setValidation(null);
    setConfirmingRestore(false);
    setImportError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleExport = async () => {
    setExporting(true);
    setExportError(null);
    setExportFeedback(null);
    try {
      const { snapshot, filename } = await api.exportBackup();
      const serialized = JSON.stringify(snapshot, null, 2);
      const blob = new Blob([serialized], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);

      setExportFeedback({
        filename,
        schemaVersion: snapshot.schema_version,
        totalRows: sumCounts(snapshot.counts),
      });
    } catch (err) {
      setExportError(
        extractErrorMessage(err, "Failed to export backup from SQLite.")
      );
    } finally {
      setExporting(false);
    }
  };

  const processSelectedFile = async (file: File) => {
    const requestId = ++validationRequestIdRef.current;

    setRestoreFeedback(null);
    setImportError(null);
    setConfirmingRestore(false);
    setValidation(null);
    setPendingPayload(null);
    setSelectedFilename(file.name);
    setSelectedFileSize(file.size);

    if (file.size === 0) {
      setImportError("The selected file is empty. Choose a valid JSON backup.");
      return;
    }

    if (file.size > MAX_BACKUP_BYTES) {
      setImportError(
        `Backup file is ${formatFileSize(file.size)}, which exceeds the 25 MB client safety limit.`
      );
      return;
    }

    let rawText: string;
    try {
      rawText = await file.text();
    } catch {
      if (requestId === validationRequestIdRef.current) {
        setImportError("Could not read the selected file. Please try again.");
      }
      return;
    }

    if (requestId !== validationRequestIdRef.current) {
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch (err) {
      const detail =
        err instanceof SyntaxError ? ` (${err.message})` : "";
      setImportError(
        `Invalid JSON syntax in "${file.name}"${detail}. Please select a valid SOURAI backup file.`
      );
      return;
    }

    setPendingPayload(parsed);
    setValidating(true);
    try {
      const result = await api.validateBackup(parsed);
      if (requestId !== validationRequestIdRef.current) {
        return;
      }
      setValidation(result);
    } catch (err) {
      if (requestId !== validationRequestIdRef.current) {
        return;
      }
      setImportError(
        extractErrorMessage(err, "Failed to validate backup file against API.")
      );
    } finally {
      if (requestId === validationRequestIdRef.current) {
        setValidating(false);
      }
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) {
      return;
    }
    void processSelectedFile(file);
  };

  const handleDragEnter = (e: DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!restoring && !validating) {
      setIsDragging(true);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!restoring && !validating) {
      e.dataTransfer.dropEffect = "copy";
      if (!isDragging) {
        setIsDragging(true);
      }
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const related = e.relatedTarget;
    if (related instanceof Node && e.currentTarget.contains(related)) {
      return;
    }
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (restoring || validating) {
      return;
    }
    const file = e.dataTransfer.files?.[0];
    if (!file) {
      return;
    }
    void processSelectedFile(file);
  };

  const handleConfirmRestore = async () => {
    if (!validation?.valid || pendingPayload === null || restoring) {
      return;
    }

    const restoredFilename = selectedFilename ?? "backup.json";
    setRestoring(true);
    setImportError(null);

    let result: BackupImportResult;
    try {
      result = await api.importBackup(pendingPayload);
    } catch (err) {
      setConfirmingRestore(false);
      setImportError(
        extractErrorMessage(
          err,
          "Restore failed. Your existing SQLite database was kept intact."
        )
      );
      setRestoring(false);
      return;
    }

    let refreshError: string | undefined;
    try {
      await onRestoreComplete?.(result);
    } catch (err) {
      refreshError = extractErrorMessage(
        err,
        "Backup restored, but refreshing live views failed. Reload the page."
      );
    } finally {
      validationRequestIdRef.current += 1;
      setSelectedFilename(null);
      setSelectedFileSize(null);
      setPendingPayload(null);
      setValidation(null);
      setConfirmingRestore(false);
      setRestoring(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }

    setRestoreFeedback({
      filename: restoredFilename,
      totalRows: result.total_rows,
      restoredAt: result.restored_at,
      warnings: result.warnings ?? [],
      refreshError,
    });
  };

  const totalPreviewRows = sumCounts(validation?.counts);
  const allErrors = validation?.errors ?? [];
  const visibleErrors = allErrors.slice(0, MAX_VISIBLE_ERRORS);
  const overflowErrorCount = Math.max(0, allErrors.length - MAX_VISIBLE_ERRORS);
  const warnings = validation?.warnings ?? [];

  return (
    <section
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-surface-900 p-5 space-y-5"
      aria-labelledby="data-backup-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <FileJson className="h-4 w-4 text-accent shrink-0" />
          <div>
            <h2
              id="data-backup-heading"
              className="text-base font-semibold text-slate-900 dark:text-white"
            >
              Data &amp; Backup
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Export your complete local SQLite history as portable JSON or restore from a validated snapshot.
            </p>
          </div>
        </div>
        <span className="rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
          12 tables · Local JSON
        </span>
      </div>

      {/* Export panel */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-surface-850/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Export Snapshot
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Downloads settings, pillars, goals, tasks, habits, focus sessions, books, wants, and check-ins.
            </p>
          </div>
          <button
            type="button"
            disabled={exporting || restoring}
            onClick={() => void handleExport()}
            aria-label="Download JSON Backup"
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-50 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-surface-900"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>{exporting ? "Exporting..." : "Download JSON Backup"}</span>
          </button>
        </div>

        {exportError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{exportError}</span>
          </div>
        )}

        {exportFeedback && !exportError && (
          <div
            aria-live="polite"
            className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              Exported{" "}
              <span className="font-mono font-semibold">
                {exportFeedback.filename}
              </span>{" "}
              · schema <span className="tabular-nums">v{exportFeedback.schemaVersion}</span> ·{" "}
              <span className="font-semibold tabular-nums">
                {exportFeedback.totalRows.toLocaleString()}
              </span>{" "}
              {exportFeedback.totalRows === 1 ? "row" : "rows"}
            </span>
          </div>
        )}
      </div>

      {/* Import / Restore panel */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Import &amp; Restore Backup
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Every uploaded file runs a dry-run schema validation preview before any local data changes.
            </p>
          </div>
          {(selectedFilename || validation || importError) && !restoring && (
            <button
              type="button"
              onClick={clearPendingSelection}
              aria-label="Clear Selection"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-surface-850 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X className="h-3.5 w-3.5" />
              <span>Clear Selection</span>
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileInputChange}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
        />

        <button
          type="button"
          disabled={validating || restoring}
          onClick={() => fileInputRef.current?.click()}
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          aria-label="Select or drop a JSON backup file to validate before restoring"
          className={`w-full rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-surface-900 disabled:cursor-not-allowed disabled:opacity-60 ${
            isDragging
              ? "border-accent bg-accent/10 text-accent"
              : "border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-surface-850/40 text-slate-600 dark:text-slate-300 hover:border-accent/60 hover:bg-slate-100/70 dark:hover:bg-surface-850/80"
          }`}
        >
          <div className="flex flex-col items-center gap-2">
            {validating ? (
              <Loader2 className="h-6 w-6 text-accent animate-spin" />
            ) : (
              <Upload className="h-6 w-6 text-accent" />
            )}
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {validating
                  ? `Validating ${selectedFilename ?? "backup"}...`
                  : isDragging
                    ? "Drop your JSON backup here"
                    : "Choose or drop a SOURAI JSON backup file"}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Accepts <code className="font-mono">.json</code> up to 25 MB · Dry-run validation runs automatically
              </p>
            </div>
            {selectedFilename && !validating && (
              <span className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-1 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                <FileJson className="h-3.5 w-3.5 text-accent shrink-0" />
                <span className="truncate max-w-[260px]">{selectedFilename}</span>
                {selectedFileSize !== null && (
                  <span className="text-slate-400 tabular-nums">
                    ({formatFileSize(selectedFileSize)})
                  </span>
                )}
              </span>
            )}
          </div>
        </button>

        {/* Restore success banner */}
        {restoreFeedback && (
          <div
            aria-live="polite"
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-2 text-xs text-emerald-800 dark:text-emerald-200"
          >
            <div className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Backup restored from{" "}
                  <span className="font-mono">{restoreFeedback.filename}</span>
                </p>
                <p>
                  Restored{" "}
                  <span className="font-semibold tabular-nums">
                    {restoreFeedback.totalRows.toLocaleString()}
                  </span>{" "}
                  {restoreFeedback.totalRows === 1 ? "row" : "rows"} at{" "}
                  <span className="tabular-nums">
                    {formatTimestamp(restoreFeedback.restoredAt)}
                  </span>
                  .
                </p>
              </div>
            </div>
            {restoreFeedback.warnings.length > 0 && (
              <ul className="list-disc pl-6 space-y-0.5 text-amber-800 dark:text-amber-200">
                {restoreFeedback.warnings.map((warning, idx) => (
                  <li key={`${warning}-${idx}`}>{warning}</li>
                ))}
              </ul>
            )}
            {restoreFeedback.refreshError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-amber-800 dark:text-amber-200"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{restoreFeedback.refreshError}</span>
              </div>
            )}
          </div>
        )}

        {/* Client-side / API error alert */}
        {importError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{importError}</span>
          </div>
        )}

        {/* Validation Preview: Invalid */}
        {validation && !validation.valid && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <div>
                  <h4 className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                    Validation Failed
                  </h4>
                  <p className="text-xs text-rose-700/90 dark:text-rose-300/90">
                    {validation.message ??
                      "Resolve the issues below before restoring. Your current database was not modified."}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800 dark:text-rose-200 tabular-nums">
                {allErrors.length} {allErrors.length === 1 ? "error" : "errors"}
              </span>
            </div>

            {visibleErrors.length > 0 && (
              <ul className="list-disc pl-5 space-y-1 text-xs text-rose-800 dark:text-rose-200">
                {visibleErrors.map((errMsg, idx) => (
                  <li key={`${errMsg}-${idx}`} className="break-words">
                    {errMsg}
                  </li>
                ))}
              </ul>
            )}

            {overflowErrorCount > 0 && (
              <p className="text-xs font-medium text-rose-700 dark:text-rose-300 tabular-nums">
                +{overflowErrorCount} more{" "}
                {overflowErrorCount === 1 ? "error" : "errors"} not shown.
              </p>
            )}

            {warnings.length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                <p className="font-semibold">Warnings</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {warnings.map((warning, idx) => (
                    <li key={`${warning}-${idx}`}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={clearPendingSelection}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 px-3 py-1.5 text-xs font-medium text-rose-800 dark:text-rose-200 hover:bg-rose-500/15 transition-colors"
              >
                Clear Selection
              </button>
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-300 dark:bg-slate-700 px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 cursor-not-allowed"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Restore Backup</span>
              </button>
            </div>
          </div>
        )}

        {/* Validation Preview: Valid */}
        {validation && validation.valid && (
          <div
            aria-live="polite"
            className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 dark:bg-emerald-500/10 p-4 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Validation Preview Ready
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Dry-run check passed. Review the snapshot counts below before replacing local data.
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {totalPreviewRows.toLocaleString()} total{" "}
                {totalPreviewRows === 1 ? "row" : "rows"}
              </span>
            </div>

            <dl className="grid gap-2.5 sm:grid-cols-3 text-xs">
              <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-surface-900 px-3 py-2">
                <dt className="text-slate-500 dark:text-slate-400">
                  Schema Version
                </dt>
                <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white tabular-nums">
                  v{validation.schema_version ?? "?"}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-surface-900 px-3 py-2">
                <dt className="text-slate-500 dark:text-slate-400">
                  Exported At
                </dt>
                <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white tabular-nums">
                  {formatTimestamp(validation.exported_at)}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-surface-900 px-3 py-2">
                <dt className="text-slate-500 dark:text-slate-400">
                  Total Rows
                </dt>
                <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white tabular-nums">
                  {totalPreviewRows.toLocaleString()}
                </dd>
              </div>
            </dl>

            {/* Per-table counts grid (all 12 tables) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-xs">
              {BACKUP_TABLES.map((table) => {
                const count = validation.counts?.[table.key] ?? 0;
                return (
                  <div
                    key={table.key}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-surface-900 px-2.5 py-1.5"
                  >
                    <span className="text-slate-600 dark:text-slate-400 truncate">
                      {table.label}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                      {count.toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>

            {warnings.length > 0 && (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>Compatibility Warnings</span>
                </div>
                <ul className="list-disc pl-5 space-y-0.5">
                  {warnings.map((warning, idx) => (
                    <li key={`${warning}-${idx}`}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <p>
                Restoring replaces all current local data in SQLite inside a single atomic transaction.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {!confirmingRestore ? (
                <>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={clearPendingSelection}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-surface-850 transition-colors"
                  >
                    Clear Selection
                  </button>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => setConfirmingRestore(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-90 disabled:opacity-50 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-surface-900"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Restore Backup</span>
                  </button>
                </>
              ) : (
                <>
                  <span className="mr-auto text-xs font-medium text-rose-700 dark:text-rose-300">
                    This cannot be undone unless you downloaded a backup first.
                  </span>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => setConfirmingRestore(false)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-surface-850 disabled:opacity-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => void handleConfirmRestore()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-surface-900"
                  >
                    {restoring ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {restoring
                        ? "Restoring..."
                        : "Confirm Replace All Data"}
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
