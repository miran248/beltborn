import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation, type SimSnapshot } from '../src/simulation/simulation';
import type { StoryMessageSnapshot, StorySnapshot } from '../src/simulation/story';
import {
  derivePresentationFrame,
  thrustIntensity,
  type FrameOptions,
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
const OPTIONS: FrameOptions = { minThrustSpeed: 12, fullThrustSpeed: 168 };

function baseSnapshot(overrides: Partial<SimSnapshot> = {}): SimSnapshot {
  const sim = new Simulation(createDefaultConfig());
  return { ...sim.getSnapshot(), ...overrides };
}

function storySnapshot(overrides: Partial<StorySnapshot> = {}): StorySnapshot {
  return {
    phase: 'story',
    postGame: false,
    activeMission: null,
    completedMissionIds: [],
    completedChapterIds: [],
    chapter: null,
    chapters: [],
    missionLog: [],
    unlockedGateIds: [],
    allGatesUnlocked: false,
    activeMessage: null,
    blockingDialogue: false,
    sideOrders: [],
    generatedOrders: [],
    xpEarned: 0,
    creditsEarned: 0,
    totalMissions: 15,
    completedMissions: 0,
    ...overrides,
  };
}

function transmission(text: string, speaker = 'nine'): StoryMessageSnapshot {
  return {
    kind: 'transmission',
    speaker,
    speakerName: speaker,
    portrait: null,
    text,
    duration: 6,
    remaining: 6,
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

  it('maps chapters 1..3 to their loops and the post-game to the fourth loop', () => {
    expect(musicTrackForChapter(1)).toBe('chapter-1');
    expect(musicTrackForChapter(2)).toBe('chapter-2');
    expect(musicTrackForChapter(3)).toBe('chapter-3');
    expect(musicTrackForChapter(3, true)).toBe('chapter-4');
    expect(musicTrackForChapter(1, true)).toBe('chapter-4');
    expect(musicTrackForChapter(undefined)).toBe('chapter-1');
    expect(musicTrackForChapter(0)).toBe('chapter-1');
    expect(musicTrackForChapter(99)).toBe('chapter-3');
  });
});

describe('presentation cues to SFX', () => {
  it('maps every cue kind to its sound', () => {
    const cases: Array<[PresentationCue, string]> = [
      [{ kind: 'ore-collected', amount: 1, x: 0, y: 0 }, 'ore-collected'],
      [{ kind: 'cargo-sold', credits: 20 }, 'sale-chime'],
      [{ kind: 'docked' }, 'dock'],
      [{ kind: 'undocked' }, 'undock'],
      [{ kind: 'skill-node-bought', id: 'expanded-hold' }, 'ui-click'],
      [{ kind: 'asteroid-destroyed', id: 0, x: 0, y: 0 }, 'debris'],
      [{ kind: 'gate-travel', sectorName: 'Inner Rim' }, 'gate-whoosh'],
      [{ kind: 'mission-complete', missionId: 'm01' }, 'mission-complete'],
      [{ kind: 'transmission-ping', speaker: 'nine' }, 'transmission-ping'],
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
    const frame = derivePresentationFrame(null, snapshot, OPTIONS);
    expect(frame.cues).toEqual([]);
    expect(frame.loops).toEqual({ miningBeam: false, thrust: 0 });
  });

  it('fires ore-collected when cargo grows, anchored at the beam end', () => {
    const before = baseSnapshot();
    const after = baseSnapshot({
      cargo: { used: 2, capacity: 20, units: { ore: 2 } },
      beam: { active: true, targetId: 0, startX: 832, startY: 600, endX: 700, endY: 600 },
    });
    const frame = derivePresentationFrame(before, after, OPTIONS);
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
    expect(derivePresentationFrame(before, sold, OPTIONS).cues).toEqual([
      { kind: 'cargo-sold', credits: 20 },
    ]);

    const rewardOnly = baseSnapshot({
      cargo: { used: 4, capacity: 20, units: { ore: 4 } },
      credits: 100,
    });
    expect(derivePresentationFrame(before, rewardOnly, OPTIONS).cues).toEqual([]);
  });

  it('fires dock and undock only on edges', () => {
    const undocked = baseSnapshot({ docked: false });
    const docked = baseSnapshot({ docked: true });
    expect(derivePresentationFrame(undocked, docked, OPTIONS).cues).toEqual([
      { kind: 'docked' },
    ]);
    expect(derivePresentationFrame(docked, undocked, OPTIONS).cues).toEqual([
      { kind: 'undocked' },
    ]);
    expect(derivePresentationFrame(docked, docked, OPTIONS).cues).toEqual([]);
  });

  it('fires skill-node-bought when a skill node rank increases', () => {
    const before = baseSnapshot();
    const ranks = { ...before.progression.nodeRanks, 'expanded-hold': 1 };
    const after = baseSnapshot({
      progression: { ...before.progression, nodeRanks: ranks },
    });
    expect(derivePresentationFrame(before, after, OPTIONS).cues).toEqual([
      { kind: 'skill-node-bought', id: 'expanded-hold' },
    ]);
    expect(derivePresentationFrame(after, after, OPTIONS).cues).toEqual([]);
    // A respec lowering ranks is not a purchase cue.
    expect(derivePresentationFrame(after, before, OPTIONS).cues).toEqual([]);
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
    expect(derivePresentationFrame(before, after, OPTIONS).cues).toEqual([
      { kind: 'asteroid-destroyed', id: target.id, x: target.x, y: target.y },
    ]);
    expect(derivePresentationFrame(after, after, OPTIONS).cues).toEqual([]);
  });

  it('fires gate-travel alone when the sector changes by gate', () => {
    const before = baseSnapshot();
    const after = baseSnapshot({
      sector: { ...before.sector, id: 'inner-rim', name: 'Inner Rim' },
      cargo: { used: 3, capacity: 20, units: { ore: 3 } },
    });
    const frame = derivePresentationFrame(before, after, OPTIONS);
    expect(frame.cues).toEqual([{ kind: 'gate-travel', sectorName: 'Inner Rim' }]);
  });

  it('reports a tow home as a dock cue, not a gate jump', () => {
    const before = baseSnapshot({ towCount: 0 });
    const after = baseSnapshot({
      sector: { ...before.sector, id: 'inner-rim', name: 'Inner Rim' },
      towCount: 1,
      docked: true,
    });
    expect(derivePresentationFrame(before, after, OPTIONS).cues).toEqual([{ kind: 'docked' }]);
  });

  it('fires mission-complete for newly completed story missions', () => {
    const before = baseSnapshot({ story: storySnapshot() });
    const after = baseSnapshot({
      story: storySnapshot({ completedMissionIds: ['m01'], completedMissions: 1 }),
    });
    expect(derivePresentationFrame(before, after, OPTIONS).cues).toEqual([
      { kind: 'mission-complete', missionId: 'm01' },
    ]);
    expect(
      derivePresentationFrame(before, baseSnapshot({ story: storySnapshot() }), OPTIONS).cues,
    ).toEqual([]);
  });

  it('fires transmission-ping for a new timed transmission line only', () => {
    const noStory = baseSnapshot({ story: null });
    const firstLine = baseSnapshot({
      story: storySnapshot({ activeMessage: transmission('Wake up, miner.') }),
    });
    expect(derivePresentationFrame(noStory, firstLine, OPTIONS).cues).toEqual([
      { kind: 'transmission-ping', speaker: 'nine' },
    ]);
    expect(derivePresentationFrame(firstLine, firstLine, OPTIONS).cues).toEqual([]);

    const nextLine = baseSnapshot({
      story: storySnapshot({ activeMessage: transmission('Second line.') }),
    });
    expect(derivePresentationFrame(firstLine, nextLine, OPTIONS).cues).toEqual([
      { kind: 'transmission-ping', speaker: 'nine' },
    ]);

    const dialogue = baseSnapshot({
      story: storySnapshot({
        activeMessage: { ...transmission('Bye.'), kind: 'dialogue', remaining: 0 },
      }),
    });
    expect(derivePresentationFrame(firstLine, dialogue, OPTIONS).cues).toEqual([]);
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

  it('covers a real mining tick from the simulation', () => {
    const config = createDefaultConfig();
    const sector = config.sectors[0]!;
    sector.station = { ...sector.station, x: 1600, y: 600 };
    sector.spawn = { x: 820, y: 600 };
    sector.asteroids = {
      ...sector.asteroids,
      slots: [{ id: 0, x: 700, y: 600, radius: 40 }],
    };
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
      const frame = derivePresentationFrame(previous, current, OPTIONS);
      for (const cue of frame.cues) {
        if (cue.kind === 'ore-collected') collected += cue.amount;
      }
      previous = current;
    }
    expect(collected).toBe(sim.getSnapshot().cargo.used);
    expect(collected).toBeGreaterThan(0);
  });
});
