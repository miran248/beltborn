import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import { homeSector, input } from './helpers';

const DT = 1 / 60;

function dockingConfig() {
  const config = createDefaultConfig();
  const sector = homeSector(config);
  sector.station = { ...sector.station, x: 1000, y: 600, radius: 55, dockRadius: 120 };
  sector.spawn = { x: 900, y: 600 };
  sector.asteroids.slots = [{ id: 0, x: 1500, y: 300, radius: 40 }];
  return config;
}

describe('belt station docking', () => {
  it('docks on interact within range, pauses and anchors the simulation, and undocks to resume', () => {
    const sim = new Simulation(dockingConfig());
    let snapshot = sim.getSnapshot();
    expect(snapshot.docked).toBe(false);
    expect(snapshot.canDock).toBe(true);

    sim.tick(input({ interactPressed: true }), DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.docked).toBe(true);
    expect(snapshot.ship.vx).toBe(0);
    expect(snapshot.ship.vy).toBe(0);

    const anchoredX = snapshot.ship.x;
    const anchoredY = snapshot.ship.y;
    const anchoredTime = snapshot.time;

    for (let i = 0; i < 120; i += 1) {
      sim.tick(input({ thrust: { x: 1, y: 0 }, mine: true }), DT);
    }
    snapshot = sim.getSnapshot();
    expect(snapshot.docked).toBe(true);
    expect(snapshot.ship.x).toBe(anchoredX);
    expect(snapshot.ship.y).toBe(anchoredY);
    expect(snapshot.time).toBe(anchoredTime);
    expect(snapshot.beam.active).toBe(false);
    expect(snapshot.cargo.used).toBe(0);

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(false);
    const undockedX = sim.getSnapshot().ship.x;

    for (let i = 0; i < 30; i += 1) sim.tick(input({ thrust: { x: 1, y: 0 } }), DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.ship.x).toBeGreaterThan(undockedX);
    expect(snapshot.time).toBeGreaterThan(anchoredTime);
  });

  it('closes the dock with cancel and does not dock outside the dock radius', () => {
    const sim = new Simulation(dockingConfig());
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    sim.tick(input({ cancelPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(false);

    const farConfig = dockingConfig();
    homeSector(farConfig).spawn = { x: 400, y: 600 };
    const farSim = new Simulation(farConfig);
    expect(farSim.getSnapshot().canDock).toBe(false);
    farSim.tick(input({ interactPressed: true }), DT);
    expect(farSim.getSnapshot().docked).toBe(false);
  });

  it('pauses asteroid respawn timers while docked', () => {
    const config = createDefaultConfig();
    const sector = homeSector(config);
    sector.station = { ...sector.station, x: 1060, y: 600, radius: 55, dockRadius: 120 };
    sector.spawn = { x: 950, y: 600 };
    sector.asteroids.slots = [{ id: 0, x: 790, y: 600, radius: 20 }];
    const sim = new Simulation(config);
    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 790, y: 600 },
      mine: true,
    });
    for (let i = 0; i < 400; i += 1) {
      if (sim.getSnapshot().asteroids[0]?.active === false) break;
      sim.tick(mining, DT);
    }
    let snapshot = sim.getSnapshot();
    expect(snapshot.asteroids[0]?.active).toBe(false);

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    const timerAtDock = sim.getSnapshot().asteroids[0]?.respawnTimer ?? 0;

    for (let i = 0; i < 720; i += 1) sim.tick(input(), DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.asteroids[0]?.active).toBe(false);
    expect(snapshot.asteroids[0]?.respawnTimer).toBeCloseTo(timerAtDock, 5);

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(false);
    for (let i = 0; i < 610; i += 1) sim.tick(input(), DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.asteroids[0]?.active).toBe(true);
    expect(snapshot.asteroids[0]?.integrity).toBe(10);
  });
});
