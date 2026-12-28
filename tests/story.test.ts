import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import {
  STORY_SAVE_VERSION,
  StoryState,
  type MissionDef,
  type StoryConfig,
  type StoryEvent,
} from '../src/simulation/story';
import { homeSector, input, sectorById } from './helpers';
import type { GameConfig, GateDef } from '../src/simulation/types';

const DT = 1 / 60;

function storyConfig(): StoryConfig {
  return createDefaultConfig().story;
}

function eventForObjective(
  objective: MissionDef['objectives'][number],
): StoryEvent {
  const amount = objective.amount ?? 1;
  switch (objective.verb) {
    case 'mine':
      return { type: 'mine', oreTypeId: objective.oreTypeId ?? 'ore', units: amount };
    case 'deliver':
      return { type: 'deliver', itemId: objective.itemId ?? 'ore', units: amount };
    case 'dock':
      return { type: 'dock', stationId: objective.stationId ?? 'belt-station' };
    case 'travel':
      return { type: 'travel', sectorId: objective.sectorId ?? 'inner-rim' };
    case 'scan':
      return { type: 'scan', targetId: objective.targetId ?? 'any' };
  }
}

function completeActiveMission(state: StoryState, config: StoryConfig): void {
  const snapshot = state.getSnapshot();
  const active = snapshot.activeMission;
  if (!active) throw new Error('no active mission');
  const mission = config.missions.find((entry) => entry.id === active.id);
  if (!mission) throw new Error('mission definition missing');
  for (const objective of mission.objectives) {
    const event = eventForObjective(objective);
    const repeats = objective.verb === 'dock' || objective.verb === 'travel' || objective.verb === 'scan'
      ? (objective.amount ?? 1)
      : 1;
    for (let index = 0; index < repeats; index += 1) {
      state.record(event);
    }
  }
}

function drainTransmissions(state: StoryState): void {
  for (let guard = 0; guard < 500; guard += 1) {
    const message = state.getSnapshot().activeMessage;
    if (!message || message.kind !== 'transmission') return;
    state.tick(999);
  }
}

function advanceDialogueToPostGame(state: StoryState): void {
  drainTransmissions(state);
  for (let guard = 0; guard < 20; guard += 1) {
    if (state.getSnapshot().postGame) return;
    state.advanceMessage();
  }
}

describe('story state machine', () => {
  it('starts with chapter 1 mission 1 issued by Nine via a timed transmission', () => {
    const config = storyConfig();
    const state = new StoryState(config);
    const snapshot = state.getSnapshot();
    expect(snapshot.phase).toBe('story');
    expect(snapshot.activeMission?.id).toBe('m01');
    expect(snapshot.activeMission?.chapterNumber).toBe(1);
    expect(snapshot.activeMessage?.kind).toBe('transmission');
    expect(snapshot.activeMessage?.speakerName).toBe('Nine');
    expect(snapshot.activeMessage?.portrait).toContain('nine');
    expect(snapshot.totalMissions).toBe(15);
    expect(snapshot.completedMissions).toBe(0);
    expect(snapshot.unlockedGateIds).toEqual([]);

    const lineSeconds = config.timing.transmissionLineSeconds;
    state.tick(lineSeconds - 0.1);
    expect(state.getSnapshot().activeMessage?.text).toBe(config.missions[0]?.transmission[0]?.text);
    state.tick(0.2);
    expect(state.getSnapshot().activeMessage?.text).toBe(config.missions[0]?.transmission[1]?.text);
    state.tick(lineSeconds);
    expect(state.getSnapshot().activeMessage).toBeNull();
  });

  it('progresses objectives selectively, grants rewards and issues the next mission on completion', () => {
    const config = storyConfig();
    const state = new StoryState(config);
    const first = config.missions[0];
    if (!first) throw new Error('mission missing');

    const partial = state.record({ type: 'mine', oreTypeId: 'rimstone', units: 5 });
    expect(partial.completedMissionIds).toEqual([]);
    expect(state.getSnapshot().activeMission?.objectives[0]?.progress).toBe(0);
    expect(state.getSnapshot().xpEarned).toBe(0);

    const half = state.record({ type: 'mine', oreTypeId: 'ore', units: 3 });
    expect(half.completedMissionIds).toEqual([]);
    expect(state.getSnapshot().activeMission?.objectives[0]?.progress).toBe(3);

    const done = state.record({ type: 'mine', oreTypeId: 'ore', units: 4 });
    expect(done.completedMissionIds).toEqual(['m01']);
    expect(done.issuedMissionId).toBe('m02');
    expect(done.rewards).toEqual([{ credits: 40, xp: 30 }]);
    expect(done.chapterCompletedIds).toEqual([]);

    const snapshot = state.getSnapshot();
    expect(snapshot.activeMission?.id).toBe('m02');
    expect(snapshot.activeMission?.objectives[0]?.progress).toBe(0);
    expect(snapshot.completedMissionIds).toEqual(['m01']);
    expect(snapshot.xpEarned).toBe(30);
    expect(snapshot.creditsEarned).toBe(40);

    // Objective verb and target filtering: a delivery of another item does not advance the ore order.
    const wrongItem = state.record({ type: 'deliver', itemId: 'ingot', units: 10 });
    expect(wrongItem.completedMissionIds).toEqual([]);
    expect(state.getSnapshot().activeMission?.objectives[0]?.progress).toBe(0);

    const deliver = state.record({ type: 'deliver', itemId: 'ore', units: 6 });
    expect(deliver.completedMissionIds).toEqual(['m02']);
    expect(deliver.issuedMissionId).toBe('m03');
    expect(deliver.rewards).toEqual([{ credits: 60, xp: 35 }]);
    expect(state.getSnapshot().completedMissions).toBe(2);
  });

  it('walks all 15 missions across 3 chapters, unlocking gates as chapters complete and ending in the epilogue', () => {
    const config = storyConfig();
    const state = new StoryState(config);
    const completedOrder: string[] = [];
    const chapterCompletions: string[] = [];

    for (let step = 0; step < config.missions.length; step += 1) {
      const before = state.getSnapshot();
      const missionId = before.activeMission?.id;
      if (!missionId) throw new Error('mission ended early');
      completeActiveMission(state, config);
      completedOrder.push(missionId);
      const after = state.getSnapshot();
      for (const chapterId of after.completedChapterIds) {
        if (!chapterCompletions.includes(chapterId)) chapterCompletions.push(chapterId);
      }
      if (missionId === 'm05') {
        expect(after.unlockedGateIds).toEqual(['inner-rim']);
        expect(after.completedChapterIds).toContain('chapter-1');
        expect(after.activeMission?.chapterNumber).toBe(2);
        expect(after.activeMission?.id).toBe('m06');
      }
      if (missionId === 'm12') {
        expect(after.unlockedGateIds).toContain('deep-field');
        expect(after.unlockedGateIds).toContain('sealed-claim');
        expect(after.completedChapterIds).not.toContain('chapter-3');
        expect(after.activeMission?.id).toBe('m13');
      }
    }

    expect(completedOrder).toEqual(config.missions.map((mission) => mission.id));
    expect(completedOrder).toHaveLength(15);
    expect(chapterCompletions).toEqual(['chapter-1', 'chapter-2', 'chapter-3']);

    const epilogue = state.getSnapshot();
    expect(epilogue.phase).toBe('epilogue');
    expect(epilogue.completedMissions).toBe(15);
    expect(epilogue.activeMission).toBeNull();
    expect(epilogue.completedChapterIds).toEqual(['chapter-1', 'chapter-2', 'chapter-3']);
    expect(epilogue.unlockedGateIds).toEqual(['inner-rim', 'deep-field', 'sealed-claim']);
    expect(epilogue.allGatesUnlocked).toBe(true);
    expect(epilogue.xpEarned).toBe(
      config.missions.reduce((total, mission) => total + mission.rewards.xp, 0),
    );
    expect(epilogue.creditsEarned).toBe(
      config.missions.reduce((total, mission) => total + mission.rewards.credits, 0),
    );

    // Transmissions drain on their own timer; epilogue lines are blocking dialogue that waits for the player.
    drainTransmissions(state);
    let message = state.getSnapshot().activeMessage;
    expect(message?.kind).toBe('dialogue');
    expect(message?.speakerName).toBe('Nine');
    expect(state.getSnapshot().blockingDialogue).toBe(true);
    state.tick(100);
    expect(state.getSnapshot().activeMessage?.text).toBe(message?.text);

    const epilogueLines = config.epilogue.length;
    for (let index = 0; index < epilogueLines; index += 1) {
      expect(state.getSnapshot().phase).toBe('epilogue');
      state.advanceMessage();
    }
    const postGame = state.getSnapshot();
    expect(postGame.phase).toBe('post-game');
    expect(postGame.postGame).toBe(true);
    expect(postGame.allGatesUnlocked).toBe(true);
    expect(postGame.unlockedGateIds).toEqual(config.gateIds);
    expect(postGame.generatedOrders).toHaveLength(config.generatedOrders.boardSize);
    expect(postGame.missionLog.every((entry) => entry.state === 'completed')).toBe(true);
  });

  it('keeps side orders in parallel, gates them by chapter and makes them repeatable', () => {
    const config = storyConfig();
    const state = new StoryState(config);

    let snapshot = state.getSnapshot();
    const oreQuota = snapshot.sideOrders.find((order) => order.id === 'side-ore-quota');
    const rimstoneRun = snapshot.sideOrders.find((order) => order.id === 'side-rimstone-run');
    expect(oreQuota?.available).toBe(true);
    expect(rimstoneRun?.available).toBe(false);
    expect(state.acceptSideOrder('side-rimstone-run')).toBe(false);
    expect(state.acceptSideOrder('missing-order')).toBe(false);
    expect(state.acceptSideOrder('side-ore-quota')).toBe(true);
    expect(state.acceptSideOrder('side-ore-quota')).toBe(false);

    const partial = state.record({ type: 'deliver', itemId: 'ore', units: 5 });
    expect(partial.completedSideOrderIds).toEqual([]);
    snapshot = state.getSnapshot();
    expect(snapshot.sideOrders.find((order) => order.id === 'side-ore-quota')?.progress).toBe(5);
    // Story mission m01 is still active; side order progress is independent.
    expect(snapshot.activeMission?.id).toBe('m01');

    const finish = state.record({ type: 'mine', oreTypeId: 'ore', units: 6 });
    expect(finish.completedMissionIds).toEqual(['m01']);
    const done = state.record({ type: 'deliver', itemId: 'ore', units: 7 });
    expect(done.completedSideOrderIds).toEqual(['side-ore-quota']);
    expect(done.rewards).toEqual(
      expect.arrayContaining([{ credits: 90, xp: 20 }]),
    );
    snapshot = state.getSnapshot();
    const completed = snapshot.sideOrders.find((order) => order.id === 'side-ore-quota');
    expect(completed?.accepted).toBe(false);
    expect(completed?.completedCount).toBe(1);
    expect(completed?.progress).toBe(0);
    expect(completed?.available).toBe(true);

    // Repeatable: accept and complete the same order again.
    expect(state.acceptSideOrder('side-ore-quota')).toBe(true);
    const second = state.record({ type: 'deliver', itemId: 'ore', units: 12 });
    expect(second.completedSideOrderIds).toEqual(['side-ore-quota']);
    expect(
      state.getSnapshot().sideOrders.find((order) => order.id === 'side-ore-quota')?.completedCount,
    ).toBe(2);

    // Reaching chapter 2 exposes the rimstone side order.
    while (state.getSnapshot().activeMission?.chapterNumber === 1) {
      completeActiveMission(state, config);
    }
    snapshot = state.getSnapshot();
    expect(snapshot.activeMission?.chapterNumber).toBe(2);
    expect(snapshot.sideOrders.find((order) => order.id === 'side-rimstone-run')?.available).toBe(true);
    expect(state.acceptSideOrder('side-rimstone-run')).toBe(true);
    const rim = state.record({ type: 'deliver', itemId: 'rimstone', units: 8 });
    expect(rim.completedSideOrderIds).toEqual(['side-rimstone-run']);
  });

  it('offers deterministic repeatable generated orders only in the post-game sandbox', () => {
    const config = storyConfig();
    const first = new StoryState(config);
    expect(first.getSnapshot().generatedOrders).toEqual([]);
    expect(first.acceptGeneratedOrder('generated-1')).toBe(false);

    for (let step = 0; step < config.missions.length; step += 1) {
      completeActiveMission(first, config);
    }
    advanceDialogueToPostGame(first);
    const board = first.getSnapshot().generatedOrders;
    expect(board).toHaveLength(config.generatedOrders.boardSize);
    expect(new Set(board.map((order) => order.id)).size).toBe(board.length);

    // Same script produces the same generated board.
    const second = new StoryState(config);
    for (let step = 0; step < config.missions.length; step += 1) {
      completeActiveMission(second, config);
    }
    advanceDialogueToPostGame(second);
    expect(second.getSnapshot().generatedOrders).toEqual(board);

    const target = board[0];
    if (!target) throw new Error('generated order missing');
    expect(first.acceptGeneratedOrder(target.id)).toBe(true);
    expect(first.acceptGeneratedOrder(target.id)).toBe(false);
    expect(first.acceptGeneratedOrder('missing-order')).toBe(false);

    const event: StoryEvent =
      target.verb === 'mine'
        ? { type: 'mine', oreTypeId: target.itemId, units: target.amount }
        : { type: 'deliver', itemId: target.itemId, units: target.amount };
    const update = first.record(event);
    expect(update.completedGeneratedOrderIds).toEqual([target.id]);
    expect(update.rewards).toEqual([
      { credits: target.rewards.credits, xp: target.rewards.xp },
    ]);
    const refreshed = first.getSnapshot().generatedOrders;
    expect(refreshed).toHaveLength(config.generatedOrders.boardSize);
    expect(refreshed.some((order) => order.id === target.id)).toBe(false);

    // Repeatable: accept and complete another contract.
    const next = refreshed[0];
    if (!next) throw new Error('refreshed order missing');
    expect(first.acceptGeneratedOrder(next.id)).toBe(true);
    const nextEvent: StoryEvent =
      next.verb === 'mine'
        ? { type: 'mine', oreTypeId: next.itemId, units: next.amount }
        : { type: 'deliver', itemId: next.itemId, units: next.amount };
    expect(first.record(nextEvent).completedGeneratedOrderIds).toEqual([next.id]);
  });

  it('round-trips story state through the save schema and rejects bad saves', () => {
    const config = storyConfig();
    const state = new StoryState(config);
    // Advance into chapter 2, keep one side order partially progressed and one target objective partial.
    completeActiveMission(state, config); // m01
    completeActiveMission(state, config); // m02
    completeActiveMission(state, config); // m03
    completeActiveMission(state, config); // m04
    state.record({ type: 'scan', targetId: 'founders-plaque' });
    state.tick(2);
    completeActiveMission(state, config); // m05 -> chapter 2
    state.acceptSideOrder('side-ore-quota');
    state.record({ type: 'deliver', itemId: 'ore', units: 4 });
    state.record({ type: 'travel', sectorId: 'inner-rim' });
    state.record({ type: 'mine', oreTypeId: 'rimstone', units: 3 });

    const saved = JSON.parse(JSON.stringify(state.serialize())) as Record<string, unknown>;
    expect(saved.schemaVersion).toBe(STORY_SAVE_VERSION);
    const restored = StoryState.fromSave(config, saved);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.state.serialize()).toEqual(state.serialize());
    expect(restored.state.getSnapshot()).toEqual(state.getSnapshot());
    expect(restored.state.getSnapshot().activeMission?.id).toBe('m06');
    expect(restored.state.getSnapshot().activeMission?.objectives[1]?.progress).toBe(3);

    const mismatch = StoryState.fromSave(config, { ...saved, schemaVersion: STORY_SAVE_VERSION + 1 });
    expect(mismatch).toEqual({ ok: false, reason: 'schema-version' });
    expect(StoryState.fromSave(config, null)).toEqual({ ok: false, reason: 'invalid-save' });
    expect(StoryState.fromSave(config, {})).toEqual({ ok: false, reason: 'invalid-save' });
    expect(
      StoryState.fromSave(config, { ...saved, currentMissionIndex: 999 }),
    ).toEqual({ ok: false, reason: 'invalid-save' });
    expect(
      StoryState.fromSave(config, { ...saved, messages: [{ kind: 'nope' }] }),
    ).toEqual({ ok: false, reason: 'invalid-save' });

    // Epilogue and post-game saves also round-trip.
    const finished = new StoryState(config);
    for (let step = 0; step < config.missions.length; step += 1) {
      completeActiveMission(finished, config);
    }
    drainTransmissions(finished);
    expect(finished.getSnapshot().phase).toBe('epilogue');
    const epilogueSaved = JSON.parse(JSON.stringify(finished.serialize()));
    const epilogueRestored = StoryState.fromSave(config, epilogueSaved);
    expect(epilogueRestored.ok).toBe(true);
    if (!epilogueRestored.ok) return;
    expect(epilogueRestored.state.getSnapshot().blockingDialogue).toBe(true);
    expect(epilogueRestored.state.serialize()).toEqual(finished.serialize());

    advanceDialogueToPostGame(finished);
    expect(finished.getSnapshot().postGame).toBe(true);
    const postSaved = JSON.parse(JSON.stringify(finished.serialize()));
    const postRestored = StoryState.fromSave(config, postSaved);
    expect(postRestored.ok).toBe(true);
    if (!postRestored.ok) return;
    expect(postRestored.state.serialize()).toEqual(finished.serialize());
    expect(postRestored.state.getSnapshot().generatedOrders).toHaveLength(3);
  });
});

describe('simulation story wiring', () => {
  function playConfig() {
    const config = createDefaultConfig();
    config.story.timing.transmissionLineSeconds = 0.1;
    const sector = homeSector(config);
    sector.station = { ...sector.station, x: 1000, y: 600, radius: 55, dockRadius: 120 };
    sector.spawn = { x: 950, y: 600 };
    sector.asteroids.slots = [{ id: 0, x: 790, y: 600, radius: 20 }];
    return config;
  }

  const miningInput = input({
    aimDirection: { x: -1, y: 0 },
    aimPoint: { x: 790, y: 600 },
    mine: true,
  });

  function drainTransmissions(sim: Simulation): void {
    // Undock so timed transmissions run, then let the queue play out at the fixed timestep.
    if (sim.getSnapshot().docked) {
      sim.tick(input({ interactPressed: true }), DT);
    }
    for (let guard = 0; guard < 4000; guard += 1) {
      const message = sim.getSnapshot().story?.activeMessage;
      if (!message || message.kind !== 'transmission') return;
      sim.tick(input(), DT);
    }
  }

  function dockEvent(sim: Simulation): void {
    if (sim.getSnapshot().docked) {
      sim.tick(input({ interactPressed: true }), DT);
    }
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
  }

  /** Restore the run with the ship parked at a point (headless stand-in for flying there). */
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

  function findGatePath(
    config: GameConfig,
    fromSectorId: string,
    toSectorId: string,
  ): GateDef[] {
    const queue: Array<{ sectorId: string; path: GateDef[] }> = [
      { sectorId: fromSectorId, path: [] },
    ];
    const seen = new Set<string>([fromSectorId]);
    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) break;
      if (current.sectorId === toSectorId) return current.path;
      for (const gate of sectorById(config, current.sectorId).gates) {
        if (seen.has(gate.destinationSectorId)) continue;
        seen.add(gate.destinationSectorId);
        queue.push({
          sectorId: gate.destinationSectorId,
          path: [...current.path, gate],
        });
      }
    }
    throw new Error(`no gate path from ${fromSectorId} to ${toSectorId}`);
  }

  /** Park at each gate on the path and interact; the simulation travels for real. */
  function travelTo(
    sim: Simulation,
    config: GameConfig,
    sectorId: string,
  ): Simulation {
    let current = sim;
    for (const gate of findGatePath(config, current.getSnapshot().sector.id, sectorId)) {
      current = placeShip(current, config, gate.x, gate.y);
      current.tick(input({ interactPressed: true }), DT);
      expect(current.getSnapshot().sector.id).toBe(gate.destinationSectorId);
    }
    return current;
  }

  /**
   * Fly to the scan target's sector, park inside its scan radius and press the
   * playable interact input (the same edge the input layer sends for E / gamepad A).
   */
  function scanTarget(
    sim: Simulation,
    config: GameConfig,
    targetId: string,
  ): Simulation {
    let current = sim;
    const sector = config.sectors.find((candidate) =>
      candidate.scanTargets.some((target) => target.id === targetId),
    );
    const target = sector?.scanTargets.find((candidate) => candidate.id === targetId);
    if (!sector || !target) throw new Error(`missing scan target ${targetId}`);
    if (current.getSnapshot().sector.id !== sector.id) {
      current = travelTo(current, config, sector.id);
    }
    current = placeShip(current, config, target.x, target.y);
    expect(current.getSnapshot().scanPrompt?.targetId).toBe(targetId);
    current.tick(input({ interactPressed: true }), DT);
    const scanned = current
      .getSnapshot()
      .scanTargets.find((candidate) => candidate.id === targetId);
    expect(scanned?.scanned).toBe(true);
    return current;
  }

  /** Park inside the current station's dock radius and press interact to dock. */
  function dockAtStation(sim: Simulation, config: GameConfig): Simulation {
    let current = sim;
    if (current.getSnapshot().docked) {
      current.tick(input({ interactPressed: true }), DT);
      expect(current.getSnapshot().docked).toBe(false);
    }
    const station = current.getSnapshot().station;
    current = placeShip(
      current,
      config,
      station.x + station.dockRadius - 8,
      station.y,
    );
    current.tick(input({ interactPressed: true }), DT);
    expect(current.getSnapshot().docked).toBe(true);
    return current;
  }

  it('stays idle without startStory and exposes station-gated order acceptance once started', () => {
    const config = playConfig();
    const idle = new Simulation(config);
    expect(idle.getSnapshot().story).toBeNull();
    for (let index = 0; index < 120; index += 1) {
      idle.tick(miningInput, DT);
    }
    expect(idle.getSnapshot().credits).toBe(0);
    expect(idle.getSnapshot().story).toBeNull();
    expect(idle.acceptSideOrder('side-ore-quota')).toEqual({ ok: false, reason: 'not-started' });

    const sim = new Simulation(playConfig());
    expect(sim.getStorySave()).toBeNull();
    expect(sim.restoreStory({ schemaVersion: 1 })).toEqual({ ok: false, reason: 'invalid-save' });
    sim.startStory();
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m01');
    expect(sim.acceptSideOrder('side-ore-quota')).toEqual({ ok: false, reason: 'not-docked' });
    dockEvent(sim);
    expect(sim.acceptSideOrder('side-ore-quota')).toEqual({ ok: true });
    expect(sim.acceptSideOrder('side-ore-quota')).toEqual({ ok: false, reason: 'unavailable' });
    expect(sim.acceptSideOrder('missing-order')).toEqual({ ok: false, reason: 'unavailable' });
    expect(sim.acceptGeneratedOrder('generated-1')).toEqual({ ok: false, reason: 'unavailable' });

    // Story save data round-trips through the simulation seam and rejects incompatible versions.
    const saved = JSON.parse(JSON.stringify(sim.getStorySave()));
    const restoredSim = new Simulation(playConfig());
    const restored = restoredSim.restoreStory(saved);
    expect(restored.ok).toBe(true);
    expect(restoredSim.getSnapshot().story).toEqual(sim.getSnapshot().story);
    expect(restoredSim.getStorySave()).toEqual(sim.getStorySave());
    const mismatch = restoredSim.restoreStory({ ...saved, schemaVersion: 99 });
    expect(mismatch).toEqual({ ok: false, reason: 'schema-version' });
    expect(restoredSim.getStorySave()).toEqual(sim.getStorySave());
  });

  it('plays the whole campaign from new game to epilogue and post-game sandbox headlessly', () => {
    const config = playConfig();
    let sim = new Simulation(config);
    sim.startStory();

    // Chapter 1: real mining, docking and selling through the simulation; refined goods arrive
    // through the refining report hook, gates travel by pressing interact inside gate rings and
    // world scans through the playable scan interaction (park at the target, press interact).
    for (let index = 0; index < 200; index += 1) {
      if (sim.getSnapshot().story?.activeMission?.id !== 'm01') break;
      sim.tick(miningInput, DT);
    }
    let snapshot = sim.getSnapshot();
    expect(snapshot.story?.completedMissionIds).toEqual(['m01']);
    expect(snapshot.credits).toBe(40);
    expect(snapshot.cargo.units['ore']).toBe(6);
    expect(snapshot.story?.activeMission?.id).toBe('m02');

    sim = dockAtStation(sim, config);
    expect(sim.sellAll()).toEqual({ ok: true, units: 6, creditsEarned: 30 });
    snapshot = sim.getSnapshot();
    expect(snapshot.story?.completedMissionIds).toEqual(['m01', 'm02']);
    expect(snapshot.credits).toBe(130);
    expect(snapshot.story?.activeMission?.id).toBe('m03');

    sim.reportDelivery('ingot', 2);
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m04');
    sim = dockAtStation(sim, config);
    sim.reportDelivery('alloy', 1);
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m05');
    sim = scanTarget(sim, config, 'founders-plaque');
    sim = dockAtStation(sim, config);
    snapshot = sim.getSnapshot();
    expect(snapshot.story?.activeMission?.id).toBe('m06');
    expect(snapshot.story?.completedChapterIds).toEqual(['chapter-1']);
    expect(snapshot.story?.unlockedGateIds).toEqual(['inner-rim']);
    drainTransmissions(sim);

    // Chapter 2: inner rim, Vess, the derelict claim.
    sim = travelTo(sim, config, 'inner-rim');
    snapshot = sim.getSnapshot();
    expect(snapshot.sector.id).toBe('inner-rim');
    expect(snapshot.story?.activeMission?.id).toBe('m06');
    expect(snapshot.story?.activeMission?.objectives[0]).toMatchObject({
      id: 'travel-inner-rim',
      done: true,
    });
    sim.recordStoryEvent({ type: 'mine', oreTypeId: 'rimstone', units: 8 });
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m07');
    sim = scanTarget(sim, config, 'vess-beacon');
    sim.reportDelivery('rimstone', 8);
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m08');
    sim = scanTarget(sim, config, 'derelict-log-1');
    sim = scanTarget(sim, config, 'derelict-log-2');
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m09');
    sim.reportDelivery('catalyst', 1);
    sim.reportDelivery('rimstone', 6);
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m10');
    sim = scanTarget(sim, config, 'vess-transponder');
    sim = travelTo(sim, config, 'home-belt');
    sim = dockAtStation(sim, config);
    snapshot = sim.getSnapshot();
    expect(snapshot.story?.activeMission?.id).toBe('m11');
    expect(snapshot.story?.completedChapterIds).toEqual(['chapter-1', 'chapter-2']);
    expect(snapshot.story?.unlockedGateIds).toEqual(['inner-rim', 'deep-field']);
    drainTransmissions(sim);

    // Chapter 3: deep field, the relay, the sealed claim and the truth.
    sim = travelTo(sim, config, 'deep-field');
    sim.recordStoryEvent({ type: 'mine', oreTypeId: 'deep-cobalt', units: 8 });
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m12');
    sim = scanTarget(sim, config, 'deep-relay-1');
    sim = scanTarget(sim, config, 'deep-relay-2');
    snapshot = sim.getSnapshot();
    expect(snapshot.story?.activeMission?.id).toBe('m13');
    expect(snapshot.story?.unlockedGateIds).toContain('sealed-claim');
    sim = travelTo(sim, config, 'sealed-claim');
    sim.recordStoryEvent({ type: 'mine', oreTypeId: 'voidglass', units: 8 });
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m14');
    sim = scanTarget(sim, config, 'claim-core');
    sim.reportDelivery('voidglass', 6);
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m15');
    sim = travelTo(sim, config, 'home-belt');
    sim = dockAtStation(sim, config);
    sim.reportDelivery('hull-panel', 1);
    snapshot = sim.getSnapshot();
    expect(snapshot.story?.phase).toBe('epilogue');
    expect(snapshot.story?.completedMissionIds).toHaveLength(15);
    expect(snapshot.credits).toBe(
      config.story.missions.reduce((total, mission) => total + mission.rewards.credits, 0) + 30,
    );

    // Epilogue dialogue: timed transmissions play while flying, then dialogue waits for interact.
    drainTransmissions(sim);
    snapshot = sim.getSnapshot();
    expect(snapshot.story?.blockingDialogue).toBe(true);
    expect(snapshot.story?.activeMessage?.kind).toBe('dialogue');
    for (let guard = 0; guard < config.story.epilogue.length + 2; guard += 1) {
      if (sim.getSnapshot().story?.postGame) break;
      sim.tick(input({ interactPressed: true }), DT);
    }
    snapshot = sim.getSnapshot();
    expect(snapshot.story?.postGame).toBe(true);
    expect(snapshot.story?.allGatesUnlocked).toBe(true);
    expect(snapshot.story?.unlockedGateIds).toEqual(config.story.gateIds);
    expect(snapshot.story?.generatedOrders).toHaveLength(config.story.generatedOrders.boardSize);

    // Post-game sandbox: docked generated orders are repeatable and pay credits into the run.
    sim = dockAtStation(sim, config);
    const beforeOrder = sim.getSnapshot();
    const offer = beforeOrder.story?.generatedOrders[0];
    if (!offer) throw new Error('generated offer missing');
    expect(sim.acceptGeneratedOrder(offer.id)).toEqual({ ok: true });
    const creditsBefore = beforeOrder.credits;
    const event: StoryEvent =
      offer.verb === 'mine'
        ? { type: 'mine', oreTypeId: offer.itemId, units: offer.amount }
        : { type: 'deliver', itemId: offer.itemId, units: offer.amount };
    sim.recordStoryEvent(event);
    snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(creditsBefore + offer.rewards.credits);
    expect(snapshot.story?.generatedOrders.some((order) => order.id === offer.id)).toBe(false);
    expect(snapshot.story?.generatedOrders).toHaveLength(config.story.generatedOrders.boardSize);
  });
});
