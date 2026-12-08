import type {
  HealthStatus,
  Pillar,
  PillarCreate,
  PillarUpdate,
  SectionId,
  Settings,
  SettingsUpdate,
  SuggestionItem,
  ThemeMode,
} from "../types/sourai";

const DEFAULT_ACCENT_HEX = "#6366f1";
const DEFAULT_ACCENT_RGB = "99 102 241";
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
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

  let data: unknown = null;
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const errorRecord =
      typeof data === "object" && data !== null
        ? (data as { error?: unknown; message?: unknown })
        : {};
    const message =
      typeof errorRecord.message === "string" && errorRecord.message.trim()
        ? errorRecord.message
        : `Request failed with status ${res.status}`;
    const code =
      typeof errorRecord.error === "string" ? errorRecord.error : undefined;
    throw new ApiError(res.status, message, code);
  }

  return data as T;
}

export const api = {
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

  async getSuggestions(section: SectionId): Promise<SuggestionItem[]> {
    const res = await request<{ section: SectionId; suggestions: SuggestionItem[] }>(
      `/api/suggestions?section=${encodeURIComponent(section)}`
    );
    return res.suggestions;
  },
};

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
