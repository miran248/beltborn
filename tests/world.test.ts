import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import { findGateInRange, isGateUnlocked } from '../src/simulation/world';
import type { GateDef, SectorDef } from '../src/simulation/types';
import { homeSector, input, sectorById } from './helpers';

const DT = 1 / 60;

function gateByDestination(source: SectorDef, destinationId: string): GateDef {
  const gate = source.gates.find(
    (candidate) => candidate.destinationSectorId === destinationId,
  );
  if (!gate) throw new Error(`missing gate to ${destinationId}`);
  return gate;
}

describe('world data: sectors, ore types and gates', () => {
  it('defines four data-driven sectors around 2000x1200 with varied sizes and layouts', () => {
    const config = createDefaultConfig();
    expect(config.startSectorId).toBe('home-belt');
    expect(config.sectors.map((sector) => sector.id)).toEqual([
      'home-belt',
      'inner-rim',
      'deep-field',
      'sealed-claim',
    ]);
    expect(config.sectors.map((sector) => sector.name)).toEqual([
      'Home Belt',
      'Inner Rim',
      'Deep Field',
      'The Sealed Claim',
    ]);

    const sizes = new Set<string>();
    for (const sector of config.sectors) {
      expect(sector.width).toBeGreaterThanOrEqual(1800);
      expect(sector.width).toBeLessThanOrEqual(2600);
      expect(sector.height).toBeGreaterThanOrEqual(1100);
      expect(sector.height).toBeLessThanOrEqual(1400);
      sizes.add(`${sector.width}x${sector.height}`);
      expect(sector.asteroids.slots.length).toBeGreaterThanOrEqual(8);
      expect(sector.gates.length).toBeGreaterThanOrEqual(1);
      expect(
        config.oreTypes.some((oreType) => oreType.id === sector.asteroids.oreTypeId),
      ).toBe(true);
      // spawn is in bounds and not already inside the dock radius
      expect(sector.spawn.x).toBeGreaterThan(0);
      expect(sector.spawn.x).toBeLessThan(sector.width);
      expect(sector.spawn.y).toBeGreaterThan(0);
      expect(sector.spawn.y).toBeLessThan(sector.height);
      const stationDistance = Math.hypot(
        sector.spawn.x - sector.station.x,
        sector.spawn.y - sector.station.y,
      );
      expect(stationDistance).toBeGreaterThan(sector.station.dockRadius);
      // every asteroid and gate fits inside the sector
      for (const slot of sector.asteroids.slots) {
        expect(slot.x - slot.radius).toBeGreaterThanOrEqual(0);
        expect(slot.x + slot.radius).toBeLessThanOrEqual(sector.width);
        expect(slot.y - slot.radius).toBeGreaterThanOrEqual(0);
        expect(slot.y + slot.radius).toBeLessThanOrEqual(sector.height);
      }
      for (const gate of sector.gates) {
        expect(gate.x - gate.radius).toBeGreaterThanOrEqual(0);
        expect(gate.x + gate.radius).toBeLessThanOrEqual(sector.width);
        expect(gate.y - gate.radius).toBeGreaterThanOrEqual(0);
        expect(gate.y + gate.radius).toBeLessThanOrEqual(sector.height);
      }
    }
    // varied per sector, not one duplicated rectangle
    expect(sizes.size).toBe(4);
  });

  it('defines four ore types with prices rising with depth, one per sector', () => {
    const config = createDefaultConfig();
    expect(config.oreTypes.map((oreType) => oreType.id)).toEqual([
      'ore',
      'rimstone',
      'deep-cobalt',
      'voidglass',
    ]);
    expect(config.oreTypes.map((oreType) => oreType.name)).toEqual([
      'Raw ore',
      'Rimstone',
      'Deep cobalt',
      'Voidglass',
    ]);
    const prices = config.oreTypes.map((oreType) => oreType.pricePerUnit);
    expect(prices[0]).toBe(5);
    for (let index = 1; index < prices.length; index += 1) {
      expect(prices[index]).toBeGreaterThan(prices[index - 1] ?? 0);
    }
    expect(sectorById(config, 'home-belt').asteroids.oreTypeId).toBe('ore');
    expect(sectorById(config, 'inner-rim').asteroids.oreTypeId).toBe('rimstone');
    expect(sectorById(config, 'deep-field').asteroids.oreTypeId).toBe('deep-cobalt');
    expect(sectorById(config, 'sealed-claim').asteroids.oreTypeId).toBe('voidglass');
  });

  it('names Belt Station 9 in the home belt and gives each sector its own station', () => {
    const config = createDefaultConfig();
    const stationIds = new Set<string>();
    for (const sector of config.sectors) {
      stationIds.add(sector.station.id);
      expect(sector.station.radius).toBeGreaterThan(0);
      expect(sector.station.dockRadius).toBeGreaterThan(sector.station.radius);
    }
    expect(stationIds.size).toBe(4);
    expect(sectorById(config, 'home-belt').station.name).toBe('Belt Station 9');
  });
});

describe('gate unlock rules', () => {
  it('opens inner rim at chapter 1, deep field at chapter 2 and sealed claim at chapter 3', () => {
    const config = createDefaultConfig();
    const innerGate = gateByDestination(sectorById(config, 'home-belt'), 'inner-rim');
    const deepGate = gateByDestination(sectorById(config, 'inner-rim'), 'deep-field');
    const sealedGate = gateByDestination(
      sectorById(config, 'deep-field'),
      'sealed-claim',
    );
    expect(innerGate.requiredChapter).toBe(1);
    expect(deepGate.requiredChapter).toBe(2);
    expect(sealedGate.requiredChapter).toBe(3);

    expect(isGateUnlocked(innerGate, { chapter: 1, postGame: false })).toBe(true);
    expect(isGateUnlocked(deepGate, { chapter: 1, postGame: false })).toBe(false);
    expect(isGateUnlocked(deepGate, { chapter: 2, postGame: false })).toBe(true);
    expect(isGateUnlocked(sealedGate, { chapter: 2, postGame: false })).toBe(false);
    expect(isGateUnlocked(sealedGate, { chapter: 3, postGame: false })).toBe(true);
  });

  it('keeps return gates always open and opens every gate in the post-game sandbox', () => {
    const config = createDefaultConfig();
    const returnGates = [
      gateByDestination(sectorById(config, 'inner-rim'), 'home-belt'),
      gateByDestination(sectorById(config, 'deep-field'), 'inner-rim'),
      gateByDestination(sectorById(config, 'sealed-claim'), 'deep-field'),
    ];
    for (const gate of returnGates) {
      expect(gate.requiredChapter).toBe(0);
      expect(isGateUnlocked(gate, { chapter: 1, postGame: false })).toBe(true);
    }
    for (const gate of [
      gateByDestination(sectorById(config, 'home-belt'), 'inner-rim'),
      gateByDestination(sectorById(config, 'inner-rim'), 'deep-field'),
      gateByDestination(sectorById(config, 'deep-field'), 'sealed-claim'),
    ]) {
      expect(isGateUnlocked(gate, { chapter: 1, postGame: true })).toBe(true);
    }
  });
});

describe('gate prompt conditions', () => {
  it('shows a prompt with the destination only while the ship is inside a gate ring', () => {
    const config = createDefaultConfig();
    const gate = gateByDestination(homeSector(config), 'inner-rim');
    homeSector(config).spawn = { x: gate.x, y: gate.y };
    const sim = new Simulation(config);
    let snapshot = sim.getSnapshot();
    expect(snapshot.gatePrompt).toEqual({
      gateId: 'home-inner-gate',
      destinationSectorId: 'inner-rim',
      destinationName: 'Inner Rim',
      requiredChapter: 1,
      unlockCondition: 'complete chapter 1: Wake the Belt',
      unlocked: true,
    });
    expect(snapshot.gates).toHaveLength(1);
    expect(snapshot.gates[0]).toMatchObject({
      id: 'home-inner-gate',
      name: 'Rim Gate',
      destinationSectorId: 'inner-rim',
      destinationName: 'Inner Rim',
      unlocked: true,
    });

    const outsideConfig = createDefaultConfig();
    homeSector(outsideConfig).spawn = { x: 300, y: 300 };
    const outside = new Simulation(outsideConfig);
    expect(outside.getSnapshot().gatePrompt).toBeNull();

    expect(findGateInRange([gate], { x: gate.x + gate.radius, y: gate.y })).toEqual(gate);
    expect(
      findGateInRange([gate], { x: gate.x + gate.radius + 0.01, y: gate.y }),
    ).toBeNull();
  });

  it('chooses the nearest gate ring when two rings overlap', () => {
    const gates: GateDef[] = [
      {
        id: 'a',
        name: 'A',
        x: 0,
        y: 0,
        radius: 50,
        destinationSectorId: 'home-belt',
        requiredChapter: 0,
      },
      {
        id: 'b',
        name: 'B',
        x: 30,
        y: 0,
        radius: 50,
        destinationSectorId: 'inner-rim',
        requiredChapter: 1,
      },
    ];
    expect(findGateInRange(gates, { x: 20, y: 0 })?.id).toBe('b');
    expect(findGateInRange(gates, { x: 100, y: 0 })).toBeNull();
  });

  it('shows the locked reason in the prompt and clears it while docked', () => {
    const config = createDefaultConfig();
    config.startSectorId = 'inner-rim';
    const inner = sectorById(config, 'inner-rim');
    const deepGate = gateByDestination(inner, 'deep-field');
    inner.spawn = { x: deepGate.x, y: deepGate.y };
    const sim = new Simulation(config);
    expect(sim.getSnapshot().gatePrompt).toEqual({
      gateId: 'inner-deep-gate',
      destinationSectorId: 'deep-field',
      destinationName: 'Deep Field',
      requiredChapter: 2,
      unlockCondition: 'complete chapter 2: Outer Sectors',
      unlocked: false,
    });
    sim.setChapter(2);
    expect(sim.getSnapshot().gatePrompt?.unlocked).toBe(true);

    const dockConfig = createDefaultConfig();
    const home = homeSector(dockConfig);
    const homeGate = gateByDestination(home, 'inner-rim');
    home.spawn = { x: homeGate.x, y: homeGate.y };
    home.station = {
      ...home.station,
      x: homeGate.x,
      y: homeGate.y,
      radius: 10,
      dockRadius: 200,
    };
    const dockedSim = new Simulation(dockConfig);
    dockedSim.tick(input({ interactPressed: true }), DT);
    expect(dockedSim.getSnapshot().docked).toBe(true);
    expect(dockedSim.getSnapshot().gatePrompt).toBeNull();
  });

  it('describes the story unlock moment truthfully for the sealed claim gate', () => {
    const config = createDefaultConfig();
    config.startSectorId = 'deep-field';
    const deep = sectorById(config, 'deep-field');
    const sealedGate = gateByDestination(deep, 'sealed-claim');
    deep.spawn = { x: sealedGate.x, y: sealedGate.y };
    const sim = new Simulation(config);
    sim.startStory();
    const prompt = sim.getSnapshot().gatePrompt;
    expect(prompt?.destinationSectorId).toBe('sealed-claim');
    expect(prompt?.unlocked).toBe(false);
    // The campaign opens the sealed claim at mission m12 ("The Relay") in chapter 3,
    // not when chapter 3 completes, so the prompt names that mission instead of a bare chapter.
    expect(prompt?.unlockCondition).toBe(
      'complete mission "The Relay" in chapter 3 (The Sealed Claim)',
    );
    const gateSnapshot = sim.getSnapshot().gates.find((gate) => gate.id === sealedGate.id);
    expect(gateSnapshot?.unlockCondition).toBe(prompt?.unlockCondition);
  });
});

describe('gate travel', () => {
  it('travels on interact, rebuilds the destination sector from config and keeps cargo', () => {
    const config = createDefaultConfig();
    const home = homeSector(config);
    const gate = gateByDestination(home, 'inner-rim');
    home.spawn = { x: gate.x, y: gate.y };
    home.asteroids.slots = [{ id: 0, x: gate.x - 160, y: gate.y, radius: 20 }];
    const inner = sectorById(config, 'inner-rim');
    const innerHomeGate = gateByDestination(inner, 'home-belt');
    inner.spawn = { x: innerHomeGate.x, y: innerHomeGate.y };

    const sim = new Simulation(config);
    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: gate.x - 160, y: gate.y },
      mine: true,
    });
    for (let i = 0; i < 45; i += 1) sim.tick(mining, DT);
    let snapshot = sim.getSnapshot();
    expect(snapshot.cargo.used).toBe(3);
    expect(snapshot.cargo.units.ore).toBe(3);
    expect(snapshot.asteroids[0]?.integrity).toBe(7);

    sim.tick(input({ interactPressed: true }), DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.sector).toEqual({
      id: 'inner-rim',
      name: 'Inner Rim',
      width: inner.width,
      height: inner.height,
      oreTypeId: 'rimstone',
    });
    expect(snapshot.station.name).toBe('Inner Rim Outpost');
    expect(snapshot.station.x).toBe(inner.station.x);
    expect(snapshot.station.y).toBe(inner.station.y);
    expect(snapshot.asteroids).toHaveLength(inner.asteroids.slots.length);
    expect(snapshot.asteroids.every((a) => a.oreTypeId === 'rimstone')).toBe(true);
    expect(snapshot.asteroids.every((a) => a.integrity === 10 && a.active)).toBe(true);
    expect(snapshot.ship.x).toBe(inner.spawn.x);
    expect(snapshot.ship.y).toBe(inner.spawn.y);
    expect(snapshot.ship.vx).toBe(0);
    expect(snapshot.ship.vy).toBe(0);
    expect(snapshot.cargo.units.ore).toBe(3);
    expect(snapshot.credits).toBe(0);
    expect(snapshot.beam.active).toBe(false);
    expect(snapshot.docked).toBe(false);
    expect(snapshot.gates.map((g) => g.id)).toEqual([
      'inner-home-gate',
      'inner-deep-gate',
    ]);
    expect(snapshot.gatePrompt).toEqual({
      gateId: 'inner-home-gate',
      destinationSectorId: 'home-belt',
      destinationName: 'Home Belt',
      requiredChapter: 0,
      unlockCondition: null,
      unlocked: true,
    });

    // travel back through the return gate; home's asteroid field is rebuilt
    sim.tick(input({ interactPressed: true }), DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.sector.id).toBe('home-belt');
    expect(snapshot.station.name).toBe('Belt Station 9');
    expect(snapshot.asteroids).toHaveLength(1);
    expect(snapshot.asteroids[0]).toMatchObject({
      oreTypeId: 'ore',
      active: true,
      integrity: 10,
      x: gate.x - 160,
      y: gate.y,
    });
    expect(snapshot.cargo.units.ore).toBe(3);
    expect(snapshot.ship.x).toBe(home.spawn.x);
    expect(snapshot.ship.y).toBe(home.spawn.y);
  });

  it('rejects travel through a locked gate and explains the failure reasons', () => {
    const config = createDefaultConfig();
    config.startSectorId = 'inner-rim';
    const inner = sectorById(config, 'inner-rim');
    const deepGate = gateByDestination(inner, 'deep-field');
    const homeGate = gateByDestination(inner, 'home-belt');
    inner.spawn = { x: deepGate.x, y: deepGate.y };
    const sim = new Simulation(config);

    expect(sim.travelThroughGate('missing-gate')).toEqual({
      ok: false,
      reason: 'unknown-gate',
    });
    expect(sim.travelThroughGate(homeGate.id)).toEqual({
      ok: false,
      reason: 'not-in-gate-range',
    });
    expect(sim.travelThroughGate(deepGate.id)).toEqual({
      ok: false,
      reason: 'gate-locked',
    });
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().sector.id).toBe('inner-rim');

    sim.setChapter(2);
    expect(sim.getSnapshot().chapter).toBe(2);
    expect(sim.getSnapshot().gates.find((g) => g.id === deepGate.id)?.unlocked).toBe(
      true,
    );
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().sector.id).toBe('deep-field');
    expect(sim.getSnapshot().asteroids.every((a) => a.oreTypeId === 'deep-cobalt')).toBe(
      true,
    );

    sim.setChapter(0);
    expect(sim.getSnapshot().chapter).toBe(1);
    sim.setChapter(2.9);
    expect(sim.getSnapshot().chapter).toBe(2);
  });

  it('rejects travel while docked', () => {
    const config = createDefaultConfig();
    const home = homeSector(config);
    const gate = gateByDestination(home, 'inner-rim');
    home.spawn = { x: gate.x, y: gate.y };
    home.station = {
      ...home.station,
      x: gate.x,
      y: gate.y,
      radius: 10,
      dockRadius: 200,
    };
    const sim = new Simulation(config);
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    expect(sim.travelThroughGate(gate.id)).toEqual({ ok: false, reason: 'docked' });
  });

  it('opens the sealed claim in the post-game sandbox regardless of chapter', () => {
    const config = createDefaultConfig();
    config.startSectorId = 'deep-field';
    const deep = sectorById(config, 'deep-field');
    const sealedGate = gateByDestination(deep, 'sealed-claim');
    deep.spawn = { x: sealedGate.x, y: sealedGate.y };
    const sim = new Simulation(config);
    expect(sim.getSnapshot().gatePrompt?.unlocked).toBe(false);

    sim.setPostGame(true);
    let snapshot = sim.getSnapshot();
    expect(snapshot.postGame).toBe(true);
    expect(snapshot.gatePrompt?.unlocked).toBe(true);
    sim.tick(input({ interactPressed: true }), DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.sector.id).toBe('sealed-claim');
    expect(snapshot.asteroids.every((a) => a.oreTypeId === 'voidglass')).toBe(true);
  });
});

describe('story gate unlocks', () => {
  it('follows the campaign chapter unlocks while the story is running', () => {
    const config = createDefaultConfig();
    const home = homeSector(config);
    const gate = gateByDestination(home, 'inner-rim');
    home.spawn = { x: gate.x, y: gate.y };
    const sim = new Simulation(config);
    sim.startStory();

    let snapshot = sim.getSnapshot();
    expect(snapshot.story?.unlockedGateIds).toEqual([]);
    expect(snapshot.gates[0]?.unlocked).toBe(false);
    expect(snapshot.gatePrompt?.unlocked).toBe(false);
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().sector.id).toBe('home-belt');

    // Complete chapter 1 through story events (mine, deliver, dock, scan).
    sim.recordStoryEvent({ type: 'mine', oreTypeId: 'ore', units: 6 });
    sim.recordStoryEvent({ type: 'deliver', itemId: 'ore', units: 6 });
    sim.reportDelivery('ingot', 2);
    sim.recordStoryEvent({ type: 'dock', stationId: 'belt-station' });
    sim.reportDelivery('alloy', 1);
    sim.reportScan('founders-plaque');
    sim.recordStoryEvent({ type: 'dock', stationId: 'belt-station' });

    snapshot = sim.getSnapshot();
    expect(snapshot.story?.completedChapterIds).toEqual(['chapter-1']);
    expect(snapshot.story?.unlockedGateIds).toEqual(['inner-rim']);
    expect(snapshot.gates[0]?.unlocked).toBe(true);
    expect(snapshot.gatePrompt?.unlocked).toBe(true);
    expect(snapshot.chapter).toBe(snapshot.story?.chapter?.number);

    sim.tick(input({ interactPressed: true }), DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.sector.id).toBe('inner-rim');
    expect(snapshot.gates.find((g) => g.destinationSectorId === 'home-belt')?.unlocked).toBe(
      true,
    );
  });
});

describe('per-sector ore spawning', () => {
  it('spawns each sector asteroids with that sector ore type', () => {
    for (const sectorId of ['home-belt', 'inner-rim', 'deep-field', 'sealed-claim']) {
      const config = createDefaultConfig();
      config.startSectorId = sectorId;
      const sector = sectorById(config, sectorId);
      const sim = new Simulation(config);
      const snapshot = sim.getSnapshot();
      expect(snapshot.sector.id).toBe(sectorId);
      expect(snapshot.sector.oreTypeId).toBe(sector.asteroids.oreTypeId);
      expect(snapshot.asteroids).toHaveLength(sector.asteroids.slots.length);
      for (const asteroid of snapshot.asteroids) {
        expect(asteroid.oreTypeId).toBe(sector.asteroids.oreTypeId);
        expect(asteroid.integrity).toBe(sector.asteroids.orePerAsteroid);
        expect(asteroid.active).toBe(true);
      }
    }
  });

  it('mines rimstone in the inner rim and sells it at the deeper price', () => {
    const config = createDefaultConfig();
    config.startSectorId = 'inner-rim';
    const inner = sectorById(config, 'inner-rim');
    inner.station = {
      ...inner.station,
      x: 800,
      y: 480,
      dockRadius: 200,
    };
    inner.spawn = { x: 800, y: 625 };
    inner.asteroids.slots = [{ id: 0, x: 660, y: 625, radius: 20 }];
    const sim = new Simulation(config);
    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 660, y: 625 },
      mine: true,
    });
    for (let i = 0; i < 300; i += 1) {
      if (sim.getSnapshot().cargo.used >= 5) break;
      sim.tick(mining, DT);
    }
    let snapshot = sim.getSnapshot();
    expect(snapshot.cargo.used).toBe(5);
    expect(snapshot.cargo.units.rimstone).toBe(5);
    expect(snapshot.cargo.units.ore ?? 0).toBe(0);
    expect(snapshot.asteroids[0]?.oreTypeId).toBe('rimstone');
    expect(snapshot.asteroids[0]?.integrity).toBe(5);

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    expect(sim.sellAll()).toEqual({ ok: true, units: 5, creditsEarned: 60 });
    snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(60);
    expect(snapshot.cargo.used).toBe(0);
  });
});
