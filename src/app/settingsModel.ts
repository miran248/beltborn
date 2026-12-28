import type { GameConfig } from '../simulation/types';

export const SETTINGS_SCHEMA_VERSION = 1;

export const SLIDER_STEP = 0.1;

export interface VolumeSettings {
  music: number;
  sfx: number;
}

export function clampVolume(value: number): number {
  if (Number.isNaN(value)) return 0;
  if (!Number.isFinite(value)) return value > 0 ? 1 : 0;
  return Math.min(1, Math.max(0, value));
}

export function defaultSettingsFromConfig(config: GameConfig): VolumeSettings {
  return {
    music: clampVolume(config.audio.defaultMusicVolume),
    sfx: clampVolume(config.audio.defaultSfxVolume),
  };
}

export function serializeSettings(settings: VolumeSettings): string {
  return JSON.stringify({
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    settings: {
      music: clampVolume(settings.music),
      sfx: clampVolume(settings.sfx),
    },
  });
}

export function deserializeSettings(
  raw: string | null,
  defaults: VolumeSettings,
): VolumeSettings {
  const fallback: VolumeSettings = {
    music: clampVolume(defaults.music),
    sfx: clampVolume(defaults.sfx),
  };
  if (raw === null) return fallback;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fallback;
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return fallback;
  }
  const envelope = parsed as Record<string, unknown>;
  if (envelope.schemaVersion !== SETTINGS_SCHEMA_VERSION) return fallback;

  const settings = envelope.settings;
  if (typeof settings !== 'object' || settings === null || Array.isArray(settings)) {
    return fallback;
  }
  const record = settings as Record<string, unknown>;
  if (typeof record.music !== 'number' || !Number.isFinite(record.music)) return fallback;
  if (typeof record.sfx !== 'number' || !Number.isFinite(record.sfx)) return fallback;

  return {
    music: clampVolume(record.music),
    sfx: clampVolume(record.sfx),
  };
}
