import type {
  AnalyticsRange,
  AnalyticsResponseByRange,
  BackupImportResult,
  BackupSnapshot,
  BackupValidationResult,
  Book,
  BookCreate,
  BookFilters,
  BookLog,
  BookProgressPayload,
  BooksSummary,
  BookUpdate,
  CockpitData,
  DailyCheckin,
  DailyCheckinUpsert,
  FocusSession,
  FocusSessionCreate,
  FocusSessionMode,
  FocusSessionMutationResult,
  FocusSessionUpdate,
  Goal,
  GoalCreate,
  GoalFilters,
  GoalStatus,
  GoalUpdate,
  HabitCreate,
  HabitLogPayload,
  HabitsSummary,
  HabitTimeOfDay,
  HabitUpdate,
  HabitWithStats,
  HealthStatus,
  Milestone,
  MilestoneCreate,
  MilestoneUpdate,
  OfficeSummary,
  Pillar,
  PillarCreate,
  PillarUpdate,
  SectionId,
  Settings,
  SettingsUpdate,
  SuggestionItem,
  Task,
  TaskCreate,
  TaskFilters,
  TaskUpdate,
  TemplateApplyPayload,
  TemplateApplyResult,
  TemplatesListResponse,
  ThemeMode,
  Want,
  WantCreate,
  WantFilters,
  WantsSummary,
  WantUpdate,
} from "../types/sourai";

import { ApiError } from "./apiError";
import { browserApi } from "./browserStore";

export { ApiError } from "./apiError";

const DEFAULT_ACCENT_HEX = "#6366f1";
const DEFAULT_ACCENT_RGB = "99 102 241";
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const IS_STATIC_BUILD = import.meta.env.VITE_STATIC_MODE === "1";
let backendProbePromise: Promise<boolean> | null = null;
let lastProbeUsedBrowser = IS_STATIC_BUILD;

async function probeUseBrowserBackend(): Promise<boolean> {
  if (IS_STATIC_BUILD) {
    lastProbeUsedBrowser = true;
    return true;
  }
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    const contentType = res.headers.get("content-type") ?? "";
    if (!res.ok || !contentType.includes("application/json")) {
      lastProbeUsedBrowser = true;
      return true;
    }
    const data = (await res.json()) as { status?: unknown };
    const useBrowser = data?.status !== "ok";
    lastProbeUsedBrowser = useBrowser;
    return useBrowser;
  } catch {
    lastProbeUsedBrowser = true;
    return true;
  }
}

async function shouldUseBrowserBackend(): Promise<boolean> {
  if (IS_STATIC_BUILD) {
    return true;
  }
  if (!backendProbePromise) {
    backendProbePromise = probeUseBrowserBackend();
  }
  return backendProbePromise;
}

export function getLocalDateIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function parseJsonSafely(res: Response): Promise<unknown> {
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return null;
  }
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function buildApiError(status: number, data: unknown): ApiError {
  const errorRecord =
    typeof data === "object" && data !== null
      ? (data as { error?: unknown; message?: unknown })
      : {};
  const message =
    typeof errorRecord.message === "string" && errorRecord.message.trim()
      ? errorRecord.message
      : `Request failed with status ${status}`;
  const code =
    typeof errorRecord.error === "string" ? errorRecord.error : undefined;
  return new ApiError(status, message, code);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Network error";
    throw new ApiError(0, `Unable to reach SOURAI local API (${detail}).`);
  }

  const data = await parseJsonSafely(res);

  if (!res.ok) {
    throw buildApiError(res.status, data);
  }

  return data as T;
}

const remoteApi = {
  getHealth(): Promise<HealthStatus> {
    return request<HealthStatus>("/api/health");
  },

  getSettings(): Promise<Settings> {
    return request<Settings>("/api/settings");
  },

  updateSettings(patch: SettingsUpdate): Promise<Settings> {
    return request<Settings>("/api/settings", {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  async getPillars(includeInactive = false): Promise<Pillar[]> {
    const query = includeInactive ? "?include_inactive=1" : "";
    const res = await request<{ pillars: Pillar[] }>(`/api/pillars${query}`);
    return res.pillars;
  },

  async createPillar(payload: PillarCreate): Promise<Pillar> {
    const res = await request<{ pillar: Pillar }>("/api/pillars", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return res.pillar;
  },

  async updatePillar(id: number, patch: PillarUpdate): Promise<Pillar> {
    const res = await request<{ pillar: Pillar }>(`/api/pillars/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    return res.pillar;
  },

  deletePillar(id: number): Promise<{ deleted: boolean; id: number }> {
    return request<{ deleted: boolean; id: number }>(`/api/pillars/${id}`, {
      method: "DELETE",
    });
  },

  async getSuggestions(
    section: SectionId,
    date: string = getLocalDateIso()
  ): Promise<SuggestionItem[]> {
    const params = new URLSearchParams({ section, date });
    const res = await request<{ section: SectionId; suggestions: SuggestionItem[] }>(
      `/api/suggestions?${params.toString()}`
    );
    return res.suggestions;
  },

  getCockpit(date: string = getLocalDateIso()): Promise<CockpitData> {
    const params = new URLSearchParams({ date });
    return request<CockpitData>(`/api/cockpit?${params.toString()}`);
  },

  async getGoals(
    filters?: GoalStatus | "all" | GoalFilters
  ): Promise<Goal[]> {
    const params = new URLSearchParams();
    if (typeof filters === "string") {
      params.set("status", filters);
    } else if (filters) {
      if (filters.status) {
        params.set("status", filters.status);
      }
      if (filters.pillar_id !== undefined) {
        params.set("pillar_id", String(filters.pillar_id));
      }
      if (filters.sprint_only) {
        params.set("sprint_only", "1");
      }
      if (filters.q !== undefined && filters.q.trim() !== "") {
        params.set("q", filters.q.trim());
      }
      if (filters.date) {
        params.set("date", filters.date);
      }
    }
    const qs = params.toString();
    const res = await request<{ goals: Goal[] }>(
      qs ? `/api/goals?${qs}` : "/api/goals"
    );
    return res.goals;
  },

  async getGoal(id: number, date: string = getLocalDateIso()): Promise<Goal> {
    const params = new URLSearchParams({ date });
    const res = await request<{ goal: Goal }>(
      `/api/goals/${id}?${params.toString()}`
    );
    return res.goal;
  },

  async createGoal(payload: GoalCreate): Promise<Goal> {
    const res = await request<{ goal: Goal }>("/api/goals", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return res.goal;
  },

  async updateGoal(id: number, patch: GoalUpdate): Promise<Goal> {
    const res = await request<{ goal: Goal }>(`/api/goals/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    return res.goal;
  },

  deleteGoal(id: number): Promise<{ deleted: boolean; id: number }> {
    return request<{ deleted: boolean; id: number }>(`/api/goals/${id}`, {
      method: "DELETE",
    });
  },

  createMilestone(
    goalId: number,
    payload: MilestoneCreate
  ): Promise<{ milestone: Milestone; goal: Goal }> {
    return request<{ milestone: Milestone; goal: Goal }>(
      `/api/goals/${goalId}/milestones`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  updateMilestone(
    id: number,
    patch: MilestoneUpdate
  ): Promise<{ milestone: Milestone; goal: Goal }> {
    return request<{ milestone: Milestone; goal: Goal }>(
      `/api/milestones/${id}`,
      {
        method: "PATCH",
        body: JSON.stringify(patch),
      }
    );
  },

  toggleMilestone(id: number): Promise<{ milestone: Milestone; goal: Goal }> {
    return request<{ milestone: Milestone; goal: Goal }>(
      `/api/milestones/${id}/toggle`,
      {
        method: "POST",
        body: JSON.stringify({}),
      }
    );
  },

  deleteMilestone(
    id: number
  ): Promise<{ deleted: boolean; id: number; goal: Goal }> {
    return request<{ deleted: boolean; id: number; goal: Goal }>(
      `/api/milestones/${id}`,
      {
        method: "DELETE",
      }
    );
  },

  getBooks(
    filters?: BookFilters,
    date: string = getLocalDateIso()
  ): Promise<{ books: Book[]; summary: BooksSummary }> {
    const params = new URLSearchParams({ date });
    if (filters?.status) {
      params.set("status", filters.status);
    }
    if (filters?.pillar_id !== undefined) {
      params.set("pillar_id", String(filters.pillar_id));
    }
    if (filters?.q !== undefined && filters.q.trim() !== "") {
      params.set("q", filters.q.trim());
    }
    return request<{ books: Book[]; summary: BooksSummary }>(
      `/api/books?${params.toString()}`
    );
  },

  async createBook(payload: BookCreate): Promise<Book> {
    const res = await request<{ book: Book }>("/api/books", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return res.book;
  },

  async updateBook(id: number, patch: BookUpdate): Promise<Book> {
    const res = await request<{ book: Book }>(`/api/books/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    return res.book;
  },

  logBookProgress(
    id: number,
    payload: BookProgressPayload
  ): Promise<{ book: Book; log: BookLog | null }> {
    const bodyPayload: BookProgressPayload = {
      date: payload.date ?? getLocalDateIso(),
      ...payload,
    };
    return request<{ book: Book; log: BookLog | null }>(
      `/api/books/${id}/progress`,
      {
        method: "POST",
        body: JSON.stringify(bodyPayload),
      }
    );
  },

  deleteBook(id: number): Promise<{ deleted: boolean; id: number }> {
    return request<{ deleted: boolean; id: number }>(`/api/books/${id}`, {
      method: "DELETE",
    });
  },

  getWants(
    filters?: WantFilters,
    date: string = getLocalDateIso()
  ): Promise<{ wants: Want[]; summary: WantsSummary }> {
    const params = new URLSearchParams({ date });
    if (filters?.status) {
      params.set("status", filters.status);
    }
    if (filters?.category !== undefined && filters.category.trim() !== "") {
      params.set("category", filters.category.trim());
    }
    if (filters?.priority) {
      params.set("priority", filters.priority);
    }
    if (filters?.pillar_id !== undefined) {
      params.set("pillar_id", String(filters.pillar_id));
    }
    if (filters?.ready_only) {
      params.set("ready_only", "1");
    }
    if (filters?.q !== undefined && filters.q.trim() !== "") {
      params.set("q", filters.q.trim());
    }
    return request<{ wants: Want[]; summary: WantsSummary }>(
      `/api/wants?${params.toString()}`
    );
  },

  async createWant(payload: WantCreate): Promise<Want> {
    const res = await request<{ want: Want }>("/api/wants", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return res.want;
  },

  async updateWant(id: number, patch: WantUpdate): Promise<Want> {
    const res = await request<{ want: Want }>(`/api/wants/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    return res.want;
  },

  deleteWant(id: number): Promise<{ deleted: boolean; id: number }> {
    return request<{ deleted: boolean; id: number }>(`/api/wants/${id}`, {
      method: "DELETE",
    });
  },

  async getTasks(filters?: TaskFilters): Promise<Task[]> {
    const params = new URLSearchParams();
    if (filters?.status) {
      params.set("status", filters.status);
    }
    if (filters?.pillar_id !== undefined) {
      params.set("pillar_id", String(filters.pillar_id));
    }
    if (filters?.priority) {
      params.set("priority", filters.priority);
    }
    if (filters?.due_date) {
      params.set("due_date", filters.due_date);
    }
    if (filters?.sprint_only) {
      params.set("sprint_only", "1");
    }
    if (filters?.q !== undefined && filters.q.trim() !== "") {
      params.set("q", filters.q.trim());
    }
    if (filters?.sort) {
      params.set("sort", filters.sort);
    }
    const qs = params.toString();
    const res = await request<{ tasks: Task[] }>(
      qs ? `/api/tasks?${qs}` : "/api/tasks"
    );
    return res.tasks;
  },

  async createTask(payload: TaskCreate): Promise<Task> {
    const res = await request<{ task: Task }>("/api/tasks", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return res.task;
  },

  async updateTask(id: number, patch: TaskUpdate): Promise<Task> {
    const res = await request<{ task: Task }>(`/api/tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    return res.task;
  },

  async toggleTask(id: number, date: string = getLocalDateIso()): Promise<Task> {
    const res = await request<{ task: Task }>(`/api/tasks/${id}/toggle`, {
      method: "POST",
      body: JSON.stringify({ date }),
    });
    return res.task;
  },

  deleteTask(id: number): Promise<{ deleted: boolean; id: number }> {
    return request<{ deleted: boolean; id: number }>(`/api/tasks/${id}`, {
      method: "DELETE",
    });
  },

  getHabits(
    date: string = getLocalDateIso(),
    timeOfDay?: HabitTimeOfDay,
    includeInactive = false
  ): Promise<{ date: string; habits: HabitWithStats[]; summary: HabitsSummary }> {
    const params = new URLSearchParams({ date });
    if (timeOfDay) {
      params.set("time_of_day", timeOfDay);
    }
    if (includeInactive) {
      params.set("include_inactive", "1");
    }
    return request<{
      date: string;
      habits: HabitWithStats[];
      summary: HabitsSummary;
    }>(`/api/habits?${params.toString()}`);
  },

  async createHabit(payload: HabitCreate): Promise<HabitWithStats> {
    const res = await request<{ habit: HabitWithStats }>("/api/habits", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return res.habit;
  },

  async updateHabit(id: number, patch: HabitUpdate): Promise<HabitWithStats> {
    const res = await request<{ habit: HabitWithStats }>(`/api/habits/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    return res.habit;
  },

  deleteHabit(id: number): Promise<{ deleted: boolean; id: number }> {
    return request<{ deleted: boolean; id: number }>(`/api/habits/${id}`, {
      method: "DELETE",
    });
  },

  async logHabit(
    id: number,
    payload: HabitLogPayload = {}
  ): Promise<HabitWithStats> {
    const bodyPayload: HabitLogPayload = {
      date: payload.date ?? getLocalDateIso(),
      ...payload,
    };
    const res = await request<{ habit: HabitWithStats }>(`/api/habits/${id}/log`, {
      method: "POST",
      body: JSON.stringify(bodyPayload),
    });
    return res.habit;
  },

  getFocusSessions(params?: {
    date?: string;
    mode?: FocusSessionMode;
    task_id?: number;
    status?: FocusSession["status"];
    limit?: number;
  }): Promise<{ sessions: FocusSession[]; office_summary: OfficeSummary }> {
    const search = new URLSearchParams();
    if (params?.date) {
      search.set("date", params.date);
    }
    if (params?.mode) {
      search.set("mode", params.mode);
    }
    if (params?.task_id !== undefined) {
      search.set("task_id", String(params.task_id));
    }
    if (params?.status) {
      search.set("status", params.status);
    }
    if (params?.limit !== undefined) {
      search.set("limit", String(params.limit));
    }
    const qs = search.toString();
    return request<{ sessions: FocusSession[]; office_summary: OfficeSummary }>(
      qs ? `/api/focus-sessions?${qs}` : "/api/focus-sessions"
    );
  },

  createFocusSession(
    payload: FocusSessionCreate
  ): Promise<FocusSessionMutationResult> {
    const bodyPayload: FocusSessionCreate = {
      session_date: payload.session_date ?? getLocalDateIso(),
      ...payload,
    };
    return request<FocusSessionMutationResult>("/api/focus-sessions", {
      method: "POST",
      body: JSON.stringify(bodyPayload),
    });
  },

  updateFocusSession(
    id: number,
    patch: FocusSessionUpdate
  ): Promise<FocusSessionMutationResult> {
    return request<FocusSessionMutationResult>(`/api/focus-sessions/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  deleteFocusSession(id: number): Promise<{ deleted: boolean; id: number }> {
    return request<{ deleted: boolean; id: number }>(`/api/focus-sessions/${id}`, {
      method: "DELETE",
    });
  },

  async getOfficeSummary(
    date: string = getLocalDateIso()
  ): Promise<OfficeSummary> {
    const params = new URLSearchParams({ date });
    const res = await request<{ office_summary: OfficeSummary }>(
      `/api/focus/office-summary?${params.toString()}`
    );
    return res.office_summary;
  },

  getCheckin(date: string = getLocalDateIso()): Promise<{
    date: string;
    checkin: DailyCheckin | null;
    recent: DailyCheckin[];
  }> {
    const params = new URLSearchParams({ date });
    return request<{
      date: string;
      checkin: DailyCheckin | null;
      recent: DailyCheckin[];
    }>(`/api/checkins?${params.toString()}`);
  },

  async upsertCheckin(
    date: string,
    payload: DailyCheckinUpsert
  ): Promise<DailyCheckin> {
    const res = await request<{ checkin: DailyCheckin }>(
      `/api/checkins/${encodeURIComponent(date)}`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
      }
    );
    return res.checkin;
  },

  getAnalytics<R extends AnalyticsRange>(
    range: R,
    date: string = getLocalDateIso()
  ): Promise<AnalyticsResponseByRange[R]> {
    const params = new URLSearchParams({ range, date });
    return request<AnalyticsResponseByRange[R]>(
      `/api/analytics?${params.toString()}`
    );
  },

  async exportBackup(): Promise<{ snapshot: BackupSnapshot; filename: string }> {
    let res: Response;
    try {
      res = await fetch("/api/backup/export", { method: "GET" });
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Network error";
      throw new ApiError(0, `Unable to reach SOURAI local API (${detail}).`);
    }

    const data = await parseJsonSafely(res);

    if (!res.ok) {
      throw buildApiError(res.status, data);
    }

    if (data === null || typeof data !== "object") {
      throw new ApiError(
        res.status,
        "Backup export returned an unexpected non-JSON response."
      );
    }

    const disposition = res.headers.get("content-disposition") ?? "";
    const match = disposition.match(/filename="?([^";]+)"?/i);
    const extracted = match?.[1]?.trim();
    const filename = extracted || `sourai-backup-${getLocalDateIso()}.json`;

    return {
      snapshot: data as BackupSnapshot,
      filename,
    };
  },

  async validateBackup(payload: unknown): Promise<BackupValidationResult> {
    let res: Response;
    try {
      res = await fetch("/api/backup/import?dry_run=1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Network error";
      throw new ApiError(0, `Unable to reach SOURAI local API (${detail}).`);
    }

    const data = await parseJsonSafely(res);

    if (res.status === 400) {
      const record =
        typeof data === "object" && data !== null
          ? (data as {
              message?: unknown;
              errors?: unknown;
              warnings?: unknown;
            })
          : {};
      const message =
        typeof record.message === "string" && record.message.trim()
          ? record.message
          : undefined;
      const parsedErrors = Array.isArray(record.errors)
        ? record.errors.filter(
            (item): item is string => typeof item === "string"
          )
        : [];
      const parsedWarnings = Array.isArray(record.warnings)
        ? record.warnings.filter(
            (item): item is string => typeof item === "string"
          )
        : [];
      return {
        valid: false,
        dry_run: true,
        warnings: parsedWarnings,
        errors:
          parsedErrors.length > 0
            ? parsedErrors
            : [message ?? "Invalid backup file."],
        message,
      };
    }

    if (!res.ok) {
      throw buildApiError(res.status, data);
    }

    if (data === null || typeof data !== "object") {
      throw new ApiError(
        res.status,
        "Backup validation returned an unexpected non-JSON response."
      );
    }

    return data as BackupValidationResult;
  },

  importBackup(payload: unknown): Promise<BackupImportResult> {
    return request<BackupImportResult>("/api/backup/import", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getTemplates(
    date: string = getLocalDateIso()
  ): Promise<TemplatesListResponse> {
    const params = new URLSearchParams({ date });
    return request<TemplatesListResponse>(
      `/api/templates?${params.toString()}`
    );
  },

  applyTemplates(payload: TemplateApplyPayload): Promise<TemplateApplyResult> {
    return request<TemplateApplyResult>("/api/templates/apply", {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        date: payload.date ?? getLocalDateIso(),
      }),
    });
  },
};

type ApiClient = typeof remoteApi;

const _typeCheckBrowserApi: ApiClient = browserApi;
void _typeCheckBrowserApi;

export const api: ApiClient = new Proxy(remoteApi, {
  get(target, prop, receiver) {
    if (typeof prop !== "string") {
      return Reflect.get(target, prop, receiver);
    }
    const key = prop as keyof ApiClient;
    return async (...args: unknown[]) => {
      if (key === "getHealth" && lastProbeUsedBrowser && !IS_STATIC_BUILD) {
        backendProbePromise = null;
      }
      const useBrowser = await shouldUseBrowserBackend();
      const impl = (useBrowser ? browserApi[key] : target[key]) as (
        ...innerArgs: unknown[]
      ) => unknown;
      return impl.apply(useBrowser ? browserApi : target, args);
    };
  },
});

export function normalizeHexColor(hex: string): string {
  const trimmed = hex.trim();
  if (!HEX_COLOR_RE.test(trimmed)) {
    return DEFAULT_ACCENT_HEX;
  }
  if (trimmed.length === 4) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return trimmed.toLowerCase();
}

export function hexToSpaceRgb(hex: string): string {
  const normalized = normalizeHexColor(hex);
  const raw = normalized.slice(1);
  if (raw.length !== 6) {
    return DEFAULT_ACCENT_RGB;
  }
  const r = Number.parseInt(raw.slice(0, 2), 16);
  const g = Number.parseInt(raw.slice(2, 4), 16);
  const b = Number.parseInt(raw.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return DEFAULT_ACCENT_RGB;
  }
  return `${r} ${g} ${b}`;
}

export function applyThemeAndAccent(theme: ThemeMode, accentColor: string): void {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;

  const normalizedAccent = normalizeHexColor(accentColor);
  root.style.setProperty("--accent", normalizedAccent);
  root.style.setProperty("--accent-rgb", hexToSpaceRgb(normalizedAccent));
}
