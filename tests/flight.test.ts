import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import { input } from './helpers';

const DT = 1 / 60;

function flightConfig() {
  const config = createDefaultConfig();
  config.station = { ...config.station, x: 1800, y: 1100 };
  config.ship.spawn = { x: 400, y: 300 };
  config.asteroids.slots = [];
  return config;
}

describe('flight physics, boundary and soft collisions', () => {
  it('accelerates with momentum, slows from drag and caps speed', () => {
    const config = flightConfig();
    const sim = new Simulation(config);
    const thrustRight = input({ thrust: { x: 1, y: 0 } });

    for (let i = 0; i < 60; i += 1) sim.tick(thrustRight, DT);
    let snapshot = sim.getSnapshot();
    expect(snapshot.ship.vx).toBeGreaterThan(0);
    expect(snapshot.ship.x).toBeGreaterThan(400);
    const coastSpeed = Math.hypot(snapshot.ship.vx, snapshot.ship.vy);

    for (let i = 0; i < 600; i += 1) sim.tick(thrustRight, DT);
    snapshot = sim.getSnapshot();
    const cappedSpeed = Math.hypot(snapshot.ship.vx, snapshot.ship.vy);
    expect(cappedSpeed).toBeLessThanOrEqual(config.ship.maxSpeed + 1e-6);

    for (let i = 0; i < 120; i += 1) sim.tick(input(), DT);
    snapshot = sim.getSnapshot();
    const slowedSpeed = Math.hypot(snapshot.ship.vx, snapshot.ship.vy);
    expect(slowedSpeed).toBeLessThan(coastSpeed);
  });

  it('stops the hull at the sector boundary', () => {
    const config = flightConfig();
    config.ship.spawn = {
      x: config.sector.width - config.ship.radius - 1,
      y: config.sector.height / 2,
    };
    const sim = new Simulation(config);
    for (let i = 0; i < 120; i += 1) sim.tick(input({ thrust: { x: 1, y: 0 } }), DT);
    const snapshot = sim.getSnapshot();
    expect(snapshot.ship.x).toBeLessThanOrEqual(config.sector.width - config.ship.radius + 1e-6);
    expect(snapshot.ship.vx).toBe(0);
  });

  it('resolves soft circular collisions with asteroids without overlapping', () => {
    const config = flightConfig();
    config.asteroids.slots = [{ id: 0, x: 500, y: 300, radius: 40 }];
    config.ship.spawn = { x: 380, y: 300 };
    const sim = new Simulation(config);
    for (let i = 0; i < 180; i += 1) sim.tick(input({ thrust: { x: 1, y: 0 } }), DT);

    const snapshot = sim.getSnapshot();
    const asteroid = snapshot.asteroids[0];
    if (!asteroid) throw new Error('asteroid missing');
    const distance = Math.hypot(
      snapshot.ship.x - asteroid.x,
      snapshot.ship.y - asteroid.y,
    );
    expect(distance).toBeGreaterThanOrEqual(config.ship.radius + asteroid.radius - 1e-4);
  });
});
