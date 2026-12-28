import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import {
  baseSkillStats,
  deriveSkillStats,
  levelFromXp,
} from '../src/simulation/progression';
import { homeSector, input, sectorById } from './helpers';

const DT = 1 / 60;

function openFlightConfig() {
  const config = createDefaultConfig();
  const sector = homeSector(config);
  sector.width = 20000;
  sector.height = 20000;
  sector.station = { ...sector.station, x: 1800, y: 1100 };
  sector.spawn = { x: 950, y: 600 };
  sector.asteroids.slots = [];
  return config;
}

function miningConfig() {
  const config = openFlightConfig();
  homeSector(config).asteroids.slots = [{ id: 0, x: 790, y: 600, radius: 22 }];
  return config;
}

function dockedConfig() {
  const config = createDefaultConfig();
  const sector = homeSector(config);
  sector.station = { ...sector.station, x: 1000, y: 600 };
  sector.spawn = { x: 900, y: 600 };
  sector.asteroids.slots = [];
  return config;
}

function saleConfig() {
  const config = createDefaultConfig();
  const sector = homeSector(config);
  sector.station = { ...sector.station, x: 1000, y: 600 };
  sector.spawn = { x: 900, y: 600 };
  sector.asteroids.slots = [{ id: 0, x: 750, y: 600, radius: 20 }];
  return config;
}

function fundedSim(config = createDefaultConfig()): Simulation {
  config.progression.startingSkillPoints = 50;
  const sim = new Simulation(config);
  const thresholds = config.progression.xpThresholds;
  const maxXp = thresholds[thresholds.length - 1] ?? 0;
  sim.awardXp(maxXp);
  return sim;
}

describe('XP and levels', () => {
  it('awards XP, levels up at the config thresholds and grants skill points per level', () => {
    const config = createDefaultConfig();
    const sim = new Simulation(config);
    let snapshot = sim.getSnapshot();
    expect(snapshot.progression).toMatchObject({
      xp: 0,
      level: 1,
      skillPoints: 0,
      totalSkillPoints: 0,
      spentSkillPoints: 0,
    });
    expect(snapshot.progression.xpForNextLevel).toBe(100);

    expect(sim.awardXp(0)).toEqual({ ok: false, reason: 'invalid-amount' });
    expect(sim.awardXp(-5)).toEqual({ ok: false, reason: 'invalid-amount' });
    expect(sim.awardXp(Number.NaN)).toEqual({ ok: false, reason: 'invalid-amount' });
    expect(sim.awardXp(60)).toEqual({
      ok: true,
      xpGained: 60,
      levelsGained: 0,
      level: 1,
    });
    snapshot = sim.getSnapshot();
    expect(snapshot.progression.xp).toBe(60);
    expect(snapshot.progression.xpIntoLevel).toBe(60);
    expect(snapshot.progression.skillPoints).toBe(0);

    // 60 + 200 = 260 crosses the level 2 (100) and level 3 (250) thresholds.
    expect(sim.awardXp(200)).toEqual({
      ok: true,
      xpGained: 200,
      levelsGained: 2,
      level: 3,
    });
    snapshot = sim.getSnapshot();
    expect(snapshot.progression.xp).toBe(260);
    expect(snapshot.progression.level).toBe(3);
    expect(snapshot.progression.totalSkillPoints).toBe(2);
    expect(snapshot.progression.skillPoints).toBe(2);
    expect(snapshot.progression.xpIntoLevel).toBe(10);
    expect(snapshot.progression.xpForNextLevel).toBe(200);

    sim.awardXp(100000);
    snapshot = sim.getSnapshot();
    expect(snapshot.progression.level).toBe(config.progression.xpThresholds.length);
    expect(snapshot.progression.xpForNextLevel).toBeNull();
    expect(snapshot.progression.totalSkillPoints).toBe(
      (config.progression.xpThresholds.length - 1) *
        config.progression.skillPointsPerLevel,
    );
  });

  it('computes level progress at exact threshold boundaries', () => {
    const config = createDefaultConfig();
    expect(levelFromXp(config, 0).level).toBe(1);
    expect(levelFromXp(config, 99).level).toBe(1);
    expect(levelFromXp(config, 100)).toMatchObject({
      level: 2,
      xpIntoLevel: 0,
      xpForNextLevel: 150,
    });
    expect(levelFromXp(config, 250).level).toBe(3);
    expect(levelFromXp(config, 2700)).toMatchObject({
      level: 10,
      xpForNextLevel: null,
    });
    expect(levelFromXp(config, 9999).level).toBe(10);
  });

  it('awards mining trickle XP per ore and crafting XP from config', () => {
    const config = miningConfig();
    const sim = new Simulation(config);
    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 790, y: 600 },
      mine: true,
    });
    for (let i = 0; i < 900; i += 1) {
      if (sim.getSnapshot().cargo.used >= 10) break;
      sim.tick(mining, DT);
    }
    let snapshot = sim.getSnapshot();
    expect(snapshot.cargo.used).toBe(10);
    expect(snapshot.progression.xp).toBe(10 * config.progression.xp.miningPerOre);

    expect(sim.awardCraftXp(2)).toEqual({
      ok: true,
      xpGained: 2 * config.progression.xp.craftingPerItem,
      levelsGained: 0,
      level: 1,
    });
    expect(sim.awardCraftXp(0)).toEqual({ ok: false, reason: 'invalid-amount' });
    snapshot = sim.getSnapshot();
    expect(snapshot.progression.xp).toBe(
      10 * config.progression.xp.miningPerOre +
        2 * config.progression.xp.craftingPerItem,
    );
  });

  it('awards the configured mission XP on mission completion and levels up', () => {
    const config = createDefaultConfig();
    const sim = new Simulation(config);
    expect(sim.awardMissionXp()).toEqual({
      ok: true,
      xpGained: config.progression.xp.missionComplete,
      levelsGained: config.progression.xp.missionComplete >= 100 ? 1 : 0,
      level: config.progression.xp.missionComplete >= 100 ? 2 : 1,
    });
    let snapshot = sim.getSnapshot();
    expect(snapshot.progression.xp).toBe(config.progression.xp.missionComplete);
    expect(snapshot.progression.skillPoints).toBe(
      config.progression.xp.missionComplete >= 100 ? 1 : 0,
    );

    // Per-mission rewards can override the configured default.
    expect(sim.awardMissionXp(400)).toEqual({
      ok: true,
      xpGained: 400,
      levelsGained: 2,
      level: 4,
    });
    snapshot = sim.getSnapshot();
    expect(snapshot.progression.xp).toBe(
      config.progression.xp.missionComplete + 400,
    );
    expect(snapshot.progression.level).toBe(4);
    expect(snapshot.progression.skillPoints).toBe(3);
  });
});

describe('skill tree config', () => {
  it('ships 3 branches and 18 valid nodes, with the legacy upgrades as nodes', () => {
    const config = createDefaultConfig();
    const { branches, nodes } = config.progression;
    expect(branches.map((branch) => branch.id)).toEqual(['ship', 'tool', 'trade']);
    expect(nodes).toHaveLength(18);
    for (const branch of branches) {
      expect(nodes.filter((node) => node.branch === branch.id)).toHaveLength(6);
    }

    const ids = new Set(nodes.map((node) => node.id));
    expect(ids.size).toBe(nodes.length);
    expect(ids.has('expanded-hold')).toBe(true);
    expect(ids.has('improved-mining-laser')).toBe(true);

    const baseStats = baseSkillStats(config);
    for (const node of nodes) {
      expect(node.maxRank).toBeGreaterThanOrEqual(1);
      expect(node.maxRank).toBeLessThanOrEqual(3);
      expect(node.tier).toBeGreaterThanOrEqual(1);
      expect(node.tier).toBeLessThanOrEqual(3);
      expect(node.requiredLevel).toBeGreaterThanOrEqual(1);
      expect(node.pointCostPerRank).toBeGreaterThanOrEqual(1);
      expect(node.effect.length).toBeGreaterThan(0);
      for (const effect of node.effect) {
        expect(Object.prototype.hasOwnProperty.call(baseStats, effect.stat)).toBe(true);
      }
      if (node.requires !== null) {
        expect(ids.has(node.requires)).toBe(true);
        const prerequisite = nodes.find((candidate) => candidate.id === node.requires);
        expect(prerequisite?.branch).toBe(node.branch);
        expect(prerequisite?.tier).toBeLessThan(node.tier);
        expect(prerequisite?.requiredLevel).toBeLessThanOrEqual(node.requiredLevel);
      }
      if (node.tier === 1) expect(node.requiredLevel).toBe(1);
      if (node.tier === 2) expect(node.requiredLevel).toBe(3);
      if (node.tier === 3) expect(node.requiredLevel).toBe(6);
    }
  });
});

describe('skill node purchase rules', () => {
  it('rejects unknown nodes, level-gated tiers, missing prerequisites, insufficient points and maxed ranks', () => {
    const sim = new Simulation(createDefaultConfig());
    expect(sim.buySkillNode('missing-node')).toEqual({
      ok: false,
      reason: 'unknown-node',
    });
    expect(sim.buySkillNode('expanded-hold')).toEqual({
      ok: false,
      reason: 'insufficient-points',
    });
    expect(sim.buySkillNode('vector-thrusters')).toEqual({
      ok: false,
      reason: 'level-too-low',
    });

    sim.awardXp(250); // level 3, 2 points
    expect(sim.buySkillNode('ablative-layer')).toEqual({
      ok: false,
      reason: 'level-too-low',
    });
    expect(sim.buySkillNode('vector-thrusters')).toEqual({
      ok: false,
      reason: 'prerequisite-missing',
    });
    let snapshot = sim.getSnapshot();
    expect(snapshot.progression.skillPoints).toBe(2);
    expect(snapshot.progression.nodeRanks).toEqual({});
    expect(snapshot.progression.nodeStatus['expanded-hold']).toEqual({
      rank: 0,
      canBuy: true,
      blockedReason: null,
    });
    expect(snapshot.progression.nodeStatus['vector-thrusters']).toEqual({
      rank: 0,
      canBuy: false,
      blockedReason: 'prerequisite-missing',
    });
    expect(snapshot.progression.nodeStatus['ablative-layer']).toEqual({
      rank: 0,
      canBuy: false,
      blockedReason: 'level-too-low',
    });

    expect(sim.buySkillNode('expanded-hold')).toEqual({ ok: true });
    snapshot = sim.getSnapshot();
    expect(snapshot.progression.nodeRanks['expanded-hold']).toBe(1);
    expect(snapshot.progression.skillPoints).toBe(1);
    expect(snapshot.progression.spentSkillPoints).toBe(1);
    expect(snapshot.cargo.capacity).toBe(40);

    expect(sim.buySkillNode('expanded-hold')).toEqual({ ok: true });
    snapshot = sim.getSnapshot();
    expect(snapshot.progression.nodeRanks['expanded-hold']).toBe(2);
    expect(snapshot.progression.skillPoints).toBe(0);
    expect(snapshot.cargo.capacity).toBe(60);

    // Max rank is checked before insufficient points.
    expect(sim.buySkillNode('expanded-hold')).toEqual({
      ok: false,
      reason: 'max-rank',
    });
    snapshot = sim.getSnapshot();
    expect(snapshot.progression.nodeStatus['expanded-hold']).toEqual({
      rank: 2,
      canBuy: false,
      blockedReason: 'max-rank',
    });
    expect(snapshot.progression.nodeStatus['thruster-tuning']).toEqual({
      rank: 0,
      canBuy: false,
      blockedReason: 'insufficient-points',
    });

    sim.awardXp(450); // 700 total: level 5, 4 total points, 2 spent, 2 free
    expect(sim.buySkillNode('thruster-tuning')).toEqual({ ok: true });
    expect(sim.buySkillNode('vector-thrusters')).toEqual({ ok: true });
    snapshot = sim.getSnapshot();
    expect(snapshot.progression.nodeRanks['vector-thrusters']).toBe(1);
    expect(snapshot.progression.skillPoints).toBe(0);

    sim.awardXp(300); // 1000 total: level 6, 5 total points, 4 spent, 1 free
    expect(sim.buySkillNode('ablative-layer')).toEqual({
      ok: false,
      reason: 'prerequisite-missing',
    });
    expect(sim.buySkillNode('hull-plating')).toEqual({ ok: true });
    expect(sim.buySkillNode('ablative-layer')).toEqual({
      ok: false,
      reason: 'insufficient-points',
    });

    sim.awardXp(350); // 1350 total: level 7, 6 total points, 5 spent, 1 free
    expect(sim.buySkillNode('ablative-layer')).toEqual({ ok: true });
    snapshot = sim.getSnapshot();
    expect(snapshot.progression.nodeRanks['ablative-layer']).toBe(1);
    expect(snapshot.progression.skillPoints).toBe(0);
    expect(snapshot.progression.spentSkillPoints).toBe(6);
  });
});

describe('skill node effects', () => {
  it('applies the legacy improved mining laser to mining rate and extraction', () => {
    const base = new Simulation(miningConfig());
    const funded = fundedSim(miningConfig());
    expect(funded.buySkillNode('improved-mining-laser')).toEqual({ ok: true });
    expect(funded.getSnapshot().miningRate).toBe(8);
    expect(funded.getSnapshot().skillStats.miningRate).toBe(8);
    expect(base.getSnapshot().miningRate).toBe(4);

    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 790, y: 600 },
      mine: true,
    });
    for (let i = 0; i < 30; i += 1) {
      base.tick(mining, DT);
      funded.tick(mining, DT);
    }
    expect(base.getSnapshot().cargo.used).toBe(2);
    expect(funded.getSnapshot().cargo.used).toBe(4);
    expect(funded.getSnapshot().asteroids[0]?.integrity).toBe(6);
  });

  it('applies mining range nodes to target acquisition', () => {
    const rangeConfig = () => {
      const config = openFlightConfig();
      // Surface distance 188: inside 170 + 25 extended focus, outside base 170.
      homeSector(config).asteroids.slots = [{ id: 0, x: 740, y: 600, radius: 22 }];
      return config;
    };
    const base = new Simulation(rangeConfig());
    const upgraded = fundedSim(rangeConfig());
    expect(upgraded.buySkillNode('extended-focus')).toEqual({ ok: true });
    expect(upgraded.getSnapshot().skillStats.miningRange).toBe(195);

    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 740, y: 600 },
      mine: true,
    });
    for (let i = 0; i < 30; i += 1) {
      base.tick(mining, DT);
      upgraded.tick(mining, DT);
    }
    expect(base.getSnapshot().beam.targetId).toBeNull();
    expect(base.getSnapshot().cargo.used).toBe(0);
    expect(upgraded.getSnapshot().beam.targetId).toBe(0);
    expect(upgraded.getSnapshot().cargo.used).toBeGreaterThan(0);
  });

  it('applies mining arc nodes to off-axis targets', () => {
    const arcConfig = () => {
      const config = openFlightConfig();
      const angle = (22 * Math.PI) / 180;
      homeSector(config).asteroids.slots = [
        {
          id: 0,
          x: 950 - 120 * Math.cos(angle),
          y: 600 - 120 * Math.sin(angle),
          radius: 22,
        },
      ];
      return config;
    };
    const base = new Simulation(arcConfig());
    const upgraded = fundedSim(arcConfig());
    expect(upgraded.buySkillNode('wide-beam')).toEqual({ ok: true });
    expect(upgraded.getSnapshot().skillStats.miningArcDegrees).toBe(48);

    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 838, y: 555 },
      mine: true,
    });
    for (let i = 0; i < 30; i += 1) {
      base.tick(mining, DT);
      upgraded.tick(mining, DT);
    }
    expect(base.getSnapshot().beam.targetId).toBeNull();
    expect(base.getSnapshot().cargo.used).toBe(0);
    expect(upgraded.getSnapshot().beam.targetId).toBe(0);
    expect(upgraded.getSnapshot().cargo.used).toBeGreaterThan(0);
  });

  it('applies ship handling nodes to thrust acceleration and top speed', () => {
    const base = new Simulation(openFlightConfig());
    const upgraded = fundedSim(openFlightConfig());
    expect(upgraded.buySkillNode('thruster-tuning')).toEqual({ ok: true });
    expect(upgraded.getSnapshot().skillStats.thrustAcceleration).toBeCloseTo(
      340 * 1.12,
    );

    const thrustRight = input({ thrust: { x: 1, y: 0 } });
    for (let i = 0; i < 30; i += 1) {
      base.tick(thrustRight, DT);
      upgraded.tick(thrustRight, DT);
    }
    expect(upgraded.getSnapshot().ship.vx).toBeGreaterThan(
      base.getSnapshot().ship.vx,
    );

    expect(upgraded.buySkillNode('vector-thrusters')).toEqual({ ok: true });
    expect(upgraded.getSnapshot().skillStats.maxSpeed).toBeCloseTo(240 * 1.1);
    for (let i = 0; i < 1200; i += 1) {
      base.tick(thrustRight, DT);
      upgraded.tick(thrustRight, DT);
    }
    const baseSpeed = Math.hypot(
      base.getSnapshot().ship.vx,
      base.getSnapshot().ship.vy,
    );
    const upgradedSpeed = Math.hypot(
      upgraded.getSnapshot().ship.vx,
      upgraded.getSnapshot().ship.vy,
    );
    expect(baseSpeed).toBeLessThanOrEqual(240 + 1e-6);
    expect(upgradedSpeed).toBeGreaterThan(240);
    expect(upgradedSpeed).toBeLessThanOrEqual(240 * 1.1 + 1e-6);
  });

  it('exposes hull max and trade multipliers from skill nodes', () => {
    const sim = fundedSim(dockedConfig());
    expect(sim.getSnapshot().skillStats.hullMax).toBe(100);
    expect(sim.buySkillNode('hull-plating')).toEqual({ ok: true });
    expect(sim.buySkillNode('hull-plating')).toEqual({ ok: true });
    expect(sim.getSnapshot().skillStats.hullMax).toBe(150);
    expect(sim.buySkillNode('ablative-layer')).toEqual({ ok: true });
    expect(sim.getSnapshot().skillStats.hullMax).toBeCloseTo(180);

    expect(sim.buySkillNode('market-contacts')).toEqual({ ok: true });
    expect(sim.buySkillNode('refinery-tuning')).toEqual({ ok: true });
    expect(sim.buySkillNode('contract-broker')).toEqual({ ok: true });
    const stats = sim.getSnapshot().skillStats;
    expect(stats.sellPriceMultiplier).toBeCloseTo(1.08);
    expect(stats.refineryYield).toBeCloseTo(1.1);
    expect(stats.contractRewardMultiplier).toBeCloseTo(1.1);
  });

  it('applies the market-contacts sell price multiplier to sale proceeds', () => {
    const plain = new Simulation(saleConfig());
    const trader = fundedSim(saleConfig());
    expect(trader.buySkillNode('market-contacts')).toEqual({ ok: true });

    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 750, y: 600 },
      mine: true,
    });
    for (let i = 0; i < 220; i += 1) {
      plain.tick(mining, DT);
      trader.tick(mining, DT);
    }
    expect(plain.getSnapshot().cargo.used).toBe(10);
    expect(trader.getSnapshot().cargo.used).toBe(10);

    plain.tick(input({ interactPressed: true }), DT);
    trader.tick(input({ interactPressed: true }), DT);
    expect(plain.getSnapshot().docked).toBe(true);
    expect(trader.getSnapshot().docked).toBe(true);
    expect(plain.sellAll()).toEqual({ ok: true, units: 10, creditsEarned: 50 });
    expect(trader.sellAll()).toEqual({ ok: true, units: 10, creditsEarned: 54 });
  });

  it('applies the sell multiplier per ore type to cargo across all four sectors', () => {
    const config = createDefaultConfig();
    const chain: Array<[string, string | null]> = [
      ['home-belt', 'inner-rim'],
      ['inner-rim', 'deep-field'],
      ['deep-field', 'sealed-claim'],
      ['sealed-claim', null],
    ];
    for (const [sectorId, nextSectorId] of chain) {
      const sector = sectorById(config, sectorId);
      if (nextSectorId === null) {
        const returnGate = sector.gates[0];
        if (!returnGate) throw new Error('missing return gate');
        returnGate.x = 1000;
        returnGate.y = 600;
        sector.spawn = { x: 1000, y: 600 };
        sector.station = { ...sector.station, x: 1100, y: 600 };
      } else {
        const gate = sector.gates.find(
          (candidate) => candidate.destinationSectorId === nextSectorId,
        );
        if (!gate) throw new Error(`missing gate to ${nextSectorId}`);
        gate.x = 1000;
        gate.y = 600;
        sector.spawn = { x: 1000, y: 600 };
        sector.station = { ...sector.station, x: 1500, y: 600 };
      }
      sector.asteroids.slots = [{ id: 0, x: 850, y: 600, radius: 20 }];
    }

    const sim = fundedSim(config);
    expect(sim.buySkillNode('market-contacts')).toEqual({ ok: true });
    expect(sim.getSnapshot().skillStats.sellPriceMultiplier).toBeCloseTo(1.08);
    sim.setPostGame(true);

    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 850, y: 600 },
      mine: true,
    });
    for (const [sectorId] of chain) {
      for (let i = 0; i < 45; i += 1) sim.tick(mining, DT);
      expect(sim.getSnapshot().sector.id).toBe(sectorId);
      sim.tick(input({ interactPressed: true }), DT);
    }
    const snapshot = sim.getSnapshot();
    expect(snapshot.sector.id).toBe('sealed-claim');
    expect(snapshot.docked).toBe(true);
    expect(snapshot.cargo.units).toEqual({
      ore: 3,
      rimstone: 3,
      'deep-cobalt': 3,
      voidglass: 3,
    });
    expect(snapshot.cargo.used).toBe(12);
    // Per ore type, rounded: 16 + 39 + 81 + 162 = 298 (unscaled would be 276).
    expect(sim.sellAll()).toEqual({ ok: true, units: 12, creditsEarned: 298 });
  });

  it('applies hull max nodes to the hull system, repair cost and respec clamping', () => {
    const config = dockedConfig();
    config.economy.startingCredits = 1000;
    const sim = fundedSim(config);
    expect(sim.getSnapshot().hull).toEqual({ value: 100, max: 100 });
    expect(sim.buySkillNode('hull-plating')).toEqual({ ok: true });
    expect(sim.getSnapshot().hull).toEqual({ value: 100, max: 125 });
    expect(sim.getSnapshot().repairOption.cost).toBe(25);

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    expect(sim.getSnapshot().repairOption).toEqual({
      available: true,
      cost: 25,
      reason: null,
    });
    const creditsBefore = sim.getSnapshot().credits;
    expect(sim.repairHull()).toEqual({ ok: true, repaired: 25, cost: 25 });
    expect(sim.getSnapshot().credits).toBe(creditsBefore - 25);
    expect(sim.getSnapshot().hull).toEqual({ value: 125, max: 125 });

    expect(sim.respecSkillTree()).toEqual({
      ok: true,
      refundedPoints: 1,
      creditsSpent: 60,
    });
    expect(sim.getSnapshot().skillStats.hullMax).toBe(100);
    expect(sim.getSnapshot().hull).toEqual({ value: 100, max: 100 });
  });

  it('applies refinery yield and crafting XP to refines', () => {
    const config = saleConfig();
    config.economy.startingCredits = 100;
    const sim = fundedSim(config);
    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 750, y: 600 },
      mine: true,
    });
    for (let i = 0; i < 220; i += 1) sim.tick(mining, DT);
    expect(sim.getSnapshot().cargo.used).toBe(10);
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);

    for (let i = 0; i < 3; i += 1) {
      expect(sim.buySkillNode('refinery-tuning')).toEqual({ ok: true });
    }
    for (let i = 0; i < 2; i += 1) {
      expect(sim.buySkillNode('yield-catalysts')).toEqual({ ok: true });
    }
    expect(sim.getSnapshot().skillStats.refineryYield).toBeCloseTo(1.6);

    const xpBefore = sim.getSnapshot().progression.xp;
    const creditsBefore = sim.getSnapshot().credits;
    for (let i = 0; i < 5; i += 1) {
      expect(sim.refine('refined-ingot')).toEqual({ ok: true });
    }
    const snapshot = sim.getSnapshot();
    expect(snapshot.cargo.units['refined-ingot']).toBe(8);
    expect(snapshot.cargo.units.ore ?? 0).toBe(0);
    expect(snapshot.credits).toBe(creditsBefore - 5 * 2);
    expect(snapshot.progression.xp).toBe(
      xpBefore + 8 * config.progression.xp.craftingPerItem,
    );
  });

  it('keeps refinery yield carry per output item across recipes', () => {
    const config = saleConfig();
    config.economy.startingCredits = 100;
    const sim = fundedSim(config);
    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 750, y: 600 },
      mine: true,
    });
    for (let i = 0; i < 120; i += 1) sim.tick(mining, DT);
    expect(sim.getSnapshot().cargo.used).toBe(8);
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    for (let i = 0; i < 3; i += 1) {
      expect(sim.buySkillNode('refinery-tuning')).toEqual({ ok: true });
    }
    for (let i = 0; i < 2; i += 1) {
      expect(sim.buySkillNode('yield-catalysts')).toEqual({ ok: true });
    }
    expect(sim.getSnapshot().skillStats.refineryYield).toBeCloseTo(1.6);

    for (let i = 0; i < 3; i += 1) {
      expect(sim.refine('refined-ingot')).toEqual({ ok: true });
    }
    let snapshot = sim.getSnapshot();
    expect(snapshot.cargo.units['refined-ingot']).toBe(4);

    // The 0.8 ingot carry must not leak into alloy output: alloy grants 1.
    expect(sim.refine('alloy')).toEqual({ ok: true });
    snapshot = sim.getSnapshot();
    expect(snapshot.cargo.units['refined-ingot']).toBe(1);
    expect(snapshot.cargo.units.alloy).toBe(1);
  });

  it('applies the sell multiplier to crafted goods as well as ore', () => {
    const config = saleConfig();
    config.economy.startingCredits = 100;
    const sim = fundedSim(config);
    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 750, y: 600 },
      mine: true,
    });
    for (let i = 0; i < 60; i += 1) sim.tick(mining, DT);
    expect(sim.getSnapshot().cargo.used).toBe(4);
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    expect(sim.refine('refined-ingot')).toEqual({ ok: true });
    expect(sim.buySkillNode('market-contacts')).toEqual({ ok: true });
    const creditsBefore = sim.getSnapshot().credits;
    // 2 ore: round(10 * 1.08) = 11; 1 ingot: round(18 * 1.08) = 19.
    expect(sim.sellAll()).toEqual({ ok: true, units: 3, creditsEarned: 30 });
    expect(sim.getSnapshot().credits).toBe(creditsBefore + 30);
  });

  it('restores tow hull from the derived hull maximum', () => {
    const config = dockedConfig();
    const home = homeSector(config);
    home.spawn = { x: 400, y: 600 };
    home.station = { ...home.station, x: 1600, y: 600 };
    home.asteroids.slots = [];
    home.hazards = {
      driftingRocks: [],
      debrisFields: [
        { id: 'test-debris', x: 400, y: 600, radius: 100, damagePerSecond: 1000 },
      ],
      ionStorms: [],
    };
    const sim = fundedSim(config);
    expect(sim.buySkillNode('hull-plating')).toEqual({ ok: true });
    expect(sim.buySkillNode('hull-plating')).toEqual({ ok: true });
    expect(sim.buySkillNode('ablative-layer')).toEqual({ ok: true });
    expect(sim.getSnapshot().hull).toEqual({ value: 100, max: 180 });

    for (let i = 0; i < 30; i += 1) {
      if (sim.getSnapshot().towCount > 0) break;
      sim.tick(input(), DT);
    }
    const snapshot = sim.getSnapshot();
    expect(snapshot.towCount).toBe(1);
    expect(snapshot.hull.max).toBe(180);
    expect(snapshot.hull.value).toBe(45);
    expect(snapshot.docked).toBe(true);
  });

  it('compounds multipliers per rank and clamps ranks at the node max', () => {
    const config = createDefaultConfig();
    const single = deriveSkillStats(config, { 'market-contacts': 1 });
    const triple = deriveSkillStats(config, { 'market-contacts': 3 });
    const overMax = deriveSkillStats(config, { 'market-contacts': 99 });
    expect(single.sellPriceMultiplier).toBeCloseTo(1.08);
    expect(triple.sellPriceMultiplier).toBeCloseTo(1.08 ** 3);
    expect(overMax.sellPriceMultiplier).toBeCloseTo(triple.sellPriceMultiplier);
    expect(deriveSkillStats(config, {}).cargoCapacity).toBe(20);
  });
});

describe('respec', () => {
  it('respecs only while docked for credits, refunding points and reverting effects', () => {
    const config = dockedConfig();
    config.economy.startingCredits = 100;
    const sim = new Simulation(config);
    sim.awardXp(250); // level 3, 2 points
    expect(sim.buySkillNode('expanded-hold')).toEqual({ ok: true });
    expect(sim.buySkillNode('improved-mining-laser')).toEqual({ ok: true });
    expect(sim.getSnapshot().cargo.capacity).toBe(40);
    expect(sim.getSnapshot().miningRate).toBe(8);
    expect(sim.getSnapshot().progression.respecCost).toBe(70);
    expect(sim.respecSkillTree()).toEqual({ ok: false, reason: 'not-docked' });

    const poorConfig = dockedConfig();
    poorConfig.economy.startingCredits = 0;
    const poor = new Simulation(poorConfig);
    poor.awardXp(250);
    expect(poor.buySkillNode('expanded-hold')).toEqual({ ok: true });
    poor.tick(input({ interactPressed: true }), DT);
    expect(poor.getSnapshot().docked).toBe(true);
    expect(poor.respecSkillTree()).toEqual({
      ok: false,
      reason: 'insufficient-credits',
    });
    expect(poor.getSnapshot().progression.nodeRanks['expanded-hold']).toBe(1);

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);
    expect(sim.respecSkillTree()).toEqual({
      ok: true,
      refundedPoints: 2,
      creditsSpent: 70,
    });
    let snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(30);
    expect(snapshot.progression.skillPoints).toBe(2);
    expect(snapshot.progression.spentSkillPoints).toBe(0);
    expect(snapshot.progression.nodeRanks).toEqual({});
    expect(snapshot.progression.respecCost).toBe(0);
    expect(snapshot.cargo.capacity).toBe(20);
    expect(snapshot.miningRate).toBe(4);

    expect(sim.respecSkillTree()).toEqual({
      ok: false,
      reason: 'nothing-to-respec',
    });
    snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(30);
  });
});

describe('progression and story integration', () => {
  it('applies story rewards as credits scaled by contract rewards and XP through progression', () => {
    const config = createDefaultConfig();
    const sim = new Simulation(config);
    sim.startStory();

    const first = sim.recordStoryEvent({
      type: 'mine',
      oreTypeId: 'ore',
      units: 6,
    });
    expect(first?.rewards).toEqual([{ credits: 40, xp: 30 }]);
    let snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(40);
    expect(snapshot.progression.xp).toBe(30);
    expect(snapshot.progression.level).toBe(1);

    sim.awardXp(70); // 100 total: level 2, 1 skill point
    expect(sim.buySkillNode('contract-broker')).toEqual({ ok: true });
    expect(sim.getSnapshot().skillStats.contractRewardMultiplier).toBeCloseTo(1.1);

    const second = sim.recordStoryEvent({
      type: 'deliver',
      itemId: 'ore',
      units: 6,
    });
    expect(second?.rewards).toEqual([{ credits: 60, xp: 35 }]);
    snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(40 + Math.round(60 * 1.1));
    expect(snapshot.progression.xp).toBe(30 + 70 + 35);
    expect(snapshot.progression.level).toBe(2);
    expect(snapshot.progression.skillPoints).toBe(0);
  });
});

describe('progression travel carry-through', () => {
  it('carries XP, level, node ranks and derived stats across gate travel', () => {
    const config = createDefaultConfig();
    const home = homeSector(config);
    const gate = home.gates.find(
      (candidate) => candidate.destinationSectorId === 'inner-rim',
    );
    if (!gate) throw new Error('missing gate to inner rim');
    home.spawn = { x: gate.x, y: gate.y };
    const sim = new Simulation(config);
    sim.awardXp(250); // level 3, 2 points
    expect(sim.buySkillNode('expanded-hold')).toEqual({ ok: true });
    expect(sim.buySkillNode('improved-mining-laser')).toEqual({ ok: true });

    sim.tick(input({ interactPressed: true }), DT);
    const snapshot = sim.getSnapshot();
    expect(snapshot.sector.id).toBe('inner-rim');
    expect(snapshot.progression.xp).toBe(250);
    expect(snapshot.progression.level).toBe(3);
    expect(snapshot.progression.nodeRanks).toEqual({
      'expanded-hold': 1,
      'improved-mining-laser': 1,
    });
    expect(snapshot.progression.skillPoints).toBe(0);
    expect(snapshot.cargo.capacity).toBe(40);
    expect(snapshot.miningRate).toBe(8);
    expect(snapshot.skillStats.miningRate).toBe(8);
  });
});

describe('skill tree screen pause', () => {
  it('opens the skill tree anywhere, pauses the simulation and closes on cancel or toggle', () => {
    const config = openFlightConfig();
    const sector = homeSector(config);
    sector.spawn = { x: 400, y: 300 };
    sector.asteroids.slots = [{ id: 0, x: 250, y: 300, radius: 24 }];
    const sim = new Simulation(config);
    const active = input({
      thrust: { x: 1, y: 0 },
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 250, y: 300 },
      mine: true,
    });
    sim.tick(active, DT);
    expect(sim.getSnapshot().time).toBeGreaterThan(0);

    sim.tick(input({ ...active, skillTreePressed: true }), DT);
    const paused = sim.getSnapshot();
    expect(paused.progression.skillTreeOpen).toBe(true);
    expect(paused.beam.active).toBe(false);

    for (let i = 0; i < 30; i += 1) {
      sim.tick(active, DT);
    }
    const stillPaused = sim.getSnapshot();
    expect(stillPaused.progression.skillTreeOpen).toBe(true);
    expect(stillPaused.time).toBe(paused.time);
    expect(stillPaused.ship.x).toBe(paused.ship.x);
    expect(stillPaused.ship.y).toBe(paused.ship.y);
    expect(stillPaused.cargo.used).toBe(paused.cargo.used);
    expect(stillPaused.asteroids[0]?.integrity).toBe(
      paused.asteroids[0]?.integrity,
    );

    sim.tick(input({ cancelPressed: true }), DT);
    expect(sim.getSnapshot().progression.skillTreeOpen).toBe(false);
    sim.tick(active, DT);
    const resumed = sim.getSnapshot();
    expect(resumed.time).toBeGreaterThan(paused.time);
    expect(resumed.ship.x).toBeGreaterThan(paused.ship.x);

    sim.tick(input({ skillTreePressed: true }), DT);
    expect(sim.getSnapshot().progression.skillTreeOpen).toBe(true);
    sim.tick(input({ skillTreePressed: true }), DT);
    expect(sim.getSnapshot().progression.skillTreeOpen).toBe(false);
  });

  it('pauses story transmissions while the skill tree is open', () => {
    const config = openFlightConfig();
    const sector = homeSector(config);
    sector.spawn = { x: 400, y: 300 };
    sector.asteroids.slots = [];
    const sim = new Simulation(config);
    sim.startStory();
    const firstText = sim.getSnapshot().story?.activeMessage?.text;
    expect(firstText).toBeTruthy();
    for (let i = 0; i < 200; i += 1) sim.tick(input(), DT);
    expect(sim.getSnapshot().story?.activeMessage?.text).toBe(firstText);

    sim.openSkillTree();
    for (let i = 0; i < 600; i += 1) sim.tick(input(), DT);
    expect(sim.getSnapshot().story?.activeMessage?.text).toBe(firstText);

    sim.closeSkillTree();
    for (let i = 0; i < 200; i += 1) sim.tick(input(), DT);
    expect(sim.getSnapshot().story?.activeMessage?.text).not.toBe(firstText);
  });

  it('keeps the ship docked when the skill tree opens over the dock overlay', () => {
    const sim = new Simulation(dockedConfig());
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);

    sim.tick(input({ skillTreePressed: true }), DT);
    let snapshot = sim.getSnapshot();
    expect(snapshot.docked).toBe(true);
    expect(snapshot.progression.skillTreeOpen).toBe(true);

    // Interact (A/E) must not undock while the skill tree is open.
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(true);

    sim.tick(input({ cancelPressed: true }), DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.progression.skillTreeOpen).toBe(false);
    expect(snapshot.docked).toBe(true);

    sim.openSkillTree();
    expect(sim.getSnapshot().progression.skillTreeOpen).toBe(true);
    sim.closeSkillTree();
    expect(sim.getSnapshot().progression.skillTreeOpen).toBe(false);
  });
});
