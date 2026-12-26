import type {
  BackupTableName,
  BookShelfStatus,
  FocusSessionMode,
  FocusSessionStatus,
  GoalStatus,
  HabitLogStatus,
  HabitTimeOfDay,
  TaskPriority,
  ThemeMode,
  WantPriority,
  WantStatus,
} from "../types/sourai";

export const BROWSER_DB_NAME = "sourai_local_db";
export const BROWSER_DB_VERSION = 1;
export const BROWSER_SNAPSHOT_KEY = "snapshot";
export const BROWSER_SCHEMA_VERSION = 4;

export const BACKUP_TABLES: readonly BackupTableName[] = [
  "settings",
  "pillars",
  "goals",
  "milestones",
  "tasks",
  "habits",
  "habit_logs",
  "focus_sessions",
  "books",
  "book_logs",
  "wants",
  "daily_checkins",
] as const;

export interface SettingsRow {
  id: number;
  app_name: string;
  theme: ThemeMode;
  accent_color: string;
  sidebar_collapsed: number;
  office_target_hours: number;
  office_work_minutes: number;
  office_break_minutes: number;
  office_notifications_enabled: number;
  created_at: string;
  updated_at: string;
}

export interface PillarRow {
  id: number;
  name: string;
  slug: string;
  color: string;
  icon: string;
  sort_order: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface GoalRow {
  id: number;
  title: string;
  description: string;
  pillar_id: number | null;
  status: GoalStatus;
  target_date: string | null;
  estimated_minutes: number | null;
  timebox_minutes: number | null;
  beat_timebox: number;
  progress_override: number | null;
  metric_current: number | null;
  metric_target: number | null;
  metric_unit: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MilestoneRow {
  id: number;
  goal_id: number;
  title: string;
  is_completed: number;
  sort_order: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskRow {
  id: number;
  title: string;
  notes: string;
  pillar_id: number | null;
  goal_id: number | null;
  priority: TaskPriority;
  due_date: string | null;
  scheduled_date: string | null;
  estimated_minutes: number | null;
  timebox_minutes: number | null;
  beat_timebox: number;
  is_completed: number;
  completed_date: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface HabitRow {
  id: number;
  title: string;
  description: string;
  pillar_id: number | null;
  time_of_day: HabitTimeOfDay;
  weekly_target: number;
  streak_freezes: number;
  is_grooming: number;
  is_active: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface HabitLogRow {
  id: number;
  habit_id: number;
  log_date: string;
  status: HabitLogStatus;
  note: string;
  created_at: string;
}

export interface FocusSessionRow {
  id: number;
  mode: FocusSessionMode;
  label: string;
  task_id: number | null;
  goal_id: number | null;
  planned_minutes: number;
  actual_minutes: number;
  actual_seconds: number;
  is_office_cycle: number;
  office_cycle_number: number | null;
  beat_timebox: number;
  status: FocusSessionStatus;
  session_date: string;
  started_at: string;
  ended_at: string | null;
  notes: string;
  break_minutes: number;
}

export interface BookRow {
  id: number;
  title: string;
  author: string;
  status: BookShelfStatus;
  total_pages: number;
  current_page: number;
  pillar_id: number | null;
  cover_color: string;
  rating: number | null;
  takeaways: string;
  started_date: string | null;
  completed_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookLogRow {
  id: number;
  book_id: number;
  log_date: string;
  pages_read: number;
  page_after: number;
  note: string;
  created_at: string;
}

export interface WantRow {
  id: number;
  title: string;
  category: string;
  pillar_id: number | null;
  estimated_cost: number | null;
  currency: string;
  priority: WantPriority;
  why_note: string;
  cooling_off_date: string | null;
  status: WantStatus;
  reward_goal_id: number | null;
  purchased_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface DailyCheckinRow {
  id: number;
  checkin_date: string;
  mood_score: number;
  energy_score: number;
  reflection: string;
  created_at: string;
  updated_at: string;
}

export interface BrowserDbState {
  schema_version: number;
  settings: SettingsRow[];
  pillars: PillarRow[];
  goals: GoalRow[];
  milestones: MilestoneRow[];
  tasks: TaskRow[];
  habits: HabitRow[];
  habit_logs: HabitLogRow[];
  focus_sessions: FocusSessionRow[];
  books: BookRow[];
  book_logs: BookLogRow[];
  wants: WantRow[];
  daily_checkins: DailyCheckinRow[];
  next_ids: Record<BackupTableName, number>;
}

const DEFAULT_PILLARS: ReadonlyArray<
  readonly [string, string, string, string, number]
> = [
  ["Self-Grooming & Style", "self-grooming-style", "#10b981", "sparkles", 1],
  ["Health & Fitness", "health-fitness", "#f43f5e", "heart-pulse", 2],
  ["Mind & Reading", "mind-reading", "#6366f1", "book-open", 3],
  ["Work & Focus", "work-focus", "#f59e0b", "timer", 4],
  ["Environment & Lifestyle", "environment-lifestyle", "#06b6d4", "home", 5],
];

export function utcNowIso(): string {
  return new Date().toISOString();
}

export function localTodayIso(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isValidIsoDate(raw: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [y, m, d] = raw.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function addDaysIso(dateIso: string, days: number): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function diffDaysIso(startIso: string, endIso: string): number {
  const [sy, sm, sd] = startIso.split("-").map(Number);
  const [ey, em, ed] = endIso.split("-").map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  return Math.round((endMs - startMs) / 86_400_000);
}

export function isoWeekdayMonZero(dateIso: string): number {
  const [y, m, d] = dateIso.split("-").map(Number);
  const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 6) % 7; // 0=Mon..6=Sun
}

export function weekBoundsIso(dateIso: string): [string, string] {
  const offset = isoWeekdayMonZero(dateIso);
  const start = addDaysIso(dateIso, -offset);
  const end = addDaysIso(start, 6);
  return [start, end];
}

export function weekdayShortLabel(dateIso: string): string {
  const labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return labels[isoWeekdayMonZero(dateIso)] ?? "Mon";
}

export function monthShortLabel(month: number): string {
  const labels = [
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
  ];
  return labels[month - 1] ?? "";
}

export function slugify(text: string): string {
  const cleaned = text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "pillar";
}

export function createInitialBrowserDbState(): BrowserDbState {
  const now = utcNowIso();
  const pillars: PillarRow[] = DEFAULT_PILLARS.map(
    ([name, slug, color, icon, sort_order], idx) => ({
      id: idx + 1,
      name,
      slug,
      color,
      icon,
      sort_order,
      is_active: 1,
      created_at: now,
      updated_at: now,
    })
  );

  return {
    schema_version: BROWSER_SCHEMA_VERSION,
    settings: [
      {
        id: 1,
        app_name: "SOURAI",
        theme: "dark",
        accent_color: "#6366f1",
        sidebar_collapsed: 0,
        office_target_hours: 5,
        office_work_minutes: 50,
        office_break_minutes: 10,
        office_notifications_enabled: 1,
        created_at: now,
        updated_at: now,
      },
    ],
    pillars,
    goals: [],
    milestones: [],
    tasks: [],
    habits: [],
    habit_logs: [],
    focus_sessions: [],
    books: [],
    book_logs: [],
    wants: [],
    daily_checkins: [],
    next_ids: {
      settings: 2,
      pillars: pillars.length + 1,
      goals: 1,
      milestones: 1,
      tasks: 1,
      habits: 1,
      habit_logs: 1,
      focus_sessions: 1,
      books: 1,
      book_logs: 1,
      wants: 1,
      daily_checkins: 1,
    },
  };
}

export function recomputeNextIds(state: BrowserDbState): void {
  for (const table of BACKUP_TABLES) {
    const rows = state[table] as Array<{ id?: number }>;
    let maxId = 0;
    for (const row of rows) {
      if (typeof row.id === "number" && row.id > maxId) {
        maxId = row.id;
      }
    }
    state.next_ids[table] = maxId + 1;
  }
}

export function allocId(state: BrowserDbState, table: BackupTableName): number {
  const next = state.next_ids[table] ?? 1;
  state.next_ids[table] = next + 1;
  return next;
}

let memoryFallbackState: BrowserDbState | null = null;
let cachedState: BrowserDbState | null = null;
let mutationQueue: Promise<unknown> = Promise.resolve();

function cloneState(state: BrowserDbState): BrowserDbState {
  return JSON.parse(JSON.stringify(state)) as BrowserDbState;
}

function openIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(BROWSER_DB_NAME, BROWSER_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("state")) {
        db.createObjectStore("state");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

async function idbReadState(): Promise<BrowserDbState | null> {
  try {
    const db = await openIndexedDb();
    return await new Promise<BrowserDbState | null>((resolve, reject) => {
      const tx = db.transaction("state", "readonly");
      const store = tx.objectStore("state");
      const req = store.get(BROWSER_SNAPSHOT_KEY);
      req.onsuccess = () => {
        resolve((req.result as BrowserDbState | undefined) ?? null);
      };
      req.onerror = () =>
        reject(req.error ?? new Error("IndexedDB read failed"));
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    });
  } catch {
    return memoryFallbackState ? cloneState(memoryFallbackState) : null;
  }
}

async function idbWriteState(state: BrowserDbState): Promise<void> {
  memoryFallbackState = cloneState(state);
  try {
    const db = await openIndexedDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("state", "readwrite");
      const store = tx.objectStore("state");
      store.put(state, BROWSER_SNAPSHOT_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error("IndexedDB write failed"));
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error("IndexedDB write aborted"));
      };
    });
  } catch {
    // Fallback already persisted to memoryFallbackState
  }
}

async function ensureLoaded(): Promise<BrowserDbState> {
  if (cachedState) return cachedState;
  const stored = await idbReadState();
  if (stored && typeof stored === "object" && Array.isArray(stored.pillars)) {
    const hydrated = cloneState(stored);
    if (!hydrated.next_ids) {
      hydrated.next_ids = createInitialBrowserDbState().next_ids;
      recomputeNextIds(hydrated);
    }
    if (!hydrated.settings || hydrated.settings.length === 0) {
      hydrated.settings = createInitialBrowserDbState().settings;
    }
    cachedState = hydrated;
    return cachedState;
  }
  const initial = createInitialBrowserDbState();
  cachedState = initial;
  await idbWriteState(initial);
  return cachedState;
}

export async function readBrowserDb<T>(
  reader: (state: BrowserDbState) => T
): Promise<T> {
  const run = mutationQueue.then(async () => {
    const state = await ensureLoaded();
    return reader(state);
  });
  mutationQueue = run.catch(() => undefined);
  return run;
}

export async function mutateBrowserDb<T>(
  mutator: (state: BrowserDbState) => T
): Promise<T> {
  const run = mutationQueue.then(async () => {
    const current = await ensureLoaded();
    const draft = cloneState(current);
    const result = mutator(draft);
    await idbWriteState(draft);
    cachedState = draft;
    return result;
  });
  mutationQueue = run.catch(() => undefined);
  return run;
}
