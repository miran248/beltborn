import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import {
  checkRefine,
  evaluateSale,
  itemPrice,
  recipeOutputValue,
} from '../src/simulation/refining';
import type { OreType } from '../src/simulation/types';
import { homeSector, input } from './helpers';

const DT = 1 / 60;

function refineryConfig(options: {
  capacity?: number;
  credits?: number;
  oreTypes?: OreType[];
  oreTypeId?: string;
} = {}) {
  const config = createDefaultConfig();
  const sector = homeSector(config);
  sector.hazards = { driftingRocks: [], debrisFields: [], ionStorms: [] };
  sector.station = { ...sector.station, x: 1060, y: 600, radius: 55, dockRadius: 120 };
  sector.spawn = { x: 950, y: 600 };
  sector.asteroids.slots = [{ id: 0, x: 790, y: 600, radius: 40 }];
  if (options.capacity !== undefined) config.cargo.capacity = options.capacity;
  if (options.credits !== undefined) config.economy.startingCredits = options.credits;
  if (options.oreTypes) config.oreTypes = options.oreTypes;
  if (options.oreTypeId) sector.asteroids.oreTypeId = options.oreTypeId;
  return config;
}

function mineUntil(
  sim: Simulation,
  predicate: () => boolean,
  maxTicks = 900,
): void {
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

function dockedSimWithTenOre(credits: number): Simulation {
  const sim = new Simulation(refineryConfig({ credits }));
  mineUntil(sim, () => sim.getSnapshot().cargo.used >= 10);
  sim.tick(input({ interactPressed: true }), DT);
  expect(sim.getSnapshot().docked).toBe(true);
  return sim;
}

describe('refining chain and cargo space', () => {
  it('tier 1 accepts any ore type and consumes ore across types in config order', () => {
    const config = createDefaultConfig();
    config.oreTypes = [
      { id: 'ore', name: 'Raw ore', pricePerUnit: 5 },
      { id: 'rimstone', name: 'Rimstone', pricePerUnit: 9 },
    ];
    const check = checkRefine(config, 'refined-ingot', {
      docked: true,
      cargo: { ore: 1, rimstone: 2 },
      credits: 10,
      cargoCapacity: 20,
    });
    expect(check.ok).toBe(true);
    if (!check.ok) throw new Error('expected refine check to pass');
    expect(check.plan.consumed).toEqual({ ore: 1, rimstone: 1 });
    expect(check.plan.outputId).toBe('refined-ingot');
    expect(check.plan.outputCount).toBe(1);
    expect(check.plan.creditFee).toBe(2);

    const onlyRimstone = checkRefine(config, 'refined-ingot', {
      docked: true,
      cargo: { rimstone: 2 },
      credits: 10,
      cargoCapacity: 20,
    });
    expect(onlyRimstone.ok).toBe(true);
    if (onlyRimstone.ok) {
      expect(onlyRimstone.plan.consumed).toEqual({ rimstone: 2 });
    }
  });

  it('every recipe output is worth more than its inputs plus the credit fee', () => {
    const config = createDefaultConfig();
    expect(config.goods.map((good) => good.id)).toEqual([
      'refined-ingot',
      'alloy',
      'catalyst',
      'hull-panel',
    ]);
    expect(config.recipes.length).toBe(4);
    // Any-ore recipes are priced against the base home-belt raw ore (5 credits).
    const rawOrePrice =
      config.oreTypes.find((oreType) => oreType.id === 'ore')?.pricePerUnit ??
      Math.min(...config.oreTypes.map((oreType) => oreType.pricePerUnit));
    for (const recipe of config.recipes) {
      expect(itemPrice(config, recipe.output.itemId)).not.toBeNull();
      let inputValue = 0;
      for (const ingredient of recipe.ingredients) {
        if (ingredient.kind === 'item') {
          inputValue += (itemPrice(config, ingredient.itemId) ?? 0) * ingredient.count;
        } else {
          inputValue += rawOrePrice * ingredient.count;
        }
      }
      expect(recipeOutputValue(config, recipe)).toBeGreaterThan(
        inputValue + recipe.creditFee,
      );
    }
  });

  it('reports typed refine failure reasons from the pure check', () => {
    const config = createDefaultConfig();
    const base = {
      cargo: { ore: 2 },
      credits: 10,
      cargoCapacity: 20,
    };
    expect(checkRefine(config, 'refined-ingot', { ...base, docked: false })).toEqual({
      ok: false,
      reason: 'not-docked',
    });
    expect(checkRefine(config, 'missing', { ...base, docked: true })).toEqual({
      ok: false,
      reason: 'unknown-recipe',
    });
    expect(
      checkRefine(config, 'refined-ingot', {
        ...base,
        docked: true,
        cargo: { ore: 1 },
      }),
    ).toEqual({ ok: false, reason: 'insufficient-ingredients' });
    expect(
      checkRefine(config, 'refined-ingot', {
        ...base,
        docked: true,
        credits: 1,
      }),
    ).toEqual({ ok: false, reason: 'insufficient-credits' });

    const bulkConfig = createDefaultConfig();
    bulkConfig.recipes.push({
      id: 'bulk',
      name: 'Bulk',
      description: 'Test recipe that expands cargo.',
      tier: 2,
      ingredients: [{ kind: 'item', itemId: 'refined-ingot', count: 1 }],
      output: { itemId: 'alloy', count: 3 },
      creditFee: 0,
    });
    expect(
      checkRefine(bulkConfig, 'bulk', {
        docked: true,
        cargo: { 'refined-ingot': 1, alloy: 16 },
        credits: 10,
        cargoCapacity: 18,
      }),
    ).toEqual({ ok: false, reason: 'insufficient-cargo' });
  });

  it('crafts tier 1 ingots and tier 2 alloy, catalyst and hull panel with fees', () => {
    const alloySim = dockedSimWithTenOre(30);
    for (let i = 0; i < 3; i += 1) {
      expect(alloySim.refine('refined-ingot')).toEqual({ ok: true });
    }
    let snapshot = alloySim.getSnapshot();
    expect(snapshot.cargo.units['ore']).toBe(4);
    expect(snapshot.cargo.units['refined-ingot']).toBe(3);
    expect(snapshot.credits).toBe(24);
    expect(alloySim.refine('refined-ingot')).toEqual({ ok: true });
    snapshot = alloySim.getSnapshot();
    expect(snapshot.cargo.units['ore']).toBe(2);
    expect(snapshot.cargo.units['refined-ingot']).toBe(4);
    snapshot = alloySim.getSnapshot();
    // 4 ingots -> alloy requires 3; craft once and check fee/cargo.
    expect(alloySim.refine('alloy')).toEqual({ ok: true });
    snapshot = alloySim.getSnapshot();
    expect(snapshot.cargo.units['refined-ingot']).toBe(1);
    expect(snapshot.cargo.units['alloy']).toBe(1);
    expect(snapshot.credits).toBe(30 - 4 * 2 - 4);

    const panelSim = dockedSimWithTenOre(30);
    for (let i = 0; i < 4; i += 1) {
      expect(panelSim.refine('refined-ingot')).toEqual({ ok: true });
    }
    expect(panelSim.getSnapshot().cargo.units['refined-ingot']).toBe(4);
    expect(panelSim.refine('hull-panel')).toEqual({ ok: true });
    snapshot = panelSim.getSnapshot();
    expect(snapshot.cargo.units['refined-ingot']).toBe(0);
    expect(snapshot.cargo.units['hull-panel']).toBe(1);
    expect(snapshot.credits).toBe(30 - 4 * 2 - 5);

    const catalystSim = dockedSimWithTenOre(30);
    for (let i = 0; i < 2; i += 1) {
      expect(catalystSim.refine('refined-ingot')).toEqual({ ok: true });
    }
    expect(catalystSim.refine('catalyst')).toEqual({ ok: true });
    snapshot = catalystSim.getSnapshot();
    expect(snapshot.cargo.units['refined-ingot']).toBe(0);
    expect(snapshot.cargo.units['ore']).toBe(5);
    expect(snapshot.cargo.units['catalyst']).toBe(1);
    expect(snapshot.credits).toBe(30 - 2 * 2 - 3);
  });

  it('rejects refine from the simulation with typed reasons and no cargo change', () => {
    const undocked = new Simulation(refineryConfig({ credits: 10 }));
    expect(undocked.refine('refined-ingot')).toEqual({
      ok: false,
      reason: 'not-docked',
    });

    const empty = new Simulation(refineryConfig({ credits: 10 }));
    empty.tick(input({ interactPressed: true }), DT);
    expect(empty.getSnapshot().docked).toBe(true);
    expect(empty.refine('missing')).toEqual({ ok: false, reason: 'unknown-recipe' });
    expect(empty.refine('refined-ingot')).toEqual({
      ok: false,
      reason: 'insufficient-ingredients',
    });

    const broke = dockedSimWithTenOre(0);
    expect(broke.refine('refined-ingot')).toEqual({
      ok: false,
      reason: 'insufficient-credits',
    });
    let snapshot = broke.getSnapshot();
    expect(snapshot.cargo.units['ore']).toBe(10);
    expect(snapshot.cargo.units['refined-ingot'] ?? 0).toBe(0);
    expect(snapshot.credits).toBe(0);

    const crampedConfig = refineryConfig({ capacity: 2, credits: 10 });
    crampedConfig.recipes.push({
      id: 'expand',
      name: 'Expand',
      description: 'Test recipe that overflows cargo.',
      tier: 2,
      ingredients: [{ kind: 'item', itemId: 'ore', count: 1 }],
      output: { itemId: 'alloy', count: 2 },
      creditFee: 0,
    });
    const cramped = new Simulation(crampedConfig);
    mineUntil(cramped, () => cramped.getSnapshot().cargo.used >= 2);
    cramped.tick(input({ interactPressed: true }), DT);
    expect(cramped.getSnapshot().docked).toBe(true);
    expect(cramped.getSnapshot().cargo.used).toBe(2);
    expect(cramped.refine('expand')).toEqual({
      ok: false,
      reason: 'insufficient-cargo',
    });
    snapshot = cramped.getSnapshot();
    expect(snapshot.cargo.units['ore']).toBe(2);
    expect(snapshot.cargo.units['alloy'] ?? 0).toBe(0);
    expect(snapshot.credits).toBe(10);
  });

  it('counts crafted goods against cargo capacity and pauses mining when full', () => {
    const sim = new Simulation(refineryConfig({ capacity: 3, credits: 10 }));
    mineUntil(sim, () => sim.getSnapshot().cargo.used >= 3);
    expect(sim.getSnapshot().cargo.used).toBe(3);
    expect(sim.getSnapshot().asteroids[0]?.integrity).toBe(7);

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.refine('refined-ingot')).toEqual({ ok: true });
    let snapshot = sim.getSnapshot();
    expect(snapshot.cargo.used).toBe(2);
    expect(snapshot.cargo.units['ore']).toBe(1);
    expect(snapshot.cargo.units['refined-ingot']).toBe(1);

    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.getSnapshot().docked).toBe(false);
    mineUntil(sim, () => sim.getSnapshot().cargo.used >= 3, 120);
    snapshot = sim.getSnapshot();
    expect(snapshot.cargo.used).toBe(3);
    expect(snapshot.cargo.units['ore']).toBe(2);
    expect(snapshot.cargo.units['refined-ingot']).toBe(1);
    expect(snapshot.asteroids[0]?.integrity).toBe(6);

    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 790, y: 600 },
      mine: true,
    });
    for (let i = 0; i < 120; i += 1) sim.tick(mining, DT);
    snapshot = sim.getSnapshot();
    expect(snapshot.cargo.used).toBe(3);
    expect(snapshot.asteroids[0]?.integrity).toBe(6);
  });
});

describe('pricing and selling ore types and crafted goods', () => {
  it('prices every ore type and crafted good separately in a sale', () => {
    const config = createDefaultConfig();
    config.oreTypes = [
      { id: 'ore', name: 'Raw ore', pricePerUnit: 5 },
      { id: 'rimstone', name: 'Rimstone', pricePerUnit: 9 },
    ];
    const sale = evaluateSale(config, {
      ore: 2,
      rimstone: 3,
      'refined-ingot': 1,
      catalyst: 1,
    });
    expect(sale.units).toBe(7);
    expect(sale.creditsEarned).toBe(2 * 5 + 3 * 9 + 1 * 18 + 1 * 80);
    expect(sale.lines).toEqual([
      { itemId: 'ore', name: 'Raw ore', count: 2, pricePerUnit: 5, total: 10 },
      { itemId: 'rimstone', name: 'Rimstone', count: 3, pricePerUnit: 9, total: 27 },
      { itemId: 'refined-ingot', name: 'Refined ingot', count: 1, pricePerUnit: 18, total: 18 },
      { itemId: 'catalyst', name: 'Catalyst', count: 1, pricePerUnit: 80, total: 80 },
    ]);
  });

  it('sells ore and crafted goods together with sellAll while docked', () => {
    const sim = dockedSimWithTenOre(10);
    for (let i = 0; i < 3; i += 1) {
      expect(sim.refine('refined-ingot')).toEqual({ ok: true });
    }
    let snapshot = sim.getSnapshot();
    expect(snapshot.credits).toBe(4);
    expect(snapshot.cargo.units['ore']).toBe(4);
    expect(snapshot.cargo.units['refined-ingot']).toBe(3);

    expect(sim.sellAll()).toEqual({
      ok: true,
      units: 7,
      creditsEarned: 4 * 5 + 3 * 18,
    });
    snapshot = sim.getSnapshot();
    expect(snapshot.cargo.used).toBe(0);
    expect(snapshot.credits).toBe(4 + 74);
  });

  it('selling crafted goods advances story delivery objectives', () => {
    const config = refineryConfig({ credits: 0 });
    const sim = new Simulation(config);
    sim.startStory();
    const mining = input({
      aimDirection: { x: -1, y: 0 },
      aimPoint: { x: 790, y: 600 },
      mine: true,
    });
    for (let i = 0; i < 400; i += 1) {
      if (sim.getSnapshot().cargo.used >= 6) break;
      sim.tick(mining, DT);
    }
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m02');
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.sellAll()).toEqual({ ok: true, units: 6, creditsEarned: 30 });
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m03');

    sim.tick(input({ interactPressed: true }), DT);
    for (let i = 0; i < 400; i += 1) {
      if (sim.getSnapshot().cargo.used >= 4) break;
      sim.tick(mining, DT);
    }
    expect(sim.getSnapshot().cargo.units['ore']).toBe(4);
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.refine('refined-ingot')).toEqual({ ok: true });
    expect(sim.refine('refined-ingot')).toEqual({ ok: true });
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m03');
    expect(sim.sellAll()).toEqual({ ok: true, units: 2, creditsEarned: 36 });
    expect(sim.getSnapshot().story?.activeMission?.id).toBe('m04');
    expect(sim.getSnapshot().story?.completedMissionIds).toContain('m03');
  });

  it('sells a different ore type at its own price per unit', () => {
    const config = refineryConfig({
      credits: 0,
      oreTypes: [
        { id: 'ore', name: 'Raw ore', pricePerUnit: 5 },
        { id: 'rimstone', name: 'Rimstone', pricePerUnit: 9 },
      ],
      oreTypeId: 'rimstone',
    });
    const sim = new Simulation(config);
    mineUntil(sim, () => sim.getSnapshot().cargo.used >= 10);
    expect(sim.getSnapshot().cargo.units['rimstone']).toBe(10);
    sim.tick(input({ interactPressed: true }), DT);
    expect(sim.sellAll()).toEqual({ ok: true, units: 10, creditsEarned: 90 });
    expect(sim.getSnapshot().credits).toBe(90);
  });
});
