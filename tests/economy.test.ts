import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import { homeSector, input } from './helpers';

const DT = 1 / 60;

function economyConfig() {
  const config = createDefaultConfig();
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

describe('economy and upgrades', () => {
  it('sells cargo for 5 credits per unit while docked and rejects empty or undocked sales', () => {
    const undocked = new Simulation(economyConfig());
    expect(undocked.sellAll()).toEqual({ ok: false, reason: 'not-docked' });

    const sim = new Simulation(economyConfig());
    mineUntil(sim, () => sim.getSnapshot().cargo.used >= 10);
    expect(sim.getSnapshot().cargo.used).toBe(10);

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);

    const sale = sim.sellAll();
    expect(sale).toEqual({ ok: true, units: 10, creditsEarned: 50 });
    let snapshot = sim.getSnapshot();
    expect(snapshot.cargo.used).toBe(0);
    expect(snapshot.credits).toBe(50);

    expect(sim.sellAll()).toEqual({ ok: false, reason: 'empty-cargo' });
    snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(50);
  });

  it('applies the two one-time upgrades (cargo 20→40, mining rate ×2) and rejects repeat purchases', () => {
    const sim = new Simulation(economyConfig());
    mineUntil(sim, () => sim.getSnapshot().cargo.used >= 20);
    let snapshot = sim.getSnapshot();
    expect(snapshot.cargo.used).toBe(20);
    expect(snapshot.asteroids[2]?.integrity).toBe(10);

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.sellAll()).toEqual({ ok: true, units: 20, creditsEarned: 100 });

    expect(sim.buyUpgrade('expanded-hold')).toEqual({ ok: true });
    snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(40);
    expect(snapshot.cargo.capacity).toBe(40);
    expect(snapshot.ownedUpgrades['expanded-hold']).toBe(true);

    expect(sim.buyUpgrade('expanded-hold')).toEqual({ ok: false, reason: 'already-owned' });
    snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(40);
    expect(snapshot.cargo.capacity).toBe(40);

    expect(sim.buyUpgrade('improved-mining-laser')).toEqual({ ok: true });
    snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(0);
    expect(snapshot.miningRate).toBe(8);
    expect(snapshot.ownedUpgrades['improved-mining-laser']).toBe(true);

    expect(sim.buyUpgrade('improved-mining-laser')).toEqual({ ok: false, reason: 'already-owned' });
    expect(sim.buyUpgrade('missing-upgrade')).toEqual({ ok: false, reason: 'unknown-upgrade' });

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(false);
    mineUntil(sim, () => sim.getSnapshot().cargo.used >= 4, 60);
    snapshot = sim.getSnapshot();
    expect(snapshot.cargo.used).toBe(4);
    expect(snapshot.asteroids[2]?.integrity).toBe(6);
  });

  it('rejects upgrades when credits are insufficient or the ship is not docked', () => {
    const undocked = new Simulation(economyConfig());
    expect(undocked.buyUpgrade('expanded-hold')).toEqual({ ok: false, reason: 'not-docked' });

    const sim = new Simulation(economyConfig());
    mineUntil(sim, () => sim.getSnapshot().cargo.used >= 10);
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.sellAll()).toEqual({ ok: true, units: 10, creditsEarned: 50 });

    expect(sim.buyUpgrade('expanded-hold')).toEqual({ ok: false, reason: 'insufficient-credits' });
    let snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(50);
    expect(snapshot.cargo.capacity).toBe(20);
    expect(snapshot.ownedUpgrades['expanded-hold']).toBeUndefined();

    expect(sim.buyUpgrade('improved-mining-laser')).toEqual({ ok: true });
    snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(10);
    expect(snapshot.miningRate).toBe(8);
    expect(sim.buyUpgrade('expanded-hold')).toEqual({ ok: false, reason: 'insufficient-credits' });
  });
});
