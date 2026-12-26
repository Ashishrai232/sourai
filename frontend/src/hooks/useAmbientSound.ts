import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AmbientSoundEngine,
  type EngineStateSnapshot,
} from "../audio/ambientSoundEngine";

export type SoundChannelId =
  | "raindrops"
  | "ocean"
  | "fireplace"
  | "wind"
  | "brown_noise"
  | "lofi_hum";

export interface SoundChannelDescriptor {
  id: SoundChannelId;
  label: string;
  subtitle: string;
}

export interface SoundMixPreset {
  id: string;
  label: string;
  masterVolume: number;
  volumes: Partial<Record<SoundChannelId, number>>;
}

export interface AmbientSoundController {
  channels: readonly SoundChannelDescriptor[];
  presets: readonly SoundMixPreset[];
  activeVolumes: Record<SoundChannelId, number>;
  enabledChannels: Record<SoundChannelId, boolean>;
  masterVolume: number;
  muted: boolean;
  activeCount: number;
  isPlaying: boolean;
  audioSuspended: boolean;
  activePresetId: string | null;
  toggleChannel: (id: SoundChannelId) => void;
  setChannelVolume: (id: SoundChannelId, volume: number) => void;
  setMasterVolume: (volume: number) => void;
  toggleMute: () => void;
  applyPreset: (presetId: string) => void;
  stopAll: () => void;
  resumeAudio: () => Promise<void>;
}

const STORAGE_KEY = "sourai_ambient_sound_v1";

export const SOUND_CHANNELS: readonly SoundChannelDescriptor[] = [
  {
    id: "raindrops",
    label: "Raindrops",
    subtitle: "Soft rain & gentle droplet pings",
  },
  {
    id: "ocean",
    label: "Ocean Waves",
    subtitle: "Slow rhythmic surf & deep swell",
  },
  {
    id: "fireplace",
    label: "Fireplace",
    subtitle: "Warm hearth rumble & soft crackle",
  },
  {
    id: "wind",
    label: "Forest Wind",
    subtitle: "Breeze sweeping through leaves",
  },
  {
    id: "brown_noise",
    label: "Brown Noise",
    subtitle: "Deep velvety focus blanket",
  },
  {
    id: "lofi_hum",
    label: "Lo-Fi Hum",
    subtitle: "Warm ambient chord drone",
  },
] as const;

export const SOUND_PRESETS: readonly SoundMixPreset[] = [
  {
    id: "rainy_study",
    label: "Rainy Study",
    masterVolume: 0.75,
    volumes: { raindrops: 0.65, lofi_hum: 0.35, wind: 0.2 },
  },
  {
    id: "cozy_cabin",
    label: "Cozy Cabin",
    masterVolume: 0.75,
    volumes: { fireplace: 0.7, raindrops: 0.4, wind: 0.2 },
  },
  {
    id: "deep_brown",
    label: "Deep Brown",
    masterVolume: 0.7,
    volumes: { brown_noise: 0.75, lofi_hum: 0.2 },
  },
  {
    id: "ocean_drift",
    label: "Ocean Drift",
    masterVolume: 0.75,
    volumes: { ocean: 0.75, wind: 0.28, lofi_hum: 0.22 },
  },
  {
    id: "silence",
    label: "Silence",
    masterVolume: 0.7,
    volumes: {},
  },
] as const;

const CHANNEL_IDS: readonly SoundChannelId[] = [
  "raindrops",
  "ocean",
  "fireplace",
  "wind",
  "brown_noise",
  "lofi_hum",
];

const DEFAULT_VOLUMES: Record<SoundChannelId, number> = {
  raindrops: 0.6,
  ocean: 0.6,
  fireplace: 0.6,
  wind: 0.5,
  brown_noise: 0.55,
  lofi_hum: 0.4,
};

const DEFAULT_ENABLED: Record<SoundChannelId, boolean> = {
  raindrops: false,
  ocean: false,
  fireplace: false,
  wind: false,
  brown_noise: false,
  lofi_hum: false,
};

interface PersistedSoundState {
  activeVolumes: Record<SoundChannelId, number>;
  enabledChannels: Record<SoundChannelId, boolean>;
  masterVolume: number;
  muted: boolean;
  activePresetId: string | null;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function readPersistedState(): PersistedSoundState {
  const fallback: PersistedSoundState = {
    activeVolumes: { ...DEFAULT_VOLUMES },
    enabledChannels: { ...DEFAULT_ENABLED },
    masterVolume: 0.75,
    muted: false,
    activePresetId: null,
  };

  if (typeof window === "undefined") {
    return fallback;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<PersistedSoundState>;
    if (!parsed || typeof parsed !== "object") {
      return fallback;
    }

    const activeVolumes = { ...DEFAULT_VOLUMES };
    const enabledChannels = { ...DEFAULT_ENABLED };

    for (const id of CHANNEL_IDS) {
      const vol = parsed.activeVolumes?.[id];
      if (typeof vol === "number" && Number.isFinite(vol)) {
        activeVolumes[id] = clamp01(vol);
      }
      const en = parsed.enabledChannels?.[id];
      if (typeof en === "boolean") {
        enabledChannels[id] = en;
      }
    }

    const masterVolume =
      typeof parsed.masterVolume === "number" &&
      Number.isFinite(parsed.masterVolume)
        ? clamp01(parsed.masterVolume)
        : fallback.masterVolume;

    const muted = typeof parsed.muted === "boolean" ? parsed.muted : false;

    const activePresetId =
      typeof parsed.activePresetId === "string" &&
      SOUND_PRESETS.some((p) => p.id === parsed.activePresetId)
        ? parsed.activePresetId
        : null;

    return {
      activeVolumes,
      enabledChannels,
      masterVolume,
      muted,
      activePresetId,
    };
  } catch {
    return fallback;
  }
}

function writePersistedState(state: PersistedSoundState): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

function toEngineSnapshot(state: PersistedSoundState): EngineStateSnapshot {
  const channels = {} as EngineStateSnapshot["channels"];
  for (const id of CHANNEL_IDS) {
    channels[id] = {
      enabled: state.enabledChannels[id],
      volume: state.activeVolumes[id],
    };
  }
  return {
    channels,
    masterVolume: state.masterVolume,
    muted: state.muted,
  };
}

export function useAmbientSound(): AmbientSoundController {
  const [state, setState] = useState<PersistedSoundState>(() =>
    readPersistedState()
  );
  const [audioSuspended, setAudioSuspended] = useState<boolean>(false);

  const engineRef = useRef<AmbientSoundEngine | null>(null);
  const latestStateRef = useRef<PersistedSoundState>(state);
  latestStateRef.current = state;

  // Create & cleanup engine in effect so React 18 StrictMode remounts cleanly
  useEffect(() => {
    const engine = new AmbientSoundEngine({
      onSuspendedChange: (suspended) => {
        setAudioSuspended(suspended);
      },
    });
    engineRef.current = engine;
    engine.syncState(toEngineSnapshot(latestStateRef.current));

    return () => {
      engine.destroy();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
    };
  }, []);

  // Sync engine & persist state on change
  useEffect(() => {
    writePersistedState(state);
    engineRef.current?.syncState(toEngineSnapshot(state));
  }, [state]);

  const resumeAudio = useCallback(async (): Promise<void> => {
    const engine = engineRef.current;
    if (!engine) {
      return;
    }
    const running = await engine.resume();
    setAudioSuspended(!running && engine.isSuspended());
  }, []);

  const toggleChannel = useCallback((id: SoundChannelId) => {
    void engineRef.current?.resume();
    setState((prev) => {
      const nextEnabled = !prev.enabledChannels[id];
      const nextVolume =
        nextEnabled && prev.activeVolumes[id] <= 0.01
          ? DEFAULT_VOLUMES[id]
          : prev.activeVolumes[id];

      return {
        ...prev,
        enabledChannels: {
          ...prev.enabledChannels,
          [id]: nextEnabled,
        },
        activeVolumes: {
          ...prev.activeVolumes,
          [id]: nextVolume,
        },
        activePresetId: null,
      };
    });
  }, []);

  const setChannelVolume = useCallback((id: SoundChannelId, volume: number) => {
    const clamped = clamp01(volume);
    void engineRef.current?.resume();
    setState((prev) => ({
      ...prev,
      activeVolumes: {
        ...prev.activeVolumes,
        [id]: clamped,
      },
      enabledChannels: {
        ...prev.enabledChannels,
        [id]: clamped > 0,
      },
      activePresetId: null,
    }));
  }, []);

  const setMasterVolume = useCallback((volume: number) => {
    const clamped = clamp01(volume);
    void engineRef.current?.resume();
    setState((prev) => ({
      ...prev,
      masterVolume: clamped,
    }));
  }, []);

  const toggleMute = useCallback(() => {
    void engineRef.current?.resume();
    setState((prev) => ({
      ...prev,
      muted: !prev.muted,
    }));
  }, []);

  const applyPreset = useCallback((presetId: string) => {
    const preset = SOUND_PRESETS.find((p) => p.id === presetId);
    if (!preset) {
      return;
    }
    void engineRef.current?.resume();
    setState((prev) => {
      const nextEnabled = { ...DEFAULT_ENABLED };
      const nextVolumes = { ...prev.activeVolumes };

      for (const id of CHANNEL_IDS) {
        const presetVol = preset.volumes[id];
        if (typeof presetVol === "number" && presetVol > 0) {
          nextEnabled[id] = true;
          nextVolumes[id] = clamp01(presetVol);
        } else {
          nextEnabled[id] = false;
        }
      }

      return {
        activeVolumes: nextVolumes,
        enabledChannels: nextEnabled,
        masterVolume: clamp01(preset.masterVolume),
        muted: false,
        activePresetId: preset.id,
      };
    });
  }, []);

  const stopAll = useCallback(() => {
    setState((prev) => ({
      ...prev,
      enabledChannels: { ...DEFAULT_ENABLED },
      activePresetId: null,
    }));
  }, []);

  const activeCount = useMemo(() => {
    return CHANNEL_IDS.reduce((count, id) => {
      return state.enabledChannels[id] && state.activeVolumes[id] > 0
        ? count + 1
        : count;
    }, 0);
  }, [state.enabledChannels, state.activeVolumes]);

  const isPlaying =
    activeCount > 0 && !state.muted && state.masterVolume > 0 && !audioSuspended;

  return {
    channels: SOUND_CHANNELS,
    presets: SOUND_PRESETS,
    activeVolumes: state.activeVolumes,
    enabledChannels: state.enabledChannels,
    masterVolume: state.masterVolume,
    muted: state.muted,
    activeCount,
    isPlaying,
    audioSuspended,
    activePresetId: state.activePresetId,
    toggleChannel,
    setChannelVolume,
    setMasterVolume,
    toggleMute,
    applyPreset,
    stopAll,
    resumeAudio,
  };
}
