import type { PresentationCue } from '../presentation/cues';
import type { MusicTrack, SfxName } from '../presentation/assets';

/**
 * Pure audio rules: the autoplay gate, chapter-to-music mapping and the
 * cue-to-SFX mapping. Volume values and their persistence live in the app
 * settings model (`src/app/settingsModel.ts`, `beltborn.settings`), which the
 * audio engine follows through `setVolumes`.
 */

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
