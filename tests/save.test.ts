import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import {
  SAVE_SCHEMA_VERSION,
  autoSaveShouldWrite,
  deserializeRunState,
  serializeRunState,
} from '../src/simulation/save';
import {
  SAVE_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  SaveStore,
  createBrowserStorage,
  createMemoryStorage,
  type StorageLike,
} from '../src/app/saveStore';
import {
  SETTINGS_SCHEMA_VERSION,
  SLIDER_STEP,
  clampVolume,
  defaultSettingsFromConfig,
  deserializeSettings,
  serializeSettings,
} from '../src/app/settingsModel';
import { homeSector, input, sectorById } from './helpers';

const DT = 1 / 60;

function campaignConfig() {
  const config = createDefaultConfig();
  config.story.timing.transmissionLineSeconds = 0.1;
  const sector = homeSector(config);
  sector.station = { ...sector.station, x: 1060, y: 600, radius: 55, dockRadius: 120 };
  sector.spawn = { x: 950, y: 600 };
  sector.asteroids.slots = [
    { id: 0, x: 790, y: 636, radius: 22 },
    { id: 1, x: 790, y: 564, radius: 22 },
    { id: 2, x: 765, y: 600, radius: 16 },
  ];
  return config;
}

function mineUntil(sim: Simulation, predicate: () => boolean, maxTicks = 900): void {
  const mining = input({
    aimDirection: { x: -1, y: 0 },
    aimPoint: { x: 790, y: 600 },
    mine: true,
  });
  for (let i = 0; i < maxTicks; i += 1) {
    if (predicate()) return;
    sim.tick(mining, DT);
  }
}

describe('versioned run state save round-trip', () => {
  it('serializes and restores the full run state into a new simulation', () => {
    const config = campaignConfig();
    const sim = new Simulation(config);
    sim.startStory();
    mineUntil(sim, () => sim.getSnapshot().cargo.used >= 10);
    expect(sim.getSnapshot().cargo.used).toBe(10);
    expect(sim.getSnapshot().story?.completedMissionIds).toEqual(['m01']);
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    expect(sim.sellAll()).toEqual({ ok: true, units: 10, creditsEarned: 50 });
    expect(sim.getSnapshot().story?.completedMissionIds).toEqual(['m01', 'm02']);
    expect(sim.awardXp(120)).toEqual({
      ok: true,
      xpGained: 120,
      levelsGained: 1,
      level: 2,
    });
    expect(sim.buySkillNode('expanded-hold')).toEqual({ ok: true });

    const state = sim.getRunState();
    expect(state.progression).toEqual({
      xp: 195,
      level: 2,
      skillPoints: 0,
      skillRanks: { 'expanded-hold': 1 },
    });
    state.refineYieldCarry = { 'refined-ingot': 0.5 };
    state.hull = { value: 70, max: 100 };
    state.cargo = { ...state.cargo, alloy: 2, 'refined-ingot': 1 };
    state.towCount = 1;
    state.lastTowCargoLost = { ore: 2 };
    const firstRock = state.rocks[0];
    if (!firstRock) throw new Error('missing drifting rock');
    firstRock.x = 512.5;
    firstRock.y = 733.25;

    const raw = serializeRunState(state, '2026-12-28T12:00:00.000Z');
    const envelope = JSON.parse(raw) as Record<string, unknown>;
    expect(envelope.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(envelope.savedAt).toBe('2026-12-28T12:00:00.000Z');

    const result = deserializeRunState(raw, config);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.savedAt).toBe('2026-12-28T12:00:00.000Z');
    expect(result.state).toEqual(state);

    const restored = new Simulation(config, result.state);
    expect(restored.getRunState()).toEqual(state);
    const snapshot = restored.getSnapshot();
    expect(snapshot.sector.id).toBe(state.sectorId);
    expect(snapshot.time).toBe(state.time);
    expect(snapshot.ship).toMatchObject({
      x: state.ship.x,
      y: state.ship.y,
      vx: state.ship.vx,
      vy: state.ship.vy,
      angle: state.ship.angle,
    });
    expect(snapshot.cargo.used).toBe(3);
    expect(snapshot.cargo.capacity).toBe(40);
    expect(snapshot.cargo.units).toEqual(state.cargo);
    expect(snapshot.credits).toBe(state.credits);
    expect(snapshot.miningRate).toBe(4);
    expect(snapshot.skillStats.cargoCapacity).toBe(40);
    for (const savedAsteroid of state.asteroids) {
      const restoredAsteroid = snapshot.asteroids.find(
        (asteroid) => asteroid.id === savedAsteroid.id,
      );
      expect(restoredAsteroid).toMatchObject({
        active: savedAsteroid.active,
        integrity: savedAsteroid.integrity,
        respawnTimer: savedAsteroid.respawnTimer,
        flashTimer: savedAsteroid.flashTimer,
      });
    }
    expect(snapshot.progression).toMatchObject({
      xp: 195,
      level: 2,
      xpIntoLevel: 95,
      xpForNextLevel: 150,
      skillPoints: 0,
      totalSkillPoints: 1,
      spentSkillPoints: 1,
      nodeRanks: { 'expanded-hold': 1 },
      respecCost: 60,
      skillTreeOpen: false,
    });
    expect(snapshot.progression.nodeStatus['expanded-hold']).toMatchObject({
      rank: 1,
      canBuy: false,
      blockedReason: 'insufficient-points',
    });
    expect(snapshot.hull).toEqual({ value: 70, max: 100 });
    expect(snapshot.towCount).toBe(1);
    expect(snapshot.lastTowCargoLost).toEqual({ ore: 2 });
    const restoredRock = snapshot.hazards.driftingRocks.find(
      (rock) => rock.id === firstRock.id,
    );
    expect(restoredRock).toMatchObject({ x: 512.5, y: 733.25 });
    expect(snapshot.objective).toBe('Deliver 2 refined ingots');
    expect(snapshot.save).toEqual({ revision: 0, lastTrigger: null });
    expect(snapshot.story?.phase).toBe('story');
    expect(snapshot.story?.activeMission?.id).toBe('m03');
    expect(snapshot.story?.completedMissionIds).toEqual(['m01', 'm02']);
    expect(snapshot.story?.missionLog.find((entry) => entry.id === 'm01')?.state).toBe(
      'completed',
    );
  });

  it('round-trips skill points, ranks, level, xp, respec cost and refinery yield carry', () => {
    const config = campaignConfig();
    config.economy.startingCredits = 100;
    const sim = new Simulation(config);
    sim.awardXp(250); // level 3, 2 skill points
    expect(sim.buySkillNode('expanded-hold')).toEqual({ ok: true });
    expect(sim.buySkillNode('refinery-tuning')).toEqual({ ok: true });
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    const before = sim.getSnapshot();
    expect(before.progression).toMatchObject({
      xp: 250,
      level: 3,
      skillPoints: 0,
      spentSkillPoints: 2,
      respecCost: 70,
      nodeRanks: { 'expanded-hold': 1, 'refinery-tuning': 1 },
    });
    // Spend a refinery run so fractional yield carry is populated by real play.
    sim.undock();
    mineUntil(sim, () => sim.getSnapshot().cargo.used >= 4);
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    expect(sim.refine('refined-ingot')).toEqual({ ok: true });
    const state = sim.getRunState();
    expect(state.progression).toEqual({
      xp: state.progression.xp,
      level: 3,
      skillPoints: 0,
      skillRanks: { 'expanded-hold': 1, 'refinery-tuning': 1 },
    });

    const raw = serializeRunState(state, '2026-12-28T12:00:00.000Z');
    const result = deserializeRunState(raw, config);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.state).toEqual(state);

    const restored = new Simulation(config, result.state);
    expect(restored.getRunState()).toEqual(state);
    const snapshot = restored.getSnapshot();
    expect(snapshot.progression).toMatchObject({
      xp: state.progression.xp,
      level: 3,
      skillPoints: 0,
      spentSkillPoints: 2,
      respecCost: 70,
      nodeRanks: { 'expanded-hold': 1, 'refinery-tuning': 1 },
    });
    expect(snapshot.skillStats.cargoCapacity).toBe(40);
    expect(snapshot.skillStats.refineryYield).toBeCloseTo(1.1);
    expect(snapshot.cargo.capacity).toBe(40);
    restored.tick(input({ interactPressed: true }), DT);
    expect(restored.getSnapshot().docked).toBe(true);
    expect(restored.respecSkillTree()).toEqual({ ok: true, refundedPoints: 2, creditsSpent: 70 });
    expect(restored.getSnapshot().progression).toMatchObject({
      skillPoints: 2,
      spentSkillPoints: 0,
      respecCost: 0,
      nodeRanks: {},
    });
  });

  it('round-trips sector travel, active-sector asteroid state and story mission progress', () => {
    const config = createDefaultConfig();
    config.story.timing.transmissionLineSeconds = 0.1;
    const home = homeSector(config);
    const homeGate = home.gates.find((gate) => gate.destinationSectorId === 'inner-rim');
    if (!homeGate) throw new Error('missing home gate');
    home.spawn = { x: homeGate.x, y: homeGate.y };
    const inner = sectorById(config, 'inner-rim');
    inner.spawn = { x: 600, y: 625 };
    inner.station = { ...inner.station, x: 1300, y: 625 };
    inner.asteroids.slots = [{ id: 0, x: 460, y: 625, radius: 20 }];

    const sim = new Simulation(config);
    sim.startStory();
    // Complete chapter 1 through the story seam so the inner rim gate unlocks.
    sim.recordStoryEvent({ type: 'mine', oreTypeId: 'ore', units: 6 });
    sim.recordStoryEvent({ type: 'deliver', itemId: 'ore', units: 6 });
    sim.reportDelivery('ingot', 2);
    sim.recordStoryEvent({ type: 'dock', stationId: 'belt-station' });
    sim.reportDelivery('alloy', 1);
    sim.reportScan('founders-plaque');
    sim.recordStoryEvent({ type: 'dock', stationId: 'belt-station' });
    expect(sim.getSnapshot().story?.completedChapterIds).toEqual(['chapter-1']);
    expect(sim.getSnapshot().story?.unlockedGateIds).toEqual(['inner-rim']);

    // Travel through the unlocked gate and mine part of the rimstone objective.
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().sector.id).toBe('inner-rim');
    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 460, y: 625 },
      mine: true,
    });
    for (let i = 0; i < 240; i += 1) {
      if ((sim.getSnapshot().cargo.units.rimstone ?? 0) >= 3) break;
      sim.tick(mining, DT);
    }
    const state = sim.getRunState();
    expect(state.sectorId).toBe('inner-rim');
    expect(state.story?.phase).toBe('story');
    expect(state.story?.currentMissionIndex).toBe(5);
    expect(state.story?.missionProgress['m06']?.['mine-rimstone']).toBe(3);
    expect(state.asteroids[0]?.integrity).toBe(7);

    const raw = serializeRunState(state, '2026-12-28T12:00:00.000Z');
    const parsed = deserializeRunState(raw, config);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error(parsed.message);
    const restored = new Simulation(config, parsed.state);
    expect(restored.getRunState()).toEqual(state);

    const snapshot = restored.getSnapshot();
    expect(snapshot.sector.id).toBe('inner-rim');
    expect(snapshot.sector.oreTypeId).toBe('rimstone');
    expect(snapshot.asteroids).toHaveLength(1);
    expect(snapshot.asteroids[0]).toMatchObject({
      oreTypeId: 'rimstone',
      integrity: 7,
      active: true,
    });
    expect(snapshot.cargo.units.rimstone).toBe(3);
    expect(snapshot.story?.activeMission?.id).toBe('m06');
    expect(snapshot.story?.activeMission?.objectives[0]).toMatchObject({
      id: 'travel-inner-rim',
      done: true,
    });
    expect(snapshot.story?.activeMission?.objectives[1]).toMatchObject({
      id: 'mine-rimstone',
      progress: 3,
      amount: 8,
      done: false,
    });
    expect(snapshot.story?.unlockedGateIds).toEqual(['inner-rim']);
    expect(snapshot.gates.find((gate) => gate.destinationSectorId === 'home-belt')?.unlocked).toBe(
      true,
    );
    expect(snapshot.objective).toBe('Mine 8 units of rimstone');

    // The restored run keeps playing: mining advances the same objective.
    const restoredMining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 460, y: 625 },
      mine: true,
    });
    for (let i = 0; i < 120; i += 1) {
      if ((restored.getSnapshot().cargo.units.rimstone ?? 0) >= 5) break;
      restored.tick(restoredMining, DT);
    }
    expect(restored.getSnapshot().cargo.units.rimstone).toBe(5);
    expect(restored.getSnapshot().asteroids[0]?.integrity).toBe(5);
  });

  it('round-trips epilogue and post-game story flags', () => {
    const config = createDefaultConfig();
    config.story.timing.transmissionLineSeconds = 0.1;
    const sim = new Simulation(config);
    sim.startStory();
    for (let step = 0; step < config.story.missions.length; step += 1) {
      const mission = sim.getSnapshot().story?.activeMission;
      if (!mission) throw new Error('mission ended early');
      const definition = config.story.missions.find((entry) => entry.id === mission.id);
      if (!definition) throw new Error('mission definition missing');
      for (const objective of definition.objectives) {
        const amount = objective.amount ?? 1;
        switch (objective.verb) {
          case 'mine':
            sim.recordStoryEvent({
              type: 'mine',
              oreTypeId: objective.oreTypeId ?? 'ore',
              units: amount,
            });
            break;
          case 'deliver':
            sim.recordStoryEvent({
              type: 'deliver',
              itemId: objective.itemId ?? 'ore',
              units: amount,
            });
            break;
          case 'dock':
            sim.recordStoryEvent({
              type: 'dock',
              stationId: objective.stationId ?? 'belt-station',
            });
            break;
          case 'travel':
            sim.recordStoryEvent({
              type: 'travel',
              sectorId: objective.sectorId ?? 'inner-rim',
            });
            break;
          case 'scan':
            sim.recordStoryEvent({
              type: 'scan',
              targetId: objective.targetId ?? 'any',
            });
            break;
        }
      }
    }
    let snapshot = sim.getSnapshot();
    expect(snapshot.story?.phase).toBe('epilogue');
    const epilogueState = sim.getRunState();
    const epilogueSave = deserializeRunState(
      serializeRunState(epilogueState, '2026-12-28T12:00:00.000Z'),
      config,
    );
    expect(epilogueSave.ok).toBe(true);
    if (!epilogueSave.ok) throw new Error(epilogueSave.message);
    const epilogueRestored = new Simulation(config, epilogueSave.state);
    expect(epilogueRestored.getRunState()).toEqual(epilogueState);
    expect(epilogueRestored.getSnapshot().story?.phase).toBe('epilogue');

    // Drain transmissions and advance the epilogue dialogue to the post-game sandbox.
    for (let guard = 0; guard < 4000; guard += 1) {
      const message = epilogueRestored.getSnapshot().story?.activeMessage;
      if (!message || message.kind !== 'transmission') break;
      epilogueRestored.tick(input(), DT);
    }
    expect(epilogueRestored.getSnapshot().story?.blockingDialogue).toBe(true);
    for (let guard = 0; guard < config.story.epilogue.length + 2; guard += 1) {
      if (epilogueRestored.getSnapshot().story?.postGame) break;
      epilogueRestored.tick(input({ interactPressed: true }), DT);
    }
    snapshot = epilogueRestored.getSnapshot();
    expect(snapshot.story?.postGame).toBe(true);
    const postState = epilogueRestored.getRunState();
    const postSave = deserializeRunState(
      serializeRunState(postState, '2026-12-28T12:00:00.000Z'),
      config,
    );
    expect(postSave.ok).toBe(true);
    if (!postSave.ok) throw new Error(postSave.message);
    const postRestored = new Simulation(config, postSave.state);
    expect(postRestored.getRunState()).toEqual(postState);
    expect(postRestored.getSnapshot().story?.postGame).toBe(true);
    expect(postRestored.getSnapshot().postGame).toBe(true);
    expect(postRestored.getSnapshot().story?.generatedOrders).toHaveLength(
      config.story.generatedOrders.boardSize,
    );
  });

  it('fills fresh defaults for config asteroid slots missing from the saved state', () => {
    const config = campaignConfig();
    const state = new Simulation(config).getRunState();
    state.asteroids = state.asteroids.filter((asteroid) => asteroid.id !== 2);
    const restored = new Simulation(config, state);
    const snapshot = restored.getSnapshot();
    expect(snapshot.asteroids).toHaveLength(3);
    const missing = snapshot.asteroids.find((asteroid) => asteroid.id === 2);
    expect(missing).toMatchObject({
      active: true,
      integrity: sectorById(config, 'home-belt').asteroids.orePerAsteroid,
      respawnTimer: 0,
      flashTimer: 0,
    });
  });

  it('rejects schema mismatches, invalid JSON and invalid state shapes', () => {
    const config = campaignConfig();
    const sim = new Simulation(config);
    sim.startStory();
    const state = sim.getRunState();

    const mismatch = deserializeRunState(
      JSON.stringify({ schemaVersion: 2, savedAt: '2026-01-01T00:00:00.000Z', state }),
      config,
    );
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.reason).toBe('schema-mismatch');
      expect(mismatch.foundVersion).toBe(2);
      expect(mismatch.message).toMatch(/discard/i);
    }

    const missingVersion = deserializeRunState(
      JSON.stringify({ savedAt: '2026-01-01T00:00:00.000Z', state }),
      config,
    );
    expect(missingVersion.ok).toBe(false);
    if (!missingVersion.ok) {
      expect(missingVersion.reason).toBe('schema-mismatch');
      expect(missingVersion.message).toMatch(/discard/i);
    }

    const badJson = deserializeRunState('{not valid json');
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) {
      expect(badJson.reason).toBe('invalid-json');
      expect(badJson.message.length).toBeGreaterThan(0);
    }

    for (const raw of ['42', '[]', 'null', '"save"']) {
      const nonObject = deserializeRunState(raw);
      expect(nonObject.ok).toBe(false);
      if (!nonObject.ok) {
        expect(nonObject.reason).toBe('invalid-state');
        expect(nonObject.message).toMatch(/discard/i);
      }
    }

    const badField = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: { ...state, credits: 'lots' },
      }),
    );
    expect(badField.ok).toBe(false);
    if (!badField.ok) expect(badField.reason).toBe('invalid-state');

    const missingHull = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: { ...state, hull: undefined },
      }),
    );
    expect(missingHull.ok).toBe(false);
    if (!missingHull.ok) expect(missingHull.reason).toBe('invalid-state');

    const missingStory = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: { ...state, story: undefined },
      }),
    );
    expect(missingStory.ok).toBe(false);
    if (!missingStory.ok) expect(missingStory.reason).toBe('invalid-state');

    const badStory = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: {
          ...state,
          story: { ...(state.story as unknown as Record<string, unknown>), phase: 'nope' },
        },
      }),
      config,
    );
    expect(badStory.ok).toBe(false);
    if (!badStory.ok) expect(badStory.reason).toBe('invalid-state');

    const storyOutOfRange = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: {
          ...state,
          story: { ...(state.story as unknown as Record<string, unknown>), currentMissionIndex: 99 },
        },
      }),
      config,
    );
    expect(storyOutOfRange.ok).toBe(false);
    if (!storyOutOfRange.ok) expect(storyOutOfRange.reason).toBe('invalid-state');

    const unknownSector = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: { ...state, sectorId: 'missing-sector' },
      }),
      config,
    );
    expect(unknownSector.ok).toBe(false);
    if (!unknownSector.ok) expect(unknownSector.reason).toBe('invalid-state');

    const progressionMismatch = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: {
          ...state,
          progression: { ...state.progression, level: 5 },
        },
      }),
      config,
    );
    expect(progressionMismatch.ok).toBe(false);
    if (!progressionMismatch.ok) expect(progressionMismatch.reason).toBe('invalid-state');

    const skillPointsMismatch = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: {
          ...state,
          progression: { ...state.progression, skillPoints: 4 },
        },
      }),
      config,
    );
    expect(skillPointsMismatch.ok).toBe(false);
    if (!skillPointsMismatch.ok) {
      expect(skillPointsMismatch.reason).toBe('invalid-state');
    }

    const unknownSkillNode = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: {
          ...state,
          progression: {
            xp: 120,
            level: 2,
            skillPoints: 0,
            skillRanks: { 'no-such-node': 1 },
          },
        },
      }),
      config,
    );
    expect(unknownSkillNode.ok).toBe(false);
    if (!unknownSkillNode.ok) expect(unknownSkillNode.reason).toBe('invalid-state');

    const overMaxSkillRank = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: {
          ...state,
          progression: {
            xp: 300,
            level: 3,
            skillPoints: 1,
            skillRanks: { 'expanded-hold': 99 },
          },
        },
      }),
      config,
    );
    expect(overMaxSkillRank.ok).toBe(false);
    if (!overMaxSkillRank.ok) expect(overMaxSkillRank.reason).toBe('invalid-state');

    const hullMaxMismatch = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: { ...state, hull: { value: 70, max: 999 } },
      }),
      config,
    );
    expect(hullMaxMismatch.ok).toBe(false);
    if (!hullMaxMismatch.ok) {
      expect(hullMaxMismatch.reason).toBe('invalid-state');
    }

    const hullOverMax = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: { ...state, hull: { value: 101, max: 100 } },
      }),
      config,
    );
    expect(hullOverMax.ok).toBe(false);
    if (!hullOverMax.ok) {
      expect(hullOverMax.reason).toBe('invalid-state');
      expect(hullOverMax.message).toContain('hull.value exceeds hull.max');
    }

    const hullOverMaxWithoutConfig = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: { ...state, hull: { value: 101, max: 100 } },
      }),
    );
    expect(hullOverMaxWithoutConfig.ok).toBe(false);
    if (!hullOverMaxWithoutConfig.ok) {
      expect(hullOverMaxWithoutConfig.reason).toBe('invalid-state');
    }

    const badRefineYieldCarry = deserializeRunState(
      JSON.stringify({
        schemaVersion: SAVE_SCHEMA_VERSION,
        savedAt: '2026-01-01T00:00:00.000Z',
        state: { ...state, refineYieldCarry: { 'refined-ingot': -1 } },
      }),
      config,
    );
    expect(badRefineYieldCarry.ok).toBe(false);
    if (!badRefineYieldCarry.ok) {
      expect(badRefineYieldCarry.reason).toBe('invalid-state');
    }

    const nonFiniteRaw = serializeRunState(state, '2026-01-01T00:00:00.000Z').replace(
      /"credits":-?\d+(\.\d+)?/,
      '"credits":1e999',
    );
    const nonFinite = deserializeRunState(nonFiniteRaw);
    expect(nonFinite.ok).toBe(false);
    if (!nonFinite.ok) expect(nonFinite.reason).toBe('invalid-state');
  });
});

describe('auto-save revision triggers', () => {
  it('writes only when the snapshot revision is newer than the last written revision', () => {
    expect(autoSaveShouldWrite(0, { revision: 0, lastTrigger: null })).toBe(false);
    expect(autoSaveShouldWrite(0, { revision: 1, lastTrigger: 'dock' })).toBe(true);
    expect(autoSaveShouldWrite(1, { revision: 1, lastTrigger: 'dock' })).toBe(false);
    expect(autoSaveShouldWrite(1, { revision: 2, lastTrigger: 'undock' })).toBe(true);
  });

  it('bumps revision on dock, undock and mission completion only', () => {
    const config = createDefaultConfig();
    const sector = homeSector(config);
    sector.station = { ...sector.station, x: 1000, y: 600, radius: 55, dockRadius: 120 };
    sector.spawn = { x: 900, y: 600 };
    sector.asteroids.slots = [{ id: 0, x: 1500, y: 300, radius: 40 }];
    const sim = new Simulation(config);

    expect(sim.getSnapshot().save).toEqual({ revision: 0, lastTrigger: null });
    for (let i = 0; i < 60; i += 1) sim.tick(input(), DT);
    expect(sim.getSnapshot().save).toEqual({ revision: 0, lastTrigger: null });

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    expect(sim.getSnapshot().save).toEqual({ revision: 1, lastTrigger: 'dock' });

    sim.undock();
    expect(sim.getSnapshot().docked).toBe(false);
    expect(sim.getSnapshot().save).toEqual({ revision: 2, lastTrigger: 'undock' });

    sim.undock();
    expect(sim.getSnapshot().save).toEqual({ revision: 2, lastTrigger: 'undock' });

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().save).toEqual({ revision: 3, lastTrigger: 'dock' });

    sim.tick(input({ cancelPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(false);
    expect(sim.getSnapshot().save).toEqual({ revision: 4, lastTrigger: 'undock' });

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().save).toEqual({ revision: 5, lastTrigger: 'dock' });
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(false);
    expect(sim.getSnapshot().save).toEqual({ revision: 6, lastTrigger: 'undock' });

    // The merged story mission-completion path is the mission-complete trigger.
    sim.startStory();
    sim.recordStoryEvent({ type: 'mine', oreTypeId: 'ore', units: 6 });
    expect(sim.getSnapshot().story?.completedMissionIds).toEqual(['m01']);
    expect(sim.getSnapshot().save).toEqual({
      revision: 7,
      lastTrigger: 'mission-complete',
    });
    // Repeating the same event advances m02 (deliver), which is not complete yet.
    sim.recordStoryEvent({ type: 'mine', oreTypeId: 'ore', units: 6 });
    expect(sim.getSnapshot().save).toEqual({
      revision: 7,
      lastTrigger: 'mission-complete',
    });
    sim.recordStoryEvent({ type: 'deliver', itemId: 'ore', units: 6 });
    expect(sim.getSnapshot().story?.completedMissionIds).toEqual(['m01', 'm02']);
    expect(sim.getSnapshot().save).toEqual({
      revision: 8,
      lastTrigger: 'mission-complete',
    });

    for (let i = 0; i < 120; i += 1) sim.tick(input(), DT);
    expect(sim.getSnapshot().save).toEqual({
      revision: 8,
      lastTrigger: 'mission-complete',
    });
  });

  it('feeds story mission rewards into progression XP and levels', () => {
    const config = createDefaultConfig();
    config.progression.xpThresholds = [0, 30, 60, 100];
    const sim = new Simulation(config);
    sim.startStory();
    sim.recordStoryEvent({ type: 'mine', oreTypeId: 'ore', units: 6 });
    let progression = sim.getSnapshot().progression;
    expect(progression.xp).toBe(30);
    expect(progression.level).toBe(2);
    expect(progression.skillPoints).toBe(1);
    expect(progression.xpIntoLevel).toBe(0);
    expect(progression.xpForNextLevel).toBe(30);

    sim.recordStoryEvent({ type: 'deliver', itemId: 'ore', units: 6 });
    progression = sim.getSnapshot().progression;
    expect(progression.xp).toBe(65);
    expect(progression.level).toBe(3);
    expect(progression.skillPoints).toBe(2);
    expect(progression.xpIntoLevel).toBe(5);
    expect(progression.xpForNextLevel).toBe(40);
  });

  it('sells crafted goods in cargo at their configured prices while docked', () => {
    const config = campaignConfig();
    const state = new Simulation(config).getRunState();
    state.cargo = { alloy: 2, 'refined-ingot': 1 };
    const sim = new Simulation(config, state);
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    expect(sim.sellAll()).toEqual({ ok: true, units: 3, creditsEarned: 198 });
    const snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(198);
    expect(snapshot.cargo.used).toBe(0);
  });
});

describe('SaveStore and settings adapter', () => {
  it('reports empty, writes, loads and clears a save in storage', () => {
    const storage = createMemoryStorage();
    const config = campaignConfig();
    const store = new SaveStore(storage, config);
    expect(store.loadSave()).toEqual({ status: 'empty' });
    expect(store.hasSave()).toBe(false);

    const state = new Simulation(config).getRunState();
    expect(store.writeSave(state, '2026-12-28T12:00:00.000Z')).toBe(true);
    expect(store.hasSave()).toBe(true);
    expect(storage.getItem(SAVE_STORAGE_KEY)).not.toBeNull();

    const loaded = store.loadSave();
    expect(loaded.status).toBe('loaded');
    if (loaded.status === 'loaded') {
      expect(loaded.state).toEqual(state);
      expect(loaded.savedAt).toBe('2026-12-28T12:00:00.000Z');
    }

    store.clearSave();
    expect(store.hasSave()).toBe(false);
    expect(store.loadSave()).toEqual({ status: 'empty' });
  });

  it('round-trips a started story run through SaveStore', () => {
    const storage = createMemoryStorage();
    const config = campaignConfig();
    const store = new SaveStore(storage, config);
    const sim = new Simulation(config);
    sim.startStory();
    sim.recordStoryEvent({ type: 'mine', oreTypeId: 'ore', units: 6 });
    const state = sim.getRunState();
    expect(store.writeSave(state, '2026-12-28T12:00:00.000Z')).toBe(true);
    const loaded = store.loadSave();
    expect(loaded.status).toBe('loaded');
    if (loaded.status === 'loaded') {
      expect(loaded.state).toEqual(state);
      const restored = new Simulation(config, loaded.state);
      expect(restored.getSnapshot().story?.completedMissionIds).toEqual(['m01']);
      expect(restored.getSnapshot().story?.activeMission?.id).toBe('m02');
    }
  });

  it('falls back to in-memory storage when browser storage is unavailable', () => {
    const store = new SaveStore(createBrowserStorage());
    const state = new Simulation(campaignConfig()).getRunState();
    expect(store.writeSave(state, '2026-12-28T12:00:00.000Z')).toBe(true);
    expect(store.hasSave()).toBe(true);
    const loaded = store.loadSave();
    expect(loaded.status).toBe('loaded');
    if (loaded.status === 'loaded') {
      expect(loaded.state).toEqual(state);
    }
    store.clearSave();
    expect(store.hasSave()).toBe(false);
    expect(store.loadSave()).toEqual({ status: 'empty' });
  });

  it('discards incompatible and corrupt saves with a message and removes the key', () => {
    const storage = createMemoryStorage();
    const config = campaignConfig();
    const store = new SaveStore(storage, config);
    const state = new Simulation(config).getRunState();

    storage.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 99, savedAt: '2026-01-01T00:00:00.000Z', state }),
    );
    const mismatch = store.loadSave();
    expect(mismatch.status).toBe('discarded');
    if (mismatch.status === 'discarded') {
      expect(mismatch.message).toMatch(/discard/i);
      expect(mismatch.message).toMatch(/99/);
    }
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();
    expect(store.hasSave()).toBe(false);

    storage.setItem(SAVE_STORAGE_KEY, '{"schemaVersion":');
    const corrupt = store.loadSave();
    expect(corrupt.status).toBe('discarded');
    if (corrupt.status === 'discarded') {
      expect(corrupt.message.length).toBeGreaterThan(0);
    }
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();
  });

  it('stores and loads settings with corrupt or mismatched data falling back to defaults', () => {
    const storage = createMemoryStorage();
    const store = new SaveStore(storage);
    const defaults = { music: 0.6, sfx: 0.8 };
    expect(store.loadSettings(defaults)).toEqual(defaults);

    expect(store.writeSettings({ music: 0.3, sfx: 0.9 })).toBe(true);
    expect(storage.getItem(SETTINGS_STORAGE_KEY)).not.toBeNull();
    expect(store.loadSettings(defaults)).toEqual({ music: 0.3, sfx: 0.9 });

    storage.setItem(SETTINGS_STORAGE_KEY, '{bad');
    expect(store.loadSettings(defaults)).toEqual(defaults);

    storage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 42, settings: { music: 0, sfx: 0 } }),
    );
    expect(store.loadSettings(defaults)).toEqual(defaults);
  });

  it('swallows storage failures from write and read operations', () => {
    const failing: StorageLike = {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('quota');
      },
      removeItem() {
        throw new Error('denied');
      },
    };
    const store = new SaveStore(failing);
    const state = new Simulation(campaignConfig()).getRunState();
    expect(store.writeSave(state)).toBe(false);
    expect(store.writeSettings({ music: 0.5, sfx: 0.5 })).toBe(false);
    expect(store.hasSave()).toBe(false);
    expect(store.loadSettings({ music: 0.6, sfx: 0.8 })).toEqual({
      music: 0.6,
      sfx: 0.8,
    });
    expect(store.loadSave().status).toBe('discarded');
    expect(() => store.clearSave()).not.toThrow();
  });

  it('clamps, serializes and tolerantly deserializes volume settings', () => {
    expect(SLIDER_STEP).toBe(0.1);
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(2)).toBe(1);
    expect(clampVolume(0.5)).toBe(0.5);
    expect(clampVolume(Number.NaN)).toBe(0);
    expect(clampVolume(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clampVolume(Number.NEGATIVE_INFINITY)).toBe(0);

    const config = createDefaultConfig();
    expect(defaultSettingsFromConfig(config)).toEqual({ music: 0.6, sfx: 0.8 });

    const raw = serializeSettings({ music: 0.7, sfx: 0.2 });
    expect(JSON.parse(raw)).toEqual({
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      settings: { music: 0.7, sfx: 0.2 },
    });

    const defaults = { music: 0.5, sfx: 0.5 };
    expect(deserializeSettings(raw, defaults)).toEqual({ music: 0.7, sfx: 0.2 });
    expect(deserializeSettings(null, defaults)).toEqual(defaults);
    expect(deserializeSettings('nope', defaults)).toEqual(defaults);
    expect(
      deserializeSettings(
        JSON.stringify({ schemaVersion: 2, settings: { music: 0.1, sfx: 0.1 } }),
        defaults,
      ),
    ).toEqual(defaults);
    expect(
      deserializeSettings(
        JSON.stringify({
          schemaVersion: SETTINGS_SCHEMA_VERSION,
          settings: { music: 4, sfx: -2 },
        }),
        defaults,
      ),
    ).toEqual({ music: 1, sfx: 0 });
    expect(
      deserializeSettings(
        JSON.stringify({ schemaVersion: SETTINGS_SCHEMA_VERSION, settings: { music: 0.5 } }),
        defaults,
      ),
    ).toEqual(defaults);
  });
});
