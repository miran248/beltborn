import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import { deserializeRunState, serializeRunState } from '../src/simulation/save';
import type { ScanTargetDef, GameConfig, SectorDef } from '../src/simulation/types';
import type { MissionObjectiveDef, ObjectiveVerb } from '../src/simulation/story';
import { input, sectorById } from './helpers';

const DT = 1 / 60;

function placeShip(
  sim: Simulation,
  config: GameConfig,
  x: number,
  y: number,
): Simulation {
  const state = sim.getRunState();
  return new Simulation(config, {
    ...state,
    ship: { ...state.ship, x, y, vx: 0, vy: 0 },
  });
}

function scanTargetDef(
  config: GameConfig,
  targetId: string,
): { sector: SectorDef; target: ScanTargetDef } {
  for (const sector of config.sectors) {
    const target = sector.scanTargets.find((candidate) => candidate.id === targetId);
    if (target) return { sector, target };
  }
  throw new Error(`missing scan target ${targetId}`);
}

/** Advance the story to the mission whose scan objective is founders-plaque (m05). */
function reachPlaqueMission(sim: Simulation): void {
  sim.startStory();
  sim.recordStoryEvent({ type: 'mine', oreTypeId: 'ore', units: 6 });
  sim.recordStoryEvent({ type: 'deliver', itemId: 'ore', units: 6 });
  sim.reportDelivery('ingot', 2);
  sim.recordStoryEvent({ type: 'dock', stationId: 'belt-station' });
  sim.reportDelivery('alloy', 1);
  expect(sim.getSnapshot().story?.activeMission?.id).toBe('m05');
}

describe('scan target data', () => {
  const config = createDefaultConfig();

  it('defines a scan target for every scan objective target id', () => {
    const targets = new Map<string, { sector: SectorDef; target: ScanTargetDef }>();
    for (const sector of config.sectors) {
      for (const target of sector.scanTargets) {
        expect(targets.has(target.id), target.id).toBe(false);
        targets.set(target.id, { sector, target });
        expect(target.label.length).toBeGreaterThan(0);
        expect(target.radius).toBeGreaterThan(0);
      }
    }
    const objectiveTargetIds = new Set<string>();
    for (const mission of config.story.missions) {
      for (const objective of mission.objectives) {
        if (objective.verb !== 'scan') continue;
        expect(objective.targetId, `${mission.id} ${objective.id}`).toBeDefined();
        const targetId = objective.targetId as string;
        expect(targets.has(targetId), `${mission.id} ${objective.id}`).toBe(true);
        objectiveTargetIds.add(targetId);
      }
    }
    expect(objectiveTargetIds.size).toBe(8);
    expect([...objectiveTargetIds].sort()).toEqual([...targets.keys()].sort());
    // Each scan target lives in the sector its mission text names.
    expect(scanTargetDef(config, 'founders-plaque').sector.id).toBe('home-belt');
    for (const id of [
      'vess-beacon',
      'derelict-log-1',
      'derelict-log-2',
      'vess-transponder',
    ]) {
      expect(scanTargetDef(config, id).sector.id).toBe('inner-rim');
    }
    for (const id of ['deep-relay-1', 'deep-relay-2']) {
      expect(scanTargetDef(config, id).sector.id).toBe('deep-field');
    }
    expect(scanTargetDef(config, 'claim-core').sector.id).toBe('sealed-claim');
  });

  it('keeps scan targets inside bounds, clear of stations, asteroids, gates and hazards', () => {
    for (const sector of config.sectors) {
      for (const target of sector.scanTargets) {
        const margin = target.radius + 20;
        const label = `${sector.id} ${target.id}`;
        expect(target.x - margin, `${label} left`).toBeGreaterThanOrEqual(0);
        expect(target.y - margin, `${label} top`).toBeGreaterThanOrEqual(0);
        expect(target.x + margin, `${label} right`).toBeLessThanOrEqual(sector.width);
        expect(target.y + margin, `${label} bottom`).toBeLessThanOrEqual(sector.height);

        const stationDistance = Math.hypot(
          target.x - sector.station.x,
          target.y - sector.station.y,
        );
        expect(
          stationDistance,
          `${label} overlaps station dock range`,
        ).toBeGreaterThanOrEqual(sector.station.dockRadius + target.radius);
        for (const slot of sector.asteroids.slots) {
          expect(
            Math.hypot(target.x - slot.x, target.y - slot.y),
            `${label} overlaps asteroid ${slot.id}`,
          ).toBeGreaterThanOrEqual(slot.radius + target.radius);
        }
        for (const gate of sector.gates) {
          expect(
            Math.hypot(target.x - gate.x, target.y - gate.y),
            `${label} overlaps gate ${gate.id}`,
          ).toBeGreaterThanOrEqual(gate.radius + target.radius);
        }
        for (const field of sector.hazards.debrisFields) {
          expect(
            Math.hypot(target.x - field.x, target.y - field.y),
            `${label} overlaps debris field ${field.id}`,
          ).toBeGreaterThanOrEqual(field.radius + target.radius);
        }
        for (const storm of sector.hazards.ionStorms) {
          expect(
            Math.hypot(target.x - storm.x, target.y - storm.y),
            `${label} overlaps ion storm ${storm.id}`,
          ).toBeGreaterThanOrEqual(storm.radius + target.radius);
        }
        for (const rock of sector.hazards.driftingRocks) {
          expect(
            Math.hypot(target.x - rock.x, target.y - rock.y),
            `${label} overlaps drifting rock ${rock.id}`,
          ).toBeGreaterThanOrEqual(rock.radius + target.radius);
        }
      }
    }
  });
});

describe('playable scan interaction', () => {
  it('shows the prompt in range, scans on interact, advances the story and is idempotent', () => {
    const config = createDefaultConfig();
    const { target } = scanTargetDef(config, 'founders-plaque');
    const sim = new Simulation(config);
    reachPlaqueMission(sim);

    let snapshot = sim.getSnapshot();
    expect(snapshot.scanTargets).toHaveLength(1);
    expect(snapshot.scanTargets[0]).toMatchObject({
      id: 'founders-plaque',
      label: "Founders' plaque",
      x: target.x,
      y: target.y,
      radius: target.radius,
      scanned: false,
    });
    expect(snapshot.scanPrompt).toBeNull();

    const parked = placeShip(sim, config, target.x, target.y);
    snapshot = parked.getSnapshot();
    expect(snapshot.scanPrompt).toEqual({
      targetId: 'founders-plaque',
      label: "Founders' plaque",
    });
    expect(parked.scan()).toEqual({
      ok: true,
      targetId: 'founders-plaque',
      label: "Founders' plaque",
    });
    snapshot = parked.getSnapshot();
    expect(snapshot.scanTargets[0]?.scanned).toBe(true);
    expect(snapshot.scanPrompt).toBeNull();
    expect(snapshot.story?.activeMission?.objectives[0]).toMatchObject({
      id: 'scan-plaque',
      progress: 1,
      amount: 1,
      done: true,
    });

    // An already-scanned target never emits a duplicate story event.
    const progressBefore = parked.getRunState().story?.missionProgress;
    expect(parked.scan()).toEqual({ ok: false, reason: 'already-scanned' });
    parked.tick(input({ interactPressed: true }), DT);
    expect(parked.getRunState().story?.missionProgress).toEqual(progressBefore);
    expect(parked.getSnapshot().story?.activeMission?.id).toBe('m05');
  });

  it('scans through the interact input and keeps scanned state through save and restore', () => {
    const config = createDefaultConfig();
    const { target } = scanTargetDef(config, 'founders-plaque');
    const sim = new Simulation(config);
    reachPlaqueMission(sim);
    const parked = placeShip(sim, config, target.x, target.y);
    const before = parked.getSnapshot();
    expect(before.scanPrompt?.targetId).toBe('founders-plaque');
    parked.tick(input({ interactPressed: true }), DT);
    const scanned = parked.getSnapshot();
    expect(scanned.scanTargets[0]?.scanned).toBe(true);
    expect(scanned.scanPrompt).toBeNull();
    expect(scanned.story?.activeMission?.objectives[0]?.done).toBe(true);

    const raw = serializeRunState(parked.getRunState(), '2026-12-28T12:00:00.000Z');
    const parsed = deserializeRunState(raw, config);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error(parsed.message);
    const restored = new Simulation(config, parsed.state);
    const restoredSnapshot = restored.getSnapshot();
    expect(restoredSnapshot.scanTargets[0]?.scanned).toBe(true);
    expect(restoredSnapshot.scanPrompt).toBeNull();
    expect(restoredSnapshot.story?.scannedTargetIds).toContain('founders-plaque');
    expect(restored.scan()).toEqual({ ok: false, reason: 'already-scanned' });
  });

  it('treats scanning before its mission is active as harmless and lets the real mission scan later', () => {
    const config = createDefaultConfig();
    const { target } = scanTargetDef(config, 'founders-plaque');
    const sim = new Simulation(config);
    sim.startStory();
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m01');
    const parked = placeShip(sim, config, target.x, target.y);
    parked.tick(input({ interactPressed: true }), DT);
    let snapshot = parked.getSnapshot();
    expect(snapshot.story?.activeMission?.id).toBe('m01');
    expect(snapshot.story?.activeMission?.objectives[0]?.progress).toBe(0);
    expect(snapshot.scanTargets[0]?.scanned).toBe(false);
    expect(snapshot.scanPrompt?.targetId).toBe('founders-plaque');

    reachPlaqueMission(parked);
    snapshot = parked.getSnapshot();
    expect(snapshot.scanPrompt?.targetId).toBe('founders-plaque');
    parked.tick(input({ interactPressed: true }), DT);
    expect(parked.getSnapshot().story?.activeMission?.objectives[0]?.done).toBe(true);
    expect(parked.getSnapshot().scanTargets[0]?.scanned).toBe(true);
  });

  it('reports typed scan failures when docked or out of range', () => {
    const config = createDefaultConfig();
    const sim = new Simulation(config);
    expect(sim.scan()).toEqual({ ok: false, reason: 'no-target' });
    // Park inside the station dock radius: dock wins, so no scan prompt appears.
    const station = sim.getSnapshot().station;
    const docked = placeShip(sim, config, station.x + station.dockRadius - 8, station.y);
    expect(docked.getSnapshot().canDock).toBe(true);
    expect(docked.getSnapshot().scanPrompt).toBeNull();
    docked.tick(input({ interactPressed: true }), DT);
    expect(docked.getSnapshot().docked).toBe(true);
    expect(docked.scan()).toEqual({ ok: false, reason: 'docked' });
  });

  it('prioritises docking over scanning when a scan target is in dock range', () => {
    const config = createDefaultConfig();
    const { target } = scanTargetDef(config, 'founders-plaque');
    const home = sectorById(config, 'home-belt');
    home.station = {
      ...home.station,
      x: target.x,
      y: target.y,
      radius: 10,
      dockRadius: 120,
    };
    home.spawn = { x: target.x, y: target.y };
    const sim = new Simulation(config);
    reachPlaqueMission(sim);
    expect(sim.getSnapshot().scanPrompt).toBeNull();
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    expect(sim.getSnapshot().scanTargets[0]?.scanned).toBe(false);
  });

  it('prioritises gate travel over scanning when a scan target is inside a gate ring', () => {
    const config = createDefaultConfig();
    const { target } = scanTargetDef(config, 'founders-plaque');
    const home = sectorById(config, 'home-belt');
    home.gates = [
      {
        id: 'test-gate',
        name: 'Test Gate',
        x: target.x,
        y: target.y,
        radius: 120,
        destinationSectorId: 'inner-rim',
        requiredChapter: 0,
      },
    ];
    home.spawn = { x: target.x, y: target.y };
    const sim = new Simulation(config);
    reachPlaqueMission(sim);
    expect(sim.getSnapshot().gatePrompt?.gateId).toBe('test-gate');
    expect(sim.getSnapshot().scanPrompt).toBeNull();
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().sector.id).toBe('inner-rim');
    expect(sim.getSnapshot().story?.scannedTargetIds).toEqual([]);
  });
});

describe('story objective verb producers', () => {
  const config = createDefaultConfig();
  const verbs = new Set<ObjectiveVerb>();
  for (const mission of config.story.missions) {
    for (const objective of mission.objectives) verbs.add(objective.verb);
  }

  it('derives every mission objective verb from config', () => {
    expect([...verbs].sort()).toEqual(['deliver', 'dock', 'mine', 'scan', 'travel']);
  });

  function verbConfig(verb: ObjectiveVerb): {
    config: GameConfig;
    objective: MissionObjectiveDef;
    spawn: { x: number; y: number };
  } {
    const verbTestConfig = createDefaultConfig();
    const home = sectorById(verbTestConfig, 'home-belt');
    home.station = { ...home.station, x: 1000, y: 600, radius: 55, dockRadius: 120 };
    home.gates = [
      {
        id: 'test-gate',
        name: 'Test Gate',
        x: 1500,
        y: 600,
        radius: 70,
        destinationSectorId: 'inner-rim',
        requiredChapter: 0,
      },
    ];
    home.asteroids.slots = [{ id: 0, x: 760, y: 600, radius: 20 }];
    let objective: MissionObjectiveDef;
    let spawn = { x: 900, y: 600 };
    switch (verb) {
      case 'mine':
        objective = {
          id: 'o',
          verb: 'mine',
          oreTypeId: 'ore',
          amount: 1,
          description: 'Mine 1 raw ore',
        };
        break;
      case 'deliver':
        objective = {
          id: 'o',
          verb: 'deliver',
          itemId: 'ore',
          amount: 1,
          description: 'Deliver 1 raw ore',
        };
        break;
      case 'dock':
        objective = {
          id: 'o',
          verb: 'dock',
          stationId: 'belt-station',
          amount: 1,
          description: 'Dock at Belt Station 9',
        };
        spawn = { x: 1100, y: 600 };
        break;
      case 'travel':
        objective = {
          id: 'o',
          verb: 'travel',
          sectorId: 'inner-rim',
          amount: 1,
          description: 'Travel to the inner rim',
        };
        spawn = { x: 1500, y: 600 };
        break;
      case 'scan': {
        const plaque = scanTargetDef(verbTestConfig, 'founders-plaque').target;
        objective = {
          id: 'o',
          verb: 'scan',
          targetId: plaque.id,
          amount: 1,
          description: 'Scan the plaque',
        };
        spawn = { x: plaque.x, y: plaque.y };
        break;
      }
    }
    home.spawn = spawn;
    verbTestConfig.story.missions = [
      {
        id: 'verb-test',
        chapterId: 'chapter-1',
        title: 'Verb producer',
        speaker: 'nine',
        transmission: [],
        objectives: [objective],
        rewards: { credits: 0, xp: 0 },
      },
    ];
    verbTestConfig.story.sideOrders = [];
    return { config: verbTestConfig, objective, spawn };
  }

  function driveVerb(verb: ObjectiveVerb): Simulation {
    const { config: verbTestConfig } = verbConfig(verb);
    const sim = new Simulation(verbTestConfig);
    sim.startStory();
    const miningInput = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 760, y: 600 },
      mine: true,
    });
    if (verb === 'mine') {
      for (let index = 0; index < 120; index += 1) {
        if ((sim.getSnapshot().story?.completedMissions ?? 0) > 0) break;
        sim.tick(miningInput, DT);
      }
      return sim;
    }
    if (verb === 'deliver') {
      for (let index = 0; index < 120; index += 1) {
        if ((sim.getSnapshot().cargo.units.ore ?? 0) >= 1) break;
        sim.tick(miningInput, DT);
      }
      expect(sim.getSnapshot().cargo.units.ore).toBe(1);
      const parked = placeShip(sim, verbTestConfig, 1100, 600);
      parked.tick(input({ interactPressed: true }), DT);
      expect(parked.getSnapshot().docked).toBe(true);
      parked.sellAll();
      return parked;
    }
    sim.tick(input({ interactPressed: true }), DT);
    return sim;
  }

  it('produces every derived verb through a playable simulation path, not a report seam alone', () => {
    for (const verb of verbs) {
      const sim = driveVerb(verb);
      const snapshot = sim.getSnapshot();
      expect(snapshot.story?.completedMissionIds, verb).toEqual(['verb-test']);
      expect(snapshot.story?.completedMissions, verb).toBe(1);
    }
  });
});
