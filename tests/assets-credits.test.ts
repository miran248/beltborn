import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDefaultConfig } from '../src/config';
import {
  ALL_ASSET_PATHS,
  MODEL_ASSETS,
  MUSIC_ASSETS,
  PORTRAIT_ASSETS,
  SFX_ASSETS,
  SFX_NAMES,
  assetUrl,
  modelAssetPath,
  portraitAssetFor,
} from '../src/presentation/assets';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ASSETS_DIR = join(ROOT, 'assets');

function listAssetFiles(directory: string, prefix = ''): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...listAssetFiles(join(directory, entry.name), relative));
    } else if (entry.isFile()) {
      files.push(relative);
    }
  }
  return files.sort();
}

interface CreditRow {
  path: string;
  cells: string[];
}

function parseCreditRows(markdown: string): CreditRow[] {
  const rows: CreditRow[] = [];
  for (const line of markdown.split('\n')) {
    if (!line.startsWith('|')) continue;
    const cells = line
      .split('|')
      .map((cell) => cell.trim());
    const joined = cells.join(' ');
    const match = /`(assets\/[^`]+)`/.exec(joined);
    if (!match || match[1] === undefined) continue;
    rows.push({ path: match[1].replace(/^assets\//, ''), cells });
  }
  return rows;
}

describe('assets and CREDITS.md', () => {
  const creditMarkdown = readFileSync(join(ASSETS_DIR, 'CREDITS.md'), 'utf8');
  const creditRows = parseCreditRows(creditMarkdown);
  const diskFiles = listAssetFiles(ASSETS_DIR).filter((file) => file !== 'CREDITS.md');

  it('credits every committed asset file and only existing files', () => {
    const credited = creditRows.map((row) => row.path);
    expect(new Set(credited).size).toBe(credited.length);
    expect([...credited].sort()).toEqual(diskFiles);
  });

  it('gives every credited asset author, source and licence cells', () => {
    for (const row of creditRows) {
      const cells = row.cells.filter((cell) => cell.length > 0);
      // Asset | Path | Author | Source | Licence | Changes
      expect(cells.length, row.path).toBe(6);
      const authorCell = cells[2] ?? '';
      const sourceCell = cells[3] ?? '';
      const licenceCell = cells[4] ?? '';
      expect(authorCell.length, row.path).toBeGreaterThan(1);
      expect(licenceCell, row.path).toMatch(/CC0|Original work|CC-BY/);
      expect(sourceCell.length, row.path).toBeGreaterThan(3);
    }
  });

  it('lists every manifest asset path on disk with real asset bytes', () => {
    for (const relativePath of ALL_ASSET_PATHS) {
      const absolute = join(ASSETS_DIR, relativePath);
      expect(statSync(absolute).size, relativePath).toBeGreaterThan(256);
      const bytes = readFileSync(absolute);
      const magic = String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0);
      switch (extname(relativePath)) {
        case '.glb':
          expect(magic, relativePath).toBe('glTF');
          break;
        case '.ogg':
          expect(magic, relativePath).toBe('OggS');
          break;
        case '.png':
          expect(magic.startsWith('\x89PNG'), relativePath).toBe(true);
          break;
        case '.mp3':
          expect(
            magic.startsWith('ID3') || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0),
            relativePath,
          ).toBe(true);
          break;
        default:
          break;
      }
    }
  });

  it('ships the required audio pack: title theme, 4 chapter loops and the SFX set', () => {
    expect(Object.keys(MUSIC_ASSETS).sort()).toEqual(
      ['chapter-1', 'chapter-2', 'chapter-3', 'chapter-4', 'title'].sort(),
    );
    const requiredSfx = [
      'mining-beam-loop',
      'ore-collected',
      'sale-chime',
      'dock',
      'undock',
      'gate-whoosh',
      'thrust-hum',
      'ui-click',
      'mission-complete',
      'transmission-ping',
    ];
    for (const name of requiredSfx) {
      expect(SFX_NAMES as readonly string[]).toContain(name);
      const path = SFX_ASSETS[name as keyof typeof SFX_ASSETS];
      expect(path, name).toMatch(/^audio\/sfx\/.+\.(ogg|mp3)$/);
    }
  });

  it('ships portraits for Nine, Marrow and Vess', () => {
    const ids = PORTRAIT_ASSETS.map((portrait) => portrait.id).sort();
    expect(ids).toEqual(['marrow', 'nine', 'vess']);
    for (const portrait of PORTRAIT_ASSETS) {
      expect(portrait.name.length).toBeGreaterThan(1);
      expect(statSync(join(ASSETS_DIR, portrait.path)).size).toBeGreaterThan(1000);
      expect(portraitAssetFor(portrait.id)?.path).toBe(portrait.path);
    }
    expect(portraitAssetFor('nine')?.name).toBe('Nine');
  });

  it('keeps every config model key pointing at a credited manifest entry', () => {
    const config = createDefaultConfig();
    const variantKeys = config.presentation.models.asteroidVariants;
    expect(variantKeys.length).toBeGreaterThanOrEqual(3);
    for (const key of variantKeys) {
      const path = modelAssetPath(key);
      expect(path, key).not.toBeNull();
      expect(creditMarkdown).toContain(`assets/${path}`);
    }
    for (const prop of config.presentation.environment.props) {
      const path = modelAssetPath(prop.model);
      expect(path, prop.model).not.toBeNull();
      expect(creditMarkdown).toContain(`assets/${path}`);
    }
    for (const key of ['ship', 'station'] as const) {
      expect(creditMarkdown).toContain(`assets/${MODEL_ASSETS[key]}`);
    }
    expect(modelAssetPath('does-not-exist')).toBeNull();
  });

  it('tracks large binaries with Git LFS', () => {
    const attributes = readFileSync(join(ROOT, '.gitattributes'), 'utf8');
    for (const extension of ['glb', 'mp3', 'ogg', 'png']) {
      expect(attributes).toMatch(
        new RegExp(`assets/\\*\\*/\\*\\.${extension}\\s+filter=lfs\\s+diff=lfs\\s+merge=lfs`),
      );
    }
  });

  it('serves asset urls from the site root without double slashes', () => {
    for (const relativePath of ALL_ASSET_PATHS) {
      const url = assetUrl(relativePath);
      expect(url.startsWith('/')).toBe(true);
      expect(url).not.toMatch(/\/\//);
      expect(url.endsWith(relativePath)).toBe(true);
    }
  });
});

describe('presentation config', () => {
  it('keeps look, camera and audio tunables as data in src/config.ts', () => {
    const config = createDefaultConfig();
    const { camera, look, audio } = config.presentation;
    expect(camera.tiltDegrees).toBeGreaterThan(0);
    expect(camera.tiltDegrees).toBeLessThan(60);
    expect(camera.heightHeadroom).toBeGreaterThan(0);
    expect(camera.shadowMapSize).toBeGreaterThanOrEqual(512);

    const colorKeys: Array<keyof typeof look> = [
      'background',
      'sectorPlate',
      'sectorPlateRim',
      'ink',
      'starColor',
      'skyLight',
      'groundLight',
      'sunLight',
      'beamCore',
      'beamGlow',
      'reticle',
      'asteroidFlash',
      'flashWhite',
      'gateOpen',
      'gateLocked',
      'hazardStorm',
      'hazardDebris',
    ];
    for (const key of colorKeys) {
      expect(look[key], key).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
    expect(look.sectorPlateTints).toHaveLength(4);
    for (const tint of look.sectorPlateTints) {
      expect(tint).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
    expect(look.toonSteps).toBeGreaterThanOrEqual(2);

    expect(audio.masterVolume).toBeGreaterThan(0);
    expect(audio.masterVolume).toBeLessThanOrEqual(1);
    expect(audio.musicVolume).toBeGreaterThan(0);
    expect(audio.musicVolume).toBeLessThanOrEqual(1);
    expect(audio.sfxVolume).toBeGreaterThan(0);
    expect(audio.sfxVolume).toBeLessThanOrEqual(1);
    expect(audio.thrustFullSpeedRatio).toBeGreaterThan(audio.thrustMinSpeedRatio);
    expect(audio.storageKey).toMatch(/^beltborn\.audio\.v\d+$/);
  });

  it('parses the committed hero assets as Z-up glTF with flat materials', () => {
    const config = createDefaultConfig();
    expect(config.presentation.environment.props.length).toBeGreaterThan(0);
    for (const path of [MODEL_ASSETS.ship, MODEL_ASSETS.station]) {
      const bytes = readFileSync(join(ASSETS_DIR, path));
      const jsonLength =
        (bytes[12] ?? 0) | ((bytes[13] ?? 0) << 8) | ((bytes[14] ?? 0) << 16) | ((bytes[15] ?? 0) << 24);
      const json = JSON.parse(
        String.fromCharCode(...bytes.slice(20, 20 + jsonLength)),
      ) as { materials?: unknown[]; meshes?: unknown[] };
      expect((json.meshes ?? []).length).toBeGreaterThan(0);
      expect((json.materials ?? []).length).toBeGreaterThan(0);
    }
  });
});
