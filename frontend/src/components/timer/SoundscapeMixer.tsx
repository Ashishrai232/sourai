import type { ComponentType } from "react";
import {
  CloudRain,
  Flame,
  Play,
  Radio,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Waves,
  Wind,
} from "lucide-react";
import type {
  AmbientSoundController,
  SoundChannelId,
} from "../../hooks/useAmbientSound";

export interface SoundscapeMixerProps {
  sound: AmbientSoundController;
  compact?: boolean;
  className?: string;
}

const CHANNEL_ICONS: Record<
  SoundChannelId,
  ComponentType<{ className?: string }>
> = {
  raindrops: CloudRain,
  ocean: Waves,
  fireplace: Flame,
  wind: Wind,
  brown_noise: Radio,
  lofi_hum: Sparkles,
};

/**
 * Local-first ambient soundscape mixer with presets, master controls,
 * and 6 independently mixable procedural audio channels.
 */
export function SoundscapeMixer({
  sound,
  compact = false,
  className = "",
}: SoundscapeMixerProps) {
  const masterPct = Math.round(sound.masterVolume * 100);

  const statusText = sound.audioSuspended
    ? "Tap to resume"
    : sound.muted
      ? "Muted"
      : sound.activeCount > 0
        ? `${sound.activeCount} active`
        : "Off";

  const statusBadgeClass = sound.audioSuspended
    ? "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300"
    : sound.isPlaying
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
      : sound.muted && sound.activeCount > 0
        ? "border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-surface-850 text-slate-600 dark:text-slate-300"
        : "border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-surface-850 text-slate-500 dark:text-slate-400";

  return (
    <section
      aria-label="Ambient Soundscape Mixer"
      className={`min-w-0 rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-white/90 dark:bg-surface-900/85 backdrop-blur-md sourai-card ${
        compact ? "p-2.5 sm:p-3 space-y-2.5" : "p-3.5 sm:p-4 space-y-3"
      } ${className}`}
    >
      {/* Header & global controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent ${
              compact ? "h-7 w-7" : "h-8 w-8"
            }`}
          >
            {sound.muted ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3
                className={`font-semibold text-slate-900 dark:text-white truncate ${
                  compact ? "text-xs sm:text-sm" : "text-sm sm:text-base"
                }`}
              >
                Ambient Soundscape
              </h3>
              <span
                className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass}`}
              >
                {statusText}
              </span>
            </div>
            {!compact && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                100% local synthesized focus audio
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={sound.toggleMute}
            aria-pressed={sound.muted}
            aria-label={
              sound.muted ? "Unmute ambient sound" : "Mute ambient sound"
            }
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              sound.muted
                ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 text-slate-700 dark:text-slate-200 hover:border-accent/50 hover:text-accent"
            }`}
          >
            {sound.muted ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
            <span>{sound.muted ? "Unmute" : "Mute"}</span>
          </button>

          <button
            type="button"
            onClick={sound.stopAll}
            disabled={sound.activeCount === 0}
            aria-label="Stop all ambient sounds"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-rose-500/40 hover:text-rose-600 dark:hover:text-rose-400 transition-colors disabled:opacity-45 disabled:pointer-events-none"
          >
            <Square className="h-3 w-3" />
            <span>Stop</span>
          </button>
        </div>
      </div>

      {/* Browser autoplay suspended notice */}
      {sound.audioSuspended && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
        >
          <span className="min-w-0 flex-1">
            Browser paused autoplay audio on load. Resume to hear your active mix.
          </span>
          <button
            type="button"
            onClick={() => void sound.resumeAudio()}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-400 transition-colors"
          >
            <Play className="h-3 w-3" />
            <span>Resume Audio</span>
          </button>
        </div>
      )}

      {/* Master volume */}
      <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 dark:border-white/[0.06] bg-slate-50/80 dark:bg-surface-850/75 px-3 py-2 min-w-0">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
          Master
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={masterPct}
          aria-label="Master ambient volume"
          onChange={(e) =>
            sound.setMasterVolume(Number.parseInt(e.target.value, 10) / 100)
          }
          style={{ accentColor: "var(--accent)" }}
          className="h-1.5 flex-1 min-w-0 cursor-pointer rounded-lg bg-slate-200 dark:bg-surface-800"
        />
        <span className="w-9 shrink-0 text-right font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
          {masterPct}%
        </span>
      </div>

      {/* 1-click preset pills */}
      <div
        role="group"
        aria-label="Soundscape presets"
        className="flex flex-wrap items-center gap-1.5"
      >
        {sound.presets.map((preset) => {
          const isSelected = sound.activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => sound.applyPreset(preset.id)}
              aria-pressed={isSelected}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                isSelected
                  ? "border-accent/50 bg-accent/15 text-accent"
                  : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-surface-850 text-slate-600 dark:text-slate-300 hover:border-accent/40 hover:text-accent"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* 6 mixable sound channels */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          compact ? "gap-1.5" : "gap-2.5"
        }`}
      >
        {sound.channels.map((channel) => {
          const Icon = CHANNEL_ICONS[channel.id];
          const enabled = sound.enabledChannels[channel.id];
          const volume = sound.activeVolumes[channel.id] ?? 0;
          const pct = Math.round(volume * 100);

          return (
            <div
              key={channel.id}
              className={`min-w-0 rounded-xl border transition-colors ${
                compact ? "p-2 space-y-1.5" : "p-2.5 sm:p-3 space-y-2"
              } ${
                enabled
                  ? "border-accent/45 bg-accent/[0.08] dark:bg-accent/[0.12]"
                  : "border-slate-200/80 dark:border-white/[0.07] bg-slate-50/75 dark:bg-surface-850/70 hover:border-slate-300 dark:hover:border-slate-700"
              }`}
            >
              <button
                type="button"
                onClick={() => sound.toggleChannel(channel.id)}
                aria-pressed={enabled}
                aria-label={`Toggle ${channel.label}`}
                className="flex w-full items-center justify-between gap-2 text-left min-w-0"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`inline-flex shrink-0 items-center justify-center rounded-lg transition-colors ${
                      compact ? "h-7 w-7" : "h-8 w-8"
                    } ${
                      enabled
                        ? "bg-accent text-white shadow-sm"
                        : "bg-slate-200/80 dark:bg-surface-800 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <Icon className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`font-semibold truncate ${
                        compact ? "text-xs" : "text-xs sm:text-sm"
                      } ${
                        enabled
                          ? "text-slate-900 dark:text-white"
                          : "text-slate-700 dark:text-slate-200"
                      }`}
                    >
                      {channel.label}
                    </div>
                    {!compact && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {channel.subtitle}
                      </div>
                    )}
                  </div>
                </div>

                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    enabled
                      ? "bg-accent/20 text-accent"
                      : "bg-slate-200/70 dark:bg-surface-800 text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {enabled ? "On" : "Off"}
                </span>
              </button>

              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={pct}
                  aria-label={`${channel.label} volume`}
                  onChange={(e) =>
                    sound.setChannelVolume(
                      channel.id,
                      Number.parseInt(e.target.value, 10) / 100
                    )
                  }
                  style={{ accentColor: "var(--accent)" }}
                  className={`h-1.5 flex-1 min-w-0 cursor-pointer rounded-lg bg-slate-200 dark:bg-surface-800 ${
                    enabled ? "opacity-100" : "opacity-65"
                  }`}
                />
                <span className="w-8 shrink-0 text-right font-mono text-[11px] font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                  {pct}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
