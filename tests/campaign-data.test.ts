import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import {
  findCargoItem,
  findCraftedGood,
  findGate,
  findMission,
  findOreType,
  findRecipe,
  findSector,
  findSkillNode,
  getItemPrice,
} from '../src/simulation/campaign';
import type { MissionDef, SectorDef } from '../src/simulation/types';

interface Circle {
  name: string;
  x: number;
  y: number;
  radius: number;
}

function sectorCircles(sector: SectorDef): Circle[] {
  return [
    { name: `station ${sector.station.id}`, x: sector.station.x, y: sector.station.y, radius: sector.station.radius },
    ...sector.asteroidSlots.map((slot) => ({
      name: `asteroid ${slot.id}`,
      x: slot.x,
      y: slot.y,
      radius: slot.radius,
    })),
    ...sector.gates.map((gate) => ({
      name: `gate ${gate.id}`,
      x: gate.x,
      y: gate.y,
      radius: gate.radius,
    })),
    ...sector.hazards.map((hazard) => ({
      name: `hazard ${hazard.id}`,
      x: hazard.x,
      y: hazard.y,
      radius: hazard.radius,
    })),
  ];
}

describe('campaign data model', () => {
  const config = createDefaultConfig();

  it('defines four sectors with matching ore types of rising value', () => {
    expect(config.sectors.map((sector) => sector.id)).toEqual([
      'home-belt',
      'inner-rim',
      'deep-field',
      'sealed-claim',
    ]);
    expect(config.oreTypes.map((ore) => ore.id)).toEqual([
      'ore',
      'rimstone',
      'deep-cobalt',
      'voidglass',
    ]);
    expect(config.oreTypes.map((ore) => ore.pricePerUnit)).toEqual([5, 12, 26, 52]);
    for (const ore of config.oreTypes) {
      const sector = config.sectors.find((candidate) => candidate.id === ore.sectorId);
      expect(sector).toBeDefined();
      expect(sector?.oreTypeId).toBe(ore.id);
    }
    for (const sector of config.sectors) {
      expect(config.oreTypes.some((ore) => ore.id === sector.oreTypeId)).toBe(true);
    }
    expect(config.sectors.map((sector) => sector.unlockChapter)).toEqual([1, 1, 2, 3]);
  });

  it('keeps the home sector equal to the top-level sector, station and asteroid data', () => {
    const home = config.sectors[0];
    if (!home) throw new Error('missing home sector');
    expect(home.id).toBe('home-belt');
    expect(home.name).toBe('Home belt');
    expect(home.width).toBe(config.sector.width);
    expect(home.height).toBe(config.sector.height);
    expect(home.station).toEqual(config.station);
    expect(config.station.name).toBe('Belt Station 9');
    expect(home.asteroidSlots).toEqual(config.asteroids.slots);
    expect(home.asteroidSlots).toHaveLength(11);
    expect(home.oreTypeId).toBe(config.asteroids.oreTypeId);
    expect(home.hazards).toEqual([]);
  });

  it('wires gates to existing sectors with chapter unlocks 1, 2 and 3', () => {
    const sectorIds = new Set(config.sectors.map((sector) => sector.id));
    const unlocks = new Set<number>();
    for (const sector of config.sectors) {
      for (const gate of sector.gates) {
        expect(sectorIds.has(gate.targetSectorId)).toBe(true);
        expect(gate.targetSectorId).not.toBe(sector.id);
        expect(gate.unlockChapter).toBeGreaterThanOrEqual(1);
        expect(gate.unlockChapter).toBeLessThanOrEqual(3);
        unlocks.add(gate.unlockChapter);
      }
    }
    expect([...unlocks].sort()).toEqual([1, 2, 3]);
    const homeGate = findGate(config.sectors[0] as SectorDef, 'gate-home-inner');
    expect(homeGate?.targetSectorId).toBe('inner-rim');
    expect(homeGate?.unlockChapter).toBe(1);
  });

  it('keeps stations, asteroids, gates and hazards inside bounds and non-overlapping', () => {
    for (const sector of config.sectors) {
      const circles = sectorCircles(sector);
      for (const circle of circles) {
        const margin = circle.radius + 20;
        expect(circle.x, `${sector.id} ${circle.name} left`).toBeGreaterThanOrEqual(margin);
        expect(circle.y, `${sector.id} ${circle.name} top`).toBeGreaterThanOrEqual(margin);
        expect(circle.x, `${sector.id} ${circle.name} right`).toBeLessThanOrEqual(sector.width - margin);
        expect(circle.y, `${sector.id} ${circle.name} bottom`).toBeLessThanOrEqual(sector.height - margin);
      }
      for (let i = 0; i < circles.length; i += 1) {
        for (let j = i + 1; j < circles.length; j += 1) {
          const a = circles[i] as Circle;
          const b = circles[j] as Circle;
          const distance = Math.hypot(a.x - b.x, a.y - b.y);
          expect(
            distance,
            `${sector.id} ${a.name} overlaps ${b.name}`,
          ).toBeGreaterThanOrEqual(a.radius + b.radius);
        }
      }
    }
  });

  it('defines the four refining recipes with expected shapes', () => {
    expect(config.craftedGoods.map((good) => [good.id, good.pricePerUnit])).toEqual([
      ['refined-ingot', 18],
      ['alloy', 65],
      ['catalyst', 70],
      ['hull-panel', 85],
    ]);
    const recipes = new Map(config.recipes.map((recipe) => [recipe.id, recipe]));
    expect(recipes.size).toBe(4);

    const ingot = recipes.get('refined-ingot');
    expect(ingot?.tier).toBe(1);
    expect(ingot?.inputs).toEqual([{ category: 'ore', amount: 2 }]);
    expect(ingot?.output).toEqual({ itemId: 'refined-ingot', amount: 1 });
    expect(ingot?.fee).toBe(2);

    const alloy = recipes.get('alloy');
    expect(alloy?.tier).toBe(2);
    expect(alloy?.inputs).toEqual([{ itemId: 'refined-ingot', amount: 3 }]);
    expect(alloy?.output).toEqual({ itemId: 'alloy', amount: 1 });
    expect(alloy?.fee).toBe(0);

    const catalyst = recipes.get('catalyst');
    expect(catalyst?.tier).toBe(2);
    expect(catalyst?.inputs).toEqual([
      { itemId: 'refined-ingot', amount: 2 },
      { category: 'ore', amount: 1 },
    ]);
    expect(catalyst?.output).toEqual({ itemId: 'catalyst', amount: 1 });

    const panel = recipes.get('hull-panel');
    expect(panel?.tier).toBe(2);
    expect(panel?.inputs).toEqual([{ itemId: 'refined-ingot', amount: 4 }]);
    expect(panel?.output).toEqual({ itemId: 'hull-panel', amount: 1 });

    for (const recipe of config.recipes) {
      expect(findCraftedGood(config, recipe.output.itemId)).toBeDefined();
      expect(recipe.inputs.length).toBeGreaterThan(0);
      for (const input of recipe.inputs) {
        expect(input.amount).toBeGreaterThan(0);
        if (input.itemId) {
          expect(findCargoItem(config, input.itemId)).toBeDefined();
        } else {
          expect(input.category).toBe('ore');
        }
      }
    }
  });

  it('defines 18 valid skill tree nodes with branch prerequisites and both old upgrades', () => {
    expect(config.skillTree).toHaveLength(18);
    const branches = ['ship', 'tool', 'trade'] as const;
    for (const branch of branches) {
      expect(config.skillTree.filter((node) => node.branch === branch)).toHaveLength(6);
    }
    const ids = new Set(config.skillTree.map((node) => node.id));
    expect(ids.size).toBe(18);
    const byId = new Map(config.skillTree.map((node) => [node.id, node]));

    for (const node of config.skillTree) {
      expect(branches).toContain(node.branch);
      expect(node.tier).toBeGreaterThanOrEqual(1);
      expect(node.tier).toBeLessThanOrEqual(3);
      expect(node.requiredLevel).toBeGreaterThanOrEqual(1);
      expect(node.maxRank).toBeGreaterThanOrEqual(1);
      expect(node.maxRank).toBeLessThanOrEqual(3);
      expect(node.costPerRank).toBeGreaterThanOrEqual(1);
      expect(node.effects.length).toBeGreaterThan(0);
      if (node.tier === 1) {
        expect(node.prerequisiteId).toBeNull();
      } else {
        expect(node.prerequisiteId).not.toBeNull();
        const prerequisite = node.prerequisiteId
          ? byId.get(node.prerequisiteId)
          : undefined;
        expect(prerequisite).toBeDefined();
        expect(prerequisite?.branch).toBe(node.branch);
        expect(prerequisite?.tier).toBeLessThan(node.tier);
      }
    }

    const expandedHold = byId.get('expanded-hold');
    expect(expandedHold?.branch).toBe('ship');
    expect(expandedHold?.name).toBe('Expanded hold');
    expect(expandedHold?.maxRank).toBe(1);
    expect(expandedHold?.effects).toContainEqual({ stat: 'cargoCapacity', add: 20 });

    const laser = byId.get('improved-mining-laser');
    expect(laser?.branch).toBe('tool');
    expect(laser?.name).toBe('Improved mining laser');
    expect(laser?.maxRank).toBe(1);
    expect(laser?.effects).toContainEqual({ stat: 'miningRate', multiplier: 2 });
  });

  it('defines progression, hazards, mission chapters and audio defaults', () => {
    expect(config.progression).toEqual({
      xpThresholds: [100, 250, 450, 700, 1000, 1400, 1900, 2500, 3200, 4000],
      startingLevel: 1,
      skillPointsPerLevel: 1,
      skillPointsAtStart: 0,
      miningXpPerUnit: 1,
      craftingXpPerRecipe: 5,
      respecBaseCost: 100,
      respecCostPerSpentPoint: 25,
    });
    for (let i = 1; i < config.progression.xpThresholds.length; i += 1) {
      expect(config.progression.xpThresholds[i]).toBeGreaterThan(
        config.progression.xpThresholds[i - 1] as number,
      );
    }

    expect(config.hazards).toEqual({
      hull: {
        max: 100,
        repairCostPerPoint: 2,
        towCargoLossFraction: 0.5,
        towHomeSectorId: 'home-belt',
      },
      driftingRock: { damagePerHit: 25, speed: 60, radius: 30 },
      debrisField: { damagePerSecond: 8 },
      ionStorm: { damagePerSecond: 6 },
    });

    expect(config.missions.startingChapter).toBe(1);
    expect(config.missions.chapters).toEqual([
      { chapter: 1, title: 'Station revival' },
      { chapter: 2, title: 'Outer sectors' },
      { chapter: 3, title: 'The sealed claim' },
    ]);
    expect(config.missions.missions).toEqual([]);
    expect(config.missions.sideOrders).toEqual({
      unlockedAfterChapter: 1,
      baseXp: 25,
      baseCredits: 40,
    });

    expect(config.audio).toEqual({ defaultMusicVolume: 0.6, defaultSfxVolume: 0.8 });
  });
});

describe('campaign lookup helpers', () => {
  const config = createDefaultConfig();

  it('finds ore types, crafted goods, cargo items and prices', () => {
    expect(findOreType(config, 'rimstone')?.name).toBe('Rimstone');
    expect(findOreType(config, 'missing')).toBeUndefined();
    expect(findCraftedGood(config, 'alloy')?.name).toBe('Alloy');
    expect(findCraftedGood(config, 'ore')).toBeUndefined();

    expect(findCargoItem(config, 'ore')?.id).toBe('ore');
    expect(findCargoItem(config, 'catalyst')?.id).toBe('catalyst');
    expect(findCargoItem(config, 'missing')).toBeUndefined();

    expect(getItemPrice(config, 'ore')).toBe(5);
    expect(getItemPrice(config, 'voidglass')).toBe(52);
    expect(getItemPrice(config, 'hull-panel')).toBe(85);
    expect(getItemPrice(config, 'missing')).toBeUndefined();
  });

  it('finds recipes, skill nodes, missions, sectors and gates', () => {
    expect(findRecipe(config, 'refined-ingot')?.fee).toBe(2);
    expect(findRecipe(config, 'missing')).toBeUndefined();
    expect(findSkillNode(config, 'expanded-hold')?.branch).toBe('ship');
    expect(findSkillNode(config, 'missing')).toBeUndefined();
    expect(findSector(config, 'deep-field')?.oreTypeId).toBe('deep-cobalt');
    expect(findSector(config, 'missing')).toBeUndefined();

    const sector = findSector(config, 'inner-rim');
    if (!sector) throw new Error('missing inner-rim');
    expect(findGate(sector, 'gate-inner-deep')?.targetSectorId).toBe('deep-field');
    expect(findGate(sector, 'gate-missing')).toBeUndefined();

    expect(findMission(config, 'missing')).toBeUndefined();
    const withMission = createDefaultConfig();
    const mission: MissionDef = {
      id: 'mission-1',
      chapter: 1,
      order: 1,
      title: 'First haul',
      objective: { verb: 'mine', targetId: 'ore', amount: 10 },
      rewards: { xp: 50, credits: 100 },
      transmission: { speaker: 'Nine', text: 'Welcome back to Belt Station 9.' },
    };
    withMission.missions.missions = [mission];
    expect(findMission(withMission, 'mission-1')).toEqual(mission);
  });
});
