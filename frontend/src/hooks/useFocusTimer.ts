import { useCallback, useEffect, useRef, useState } from "react";
import { api, getLocalDateIso } from "../api/client";
import type {
  FocusSessionCreate,
  FocusSessionMode,
  FocusSessionMutationResult,
  GoalSummary,
  OfficeSummary,
  Settings,
  Task,
} from "../types/sourai";

export type TimerPhase = "work" | "break";
export type TimerStatus = "idle" | "running" | "paused" | "overtime";
export type NotificationPermissionState = NotificationPermission | "unsupported";

export interface UseFocusTimerOptions {
  settings: Settings | null;
  officeSummary: OfficeSummary | null;
  onSessionLogged: (result: FocusSessionMutationResult) => void;
  onError?: (message: string) => void;
}

export interface FocusTimerController {
  mode: FocusSessionMode;
  phase: TimerPhase;
  status: TimerStatus;
  plannedSeconds: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  overtimeSeconds: number;
  label: string;
  linkedTaskId: number | null;
  linkedGoalId: number | null;
  customMinutes: number;
  saving: boolean;
  lastCompletionBanner: string | null;
  notificationPermission: NotificationPermissionState;
  selectMode: (mode: FocusSessionMode) => void;
  setCustomMinutes: (mins: number) => void;
  setLabel: (label: string) => void;
  setLinkedTaskId: (id: number | null) => void;
  setLinkedGoalId: (id: number | null) => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  reset: () => void;
  completeNow: (opts?: {
    markTaskCompleted?: boolean;
    markGoalCompleted?: boolean;
  }) => Promise<void>;
  startOfficeCycle: () => void;
  startTaskSprint: (task: Task) => void;
  startTaskFocus: (task: Task) => void;
  startGoalSprint: (goal: GoalSummary, milestoneTitle?: string) => void;
  startGoalFocus: (goal: GoalSummary, milestoneTitle?: string) => void;
  skipBreak: () => void;
  dismissBanner: () => void;
  requestNotificationPermission: () => Promise<NotificationPermissionState>;
}

interface TimerSnapshot {
  mode: FocusSessionMode;
  phase: TimerPhase;
  status: TimerStatus;
  plannedSeconds: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  overtimeSeconds: number;
  label: string;
  linkedTaskId: number | null;
  linkedGoalId: number | null;
  customMinutes: number;
  lastCompletionBanner: string | null;
}

const DEFAULT_CUSTOM_MINUTES = 45;
const POMODORO_WORK_SECONDS = 25 * 60;
const POMODORO_BREAK_SECONDS = 5 * 60;
const SPRINT_50_SECONDS = 50 * 60;
const OFFICE_REMINDER_COOLDOWN_MS = 60 * 60 * 1000;
const OFFICE_REMINDER_STORAGE_KEY = "sourai_office_reminder_ts";
const TIMER_SNAPSHOT_STORAGE_KEY = "sourai_timer_snapshot_v1";
const DB_SYNC_INTERVAL_SECONDS = 15;

interface PersistedTimerState {
  snapshot: TimerSnapshot;
  activeSessionId: number | null;
  startedAtIso: string | null;
  savedAtMs: number;
}

const VALID_MODES: FocusSessionMode[] = [
  "pomodoro",
  "office_50_10",
  "sprint_50",
  "custom",
  "stopwatch",
];

function readPersistedTimerState(): PersistedTimerState | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(TIMER_SNAPSHOT_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<PersistedTimerState>;
    const snap = parsed?.snapshot;
    if (!snap || typeof snap !== "object") {
      return null;
    }
    if (!VALID_MODES.includes(snap.mode)) {
      return null;
    }
    const phase: TimerPhase = snap.phase === "break" ? "break" : "work";
    const rawStatus = snap.status;
    const restoredStatus: TimerStatus =
      rawStatus === "running" || rawStatus === "overtime" || rawStatus === "paused"
        ? "paused"
        : "idle";
    const plannedSeconds = Math.max(0, Math.round(Number(snap.plannedSeconds) || 0));
    const elapsedSeconds = Math.max(0, Math.round(Number(snap.elapsedSeconds) || 0));
    const remainingSeconds =
      snap.mode === "stopwatch"
        ? 0
        : restoredStatus === "idle"
          ? plannedSeconds
          : Math.max(0, plannedSeconds - elapsedSeconds);
    const overtimeSeconds =
      snap.mode === "sprint_50" && phase === "work" && elapsedSeconds > plannedSeconds
        ? elapsedSeconds - plannedSeconds
        : 0;
    return {
      snapshot: {
        mode: snap.mode,
        phase,
        status: restoredStatus,
        plannedSeconds,
        elapsedSeconds: restoredStatus === "idle" ? 0 : elapsedSeconds,
        remainingSeconds,
        overtimeSeconds,
        label: typeof snap.label === "string" ? snap.label : "",
        linkedTaskId: typeof snap.linkedTaskId === "number" ? snap.linkedTaskId : null,
        linkedGoalId: typeof snap.linkedGoalId === "number" ? snap.linkedGoalId : null,
        customMinutes: clampCustomMinutes(Number(snap.customMinutes) || DEFAULT_CUSTOM_MINUTES),
        lastCompletionBanner:
          restoredStatus === "paused" && (rawStatus === "running" || rawStatus === "overtime")
            ? "Timer paused across reload. Resume whenever you are ready."
            : typeof snap.lastCompletionBanner === "string"
              ? snap.lastCompletionBanner
              : null,
      },
      activeSessionId:
        typeof parsed.activeSessionId === "number" ? parsed.activeSessionId : null,
      startedAtIso:
        typeof parsed.startedAtIso === "string" ? parsed.startedAtIso : null,
      savedAtMs: typeof parsed.savedAtMs === "number" ? parsed.savedAtMs : Date.now(),
    };
  } catch {
    return null;
  }
}

function writePersistedTimerState(state: PersistedTimerState): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(TIMER_SNAPSHOT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage unavailability.
  }
}

function clampCustomMinutes(mins: number): number {
  if (!Number.isFinite(mins)) {
    return DEFAULT_CUSTOM_MINUTES;
  }
  return Math.max(1, Math.min(240, Math.round(mins)));
}

function getOfficeDurations(settings: Settings | null): {
  workMinutes: number;
  breakMinutes: number;
} {
  return {
    workMinutes: settings?.office_work_minutes ?? 50,
    breakMinutes: settings?.office_break_minutes ?? 10,
  };
}

function getPlannedSecondsFor(
  mode: FocusSessionMode,
  phase: TimerPhase,
  customMinutes: number,
  settings: Settings | null
): number {
  const { workMinutes, breakMinutes } = getOfficeDurations(settings);
  switch (mode) {
    case "pomodoro":
      return phase === "break" ? POMODORO_BREAK_SECONDS : POMODORO_WORK_SECONDS;
    case "office_50_10":
      return (phase === "break" ? breakMinutes : workMinutes) * 60;
    case "sprint_50":
      return SPRINT_50_SECONDS;
    case "custom":
      return clampCustomMinutes(customMinutes) * 60;
    case "stopwatch":
      return 0;
  }
}

function readNotificationPermission(): NotificationPermissionState {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return window.Notification.permission;
}

function dispatchBrowserNotification(
  settings: Settings | null,
  title: string,
  body: string
): void {
  if (!settings?.office_notifications_enabled) {
    return;
  }
  if (typeof window === "undefined" || !("Notification" in window)) {
    return;
  }
  if (window.Notification.permission !== "granted") {
    return;
  }
  try {
    new window.Notification(title, { body });
  } catch {
    // Ignore browser contexts that block Notification construction.
  }
}

function readReminderTimestamp(fallbackMs: number): number {
  if (typeof window === "undefined") {
    return fallbackMs;
  }
  try {
    const raw = window.sessionStorage.getItem(OFFICE_REMINDER_STORAGE_KEY);
    if (!raw) {
      return fallbackMs;
    }
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) ? parsed : fallbackMs;
  } catch {
    return fallbackMs;
  }
}

function writeReminderTimestamp(timestampMs: number): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(
      OFFICE_REMINDER_STORAGE_KEY,
      String(timestampMs)
    );
  } catch {
    // Ignore storage unavailability.
  }
}

export function useFocusTimer({
  settings,
  officeSummary,
  onSessionLogged,
  onError,
}: UseFocusTimerOptions): FocusTimerController {
  const initialPersistedRef = useRef<PersistedTimerState | null | undefined>(
    undefined
  );
  if (initialPersistedRef.current === undefined) {
    initialPersistedRef.current = readPersistedTimerState();
  }
  const restored = initialPersistedRef.current;

  const initialPlanned = getPlannedSecondsFor(
    "office_50_10",
    "work",
    DEFAULT_CUSTOM_MINUTES,
    settings
  );

  const [snapshot, setSnapshot] = useState<TimerSnapshot>(
    () =>
      restored?.snapshot ?? {
        mode: "office_50_10",
        phase: "work",
        status: "idle",
        plannedSeconds: initialPlanned,
        elapsedSeconds: 0,
        remainingSeconds: initialPlanned,
        overtimeSeconds: 0,
        label: "",
        linkedTaskId: null,
        linkedGoalId: null,
        customMinutes: DEFAULT_CUSTOM_MINUTES,
        lastCompletionBanner: null,
      }
  );
  const [saving, setSaving] = useState<boolean>(false);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>(() => readNotificationPermission());

  const snapshotRef = useRef<TimerSnapshot>(snapshot);
  const settingsRef = useRef<Settings | null>(settings);
  const onSessionLoggedRef = useRef(onSessionLogged);
  const onErrorRef = useRef(onError);
  const segmentStartMsRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef<number>(
    restored && restored.snapshot.status === "paused"
      ? restored.snapshot.elapsedSeconds * 1000
      : 0
  );
  const startedAtIsoRef = useRef<string | null>(
    restored && restored.snapshot.status === "paused"
      ? restored.startedAtIso
      : null
  );
  const activeSessionIdRef = useRef<number | null>(
    restored && restored.snapshot.status === "paused"
      ? restored.activeSessionId
      : null
  );
  const pendingCreateRef = useRef<Promise<number | null> | null>(null);
  const lastDbSyncedSecondRef = useRef<number>(
    restored && restored.snapshot.status === "paused"
      ? restored.snapshot.elapsedSeconds
      : 0
  );
  const completingRef = useRef<boolean>(false);
  const lastBehindReminderRef = useRef<number>(0);

  settingsRef.current = settings;
  onSessionLoggedRef.current = onSessionLogged;
  onErrorRef.current = onError;

  const saveLocalState = useCallback((next: TimerSnapshot) => {
    writePersistedTimerState({
      snapshot: next,
      activeSessionId: activeSessionIdRef.current,
      startedAtIso: startedAtIsoRef.current,
      savedAtMs: Date.now(),
    });
  }, []);

  const commitSnapshot = useCallback(
    (next: TimerSnapshot) => {
      snapshotRef.current = next;
      setSnapshot(next);
      saveLocalState(next);
    },
    [saveLocalState]
  );

  const getCurrentElapsedSeconds = useCallback((): number => {
    const snap = snapshotRef.current;
    if (
      (snap.status === "running" || snap.status === "overtime") &&
      segmentStartMsRef.current !== null
    ) {
      const totalMs =
        accumulatedMsRef.current +
        Math.max(0, Date.now() - segmentStartMsRef.current);
      return Math.floor(totalMs / 1000);
    }
    return Math.floor(accumulatedMsRef.current / 1000);
  }, []);

  const discardActiveDbSession = useCallback(async () => {
    const pending = pendingCreateRef.current;
    if (pending) {
      await pending;
    }
    const activeId = activeSessionIdRef.current;
    activeSessionIdRef.current = null;
    lastDbSyncedSecondRef.current = 0;
    if (activeId !== null) {
      try {
        await api.deleteFocusSession(activeId);
      } catch {
        // Ignore cleanup errors if already removed.
      }
    }
  }, []);

  const createActiveDbSession = useCallback(
    (snap: TimerSnapshot, startedAtIso: string) => {
      const plannedMins =
        snap.mode === "stopwatch"
          ? 0
          : Math.max(1, Math.round(snap.plannedSeconds / 60));
      let createPromise: Promise<number | null> | null = null;
      createPromise = (async (): Promise<number | null> => {
        try {
          const res = await api.createFocusSession({
            mode: snap.mode,
            label: snap.label,
            task_id: snap.linkedTaskId,
            goal_id: snap.linkedGoalId,
            planned_minutes: plannedMins,
            actual_minutes: 0,
            actual_seconds: 0,
            is_office_cycle: snap.mode === "office_50_10",
            status: "active",
            session_date: getLocalDateIso(),
            started_at: startedAtIso,
          });
          activeSessionIdRef.current = res.session.id;
          lastDbSyncedSecondRef.current = 0;
          saveLocalState(snapshotRef.current);
          return res.session.id;
        } catch {
          return null;
        } finally {
          if (pendingCreateRef.current === createPromise) {
            pendingCreateRef.current = null;
          }
        }
      })();
      pendingCreateRef.current = createPromise;
    },
    [saveLocalState]
  );

  const syncActiveDbSeconds = useCallback(async (elapsedSeconds: number) => {
    const pending = pendingCreateRef.current;
    if (pending) {
      await pending;
    }
    const activeId = activeSessionIdRef.current;
    if (activeId === null) {
      return;
    }
    lastDbSyncedSecondRef.current = elapsedSeconds;
    try {
      await api.updateFocusSession(activeId, {
        actual_seconds: Math.max(0, Math.round(elapsedSeconds)),
      });
    } catch {
      // Non-fatal; localStorage keeps exact state and next sync retries.
    }
  }, []);

  const persistFocusSession = useCallback(
    async (payload: FocusSessionCreate) => {
      setSaving(true);
      try {
        const pending = pendingCreateRef.current;
        if (pending) {
          await pending;
        }
        const activeId = activeSessionIdRef.current;
        activeSessionIdRef.current = null;
        lastDbSyncedSecondRef.current = 0;

        let result: FocusSessionMutationResult;
        if (activeId !== null) {
          try {
            result = await api.updateFocusSession(activeId, {
              label: payload.label,
              task_id: payload.task_id ?? null,
              goal_id: payload.goal_id ?? null,
              planned_minutes: payload.planned_minutes,
              actual_minutes: payload.actual_minutes,
              actual_seconds: payload.actual_seconds,
              beat_timebox: payload.beat_timebox,
              status: payload.status ?? "completed",
              ended_at: payload.ended_at ?? new Date().toISOString(),
              break_minutes: payload.break_minutes,
              mark_task_completed: payload.mark_task_completed,
              mark_goal_completed: payload.mark_goal_completed,
            });
          } catch {
            result = await api.createFocusSession(payload);
          }
        } else {
          result = await api.createFocusSession(payload);
        }
        onSessionLoggedRef.current(result);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Failed to log focus session.";
        onErrorRef.current?.(message);
      } finally {
        setSaving(false);
        completingRef.current = false;
      }
    },
    []
  );

  const resetTimingRefs = useCallback(() => {
    segmentStartMsRef.current = null;
    accumulatedMsRef.current = 0;
    startedAtIsoRef.current = null;
    lastDbSyncedSecondRef.current = 0;
  }, []);

  // On mount, if browser storage had no paused/running timer (e.g. port changed after server restart),
  // restore the latest active session from SQLite in paused state.
  useEffect(() => {
    if (snapshotRef.current.status !== "idle") {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await api.getFocusSessions({ status: "active", limit: 1 });
        if (cancelled || snapshotRef.current.status !== "idle") {
          return;
        }
        const active = res.sessions[0];
        if (!active) {
          return;
        }
        const plannedSeconds =
          active.mode === "stopwatch"
            ? 0
            : Math.max(60, (active.planned_minutes || 25) * 60);
        const elapsedSeconds = Math.max(0, active.actual_seconds || 0);
        const remainingSeconds =
          active.mode === "stopwatch"
            ? 0
            : Math.max(0, plannedSeconds - elapsedSeconds);
        const overtimeSeconds =
          active.mode === "sprint_50" && elapsedSeconds > plannedSeconds
            ? elapsedSeconds - plannedSeconds
            : 0;

        accumulatedMsRef.current = elapsedSeconds * 1000;
        segmentStartMsRef.current = null;
        startedAtIsoRef.current = active.started_at;
        activeSessionIdRef.current = active.id;
        lastDbSyncedSecondRef.current = elapsedSeconds;

        commitSnapshot({
          ...snapshotRef.current,
          mode: active.mode,
          phase: "work",
          status: "paused",
          plannedSeconds,
          elapsedSeconds,
          remainingSeconds,
          overtimeSeconds,
          label: active.label,
          linkedTaskId: active.task_id,
          linkedGoalId: active.goal_id,
          lastCompletionBanner:
            "Previous focus timer restored in paused state after restart.",
        });
      } catch {
        // Ignore if backend is momentarily unavailable on initial boot.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [commitSnapshot]);

  // Sync idle Office 50-10 duration if user edits cadence in Settings.
  useEffect(() => {
    const snap = snapshotRef.current;
    if (snap.status !== "idle" || snap.mode !== "office_50_10") {
      return;
    }
    const nextPlanned = getPlannedSecondsFor(
      "office_50_10",
      snap.phase,
      snap.customMinutes,
      settings
    );
    if (nextPlanned !== snap.plannedSeconds) {
      commitSnapshot({
        ...snap,
        plannedSeconds: nextPlanned,
        remainingSeconds: nextPlanned,
        elapsedSeconds: 0,
        overtimeSeconds: 0,
      });
    }
  }, [
    settings?.office_work_minutes,
    settings?.office_break_minutes,
    settings,
    commitSnapshot,
  ]);

  // Gently remind if behind Office 50-10 target after 13:00 (max once/hour).
  useEffect(() => {
    if (!settings?.office_notifications_enabled) {
      return;
    }
    if (!officeSummary || officeSummary.is_target_met) {
      return;
    }
    if (snapshot.status !== "idle") {
      return;
    }
    if (new Date().getHours() < 13) {
      return;
    }
    const nowMs = Date.now();
    const lastSentMs = readReminderTimestamp(lastBehindReminderRef.current);
    if (nowMs - lastSentMs < OFFICE_REMINDER_COOLDOWN_MS) {
      return;
    }
    lastBehindReminderRef.current = nowMs;
    writeReminderTimestamp(nowMs);
    dispatchBrowserNotification(
      settings,
      "SOURAI Office 50-10 Reminder",
      officeSummary.reminder_message
    );
  }, [settings, officeSummary, snapshot.status]);

  const handleNaturalCompletion = useCallback(
    (snap: TimerSnapshot) => {
      if (completingRef.current) {
        return;
      }
      const cfg = settingsRef.current;
      const { workMinutes, breakMinutes } = getOfficeDurations(cfg);
      const startedAt = startedAtIsoRef.current ?? new Date().toISOString();
      const endedAt = new Date().toISOString();
      const sessionDate = getLocalDateIso();

      if (snap.phase === "break") {
        resetTimingRefs();
        const nextPlanned = getPlannedSecondsFor(
          snap.mode,
          "work",
          snap.customMinutes,
          cfg
        );
        const banner =
          snap.mode === "office_50_10"
            ? "Break complete! Ready for next Office cycle."
            : "Pomodoro break complete! Ready for next focus block.";
        commitSnapshot({
          ...snap,
          phase: "work",
          status: "idle",
          plannedSeconds: nextPlanned,
          elapsedSeconds: 0,
          remainingSeconds: nextPlanned,
          overtimeSeconds: 0,
          lastCompletionBanner: banner,
        });
        dispatchBrowserNotification(cfg, "SOURAI Focus Timer", banner);
        return;
      }

      if (snap.mode === "office_50_10") {
        completingRef.current = true;
        const breakSeconds = breakMinutes * 60;
        accumulatedMsRef.current = 0;
        segmentStartMsRef.current = Date.now();
        startedAtIsoRef.current = endedAt;

        commitSnapshot({
          ...snap,
          phase: "break",
          status: "running",
          plannedSeconds: breakSeconds,
          elapsedSeconds: 0,
          remainingSeconds: breakSeconds,
          overtimeSeconds: 0,
          lastCompletionBanner: "Office work block complete! Break started.",
        });
        dispatchBrowserNotification(
          cfg,
          "SOURAI Office 50-10",
          `${workMinutes}-minute work block complete! Enjoy a ${breakMinutes}-minute break.`
        );
        void persistFocusSession({
          mode: "office_50_10",
          label: snap.label,
          task_id: snap.linkedTaskId,
          goal_id: snap.linkedGoalId,
          planned_minutes: workMinutes,
          actual_minutes: workMinutes,
          actual_seconds: workMinutes * 60,
          is_office_cycle: true,
          status: "completed",
          session_date: sessionDate,
          started_at: startedAt,
          ended_at: endedAt,
          break_minutes: breakMinutes,
        });
        return;
      }

      if (snap.mode === "pomodoro") {
        completingRef.current = true;
        const plannedMins = Math.round(snap.plannedSeconds / 60);
        accumulatedMsRef.current = 0;
        segmentStartMsRef.current = Date.now();
        startedAtIsoRef.current = endedAt;

        commitSnapshot({
          ...snap,
          phase: "break",
          status: "running",
          plannedSeconds: POMODORO_BREAK_SECONDS,
          elapsedSeconds: 0,
          remainingSeconds: POMODORO_BREAK_SECONDS,
          overtimeSeconds: 0,
          lastCompletionBanner: "Pomodoro complete! 5-minute break started.",
        });
        dispatchBrowserNotification(
          cfg,
          "SOURAI Pomodoro",
          "25-minute Pomodoro complete! Time for a 5-minute break."
        );
        void persistFocusSession({
          mode: "pomodoro",
          label: snap.label,
          task_id: snap.linkedTaskId,
          goal_id: snap.linkedGoalId,
          planned_minutes: plannedMins,
          actual_minutes: plannedMins,
          actual_seconds: snap.plannedSeconds,
          is_office_cycle: false,
          status: "completed",
          session_date: sessionDate,
          started_at: startedAt,
          ended_at: endedAt,
          break_minutes: 5,
        });
        return;
      }

      if (snap.mode === "custom") {
        completingRef.current = true;
        resetTimingRefs();
        const plannedMins = Math.round(snap.plannedSeconds / 60);
        const banner = `Custom ${plannedMins}m focus session complete!`;
        commitSnapshot({
          ...snap,
          phase: "work",
          status: "idle",
          elapsedSeconds: 0,
          remainingSeconds: snap.plannedSeconds,
          overtimeSeconds: 0,
          lastCompletionBanner: banner,
        });
        dispatchBrowserNotification(cfg, "SOURAI Focus Timer", banner);
        void persistFocusSession({
          mode: "custom",
          label: snap.label,
          task_id: snap.linkedTaskId,
          goal_id: snap.linkedGoalId,
          planned_minutes: plannedMins,
          actual_minutes: plannedMins,
          actual_seconds: snap.plannedSeconds,
          is_office_cycle: false,
          status: "completed",
          session_date: sessionDate,
          started_at: startedAt,
          ended_at: endedAt,
          break_minutes: 0,
        });
      }
    },
    [commitSnapshot, persistFocusSession, resetTimingRefs]
  );

  const tick = useCallback(() => {
    const snap = snapshotRef.current;
    if (snap.status !== "running" && snap.status !== "overtime") {
      return;
    }

    const elapsed = getCurrentElapsedSeconds();

    if (snap.mode === "stopwatch") {
      if (elapsed !== snap.elapsedSeconds) {
        commitSnapshot({
          ...snap,
          elapsedSeconds: elapsed,
          remainingSeconds: 0,
          overtimeSeconds: 0,
        });
        if (
          snap.phase === "work" &&
          elapsed - lastDbSyncedSecondRef.current >= DB_SYNC_INTERVAL_SECONDS
        ) {
          void syncActiveDbSeconds(elapsed);
        }
      }
      return;
    }

    if (snap.mode === "sprint_50" && snap.phase === "work") {
      if (elapsed >= snap.plannedSeconds) {
        const overtime = elapsed - snap.plannedSeconds;
        if (
          snap.status !== "overtime" ||
          elapsed !== snap.elapsedSeconds ||
          overtime !== snap.overtimeSeconds
        ) {
          commitSnapshot({
            ...snap,
            status: "overtime",
            elapsedSeconds: elapsed,
            remainingSeconds: 0,
            overtimeSeconds: overtime,
          });
          if (
            elapsed - lastDbSyncedSecondRef.current >= DB_SYNC_INTERVAL_SECONDS
          ) {
            void syncActiveDbSeconds(elapsed);
          }
        }
        return;
      }
    } else if (elapsed >= snap.plannedSeconds) {
      handleNaturalCompletion(snap);
      return;
    }

    const remaining = Math.max(0, snap.plannedSeconds - elapsed);
    if (
      elapsed !== snap.elapsedSeconds ||
      remaining !== snap.remainingSeconds
    ) {
      commitSnapshot({
        ...snap,
        elapsedSeconds: elapsed,
        remainingSeconds: remaining,
        overtimeSeconds: 0,
      });
      if (
        snap.phase === "work" &&
        elapsed - lastDbSyncedSecondRef.current >= DB_SYNC_INTERVAL_SECONDS
      ) {
        void syncActiveDbSeconds(elapsed);
      }
    }
  }, [
    commitSnapshot,
    getCurrentElapsedSeconds,
    handleNaturalCompletion,
    syncActiveDbSeconds,
  ]);

  // Freeze active timer as paused in localStorage & keepalive-PATCH SQLite on tab close/reload.
  useEffect(() => {
    const persistPausedOnExit = () => {
      const snap = snapshotRef.current;
      if (snap.status !== "running" && snap.status !== "overtime") {
        saveLocalState(snap);
        return;
      }
      const elapsed = getCurrentElapsedSeconds();
      const remaining =
        snap.mode === "stopwatch"
          ? 0
          : Math.max(0, snap.plannedSeconds - elapsed);
      const overtime =
        snap.mode === "sprint_50" &&
        snap.phase === "work" &&
        elapsed > snap.plannedSeconds
          ? elapsed - snap.plannedSeconds
          : 0;
      writePersistedTimerState({
        snapshot: {
          ...snap,
          status: "paused",
          elapsedSeconds: elapsed,
          remainingSeconds: remaining,
          overtimeSeconds: overtime,
        },
        activeSessionId: activeSessionIdRef.current,
        startedAtIso: startedAtIsoRef.current,
        savedAtMs: Date.now(),
      });
      const activeId = activeSessionIdRef.current;
      if (activeId !== null && snap.phase === "work") {
        try {
          void fetch(`/api/focus-sessions/${activeId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ actual_seconds: elapsed }),
            keepalive: true,
          });
        } catch {
          // Ignore unload fetch failure; localStorage holds exact snapshot.
        }
      }
    };
    window.addEventListener("pagehide", persistPausedOnExit);
    window.addEventListener("beforeunload", persistPausedOnExit);
    return () => {
      window.removeEventListener("pagehide", persistPausedOnExit);
      window.removeEventListener("beforeunload", persistPausedOnExit);
    };
  }, [getCurrentElapsedSeconds, saveLocalState]);

  useEffect(() => {
    if (snapshot.status !== "running" && snapshot.status !== "overtime") {
      return;
    }
    const intervalId = window.setInterval(tick, 250);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        tick();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [snapshot.status, tick]);

  const selectMode = useCallback(
    (mode: FocusSessionMode) => {
      const snap = snapshotRef.current;
      if (activeSessionIdRef.current !== null) {
        void discardActiveDbSession();
      }
      resetTimingRefs();
      const planned = getPlannedSecondsFor(
        mode,
        "work",
        snap.customMinutes,
        settingsRef.current
      );
      commitSnapshot({
        ...snap,
        mode,
        phase: "work",
        status: "idle",
        plannedSeconds: planned,
        elapsedSeconds: 0,
        remainingSeconds: planned,
        overtimeSeconds: 0,
        lastCompletionBanner: null,
      });
    },
    [commitSnapshot, discardActiveDbSession, resetTimingRefs]
  );

  const setCustomMinutes = useCallback(
    (mins: number) => {
      const clamped = clampCustomMinutes(mins);
      const snap = snapshotRef.current;
      if (snap.mode === "custom" && snap.status === "idle") {
        const planned = clamped * 60;
        commitSnapshot({
          ...snap,
          customMinutes: clamped,
          plannedSeconds: planned,
          remainingSeconds: planned,
          elapsedSeconds: 0,
          overtimeSeconds: 0,
        });
      } else {
        commitSnapshot({
          ...snap,
          customMinutes: clamped,
        });
      }
    },
    [commitSnapshot]
  );

  const setLabel = useCallback(
    (label: string) => {
      commitSnapshot({ ...snapshotRef.current, label });
    },
    [commitSnapshot]
  );

  const setLinkedTaskId = useCallback(
    (linkedTaskId: number | null) => {
      commitSnapshot({ ...snapshotRef.current, linkedTaskId });
    },
    [commitSnapshot]
  );

  const setLinkedGoalId = useCallback(
    (linkedGoalId: number | null) => {
      commitSnapshot({ ...snapshotRef.current, linkedGoalId });
    },
    [commitSnapshot]
  );

  const resume = useCallback(() => {
    const snap = snapshotRef.current;
    if (snap.status !== "paused") {
      return;
    }
    const elapsed = getCurrentElapsedSeconds();
    segmentStartMsRef.current = Date.now();
    const isOvertime =
      snap.mode === "sprint_50" &&
      snap.phase === "work" &&
      elapsed >= snap.plannedSeconds;
    commitSnapshot({
      ...snap,
      status: isOvertime ? "overtime" : "running",
      elapsedSeconds: elapsed,
      remainingSeconds:
        snap.mode === "stopwatch"
          ? 0
          : Math.max(0, snap.plannedSeconds - elapsed),
      overtimeSeconds: isOvertime ? elapsed - snap.plannedSeconds : 0,
    });
  }, [commitSnapshot, getCurrentElapsedSeconds]);

  const start = useCallback(() => {
    const snap = snapshotRef.current;
    if (snap.status === "running" || snap.status === "overtime") {
      return;
    }
    if (snap.status === "paused") {
      resume();
      return;
    }
    const planned = getPlannedSecondsFor(
      snap.mode,
      snap.phase,
      snap.customMinutes,
      settingsRef.current
    );
    const startedAt = new Date().toISOString();
    accumulatedMsRef.current = 0;
    segmentStartMsRef.current = Date.now();
    startedAtIsoRef.current = startedAt;
    const nextSnap: TimerSnapshot = {
      ...snap,
      status: "running",
      plannedSeconds: planned,
      elapsedSeconds: 0,
      remainingSeconds: planned,
      overtimeSeconds: 0,
      lastCompletionBanner: null,
    };
    commitSnapshot(nextSnap);
    if (snap.phase === "work") {
      void discardActiveDbSession().then(() => {
        createActiveDbSession(nextSnap, startedAt);
      });
    }
  }, [
    commitSnapshot,
    createActiveDbSession,
    discardActiveDbSession,
    resume,
  ]);

  const pause = useCallback(() => {
    const snap = snapshotRef.current;
    if (snap.status !== "running" && snap.status !== "overtime") {
      return;
    }
    if (segmentStartMsRef.current !== null) {
      accumulatedMsRef.current += Math.max(
        0,
        Date.now() - segmentStartMsRef.current
      );
      segmentStartMsRef.current = null;
    }
    const elapsed = getCurrentElapsedSeconds();
    const isOvertime =
      snap.mode === "sprint_50" &&
      snap.phase === "work" &&
      elapsed >= snap.plannedSeconds;
    commitSnapshot({
      ...snap,
      status: "paused",
      elapsedSeconds: elapsed,
      remainingSeconds:
        snap.mode === "stopwatch"
          ? 0
          : Math.max(0, snap.plannedSeconds - elapsed),
      overtimeSeconds: isOvertime ? elapsed - snap.plannedSeconds : 0,
    });
    if (snap.phase === "work") {
      void syncActiveDbSeconds(elapsed);
    }
  }, [commitSnapshot, getCurrentElapsedSeconds, syncActiveDbSeconds]);

  const reset = useCallback(() => {
    const snap = snapshotRef.current;
    if (activeSessionIdRef.current !== null) {
      void discardActiveDbSession();
    }
    resetTimingRefs();
    const planned =
      snap.mode === "sprint_50" && snap.plannedSeconds > 0
        ? snap.plannedSeconds
        : getPlannedSecondsFor(
            snap.mode,
            "work",
            snap.customMinutes,
            settingsRef.current
          );
    commitSnapshot({
      ...snap,
      phase: "work",
      status: "idle",
      plannedSeconds: planned,
      elapsedSeconds: 0,
      remainingSeconds: planned,
      overtimeSeconds: 0,
    });
  }, [commitSnapshot, discardActiveDbSession, resetTimingRefs]);

  const skipBreak = useCallback(() => {
    const snap = snapshotRef.current;
    if (snap.phase !== "break") {
      return;
    }
    resetTimingRefs();
    const planned = getPlannedSecondsFor(
      snap.mode,
      "work",
      snap.customMinutes,
      settingsRef.current
    );
    commitSnapshot({
      ...snap,
      phase: "work",
      status: "idle",
      plannedSeconds: planned,
      elapsedSeconds: 0,
      remainingSeconds: planned,
      overtimeSeconds: 0,
      lastCompletionBanner: "Break skipped. Ready for next focus block.",
    });
  }, [commitSnapshot, resetTimingRefs]);

  const completeNow = useCallback(
    async (opts?: {
      markTaskCompleted?: boolean;
      markGoalCompleted?: boolean;
    }) => {
      const snap = snapshotRef.current;
      if (snap.phase === "break") {
        skipBreak();
        return;
      }
      if (completingRef.current) {
        return;
      }

      const elapsed = getCurrentElapsedSeconds();
      if (snap.status === "idle" && elapsed === 0) {
        return;
      }

      const cfg = settingsRef.current;
      const startedAt = startedAtIsoRef.current ?? new Date().toISOString();
      const endedAt = new Date().toISOString();
      const sessionDate = getLocalDateIso();
      const resetPlanned = getPlannedSecondsFor(
        snap.mode,
        "work",
        snap.customMinutes,
        cfg
      );

      if (snap.mode === "sprint_50") {
        if (elapsed <= 0) {
          reset();
          return;
        }
        completingRef.current = true;
        const sprintPlanned =
          snap.plannedSeconds > 0 ? snap.plannedSeconds : SPRINT_50_SECONDS;
        const beatTimebox = elapsed <= sprintPlanned;
        const plannedMins = Math.max(1, Math.round(sprintPlanned / 60));
        const shouldMarkTask =
          (opts?.markTaskCompleted ?? true) && snap.linkedTaskId !== null;
        const shouldMarkGoal =
          Boolean(opts?.markGoalCompleted) && snap.linkedGoalId !== null;
        const banner = shouldMarkGoal
          ? beatTimebox
            ? `Beat the ${plannedMins}m clock! Goal completed & sprint logged.`
            : "Goal completed in overtime and sprint logged."
          : beatTimebox
            ? `Beat the ${plannedMins}m clock! Sprint logged.`
            : "Completed in overtime and sprint logged.";

        resetTimingRefs();
        commitSnapshot({
          ...snap,
          phase: "work",
          status: "idle",
          plannedSeconds: SPRINT_50_SECONDS,
          elapsedSeconds: 0,
          remainingSeconds: SPRINT_50_SECONDS,
          overtimeSeconds: 0,
          lastCompletionBanner: banner,
        });

        await persistFocusSession({
          mode: "sprint_50",
          label: snap.label,
          task_id: snap.linkedTaskId,
          goal_id: snap.linkedGoalId,
          planned_minutes: plannedMins,
          actual_minutes: Math.round(elapsed / 60),
          actual_seconds: elapsed,
          is_office_cycle: false,
          beat_timebox: beatTimebox,
          status: "completed",
          session_date: sessionDate,
          started_at: startedAt,
          ended_at: endedAt,
          break_minutes: 0,
          mark_task_completed: shouldMarkTask,
          ...(shouldMarkGoal ? { mark_goal_completed: true } : {}),
        });
        return;
      }

      if (snap.mode === "stopwatch") {
        if (elapsed < 1) {
          reset();
          return;
        }
        completingRef.current = true;
        const shouldMarkTask =
          Boolean(opts?.markTaskCompleted) && snap.linkedTaskId !== null;

        resetTimingRefs();
        commitSnapshot({
          ...snap,
          phase: "work",
          status: "idle",
          plannedSeconds: 0,
          elapsedSeconds: 0,
          remainingSeconds: 0,
          overtimeSeconds: 0,
          lastCompletionBanner: `Stopwatch session (${Math.max(1, Math.round(elapsed / 60))}m) logged.`,
        });

        await persistFocusSession({
          mode: "stopwatch",
          label: snap.label,
          task_id: snap.linkedTaskId,
          goal_id: snap.linkedGoalId,
          planned_minutes: 0,
          actual_minutes: Math.round(elapsed / 60),
          actual_seconds: elapsed,
          is_office_cycle: false,
          status: "completed",
          session_date: sessionDate,
          started_at: startedAt,
          ended_at: endedAt,
          break_minutes: 0,
          mark_task_completed: shouldMarkTask,
        });
        return;
      }

      const isFullCompletion = elapsed >= snap.plannedSeconds;
      if (!isFullCompletion && elapsed < 60) {
        if (activeSessionIdRef.current !== null) {
          void discardActiveDbSession();
        }
        resetTimingRefs();
        commitSnapshot({
          ...snap,
          phase: "work",
          status: "idle",
          plannedSeconds: resetPlanned,
          elapsedSeconds: 0,
          remainingSeconds: resetPlanned,
          overtimeSeconds: 0,
          lastCompletionBanner:
            "Session stopped before 1 minute (not logged).",
        });
        return;
      }

      completingRef.current = true;
      const sessionStatus = isFullCompletion ? "completed" : "interrupted";
      const shouldMarkTask =
        sessionStatus === "completed" &&
        Boolean(opts?.markTaskCompleted) &&
        snap.linkedTaskId !== null;
      const plannedMins = Math.round(snap.plannedSeconds / 60);
      const loggedMins = Math.max(1, Math.round(elapsed / 60));

      resetTimingRefs();
      commitSnapshot({
        ...snap,
        phase: "work",
        status: "idle",
        plannedSeconds: resetPlanned,
        elapsedSeconds: 0,
        remainingSeconds: resetPlanned,
        overtimeSeconds: 0,
        lastCompletionBanner:
          sessionStatus === "completed"
            ? `Focus session (${loggedMins}m) completed and logged.`
            : `Partial session (${loggedMins}m) logged as interrupted.`,
      });

      await persistFocusSession({
        mode: snap.mode,
        label: snap.label,
        task_id: snap.linkedTaskId,
        goal_id: snap.linkedGoalId,
        planned_minutes: plannedMins,
        actual_minutes: Math.round(elapsed / 60),
        actual_seconds: elapsed,
        is_office_cycle: snap.mode === "office_50_10",
        status: sessionStatus,
        session_date: sessionDate,
        started_at: startedAt,
        ended_at: endedAt,
        break_minutes: 0,
        mark_task_completed: shouldMarkTask,
      });
    },
    [
      commitSnapshot,
      discardActiveDbSession,
      getCurrentElapsedSeconds,
      persistFocusSession,
      reset,
      resetTimingRefs,
      skipBreak,
    ]
  );

  const startOfficeCycle = useCallback(() => {
    const snap = snapshotRef.current;
    const planned = getPlannedSecondsFor(
      "office_50_10",
      "work",
      snap.customMinutes,
      settingsRef.current
    );
    const startedAt = new Date().toISOString();
    accumulatedMsRef.current = 0;
    segmentStartMsRef.current = Date.now();
    startedAtIsoRef.current = startedAt;
    const nextSnap: TimerSnapshot = {
      ...snap,
      mode: "office_50_10",
      phase: "work",
      status: "running",
      plannedSeconds: planned,
      elapsedSeconds: 0,
      remainingSeconds: planned,
      overtimeSeconds: 0,
      lastCompletionBanner: null,
    };
    commitSnapshot(nextSnap);
    void discardActiveDbSession().then(() => {
      createActiveDbSession(nextSnap, startedAt);
    });
  }, [commitSnapshot, createActiveDbSession, discardActiveDbSession]);

  const startTaskSprint = useCallback(
    (task: Task) => {
      const snap = snapshotRef.current;
      const sprintSeconds =
        task.timebox_minutes && task.timebox_minutes > 0
          ? task.timebox_minutes * 60
          : SPRINT_50_SECONDS;
      const startedAt = new Date().toISOString();
      accumulatedMsRef.current = 0;
      segmentStartMsRef.current = Date.now();
      startedAtIsoRef.current = startedAt;
      const nextSnap: TimerSnapshot = {
        ...snap,
        mode: "sprint_50",
        phase: "work",
        status: "running",
        plannedSeconds: sprintSeconds,
        elapsedSeconds: 0,
        remainingSeconds: sprintSeconds,
        overtimeSeconds: 0,
        label: task.title,
        linkedTaskId: task.id,
        linkedGoalId: task.goal_id,
        lastCompletionBanner: null,
      };
      commitSnapshot(nextSnap);
      void discardActiveDbSession().then(() => {
        createActiveDbSession(nextSnap, startedAt);
      });
    },
    [commitSnapshot, createActiveDbSession, discardActiveDbSession]
  );

  const startTaskFocus = useCallback(
    (task: Task) => {
      if (task.is_sprint_50 || task.timebox_minutes === 50) {
        startTaskSprint(task);
        return;
      }
      const snap = snapshotRef.current;
      const nextMode: FocusSessionMode =
        snap.mode === "office_50_10" ? "office_50_10" : "pomodoro";
      const planned = getPlannedSecondsFor(
        nextMode,
        "work",
        snap.customMinutes,
        settingsRef.current
      );
      const startedAt = new Date().toISOString();
      accumulatedMsRef.current = 0;
      segmentStartMsRef.current = Date.now();
      startedAtIsoRef.current = startedAt;
      const nextSnap: TimerSnapshot = {
        ...snap,
        mode: nextMode,
        phase: "work",
        status: "running",
        plannedSeconds: planned,
        elapsedSeconds: 0,
        remainingSeconds: planned,
        overtimeSeconds: 0,
        label: task.title,
        linkedTaskId: task.id,
        linkedGoalId: task.goal_id,
        lastCompletionBanner: null,
      };
      commitSnapshot(nextSnap);
      void discardActiveDbSession().then(() => {
        createActiveDbSession(nextSnap, startedAt);
      });
    },
    [commitSnapshot, createActiveDbSession, discardActiveDbSession, startTaskSprint]
  );

  const startGoalSprint = useCallback(
    (goal: GoalSummary, milestoneTitle?: string) => {
      const snap = snapshotRef.current;
      const sprintSeconds =
        goal.timebox_minutes && goal.timebox_minutes > 0
          ? goal.timebox_minutes * 60
          : SPRINT_50_SECONDS;
      const cleanMilestone = milestoneTitle?.trim();
      const label = cleanMilestone
        ? `${goal.title}: ${cleanMilestone}`
        : goal.title;
      const startedAt = new Date().toISOString();
      accumulatedMsRef.current = 0;
      segmentStartMsRef.current = Date.now();
      startedAtIsoRef.current = startedAt;
      const nextSnap: TimerSnapshot = {
        ...snap,
        mode: "sprint_50",
        phase: "work",
        status: "running",
        plannedSeconds: sprintSeconds,
        elapsedSeconds: 0,
        remainingSeconds: sprintSeconds,
        overtimeSeconds: 0,
        label,
        linkedTaskId: null,
        linkedGoalId: goal.id,
        lastCompletionBanner: null,
      };
      commitSnapshot(nextSnap);
      void discardActiveDbSession().then(() => {
        createActiveDbSession(nextSnap, startedAt);
      });
    },
    [commitSnapshot, createActiveDbSession, discardActiveDbSession]
  );

  const startGoalFocus = useCallback(
    (goal: GoalSummary, milestoneTitle?: string) => {
      if (goal.is_sprint_50 || goal.timebox_minutes === 50) {
        startGoalSprint(goal, milestoneTitle);
        return;
      }
      const snap = snapshotRef.current;
      const nextMode: FocusSessionMode =
        snap.mode === "office_50_10" ? "office_50_10" : "pomodoro";
      const planned = getPlannedSecondsFor(
        nextMode,
        "work",
        snap.customMinutes,
        settingsRef.current
      );
      const cleanMilestone = milestoneTitle?.trim();
      const label = cleanMilestone
        ? `${goal.title}: ${cleanMilestone}`
        : goal.title;
      const startedAt = new Date().toISOString();
      accumulatedMsRef.current = 0;
      segmentStartMsRef.current = Date.now();
      startedAtIsoRef.current = startedAt;
      const nextSnap: TimerSnapshot = {
        ...snap,
        mode: nextMode,
        phase: "work",
        status: "running",
        plannedSeconds: planned,
        elapsedSeconds: 0,
        remainingSeconds: planned,
        overtimeSeconds: 0,
        label,
        linkedTaskId: null,
        linkedGoalId: goal.id,
        lastCompletionBanner: null,
      };
      commitSnapshot(nextSnap);
      void discardActiveDbSession().then(() => {
        createActiveDbSession(nextSnap, startedAt);
      });
    },
    [commitSnapshot, createActiveDbSession, discardActiveDbSession, startGoalSprint]
  );

  const dismissBanner = useCallback(() => {
    commitSnapshot({ ...snapshotRef.current, lastCompletionBanner: null });
  }, [commitSnapshot]);

  const requestNotificationPermission =
    useCallback(async (): Promise<NotificationPermissionState> => {
      if (typeof window === "undefined" || !("Notification" in window)) {
        setNotificationPermission("unsupported");
        return "unsupported";
      }
      try {
        const permission = await window.Notification.requestPermission();
        setNotificationPermission(permission);
        return permission;
      } catch {
        const current = readNotificationPermission();
        setNotificationPermission(current);
        return current;
      }
    }, []);

  return {
    mode: snapshot.mode,
    phase: snapshot.phase,
    status: snapshot.status,
    plannedSeconds: snapshot.plannedSeconds,
    elapsedSeconds: snapshot.elapsedSeconds,
    remainingSeconds: snapshot.remainingSeconds,
    overtimeSeconds: snapshot.overtimeSeconds,
    label: snapshot.label,
    linkedTaskId: snapshot.linkedTaskId,
    linkedGoalId: snapshot.linkedGoalId,
    customMinutes: snapshot.customMinutes,
    saving,
    lastCompletionBanner: snapshot.lastCompletionBanner,
    notificationPermission,
    selectMode,
    setCustomMinutes,
    setLabel,
    setLinkedTaskId,
    setLinkedGoalId,
    start,
    pause,
    resume,
    reset,
    completeNow,
    startOfficeCycle,
    startTaskSprint,
    startTaskFocus,
    startGoalSprint,
    startGoalFocus,
    skipBreak,
    dismissBanner,
    requestNotificationPermission,
  };
}
