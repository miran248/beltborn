import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import { homeSector, input } from './helpers';

const DT = 1 / 60;

function miningConfig(capacity = 20) {
  const config = createDefaultConfig();
  const sector = homeSector(config);
  sector.station = { ...sector.station, x: 1600, y: 600 };
  sector.spawn = { x: 820, y: 600 };
  sector.asteroids.slots = [{ id: 0, x: 700, y: 600, radius: 40 }];
  config.cargo.capacity = capacity;
  return config;
}

const aimAtAsteroid = {
  aimDirection: { x: -1, y: 0 },
  aimPoint: { x: 700, y: 600 },
};

describe('mining, cargo and asteroid respawn', () => {
  it('drains asteroid integrity into cargo while the beam is held and stops when cargo is full', () => {
    const config = miningConfig(5);
    const sim = new Simulation(config);
    const mining = input({ ...aimAtAsteroid, mine: true });

    for (let i = 0; i < 60; i += 1) sim.tick(mining, DT);

    let snapshot = sim.getSnapshot();
    expect(snapshot.cargo.used).toBe(4);
    expect(snapshot.asteroids[0]?.integrity).toBe(6);
    expect(snapshot.beam.active).toBe(true);
    expect(snapshot.beam.targetId).toBe(0);

    for (let i = 0; i < 300; i += 1) sim.tick(mining, DT);

    snapshot = sim.getSnapshot();
    expect(snapshot.cargo.used).toBe(5);
    expect(snapshot.asteroids[0]?.integrity).toBe(5);
    expect(snapshot.asteroids[0]?.active).toBe(true);

    sim.tick(input(aimAtAsteroid), DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.beam.active).toBe(false);
    expect(snapshot.cargo.used).toBe(5);
    expect(snapshot.asteroids[0]?.integrity).toBe(5);
  });

  it('does not mine asteroids outside the beam arc or range', () => {
    const config = miningConfig();
    const sim = new Simulation(config);
    const miningAway = input({
      aimDirection: { x: 1, y: 0 },
      aimPoint: { x: 900, y: 600 },
      mine: true,
    });

    for (let i = 0; i < 120; i += 1) sim.tick(miningAway, DT);
    let snapshot = sim.getSnapshot();
    expect(snapshot.cargo.used).toBe(0);
    expect(snapshot.asteroids[0]?.integrity).toBe(10);
    expect(snapshot.beam.active).toBe(true);
    expect(snapshot.beam.targetId).toBeNull();

    const outOfRange = miningConfig();
    homeSector(outOfRange).spawn = { x: 420, y: 600 };
    const farSim = new Simulation(outOfRange);
    const aimBack = input({ ...aimAtAsteroid, mine: true });
    for (let i = 0; i < 120; i += 1) farSim.tick(aimBack, DT);
    snapshot = farSim.getSnapshot();
    expect(snapshot.cargo.used).toBe(0);
    expect(snapshot.asteroids[0]?.integrity).toBe(10);
  });

  it('depletes a 10-ore asteroid and respawns it in its slot after 10 seconds', () => {
    const config = miningConfig(20);
    const sim = new Simulation(config);
    const mining = input({ ...aimAtAsteroid, mine: true });

    for (let i = 0; i < 151; i += 1) sim.tick(mining, DT);

    let snapshot = sim.getSnapshot();
    expect(snapshot.cargo.used).toBe(10);
    expect(snapshot.asteroids[0]?.active).toBe(false);
    expect(snapshot.asteroids[0]?.integrity).toBe(0);
    expect(snapshot.asteroids[0]?.respawnTimer).toBeGreaterThan(9.9);
    expect(snapshot.asteroids[0]?.respawnTimer).toBeLessThanOrEqual(10);

    for (let i = 0; i < 570; i += 1) sim.tick(input(), DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.asteroids[0]?.active).toBe(false);

    for (let i = 0; i < 60; i += 1) sim.tick(input(), DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.asteroids[0]?.active).toBe(true);
    expect(snapshot.asteroids[0]?.integrity).toBe(10);
    expect(snapshot.asteroids[0]?.respawnTimer).toBe(0);
    expect(snapshot.asteroids[0]?.x).toBe(700);
    expect(snapshot.asteroids[0]?.y).toBe(600);
  });
});
