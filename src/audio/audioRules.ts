import type { PresentationCue } from '../presentation/cues';
import type { MusicTrack, SfxName } from '../presentation/assets';

/**
 * Pure audio rules: settings clamping, persistence parsing, mixing gains,
 * the autoplay gate and the cue-to-SFX mapping. No DOM or Web Audio types
 * here so the rules can be proven headlessly.
 */

export interface AudioSettings {
  master: number;
  music: number;
  sfx: number;
}

export const AUDIO_SETTINGS_VERSION = 1;

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  master: 0.8,
  music: 0.55,
  sfx: 0.8,
};

export function clampVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return clampVolume(fallback, 0);
  }
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export function normalizeAudioSettings(
  input: unknown,
  defaults: AudioSettings = DEFAULT_AUDIO_SETTINGS,
): AudioSettings {
  const safeDefaults: AudioSettings = {
    master: clampVolume(defaults.master, 0.8),
    music: clampVolume(defaults.music, 0.55),
    sfx: clampVolume(defaults.sfx, 0.8),
  };
  if (typeof input !== 'object' || input === null) {
    return safeDefaults;
  }
  const record = input as Record<string, unknown>;
  return {
    master:
      record.master === undefined
        ? safeDefaults.master
        : clampVolume(record.master, safeDefaults.master),
    music:
      record.music === undefined
        ? safeDefaults.music
        : clampVolume(record.music, safeDefaults.music),
    sfx:
      record.sfx === undefined ? safeDefaults.sfx : clampVolume(record.sfx, safeDefaults.sfx),
  };
}

export function serializeAudioSettings(settings: AudioSettings): string {
  const normalized = normalizeAudioSettings(settings);
  return JSON.stringify({
    version: AUDIO_SETTINGS_VERSION,
    master: normalized.master,
    music: normalized.music,
    sfx: normalized.sfx,
  });
}

export function parseStoredAudioSettings(
  raw: string | null | undefined,
  defaults: AudioSettings = DEFAULT_AUDIO_SETTINGS,
): AudioSettings {
  if (typeof raw !== 'string' || raw.length === 0) {
    return normalizeAudioSettings(defaults, defaults);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return normalizeAudioSettings(defaults, defaults);
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return normalizeAudioSettings(defaults, defaults);
  }
  const record = parsed as Record<string, unknown>;
  if (record.version !== AUDIO_SETTINGS_VERSION) {
    return normalizeAudioSettings(defaults, defaults);
  }
  return normalizeAudioSettings(record, defaults);
}

/** Effective linear gains for the Web Audio graph. */
export function mixGains(settings: AudioSettings): AudioSettings {
  const safe = normalizeAudioSettings(settings);
  return {
    master: safe.master,
    music: safe.master * safe.music,
    sfx: safe.master * safe.sfx,
  };
}

export interface AudioGateState {
  unlocked: boolean;
}

/** Browser autoplay rules: audio may only start after the first user input. */
export function createAudioGate(): AudioGateState {
  return { unlocked: false };
}

export function unlockAudioGate(state: AudioGateState): AudioGateState {
  if (state.unlocked) return state;
  return { unlocked: true };
}

export function canStartAudio(state: AudioGateState): boolean {
  return state.unlocked;
}

/**
 * Music follows the run's chapter loop (1..3); the post-game sandbox plays
 * the fourth ambient loop so every committed track is reachable.
 */
export function musicTrackForChapter(
  chapter: number | null | undefined,
  postGame = false,
): MusicTrack {
  if (postGame) return 'chapter-4';
  const index = Number.isFinite(chapter) ? Math.round(chapter as number) : 1;
  if (index <= 1) return 'chapter-1';
  if (index === 2) return 'chapter-2';
  return 'chapter-3';
}

export function sfxForCue(cue: PresentationCue): SfxName | null {
  switch (cue.kind) {
    case 'ore-collected':
      return 'ore-collected';
    case 'cargo-sold':
      return 'sale-chime';
    case 'docked':
      return 'dock';
    case 'undocked':
      return 'undock';
    case 'skill-node-bought':
      return 'ui-click';
    case 'asteroid-destroyed':
      return 'debris';
    case 'gate-travel':
      return 'gate-whoosh';
    case 'mission-complete':
      return 'mission-complete';
    case 'transmission-ping':
      return 'transmission-ping';
    default:
      return null;
  }
}

/** One SFX per distinct name per frame so bursts do not stack into noise. */
export function sfxForCues(cues: readonly PresentationCue[]): SfxName[] {
  const result: SfxName[] = [];
  for (const cue of cues) {
    const sfx = sfxForCue(cue);
    if (sfx && !result.includes(sfx)) {
      result.push(sfx);
    }
  }
  return result;
}

