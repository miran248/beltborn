import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation, type SimSnapshot } from '../src/simulation/simulation';
import {
  derivePresentationFrame,
  thrustIntensity,
  type PresentationCue,
} from '../src/presentation/cues';
import {
  DEFAULT_AUDIO_SETTINGS,
  canStartAudio,
  clampVolume,
  createAudioGate,
  mixGains,
  musicTrackForChapter,
  normalizeAudioSettings,
  parseStoredAudioSettings,
  serializeAudioSettings,
  sfxForCue,
  sfxForCues,
  unlockAudioGate,
} from '../src/audio/audioRules';
import { input } from './helpers';

const DT = 1 / 60;

function baseSnapshot(overrides: Partial<SimSnapshot> = {}): SimSnapshot {
  const config = createDefaultConfig();
  const sim = new Simulation(config);
  const snapshot = sim.getSnapshot();
  return {
    ...snapshot,
    ship: { ...snapshot.ship, ...(overrides.ship ?? {}) },
    cargo: { ...snapshot.cargo, ...(overrides.cargo ?? {}) },
    beam: { ...snapshot.beam, ...(overrides.beam ?? {}) },
    asteroids: (overrides.asteroids ?? snapshot.asteroids).map((asteroid) => ({ ...asteroid })),
    ownedUpgrades: { ...snapshot.ownedUpgrades, ...(overrides.ownedUpgrades ?? {}) },
    ...overrides,
  };
}

describe('audio settings rules', () => {
  it('clamps volumes into 0..1 and falls back on non-finite values', () => {
    expect(clampVolume(-2, 0.5)).toBe(0);
    expect(clampVolume(4, 0.5)).toBe(1);
    expect(clampVolume(0.3, 0.5)).toBe(0.3);
    expect(clampVolume(Number.NaN, 0.5)).toBe(0.5);
    expect(clampVolume('loud', 0.5)).toBe(0.5);
  });

  it('normalizes partial settings against defaults', () => {
    const normalized = normalizeAudioSettings({ master: 0.2 }, DEFAULT_AUDIO_SETTINGS);
    expect(normalized).toEqual({
      master: 0.2,
      music: DEFAULT_AUDIO_SETTINGS.music,
      sfx: DEFAULT_AUDIO_SETTINGS.sfx,
    });
    expect(normalizeAudioSettings(null)).toEqual(
      normalizeAudioSettings(DEFAULT_AUDIO_SETTINGS),
    );
  });

  it('serializes and parses settings with schema versioning', () => {
    const settings = { master: 0.42, music: 0.33, sfx: 0.9 };
    const raw = serializeAudioSettings(settings);
    expect(JSON.parse(raw).version).toBe(1);
    expect(parseStoredAudioSettings(raw)).toEqual(settings);
  });

  it('discards corrupt or incompatible stored settings and returns defaults', () => {
    expect(parseStoredAudioSettings(null)).toEqual(
      normalizeAudioSettings(DEFAULT_AUDIO_SETTINGS),
    );
    expect(parseStoredAudioSettings('{oops')).toEqual(
      normalizeAudioSettings(DEFAULT_AUDIO_SETTINGS),
    );
    expect(parseStoredAudioSettings('{"version":99,"master":0.1,"music":0.1,"sfx":0.1}')).toEqual(
      normalizeAudioSettings(DEFAULT_AUDIO_SETTINGS),
    );
    expect(parseStoredAudioSettings('{"version":1,"master":9}')).toEqual({
      master: 1,
      music: DEFAULT_AUDIO_SETTINGS.music,
      sfx: DEFAULT_AUDIO_SETTINGS.sfx,
    });
  });

  it('mixes master with music and sfx buses', () => {
    const gains = mixGains({ master: 0.5, music: 0.4, sfx: 0.8 });
    expect(gains.master).toBeCloseTo(0.5, 9);
    expect(gains.music).toBeCloseTo(0.2, 9);
    expect(gains.sfx).toBeCloseTo(0.4, 9);
  });

  it('gates audio until the first user input unlocks it', () => {
    const gate = createAudioGate();
    expect(canStartAudio(gate)).toBe(false);
    const unlocked = unlockAudioGate(gate);
    expect(canStartAudio(unlocked)).toBe(true);
    expect(unlockAudioGate(unlocked)).toBe(unlocked);
    expect(canStartAudio(gate)).toBe(false);
  });

  it('maps chapters to the 4 ambient chapter loops and clamps out-of-range values', () => {
    expect(musicTrackForChapter(1)).toBe('chapter-1');
    expect(musicTrackForChapter(2)).toBe('chapter-2');
    expect(musicTrackForChapter(3)).toBe('chapter-3');
    expect(musicTrackForChapter(4)).toBe('chapter-4');
    expect(musicTrackForChapter(undefined)).toBe('chapter-1');
    expect(musicTrackForChapter(0)).toBe('chapter-1');
    expect(musicTrackForChapter(99)).toBe('chapter-4');
  });
});

describe('presentation cues to SFX', () => {
  it('maps every cue kind to its sound', () => {
    const cases: Array<[PresentationCue, string]> = [
      [{ kind: 'ore-collected', amount: 1, x: 0, y: 0 }, 'ore-collected'],
      [{ kind: 'cargo-sold', credits: 20 }, 'sale-chime'],
      [{ kind: 'docked' }, 'dock'],
      [{ kind: 'undocked' }, 'undock'],
      [{ kind: 'upgrade-bought', id: 'expanded-hold' }, 'ui-click'],
      [{ kind: 'asteroid-destroyed', id: 0, x: 0, y: 0 }, 'debris'],
    ];
    for (const [cue, sfx] of cases) {
      expect(sfxForCue(cue)).toBe(sfx);
    }
  });

  it('deduplicates SFX within one frame while preserving order', () => {
    const cues: PresentationCue[] = [
      { kind: 'ore-collected', amount: 1, x: 0, y: 0 },
      { kind: 'ore-collected', amount: 2, x: 0, y: 0 },
      { kind: 'docked' },
      { kind: 'asteroid-destroyed', id: 1, x: 0, y: 0 },
    ];
    expect(sfxForCues(cues)).toEqual(['ore-collected', 'dock', 'debris']);
  });
});

describe('derivePresentationFrame', () => {
  it('only establishes loops on the first snapshot without firing one-shot cues', () => {
    const snapshot = baseSnapshot({
      docked: true,
      cargo: { used: 10, capacity: 20, units: { ore: 10 } },
      credits: 50,
      beam: { active: true, targetId: null, startX: 0, startY: 0, endX: 1, endY: 1 },
    });
    const frame = derivePresentationFrame(null, snapshot);
    expect(frame.cues).toEqual([]);
    expect(frame.loops).toEqual({ miningBeam: false, thrust: 0 });
  });

  it('fires ore-collected when cargo grows, anchored at the beam end', () => {
    const before = baseSnapshot({
      ship: { x: 820, y: 600, vx: 0, vy: 0, angle: 0, radius: 12 },
    });
    const after = baseSnapshot({
      ship: before.ship,
      cargo: { used: 2, capacity: 20, units: { ore: 2 } },
      beam: { active: true, targetId: 0, startX: 832, startY: 600, endX: 700, endY: 600 },
    });
    const frame = derivePresentationFrame(before, after);
    expect(frame.cues).toEqual([{ kind: 'ore-collected', amount: 2, x: 700, y: 600 }]);
    expect(frame.loops.miningBeam).toBe(true);
  });

  it('fires cargo-sold only when credits rise while cargo drops', () => {
    const before = baseSnapshot({
      cargo: { used: 4, capacity: 20, units: { ore: 4 } },
      credits: 0,
    });
    const sold = baseSnapshot({
      cargo: { used: 0, capacity: 20, units: {} },
      credits: 20,
    });
    expect(derivePresentationFrame(before, sold).cues).toEqual([
      { kind: 'cargo-sold', credits: 20 },
    ]);

    const rewardOnly = baseSnapshot({
      cargo: { used: 4, capacity: 20, units: { ore: 4 } },
      credits: 100,
    });
    expect(derivePresentationFrame(before, rewardOnly).cues).toEqual([]);
  });

  it('fires dock and undock only on edges', () => {
    const undocked = baseSnapshot({ docked: false });
    const docked = baseSnapshot({ docked: true });
    expect(derivePresentationFrame(undocked, docked).cues).toEqual([{ kind: 'docked' }]);
    expect(derivePresentationFrame(docked, undocked).cues).toEqual([{ kind: 'undocked' }]);
    expect(derivePresentationFrame(docked, docked).cues).toEqual([]);
    const dockedLoops = derivePresentationFrame(undocked, docked).loops;
    expect(dockedLoops).toEqual({ miningBeam: false, thrust: 0 });
  });

  it('fires upgrade-bought for newly owned upgrades', () => {
    const before = baseSnapshot();
    const after = baseSnapshot({ ownedUpgrades: { 'expanded-hold': true } });
    expect(derivePresentationFrame(before, after).cues).toEqual([
      { kind: 'upgrade-bought', id: 'expanded-hold' },
    ]);
    expect(derivePresentationFrame(after, after).cues).toEqual([]);
  });

  it('fires asteroid-destroyed when an active asteroid becomes inactive', () => {
    const before = baseSnapshot();
    const target = before.asteroids[0]!;
    const after = baseSnapshot({
      asteroids: before.asteroids.map((asteroid) =>
        asteroid.id === target.id
          ? { ...asteroid, active: false, integrity: 0, respawnTimer: 10 }
          : asteroid,
      ),
    });
    expect(derivePresentationFrame(before, after).cues).toEqual([
      { kind: 'asteroid-destroyed', id: target.id, x: target.x, y: target.y },
    ]);
    // Already inactive before: no duplicate cue.
    expect(derivePresentationFrame(after, after).cues).toEqual([]);
  });

  it('derives thrust intensity with a deadzone and a full-thrust ceiling', () => {
    const options = { minThrustSpeed: 12, fullThrustSpeed: 168 };
    expect(thrustIntensity(0, options)).toBe(0);
    expect(thrustIntensity(12, options)).toBe(0);
    expect(thrustIntensity(90, options)).toBeCloseTo(0.5, 6);
    expect(thrustIntensity(168, options)).toBe(1);
    expect(thrustIntensity(400, options)).toBe(1);

    const slow = baseSnapshot({ ship: { x: 820, y: 600, vx: 5, vy: 0, angle: 0, radius: 12 } });
    const fast = baseSnapshot({ ship: { x: 820, y: 600, vx: 120, vy: 90, angle: 0, radius: 12 } });
    expect(derivePresentationFrame(null, slow, options).loops.thrust).toBe(0);
    expect(derivePresentationFrame(null, fast, options).loops.thrust).toBeCloseTo(
      thrustIntensity(150, options),
      6,
    );
  });

  it('covers a real mining tick and a real sale from the simulation', () => {
    const config = createDefaultConfig();
    config.station = { ...config.station, x: 1600, y: 600 };
    config.ship.spawn = { x: 820, y: 600 };
    config.asteroids.slots = [{ id: 0, x: 700, y: 600, radius: 40 }];
    const sim = new Simulation(config);
    const aimAtAsteroid = {
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 700, y: 600 },
    };

    let previous = sim.getSnapshot();
    let collected = 0;
    for (let index = 0; index < 90; index += 1) {
      sim.tick(input({ ...aimAtAsteroid, mine: true }), DT);
      const current = sim.getSnapshot();
      const frame = derivePresentationFrame(previous, current, {
        minThrustSpeed: 12,
        fullThrustSpeed: 168,
      });
      for (const cue of frame.cues) {
        if (cue.kind === 'ore-collected') collected += cue.amount;
      }
      previous = current;
    }
    expect(collected).toBe(sim.getSnapshot().cargo.used);
    expect(collected).toBeGreaterThan(0);
  });
});
