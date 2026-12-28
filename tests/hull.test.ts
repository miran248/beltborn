import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import { computeTowCargoLoss, restoredHull } from '../src/simulation/hazards';
import { homeSector, input, sectorById } from './helpers';

const DT = 1 / 60;

function stationConfig(credits = 100) {
  const config = createDefaultConfig();
  const sector = homeSector(config);
  sector.hazards = { driftingRocks: [], debrisFields: [], ionStorms: [] };
  sector.asteroids.slots = [];
  sector.station = { ...sector.station, x: 1000, y: 600, radius: 55, dockRadius: 120 };
  sector.spawn = { x: 950, y: 600 };
  config.economy.startingCredits = credits;
  return config;
}

function damageAndDock(config: ReturnType<typeof stationConfig>): Simulation {
  // Debris field around the station damages the parked ship before docking.
  homeSector(config).hazards.debrisFields = [
    { id: 'field', x: 1000, y: 600, radius: 200, damagePerSecond: 600 },
  ];
  const sim = new Simulation(config);
  for (let i = 0; i < 2; i += 1) sim.tick(input(), DT);
  sim.tick(input({ interactPressed: true }), DT);
  expect(sim.getSnapshot().docked).toBe(true);
  return sim;
}

describe('station hull repair', () => {
  it('repairs hull to max for credits at the configured rate', () => {
    const config = stationConfig(100);
    const sim = damageAndDock(config);
    const before = sim.getSnapshot();
    expect(before.hull.value).toBeLessThan(before.hull.max);
    const missing = before.hull.max - before.hull.value;
    const expectedCost = Math.ceil(missing * config.hull.repairCostPerUnit);

    const result = sim.repairHull();
    expect(result).toEqual({ ok: true, repaired: missing, cost: expectedCost });
    const after = sim.getSnapshot();
    expect(after.hull.value).toBe(config.hull.max);
    expect(after.credits).toBe(100 - expectedCost);

    expect(sim.repairHull()).toEqual({ ok: false, reason: 'hull-full' });
    expect(sim.getSnapshot().credits).toBe(100 - expectedCost);
  });

  it('rejects repair when not docked or credits are insufficient', () => {
    const undocked = new Simulation(stationConfig(100));
    expect(undocked.repairHull()).toEqual({ ok: false, reason: 'not-docked' });

    const broke = damageAndDock(stationConfig(5));
    const before = broke.getSnapshot();
    expect(before.hull.value).toBeLessThan(before.hull.max);
    expect(broke.repairHull()).toEqual({
      ok: false,
      reason: 'insufficient-credits',
    });
    const after = broke.getSnapshot();
    expect(after.hull.value).toBe(before.hull.value);
    expect(after.credits).toBe(5);
  });
});

describe('tow on hull breach', () => {
  function towConfig() {
    const config = createDefaultConfig();
    const sector = homeSector(config);
    sector.hazards = {
      driftingRocks: [],
      debrisFields: [
        { id: 'trap', x: 820, y: 400, radius: 120, damagePerSecond: 6000 },
      ],
      ionStorms: [],
    };
    sector.station = { ...sector.station, x: 1000, y: 600, radius: 55, dockRadius: 120 };
    sector.spawn = { x: 820, y: 600 };
    sector.asteroids.slots = [{ id: 0, x: 700, y: 600, radius: 40 }];
    config.economy.startingCredits = 100;
    return config;
  }

  it('tows the ship to the home station, loses a cargo share and lets the run continue', () => {
    const config = towConfig();
    const sector = homeSector(config);
    const sim = new Simulation(config);
    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 700, y: 600 },
      mine: true,
    });
    for (let i = 0; i < 400; i += 1) {
      if (sim.getSnapshot().cargo.used >= 10) break;
      sim.tick(mining, DT);
    }
    let snapshot = sim.getSnapshot();
    expect(snapshot.cargo.units['ore']).toBe(10);
    expect(snapshot.hull.value).toBe(100);

    const up = input({ thrust: { x: 0, y: -1 }, aimDirection: { x: 0, y: -1 } });
    for (let i = 0; i < 300; i += 1) {
      sim.tick(up, DT);
      snapshot = sim.getSnapshot();
      if (snapshot.towCount > 0) break;
    }

    expect(snapshot.towCount).toBe(1);
    expect(snapshot.docked).toBe(true);
    expect(snapshot.canDock).toBe(true);
    expect(snapshot.sector.id).toBe('home-belt');
    expect(snapshot.hull).toEqual({ value: 25, max: 100 });
    expect(snapshot.cargo.units['ore']).toBe(7);
    expect(snapshot.cargo.used).toBe(7);
    expect(snapshot.lastTowCargoLost).toEqual({ ore: 3 });
    expect(snapshot.ship.vx).toBe(0);
    expect(snapshot.ship.vy).toBe(0);
    expect(snapshot.beam.active).toBe(false);
    const berthDistance = Math.hypot(
      snapshot.ship.x - sector.station.x,
      snapshot.ship.y - sector.station.y,
    );
    expect(berthDistance).toBeLessThanOrEqual(sector.station.dockRadius);

    // Towed ship is docked at home, so it can repair right away.
    expect(sim.repairHull()).toEqual({ ok: true, repaired: 75, cost: 75 });
    snapshot = sim.getSnapshot();
    expect(snapshot.hull.value).toBe(100);
    expect(snapshot.credits).toBe(25);

    // No game over: undock and fly on.
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(false);
    const undockedX = sim.getSnapshot().ship.x;
    for (let i = 0; i < 30; i += 1) {
      sim.tick(input({ thrust: { x: 1, y: 0 } }), DT);
    }
    snapshot = sim.getSnapshot();
    expect(snapshot.ship.x).toBeGreaterThan(undockedX);
    expect(snapshot.hull.value).toBe(100);
    expect(snapshot.towCount).toBe(1);
  });

  it('tows across sectors to Belt Station 9 in the home sector', () => {
    const config = createDefaultConfig();
    config.economy.startingCredits = 100;
    const home = homeSector(config);
    const gate = home.gates.find(
      (candidate) => candidate.destinationSectorId === 'inner-rim',
    );
    if (!gate) throw new Error('home rim gate missing');
    home.spawn = { x: gate.x, y: gate.y };
    const inner = sectorById(config, 'inner-rim');
    inner.station = { ...inner.station, x: 1000, y: 600, radius: 55, dockRadius: 120 };
    inner.spawn = { x: 820, y: 600 };
    inner.asteroids.slots = [{ id: 0, x: 700, y: 600, radius: 40 }];
    inner.hazards = {
      driftingRocks: [],
      debrisFields: [
        { id: 'trap', x: 820, y: 400, radius: 120, damagePerSecond: 6000 },
      ],
      ionStorms: [],
    };
    const sim = new Simulation(config);
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().sector.id).toBe('inner-rim');

    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 700, y: 600 },
      mine: true,
    });
    for (let i = 0; i < 400; i += 1) {
      if (sim.getSnapshot().cargo.used >= 10) break;
      sim.tick(mining, DT);
    }
    let snapshot = sim.getSnapshot();
    expect(snapshot.sector.id).toBe('inner-rim');
    expect(snapshot.cargo.units['rimstone']).toBe(10);

    const up = input({ thrust: { x: 0, y: -1 }, aimDirection: { x: 0, y: -1 } });
    for (let i = 0; i < 300; i += 1) {
      sim.tick(up, DT);
      snapshot = sim.getSnapshot();
      if (snapshot.towCount > 0) break;
    }

    expect(snapshot.towCount).toBe(1);
    expect(snapshot.docked).toBe(true);
    expect(snapshot.sector.id).toBe('home-belt');
    expect(snapshot.sector.name).toBe('Home Belt');
    expect(snapshot.station.id).toBe('belt-station');
    expect(snapshot.station.name).toBe('Belt Station 9');
    expect(snapshot.asteroids).toHaveLength(home.asteroids.slots.length);
    expect(snapshot.gates.map((gate) => gate.id)).toEqual(
      home.gates.map((gate) => gate.id),
    );
    expect(snapshot.hazards.driftingRocks.some((rock) => rock.id === 'home-rock-a')).toBe(
      true,
    );
    expect(snapshot.hazards.debrisFields[0]?.id).toBe('home-debris-a');
    expect(snapshot.hazards.ionStorms[0]?.id).toBe('home-storm-a');
    expect(snapshot.hull).toEqual({ value: 25, max: 100 });
    expect(snapshot.cargo.units['rimstone']).toBe(7);
    expect(snapshot.lastTowCargoLost).toEqual({ rimstone: 3 });
    const berthDistance = Math.hypot(
      snapshot.ship.x - home.station.x,
      snapshot.ship.y - home.station.y,
    );
    expect(berthDistance).toBeLessThanOrEqual(home.station.dockRadius);

    // Repair at the home station and continue the run in the home belt.
    expect(sim.repairHull()).toEqual({ ok: true, repaired: 75, cost: 75 });
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(false);
    const undockedX = sim.getSnapshot().ship.x;
    for (let i = 0; i < 30; i += 1) {
      sim.tick(input({ thrust: { x: 1, y: 0 } }), DT);
    }
    snapshot = sim.getSnapshot();
    expect(snapshot.ship.x).toBeGreaterThan(undockedX);
    expect(snapshot.hull.value).toBe(100);
    expect(snapshot.sector.id).toBe('home-belt');
  });

  it('computes the tow cargo share per item stack and rounds restored hull up', () => {
    expect(
      computeTowCargoLoss({ ore: 5, rimstone: 1, 'refined-ingot': 4 }, 0.25),
    ).toEqual({
      lost: { ore: 2, rimstone: 1, 'refined-ingot': 1 },
      remaining: { ore: 3, rimstone: 0, 'refined-ingot': 3 },
    });
    expect(computeTowCargoLoss({ ore: 5, alloy: 2 }, 0)).toEqual({
      lost: {},
      remaining: { ore: 5, alloy: 2 },
    });
    expect(computeTowCargoLoss({ ore: 4 }, 1)).toEqual({
      lost: { ore: 4 },
      remaining: { ore: 0 },
    });

    const config = createDefaultConfig();
    expect(restoredHull(config.hull)).toBe(25);
    expect(
      restoredHull({ ...config.hull, max: 33, towRestoredHullFraction: 0.25 }),
    ).toBe(9);
    expect(
      restoredHull({ ...config.hull, towRestoredHullFraction: 0 }),
    ).toBe(1);
  });
});
