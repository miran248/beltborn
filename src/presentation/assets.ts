import type { CharacterId } from '../simulation/types';

/**
 * Asset manifest for the presentation pass: every runtime asset path is listed
 * here (relative to the assets/ public directory) and credited in
 * assets/CREDITS.md. Paths stay pure data so the manifest can be checked
 * headlessly against the committed files.
 */

type EnvBase = { env?: { BASE_URL?: string } };

const baseUrl = (import.meta as unknown as EnvBase).env?.BASE_URL ?? '/';

/**
 * Resolve an asset path from the manifest (relative to assets/) against a site
 * base (default: Vite's BASE_URL, e.g. '/' locally or '/beltborn/' on GitHub
 * Pages). Both sides are normalized so a base without a trailing slash and a
 * path with a leading slash produce one clean URL with no double slashes.
 */
export function assetUrl(relativePath: string, base: string = baseUrl): string {
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const clean = relativePath.replace(/^\/+/, '');
  return `${normalizedBase}${clean}`;
}

export const MODEL_ASSETS = {
  ship: 'models/hero/ship.glb',
  station: 'models/hero/station.glb',
  nine: 'models/hero/nine.glb',
  marrow: 'models/hero/marrow.glb',
  vess: 'models/hero/vess.glb',
  rock: 'models/space-kit/rock.glb',
  rock_crystals: 'models/space-kit/rock_crystals.glb',
  rock_crystalsLargeA: 'models/space-kit/rock_crystalsLargeA.glb',
  rock_largeA: 'models/space-kit/rock_largeA.glb',
  rock_largeB: 'models/space-kit/rock_largeB.glb',
  rocks_smallA: 'models/space-kit/rocks_smallA.glb',
  meteor: 'models/space-kit/meteor.glb',
  meteor_detailed: 'models/space-kit/meteor_detailed.glb',
  satelliteDish_large: 'models/space-kit/satelliteDish_large.glb',
  gate_simple: 'models/space-kit/gate_simple.glb',
  structure: 'models/space-kit/structure.glb',
  platform_large: 'models/space-kit/platform_large.glb',
  craft_miner: 'models/space-kit/craft_miner.glb',
} as const;

export type ModelKey = keyof typeof MODEL_ASSETS;

export interface PortraitAsset {
  id: CharacterId;
  name: string;
  path: string;
}

export const PORTRAIT_ASSETS: readonly PortraitAsset[] = [
  { id: 'nine', name: 'Nine', path: 'portraits/nine.png' },
  { id: 'marrow', name: 'Marrow', path: 'portraits/marrow.png' },
  { id: 'vess', name: 'Vess', path: 'portraits/vess.png' },
];

export type MusicTrack =
  | 'title'
  | 'chapter-1'
  | 'chapter-2'
  | 'chapter-3'
  | 'chapter-4';

export const MUSIC_ASSETS: Record<MusicTrack, string> = {
  title: 'audio/music/title-theme.mp3',
  'chapter-1': 'audio/music/ambient-chapter-1.mp3',
  'chapter-2': 'audio/music/ambient-chapter-2.mp3',
  'chapter-3': 'audio/music/ambient-chapter-3.mp3',
  'chapter-4': 'audio/music/ambient-chapter-4.mp3',
};

export type SfxName =
  | 'ore-collected'
  | 'sale-chime'
  | 'dock'
  | 'undock'
  | 'gate-whoosh'
  | 'ui-click'
  | 'mission-complete'
  | 'transmission-ping'
  | 'debris';

export type LoopName = 'mining-beam-loop' | 'thrust-hum';

export type SoundName = SfxName | LoopName;

export const SFX_ASSETS: Record<SoundName, string> = {
  'mining-beam-loop': 'audio/sfx/mining-beam-loop.ogg',
  'thrust-hum': 'audio/sfx/thrust-hum.ogg',
  'ore-collected': 'audio/sfx/ore-collected.ogg',
  'sale-chime': 'audio/sfx/sale-chime.ogg',
  dock: 'audio/sfx/dock.ogg',
  undock: 'audio/sfx/undock.ogg',
  'gate-whoosh': 'audio/sfx/gate-whoosh.ogg',
  'ui-click': 'audio/sfx/ui-click.ogg',
  'mission-complete': 'audio/sfx/mission-complete.ogg',
  'transmission-ping': 'audio/sfx/transmission-ping.ogg',
  debris: 'audio/sfx/debris.ogg',
};

export const SFX_NAMES: readonly SoundName[] = [
  'mining-beam-loop',
  'thrust-hum',
  'ore-collected',
  'sale-chime',
  'dock',
  'undock',
  'gate-whoosh',
  'ui-click',
  'mission-complete',
  'transmission-ping',
  'debris',
];

export const ALL_ASSET_PATHS: readonly string[] = [
  ...Object.values(MODEL_ASSETS),
  ...PORTRAIT_ASSETS.map((portrait) => portrait.path),
  ...Object.values(MUSIC_ASSETS),
  ...Object.values(SFX_ASSETS),
];

export function modelAssetPath(key: string): string | null {
  if (Object.prototype.hasOwnProperty.call(MODEL_ASSETS, key)) {
    return MODEL_ASSETS[key as ModelKey];
  }
  return null;
}

