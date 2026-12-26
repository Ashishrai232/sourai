export type AtmosphereId = "obsidian" | "editorial" | "botanical";

export interface AtmosphereMeta {
  id: AtmosphereId;
  name: string;
  tagline: string;
  swatches: [string, string, string];
  suggestedAccent: string;
}

export const ATMOSPHERE_STORAGE_KEY = "sourai.atmosphere";

export const ATMOSPHERE_PRESETS: AtmosphereMeta[] = [
  {
    id: "obsidian",
    name: "Obsidian Studio",
    tagline: "Crisp midnight slate with focused radial depth",
    swatches: ["#090B10", "#101520", "#6366F1"],
    suggestedAccent: "#6366F1",
  },
  {
    id: "editorial",
    name: "Warm Editorial",
    tagline: "Espresso charcoal & warm paper tones for calm reflection",
    swatches: ["#110F0D", "#1C1815", "#F59E0B"],
    suggestedAccent: "#F59E0B",
  },
  {
    id: "botanical",
    name: "Botanical Sanctuary",
    tagline: "Deep midnight pine & serene wellness balance",
    swatches: ["#070F0D", "#0E1B17", "#10B981"],
    suggestedAccent: "#10B981",
  },
];

export function isAtmosphereId(value: unknown): value is AtmosphereId {
  return value === "obsidian" || value === "editorial" || value === "botanical";
}

export function getStoredAtmosphere(): AtmosphereId {
  if (typeof window === "undefined") {
    return "obsidian";
  }
  try {
    const raw = window.localStorage.getItem(ATMOSPHERE_STORAGE_KEY);
    return isAtmosphereId(raw) ? raw : "obsidian";
  } catch {
    return "obsidian";
  }
}

export function applyAtmosphere(id: AtmosphereId): void {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-atmosphere", id);
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ATMOSPHERE_STORAGE_KEY, id);
    } catch {
      // Ignore storage failures in restricted contexts.
    }
  }
}
