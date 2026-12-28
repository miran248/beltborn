import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import { isIonStormActive } from '../src/simulation/hazards';
import { input } from './helpers';

const DT = 1 / 60;

function hazardConfig() {
  const config = createDefaultConfig();
  config.hazards = { driftingRocks: [], debrisFields: [], ionStorms: [] };
  config.station = { ...config.station, x: 1800, y: 1100, radius: 55, dockRadius: 120 };
  config.ship.spawn = { x: 900, y: 900 };
  config.asteroids.slots = [];
  return config;
}

describe('drifting rocks', () => {
  it('drifts at fixed dt and bounces off the sector boundary accounting for radius', () => {
    const config = hazardConfig();
    config.hazards.driftingRocks = [
      { id: 'rock', x: 100, y: 300, radius: 20, vx: -100, vy: 0, damage: 10 },
    ];
    const sim = new Simulation(config);
    for (let i = 0; i < 30; i += 1) sim.tick(input(), DT);
    let rock = sim.getSnapshot().hazards.driftingRocks[0];
    if (!rock) throw new Error('rock missing');
    expect(rock.x).toBeCloseTo(50, 5);
    expect(rock.y).toBeCloseTo(300, 5);
    expect(rock.vx).toBeCloseTo(-100, 5);

    for (let i = 0; i < 60; i += 1) sim.tick(input(), DT);
    rock = sim.getSnapshot().hazards.driftingRocks[0];
    if (!rock) throw new Error('rock missing');
    expect(rock.x).toBeGreaterThanOrEqual(rock.radius);
    expect(rock.x).toBeLessThan(100);
    expect(rock.vx).toBeGreaterThan(0);
    expect(rock.vx).toBeCloseTo(100, 5);
  });

  it('pushes the ship out, deals impact damage once per contact and resets after separation', () => {
    const config = hazardConfig();
    config.hazards.driftingRocks = [
      { id: 'rock', x: 500, y: 600, radius: 30, vx: 0, vy: 0, damage: 15 },
    ];
    config.ship.spawn = { x: 400, y: 600 };
    const sim = new Simulation(config);
    const right = input({ thrust: { x: 1, y: 0 } });
    for (let i = 0; i < 90; i += 1) sim.tick(right, DT);

    let snapshot = sim.getSnapshot();
    expect(snapshot.hull.value).toBe(85);
    let rock = snapshot.hazards.driftingRocks[0];
    if (!rock) throw new Error('rock missing');
    const firstDistance = Math.hypot(snapshot.ship.x - rock.x, snapshot.ship.y - rock.y);
    expect(firstDistance).toBeGreaterThanOrEqual(
      config.ship.radius + rock.radius - 1e-3,
    );

    for (let i = 0; i < 120; i += 1) sim.tick(right, DT);
    expect(sim.getSnapshot().hull.value).toBe(85);

    const left = input({ thrust: { x: -1, y: 0 } });
    for (let i = 0; i < 90; i += 1) sim.tick(left, DT);
    snapshot = sim.getSnapshot();
    rock = snapshot.hazards.driftingRocks[0];
    if (!rock) throw new Error('rock missing');
    expect(
      Math.hypot(snapshot.ship.x - rock.x, snapshot.ship.y - rock.y),
    ).toBeGreaterThan(150);

    for (let i = 0; i < 300; i += 1) {
      sim.tick(right, DT);
      if (sim.getSnapshot().hull.value < 85) break;
    }
    expect(sim.getSnapshot().hull.value).toBe(70);
    for (let i = 0; i < 60; i += 1) sim.tick(right, DT);
    expect(sim.getSnapshot().hull.value).toBe(70);
  });
});

describe('debris fields and ion storms', () => {
  it('deals debris field damage per second while inside and none outside', () => {
    const config = hazardConfig();
    config.hazards.debrisFields = [
      { id: 'field', x: 300, y: 300, radius: 100, damagePerSecond: 12 },
    ];
    config.ship.spawn = { x: 300, y: 300 };
    const sim = new Simulation(config);
    for (let i = 0; i < 60; i += 1) sim.tick(input(), DT);
    expect(sim.getSnapshot().hull.value).toBeCloseTo(88, 5);

    const outside = hazardConfig();
    outside.hazards.debrisFields = [
      { id: 'field', x: 300, y: 300, radius: 100, damagePerSecond: 12 },
    ];
    outside.ship.spawn = { x: 600, y: 300 };
    const outsideSim = new Simulation(outside);
    for (let i = 0; i < 60; i += 1) outsideSim.tick(input(), DT);
    expect(outsideSim.getSnapshot().hull.value).toBe(100);
  });

  it('cycles ion storms between active and calm phases including phase offset', () => {
    const storm = {
      id: 'storm',
      x: 300,
      y: 300,
      radius: 100,
      damagePerSecond: 24,
      activeDuration: 1,
      calmDuration: 1,
      phaseOffset: 0,
    };
    expect(isIonStormActive(storm, 0)).toBe(true);
    expect(isIonStormActive(storm, 0.999)).toBe(true);
    expect(isIonStormActive(storm, 1)).toBe(false);
    expect(isIonStormActive(storm, 1.999)).toBe(false);
    expect(isIonStormActive(storm, 2)).toBe(true);
    expect(isIonStormActive({ ...storm, phaseOffset: 1 }, 0)).toBe(false);
    expect(isIonStormActive({ ...storm, phaseOffset: 1 }, 1)).toBe(true);
    expect(isIonStormActive({ ...storm, phaseOffset: 1 }, 1.999)).toBe(true);
    expect(isIonStormActive({ ...storm, phaseOffset: 1 }, 2)).toBe(false);

    const config = hazardConfig();
    config.hazards.ionStorms = [storm];
    config.ship.spawn = { x: 300, y: 300 };
    const sim = new Simulation(config);

    for (let i = 0; i < 59; i += 1) sim.tick(input(), DT);
    let snapshot = sim.getSnapshot();
    expect(snapshot.hazards.ionStorms[0]?.active).toBe(true);
    const hullActive = snapshot.hull.value;
    expect(hullActive).toBeCloseTo(100 - 24 * (59 / 60), 4);

    for (let i = 0; i < 60; i += 1) sim.tick(input(), DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.time).toBeCloseTo(119 / 60, 6);
    expect(snapshot.hazards.ionStorms[0]?.active).toBe(false);
    expect(snapshot.hull.value).toBeCloseTo(hullActive, 5);

    // Fixed-step accumulation lands just past the cycle boundary one tick later.
    sim.tick(input(), DT);
    sim.tick(input(), DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.time).toBeGreaterThan(2);
    expect(snapshot.hazards.ionStorms[0]?.active).toBe(true);
    expect(snapshot.hull.value).toBeCloseTo(hullActive - 24 / 60, 4);

    const outside = hazardConfig();
    outside.hazards.ionStorms = [storm];
    outside.ship.spawn = { x: 600, y: 300 };
    const outsideSim = new Simulation(outside);
    for (let i = 0; i < 30; i += 1) outsideSim.tick(input(), DT);
    expect(outsideSim.getSnapshot().hull.value).toBe(100);
  });

  it('pauses rock drift, ion cycles, timers and field damage while docked', () => {
    const config = hazardConfig();
    config.station = { ...config.station, x: 1000, y: 600, radius: 55, dockRadius: 120 };
    config.ship.spawn = { x: 950, y: 600 };
    config.hazards.driftingRocks = [
      { id: 'rock', x: 200, y: 200, radius: 20, vx: 30, vy: 0, damage: 10 },
    ];
    config.hazards.debrisFields = [
      { id: 'field', x: 1000, y: 600, radius: 200, damagePerSecond: 60 },
    ];
    const sim = new Simulation(config);
    sim.tick(input({ interactPressed: true }), DT);
    const docked = sim.getSnapshot();
    expect(docked.docked).toBe(true);
    const rockX = docked.hazards.driftingRocks[0]?.x;
    const dockedTime = docked.time;
    const dockedHull = docked.hull.value;

    for (let i = 0; i < 600; i += 1) sim.tick(input(), DT);
    const after = sim.getSnapshot();
    expect(after.time).toBe(dockedTime);
    expect(after.hull.value).toBe(dockedHull);
    expect(after.hazards.driftingRocks[0]?.x).toBe(rockX);
  });
});
