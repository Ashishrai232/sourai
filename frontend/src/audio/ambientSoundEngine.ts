export type EngineChannelId =
  | "raindrops"
  | "ocean"
  | "fireplace"
  | "wind"
  | "brown_noise"
  | "lofi_hum";

export interface ChannelMixState {
  enabled: boolean;
  volume: number;
}

export interface EngineStateSnapshot {
  channels: Record<EngineChannelId, ChannelMixState>;
  masterVolume: number;
  muted: boolean;
}

interface ActiveChannelHandle {
  stop: () => void;
  setVolume: (volume: number) => void;
  generation: number;
}

const ALL_ENGINE_CHANNELS: readonly EngineChannelId[] = [
  "raindrops",
  "ocean",
  "fireplace",
  "wind",
  "brown_noise",
  "lofi_hum",
];

const FADE_TIME_SEC = 0.09;
const MASTER_HEADROOM = 0.82;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (typeof window.AudioContext !== "undefined") {
    return window.AudioContext;
  }
  const win = window as Window & {
    webkitAudioContext?: typeof AudioContext;
  };
  return win.webkitAudioContext ?? null;
}

/**
 * Generates a seamlessly loopable pink-noise buffer using Paul Kellet's
 * refined 7-stage filter with an edge cosine crossfade to prevent loop clicks.
 */
function createPinkNoiseBuffer(
  ctx: AudioContext,
  durationSeconds = 5
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(sampleRate, Math.floor(sampleRate * durationSeconds));
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.25), Math.floor(length / 4));
  const totalSamples = length + fadeSamples;
  const raw = new Float32Array(totalSamples);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let maxAbs = 0.0001;

  for (let i = 0; i < totalSamples; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
    raw[i] = pink * 0.11;
    const abs = Math.abs(raw[i]);
    if (abs > maxAbs) {
      maxAbs = abs;
    }
  }

  const buffer = ctx.createBuffer(1, length, sampleRate);
  const channel = buffer.getChannelData(0);
  const norm = maxAbs > 1 ? 0.92 / maxAbs : 1;

  for (let i = 0; i < length; i += 1) {
    if (i < fadeSamples) {
      const t = i / fadeSamples;
      const wIn = 0.5 * (1 - Math.cos(Math.PI * t));
      const wOut = 1 - wIn;
      channel[i] = (raw[i] * wIn + raw[length + i] * wOut) * norm;
    } else {
      channel[i] = raw[i] * norm;
    }
  }

  return buffer;
}

/**
 * Generates a seamlessly loopable brown-noise buffer using a leaky integrator
 * with DC removal and edge cosine crossfade.
 */
function createBrownNoiseBuffer(
  ctx: AudioContext,
  durationSeconds = 6
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(sampleRate, Math.floor(sampleRate * durationSeconds));
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.3), Math.floor(length / 4));
  const totalSamples = length + fadeSamples;
  const raw = new Float32Array(totalSamples);

  let lastOut = 0;
  let maxAbs = 0.0001;

  for (let i = 0; i < totalSamples; i += 1) {
    const white = Math.random() * 2 - 1;
    lastOut = (lastOut + 0.022 * white) / 1.022;
    raw[i] = lastOut * 3.1;
    const abs = Math.abs(raw[i]);
    if (abs > maxAbs) {
      maxAbs = abs;
    }
  }

  const buffer = ctx.createBuffer(1, length, sampleRate);
  const channel = buffer.getChannelData(0);
  const norm = maxAbs > 0.95 ? 0.92 / maxAbs : 1;

  for (let i = 0; i < length; i += 1) {
    if (i < fadeSamples) {
      const t = i / fadeSamples;
      const wIn = 0.5 * (1 - Math.cos(Math.PI * t));
      const wOut = 1 - wIn;
      channel[i] = (raw[i] * wIn + raw[length + i] * wOut) * norm;
    } else {
      channel[i] = raw[i] * norm;
    }
  }

  return buffer;
}

/**
 * Generates a short burst buffer of white noise for soft crackle impulses.
 */
function createWhiteBurstBuffer(
  ctx: AudioContext,
  durationSeconds = 0.12
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(64, Math.floor(sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

/**
 * Local-first procedural Web Audio synthesizer for SOURAI's 6 mixable ambient focus channels.
 */
export class AmbientSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private pinkBuffer: AudioBuffer | null = null;
  private brownBuffer: AudioBuffer | null = null;
  private crackleBuffer: AudioBuffer | null = null;

  private activeChannels = new Map<EngineChannelId, ActiveChannelHandle>();
  private pendingTeardowns = new Map<
    EngineChannelId,
    { timer: number; flush: () => void }
  >();
  private channelGenerations = new Map<EngineChannelId, number>();

  private destroyed = false;
  private suspended = false;
  private onSuspendedChange?: (suspended: boolean) => void;

  private desiredState: EngineStateSnapshot = {
    channels: {
      raindrops: { enabled: false, volume: 0.6 },
      ocean: { enabled: false, volume: 0.6 },
      fireplace: { enabled: false, volume: 0.6 },
      wind: { enabled: false, volume: 0.5 },
      brown_noise: { enabled: false, volume: 0.5 },
      lofi_hum: { enabled: false, volume: 0.4 },
    },
    masterVolume: 0.75,
    muted: false,
  };

  constructor(options?: { onSuspendedChange?: (suspended: boolean) => void }) {
    this.onSuspendedChange = options?.onSuspendedChange;
  }

  public isSuspended(): boolean {
    return this.suspended;
  }

  private setSuspended(next: boolean): void {
    if (this.suspended !== next) {
      this.suspended = next;
      this.onSuspendedChange?.(next);
    }
  }

  private hasAnyAudibleChannel(state: EngineStateSnapshot): boolean {
    if (state.muted || state.masterVolume <= 0) {
      return false;
    }
    return ALL_ENGINE_CHANNELS.some((id) => {
      const ch = state.channels[id];
      return ch.enabled && ch.volume > 0;
    });
  }

  private ensureContext(): AudioContext | null {
    if (this.destroyed) {
      return null;
    }
    if (this.ctx) {
      return this.ctx;
    }

    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) {
      return null;
    }

    try {
      const ctx = new AudioCtx();
      const masterGain = ctx.createGain();
      const compressor = ctx.createDynamicsCompressor();

      compressor.threshold.setValueAtTime(-12, ctx.currentTime);
      compressor.knee.setValueAtTime(18, ctx.currentTime);
      compressor.ratio.setValueAtTime(4, ctx.currentTime);
      compressor.attack.setValueAtTime(0.01, ctx.currentTime);
      compressor.release.setValueAtTime(0.25, ctx.currentTime);

      const initialMaster = this.desiredState.muted
        ? 0
        : clamp01(this.desiredState.masterVolume) * MASTER_HEADROOM;
      masterGain.gain.setValueAtTime(initialMaster, ctx.currentTime);

      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.compressor = compressor;

      this.pinkBuffer = createPinkNoiseBuffer(ctx, 5);
      this.brownBuffer = createBrownNoiseBuffer(ctx, 6);
      this.crackleBuffer = createWhiteBurstBuffer(ctx, 0.12);

      ctx.addEventListener("statechange", () => {
        if (this.destroyed || !this.ctx) {
          return;
        }
        const isSusp =
          this.ctx.state === "suspended" &&
          this.hasAnyAudibleChannel(this.desiredState);
        this.setSuspended(isSusp);
      });

      return ctx;
    } catch {
      return null;
    }
  }

  public async resume(): Promise<boolean> {
    if (this.destroyed) {
      return false;
    }
    const ctx = this.ensureContext();
    if (!ctx) {
      return false;
    }

    if (ctx.state === "running") {
      this.setSuspended(false);
      return true;
    }

    try {
      await ctx.resume();
    } catch {
      // Autoplay policies may reject resume outside a user gesture.
    }

    const running = (ctx.state as AudioContextState) === "running";
    this.setSuspended(!running && this.hasAnyAudibleChannel(this.desiredState));
    return running;
  }

  public syncState(state: EngineStateSnapshot): void {
    if (this.destroyed) {
      return;
    }
    this.desiredState = state;

    const anyEnabled = ALL_ENGINE_CHANNELS.some(
      (id) => state.channels[id].enabled && state.channels[id].volume > 0
    );

    if (!anyEnabled && !this.ctx) {
      this.setSuspended(false);
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) {
      return;
    }

    const targetMaster = state.muted
      ? 0
      : clamp01(state.masterVolume) * MASTER_HEADROOM;
    const now = ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.045);

    for (const id of ALL_ENGINE_CHANNELS) {
      const ch = state.channels[id];
      const shouldRun = ch.enabled && ch.volume > 0;
      const existing = this.activeChannels.get(id);

      if (shouldRun) {
        this.clearPendingStop(id);
        if (existing) {
          existing.setVolume(clamp01(ch.volume));
        } else {
          this.startChannel(id, clamp01(ch.volume));
        }
      } else if (existing) {
        this.stopChannel(id);
      }
    }

    const suspendedNow =
      ctx.state === "suspended" && this.hasAnyAudibleChannel(state);
    this.setSuspended(suspendedNow);
  }

  private clearPendingStop(id: EngineChannelId): void {
    const pending = this.pendingTeardowns.get(id);
    if (pending !== undefined) {
      window.clearTimeout(pending.timer);
      this.pendingTeardowns.delete(id);
      pending.flush();
    }
  }

  private nextGeneration(id: EngineChannelId): number {
    const next = (this.channelGenerations.get(id) ?? 0) + 1;
    this.channelGenerations.set(id, next);
    return next;
  }

  private startChannel(id: EngineChannelId, volume: number): void {
    if (!this.ctx || !this.masterGain) {
      return;
    }
    const generation = this.nextGeneration(id);
    let handle: ActiveChannelHandle | null = null;

    switch (id) {
      case "raindrops":
        handle = this.buildRaindrops(generation, volume);
        break;
      case "ocean":
        handle = this.buildOcean(generation, volume);
        break;
      case "fireplace":
        handle = this.buildFireplace(generation, volume);
        break;
      case "wind":
        handle = this.buildWind(generation, volume);
        break;
      case "brown_noise":
        handle = this.buildBrownNoise(generation, volume);
        break;
      case "lofi_hum":
        handle = this.buildLofiHum(generation, volume);
        break;
    }

    if (handle) {
      this.activeChannels.set(id, handle);
    }
  }

  private stopChannel(id: EngineChannelId): void {
    const existing = this.activeChannels.get(id);
    if (!existing) {
      return;
    }
    this.activeChannels.delete(id);
    this.clearPendingStop(id);
    existing.stop();
  }

  private createChannelGain(initialVolume: number): GainNode {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.setTargetAtTime(clamp01(initialVolume), now, FADE_TIME_SEC);
    gain.connect(this.masterGain!);
    return gain;
  }

  private scheduleTeardown(
    id: EngineChannelId,
    channelGain: GainNode,
    cleanupNodes: () => void
  ): void {
    const flush = () => {
      cleanupNodes();
      try {
        channelGain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };

    if (!this.ctx || this.destroyed) {
      flush();
      return;
    }

    const now = this.ctx.currentTime;
    try {
      channelGain.gain.cancelScheduledValues(now);
      channelGain.gain.setTargetAtTime(0.0001, now, 0.035);
    } catch {
      // Ignore if context already closed
    }

    const timer = window.setTimeout(() => {
      this.pendingTeardowns.delete(id);
      flush();
    }, 180);

    this.pendingTeardowns.set(id, { timer, flush });
  }

  private createLoopedSource(buffer: AudioBuffer): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    // Start at random offset so multiple noise channels never phase-align
    const offset = Math.random() * Math.max(0.1, buffer.duration - 0.1);
    src.start(0, offset);
    return src;
  }

  private buildRaindrops(generation: number, volume: number): ActiveChannelHandle {
    const ctx = this.ctx!;
    const channelGain = this.createChannelGain(volume);

    // Steady soft rain bed
    const bedSrc = this.createLoopedSource(this.pinkBuffer!);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(210, ctx.currentTime);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(2800, ctx.currentTime);

    const bedGain = ctx.createGain();
    bedGain.gain.setValueAtTime(0.24, ctx.currentTime);

    bedSrc.connect(hp);
    hp.connect(lp);
    lp.connect(bedGain);
    bedGain.connect(channelGain);

    // Organic droplet pings
    let alive = true;
    let dropTimer: number | undefined;

    const scheduleDrop = () => {
      if (!alive || this.destroyed || !this.ctx) {
        return;
      }
      if ((this.ctx.state as AudioContextState) === "running") {
        try {
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const dropFilter = this.ctx.createBiquadFilter();
          const dropGain = this.ctx.createGain();

          // Soft water droplet frequencies with natural pitch glide
          const baseFreq = 850 + Math.random() * 1650;
          osc.type = "sine";
          osc.frequency.setValueAtTime(baseFreq, now);
          osc.frequency.exponentialRampToValueAtTime(
            baseFreq * (0.72 + Math.random() * 0.14),
            now + 0.08
          );

          dropFilter.type = "bandpass";
          dropFilter.frequency.setValueAtTime(baseFreq, now);
          dropFilter.Q.setValueAtTime(2.4, now);

          const peak = 0.03 + Math.random() * 0.055;
          const decay = 0.08 + Math.random() * 0.12;
          dropGain.gain.setValueAtTime(0.0001, now);
          dropGain.gain.linearRampToValueAtTime(peak, now + 0.008);
          dropGain.gain.exponentialRampToValueAtTime(0.0001, now + decay);

          osc.connect(dropFilter);
          dropFilter.connect(dropGain);
          dropGain.connect(channelGain);

          osc.start(now);
          osc.stop(now + decay + 0.02);
          osc.onended = () => {
            try {
              osc.disconnect();
              dropFilter.disconnect();
              dropGain.disconnect();
            } catch {
              // Ignore
            }
          };
        } catch {
          // Ignore scheduling errors
        }
      }

      const nextMs = 95 + Math.random() * 310;
      dropTimer = window.setTimeout(scheduleDrop, nextMs);
    };

    dropTimer = window.setTimeout(scheduleDrop, 120);

    return {
      generation,
      setVolume: (vol) => {
        if (!this.ctx) return;
        channelGain.gain.setTargetAtTime(clamp01(vol), this.ctx.currentTime, 0.04);
      },
      stop: () => {
        alive = false;
        if (dropTimer !== undefined) {
          window.clearTimeout(dropTimer);
        }
        this.scheduleTeardown("raindrops", channelGain, () => {
          try {
            bedSrc.stop();
            bedSrc.disconnect();
            hp.disconnect();
            lp.disconnect();
            bedGain.disconnect();
          } catch {
            // Ignore
          }
        });
      },
    };
  }

  private buildOcean(generation: number, volume: number): ActiveChannelHandle {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const channelGain = this.createChannelGain(volume);

    // Surf layer
    const surfSrc = this.createLoopedSource(this.pinkBuffer!);
    const surfFilter = ctx.createBiquadFilter();
    surfFilter.type = "lowpass";
    surfFilter.frequency.setValueAtTime(420, now);
    surfFilter.Q.setValueAtTime(0.7, now);

    const surfGain = ctx.createGain();
    surfGain.gain.setValueAtTime(0.24, now);

    // Slow wave swell LFO
    const swellLfo = ctx.createOscillator();
    swellLfo.type = "sine";
    swellLfo.frequency.setValueAtTime(0.085, now);

    const swellGainMod = ctx.createGain();
    swellGainMod.gain.setValueAtTime(0.2, now);

    const swellFilterMod = ctx.createGain();
    swellFilterMod.gain.setValueAtTime(420, now);

    swellLfo.connect(swellGainMod);
    swellGainMod.connect(surfGain.gain);
    swellLfo.connect(swellFilterMod);
    swellFilterMod.connect(surfFilter.frequency);
    swellLfo.start(now);

    surfSrc.connect(surfFilter);
    surfFilter.connect(surfGain);
    surfGain.connect(channelGain);

    // Deep calm undertow
    const underSrc = this.createLoopedSource(this.brownBuffer!);
    const underFilter = ctx.createBiquadFilter();
    underFilter.type = "lowpass";
    underFilter.frequency.setValueAtTime(175, now);

    const underGain = ctx.createGain();
    underGain.gain.setValueAtTime(0.22, now);

    underSrc.connect(underFilter);
    underFilter.connect(underGain);
    underGain.connect(channelGain);

    return {
      generation,
      setVolume: (vol) => {
        if (!this.ctx) return;
        channelGain.gain.setTargetAtTime(clamp01(vol), this.ctx.currentTime, 0.04);
      },
      stop: () => {
        this.scheduleTeardown("ocean", channelGain, () => {
          try {
            swellLfo.stop();
            surfSrc.stop();
            underSrc.stop();
            swellLfo.disconnect();
            swellGainMod.disconnect();
            swellFilterMod.disconnect();
            surfSrc.disconnect();
            surfFilter.disconnect();
            surfGain.disconnect();
            underSrc.disconnect();
            underFilter.disconnect();
            underGain.disconnect();
          } catch {
            // Ignore
          }
        });
      },
    };
  }

  private buildFireplace(generation: number, volume: number): ActiveChannelHandle {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const channelGain = this.createChannelGain(volume);

    // Low warm hearth rumble
    const rumbleSrc = this.createLoopedSource(this.brownBuffer!);
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = "lowpass";
    rumbleFilter.frequency.setValueAtTime(220, now);
    rumbleFilter.Q.setValueAtTime(0.8, now);

    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.45, now);

    const breathLfo = ctx.createOscillator();
    breathLfo.type = "sine";
    breathLfo.frequency.setValueAtTime(0.22, now);
    const breathMod = ctx.createGain();
    breathMod.gain.setValueAtTime(0.08, now);
    breathLfo.connect(breathMod);
    breathMod.connect(rumbleGain.gain);
    breathLfo.start(now);

    rumbleSrc.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(channelGain);

    // Gentle crackle & pop scheduler
    let alive = true;
    let crackleTimer: number | undefined;

    const triggerCrackle = () => {
      if (!alive || this.destroyed || !this.ctx || !this.crackleBuffer) {
        return;
      }
      if ((this.ctx.state as AudioContextState) === "running") {
        try {
          const t = this.ctx.currentTime;
          const burst = this.ctx.createBufferSource();
          burst.buffer = this.crackleBuffer;

          const bp = this.ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.setValueAtTime(1700 + Math.random() * 2800, t);
          bp.Q.setValueAtTime(2.8 + Math.random() * 2, t);

          const burstGain = this.ctx.createGain();
          const amp = 0.05 + Math.random() * 0.12;
          const dur = 0.022 + Math.random() * 0.04;
          burstGain.gain.setValueAtTime(0.0001, t);
          burstGain.gain.linearRampToValueAtTime(amp, t + 0.003);
          burstGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

          burst.connect(bp);
          bp.connect(burstGain);
          burstGain.connect(channelGain);

          burst.start(t);
          burst.stop(t + dur + 0.01);
          burst.onended = () => {
            try {
              burst.disconnect();
              bp.disconnect();
              burstGain.disconnect();
            } catch {
              // Ignore
            }
          };

          // Occasional soft woody ember pop
          if (Math.random() < 0.28) {
            const popOsc = this.ctx.createOscillator();
            const popGain = this.ctx.createGain();
            const freq = 150 + Math.random() * 140;
            popOsc.type = "triangle";
            popOsc.frequency.setValueAtTime(freq, t);
            popOsc.frequency.exponentialRampToValueAtTime(freq * 0.55, t + 0.035);

            popGain.gain.setValueAtTime(0.0001, t);
            popGain.gain.linearRampToValueAtTime(0.06, t + 0.004);
            popGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);

            popOsc.connect(popGain);
            popGain.connect(channelGain);
            popOsc.start(t);
            popOsc.stop(t + 0.05);
            popOsc.onended = () => {
              try {
                popOsc.disconnect();
                popGain.disconnect();
              } catch {
                // Ignore
              }
            };
          }
        } catch {
          // Ignore
        }
      }

      const nextMs = 110 + Math.random() * 520;
      crackleTimer = window.setTimeout(triggerCrackle, nextMs);
    };

    crackleTimer = window.setTimeout(triggerCrackle, 140);

    return {
      generation,
      setVolume: (vol) => {
        if (!this.ctx) return;
        channelGain.gain.setTargetAtTime(clamp01(vol), this.ctx.currentTime, 0.04);
      },
      stop: () => {
        alive = false;
        if (crackleTimer !== undefined) {
          window.clearTimeout(crackleTimer);
        }
        this.scheduleTeardown("fireplace", channelGain, () => {
          try {
            breathLfo.stop();
            rumbleSrc.stop();
            breathLfo.disconnect();
            breathMod.disconnect();
            rumbleSrc.disconnect();
            rumbleFilter.disconnect();
            rumbleGain.disconnect();
          } catch {
            // Ignore
          }
        });
      },
    };
  }

  private buildWind(generation: number, volume: number): ActiveChannelHandle {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const channelGain = this.createChannelGain(volume);

    const windSrc = this.createLoopedSource(this.pinkBuffer!);
    const breezeFilter = ctx.createBiquadFilter();
    breezeFilter.type = "bandpass";
    breezeFilter.frequency.setValueAtTime(420, now);
    breezeFilter.Q.setValueAtTime(1.6, now);

    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.24, now);

    // Leaf rustle overtone
    const rustleFilter = ctx.createBiquadFilter();
    rustleFilter.type = "bandpass";
    rustleFilter.frequency.setValueAtTime(1450, now);
    rustleFilter.Q.setValueAtTime(1.1, now);

    const rustleGain = ctx.createGain();
    rustleGain.gain.setValueAtTime(0.055, now);

    // LFO 1: slow pitch sweep on breeze filter
    const sweepLfo = ctx.createOscillator();
    sweepLfo.type = "sine";
    sweepLfo.frequency.setValueAtTime(0.065, now);
    const sweepMod = ctx.createGain();
    sweepMod.gain.setValueAtTime(190, now);
    sweepLfo.connect(sweepMod);
    sweepMod.connect(breezeFilter.frequency);
    sweepLfo.start(now);

    // LFO 2: gentle wind swell amplitude
    const gustLfo = ctx.createOscillator();
    gustLfo.type = "sine";
    gustLfo.frequency.setValueAtTime(0.11, now);
    const gustMod = ctx.createGain();
    gustMod.gain.setValueAtTime(0.12, now);
    const rustleMod = ctx.createGain();
    rustleMod.gain.setValueAtTime(0.035, now);
    gustLfo.connect(gustMod);
    gustMod.connect(windGain.gain);
    gustLfo.connect(rustleMod);
    rustleMod.connect(rustleGain.gain);
    gustLfo.start(now);

    windSrc.connect(breezeFilter);
    breezeFilter.connect(windGain);
    windGain.connect(channelGain);

    windSrc.connect(rustleFilter);
    rustleFilter.connect(rustleGain);
    rustleGain.connect(channelGain);

    return {
      generation,
      setVolume: (vol) => {
        if (!this.ctx) return;
        channelGain.gain.setTargetAtTime(clamp01(vol), this.ctx.currentTime, 0.04);
      },
      stop: () => {
        this.scheduleTeardown("wind", channelGain, () => {
          try {
            sweepLfo.stop();
            gustLfo.stop();
            windSrc.stop();
            sweepLfo.disconnect();
            sweepMod.disconnect();
            gustLfo.disconnect();
            gustMod.disconnect();
            rustleMod.disconnect();
            windSrc.disconnect();
            breezeFilter.disconnect();
            windGain.disconnect();
            rustleFilter.disconnect();
            rustleGain.disconnect();
          } catch {
            // Ignore
          }
        });
      },
    };
  }

  private buildBrownNoise(
    generation: number,
    volume: number
  ): ActiveChannelHandle {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const channelGain = this.createChannelGain(volume);

    const src = this.createLoopedSource(this.brownBuffer!);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(520, now);
    lp.Q.setValueAtTime(0.5, now);

    const trim = ctx.createGain();
    trim.gain.setValueAtTime(0.52, now);

    src.connect(lp);
    lp.connect(trim);
    trim.connect(channelGain);

    return {
      generation,
      setVolume: (vol) => {
        if (!this.ctx) return;
        channelGain.gain.setTargetAtTime(clamp01(vol), this.ctx.currentTime, 0.04);
      },
      stop: () => {
        this.scheduleTeardown("brown_noise", channelGain, () => {
          try {
            src.stop();
            src.disconnect();
            lp.disconnect();
            trim.disconnect();
          } catch {
            // Ignore
          }
        });
      },
    };
  }

  private buildLofiHum(generation: number, volume: number): ActiveChannelHandle {
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const channelGain = this.createChannelGain(volume);

    // Warm Fmaj9 ambient chord pad
    const voices: Array<{ freq: number; type: OscillatorType; level: number; detune: number }> = [
      { freq: 87.31, type: "sine", level: 0.14, detune: -2 }, // F2 bass
      { freq: 174.61, type: "triangle", level: 0.08, detune: 3 }, // F3
      { freq: 220.0, type: "sine", level: 0.075, detune: -4 }, // A3
      { freq: 261.63, type: "sine", level: 0.07, detune: 4 }, // C4
      { freq: 329.63, type: "sine", level: 0.05, detune: -3 }, // E4
      { freq: 392.0, type: "sine", level: 0.035, detune: 5 }, // G4
    ];

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = "lowpass";
    padFilter.frequency.setValueAtTime(640, now);
    padFilter.Q.setValueAtTime(0.7, now);
    padFilter.connect(channelGain);

    const oscNodes: Array<{ osc: OscillatorNode; gain: GainNode }> = [];
    for (const v of voices) {
      const osc = ctx.createOscillator();
      osc.type = v.type;
      osc.frequency.setValueAtTime(v.freq, now);
      osc.detune.setValueAtTime(v.detune, now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(v.level, now);

      osc.connect(g);
      g.connect(padFilter);
      osc.start(now);
      oscNodes.push({ osc, gain: g });
    }

    // Gentle analog filter breathing LFO
    const breathLfo = ctx.createOscillator();
    breathLfo.type = "sine";
    breathLfo.frequency.setValueAtTime(0.08, now);
    const breathMod = ctx.createGain();
    breathMod.gain.setValueAtTime(140, now);
    breathLfo.connect(breathMod);
    breathMod.connect(padFilter.frequency);
    breathLfo.start(now);

    // Very subtle warm tape air
    const airSrc = this.createLoopedSource(this.pinkBuffer!);
    const airLp = ctx.createBiquadFilter();
    airLp.type = "lowpass";
    airLp.frequency.setValueAtTime(880, now);
    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(0.028, now);

    airSrc.connect(airLp);
    airLp.connect(airGain);
    airGain.connect(channelGain);

    return {
      generation,
      setVolume: (vol) => {
        if (!this.ctx) return;
        channelGain.gain.setTargetAtTime(clamp01(vol), this.ctx.currentTime, 0.04);
      },
      stop: () => {
        this.scheduleTeardown("lofi_hum", channelGain, () => {
          try {
            breathLfo.stop();
            breathLfo.disconnect();
            breathMod.disconnect();
            airSrc.stop();
            airSrc.disconnect();
            airLp.disconnect();
            airGain.disconnect();
            for (const item of oscNodes) {
              item.osc.stop();
              item.osc.disconnect();
              item.gain.disconnect();
            }
            padFilter.disconnect();
          } catch {
            // Ignore
          }
        });
      },
    };
  }

  public destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;

    for (const [id, handle] of this.activeChannels.entries()) {
      try {
        handle.stop();
      } catch {
        // Ignore cleanup errors
      }
      this.activeChannels.delete(id);
    }

    for (const [id, pending] of this.pendingTeardowns.entries()) {
      window.clearTimeout(pending.timer);
      this.pendingTeardowns.delete(id);
      try {
        pending.flush();
      } catch {
        // Ignore cleanup errors
      }
    }

    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignore
      }
      this.masterGain = null;
    }

    if (this.compressor) {
      try {
        this.compressor.disconnect();
      } catch {
        // Ignore
      }
      this.compressor = null;
    }

    if (this.ctx) {
      const ctxToClose = this.ctx;
      this.ctx = null;
      if (ctxToClose.state !== "closed") {
        void ctxToClose.close().catch(() => undefined);
      }
    }
  }
}
