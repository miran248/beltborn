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
import type { SectorDef } from '../src/simulation/types';

interface Circle {
  name: string;
  x: number;
  y: number;
  radius: number;
}

function sectorCircles(sector: SectorDef): Circle[] {
  return [
    { name: `station ${sector.station.id}`, x: sector.station.x, y: sector.station.y, radius: sector.station.radius },
    ...sector.asteroids.slots.map((slot) => ({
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
    expect(config.startSectorId).toBe('home-belt');
    expect(config.startingChapter).toBe(1);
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
    expect(config.oreTypes.map((ore) => ore.id)).toEqual([
      'ore',
      'rimstone',
      'deep-cobalt',
      'voidglass',
    ]);
    expect(config.oreTypes.map((ore) => ore.pricePerUnit)).toEqual([5, 12, 25, 50]);
    for (const sector of config.sectors) {
      expect(config.oreTypes.some((ore) => ore.id === sector.asteroids.oreTypeId)).toBe(true);
    }
    expect(config.sectors.map((sector) => sector.asteroids.oreTypeId)).toEqual([
      'ore',
      'rimstone',
      'deep-cobalt',
      'voidglass',
    ]);
  });

  it('describes the home sector consistently for the starting slice', () => {
    const home = config.sectors[0];
    if (!home) throw new Error('missing home sector');
    expect(home.id).toBe('home-belt');
    expect(home.name).toBe('Home Belt');
    expect(home.width).toBe(2000);
    expect(home.height).toBe(1200);
    expect(home.station.name).toBe('Belt Station 9');
    expect(home.asteroids.slots).toHaveLength(11);
    expect(home.asteroids.oreTypeId).toBe('ore');
    expect(home.asteroids.orePerAsteroid).toBe(10);
    expect(home.asteroids.respawnDelay).toBe(10);
    expect(home.hazards).toEqual([]);
    expect(config.ship.radius).toBe(12);
    expect(config.cargo.capacity).toBe(20);
  });

  it('wires gates to existing sectors with chapter unlocks 1, 2 and 3 and open return gates', () => {
    const sectorIds = new Set(config.sectors.map((sector) => sector.id));
    const unlockChapters = new Set<number>();
    for (const sector of config.sectors) {
      for (const gate of sector.gates) {
        expect(sectorIds.has(gate.destinationSectorId)).toBe(true);
        expect(gate.destinationSectorId).not.toBe(sector.id);
        expect(gate.requiredChapter).toBeGreaterThanOrEqual(0);
        expect(gate.requiredChapter).toBeLessThanOrEqual(3);
        if (gate.requiredChapter > 0) unlockChapters.add(gate.requiredChapter);
      }
    }
    expect([...unlockChapters].sort()).toEqual([1, 2, 3]);
    const homeGate = findGate(config.sectors[0] as SectorDef, 'home-inner-gate');
    expect(homeGate?.destinationSectorId).toBe('inner-rim');
    expect(homeGate?.requiredChapter).toBe(1);
    const returnGate = findGate(
      config.sectors.find((sector) => sector.id === 'sealed-claim') as SectorDef,
      'sealed-deep-gate',
    );
    expect(returnGate?.destinationSectorId).toBe('deep-field');
    expect(returnGate?.requiredChapter).toBe(0);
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
      ['ingot', 18],
      ['alloy', 65],
      ['catalyst', 70],
      ['hull-panel', 85],
    ]);
    const recipes = new Map(config.recipes.map((recipe) => [recipe.id, recipe]));
    expect(recipes.size).toBe(4);

    const ingot = recipes.get('ingot');
    expect(ingot?.tier).toBe(1);
    expect(ingot?.inputs).toEqual([{ category: 'ore', amount: 2 }]);
    expect(ingot?.output).toEqual({ itemId: 'ingot', amount: 1 });
    expect(ingot?.fee).toBe(2);

    const alloy = recipes.get('alloy');
    expect(alloy?.tier).toBe(2);
    expect(alloy?.inputs).toEqual([{ itemId: 'ingot', amount: 3 }]);
    expect(alloy?.output).toEqual({ itemId: 'alloy', amount: 1 });
    expect(alloy?.fee).toBe(0);

    const catalyst = recipes.get('catalyst');
    expect(catalyst?.tier).toBe(2);
    expect(catalyst?.inputs).toEqual([
      { itemId: 'ingot', amount: 2 },
      { category: 'ore', amount: 1 },
    ]);
    expect(catalyst?.output).toEqual({ itemId: 'catalyst', amount: 1 });

    const panel = recipes.get('hull-panel');
    expect(panel?.tier).toBe(2);
    expect(panel?.inputs).toEqual([{ itemId: 'ingot', amount: 4 }]);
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

  it('defines progression, hazards, story campaigns and audio defaults', () => {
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

    expect(config.story.chapters.map((chapter) => chapter.number)).toEqual([1, 2, 3]);
    expect(config.story.chapters.map((chapter) => chapter.title)).toEqual([
      'Wake the Belt',
      'Outer Sectors',
      'The Sealed Claim',
    ]);
    expect(config.story.missions).toHaveLength(15);
    for (const mission of config.story.missions) {
      expect(mission.objectives.length).toBeGreaterThan(0);
      expect(mission.rewards.credits).toBeGreaterThan(0);
      expect(mission.rewards.xp).toBeGreaterThan(0);
    }
    expect(config.story.sideOrders).toHaveLength(3);
    expect(config.story.generatedOrders.boardSize).toBe(3);
    expect(config.story.gateIds).toEqual(['inner-rim', 'deep-field', 'sealed-claim']);
    expect(config.story.itemNames.ingot).toBe('refined ingot');

    expect(config.audio).toEqual({ defaultMusicVolume: 0.6, defaultSfxVolume: 0.8 });
  });

  it('keeps sector hazards inside their sector and covering all hazard kinds', () => {
    const kinds = new Set<string>();
    for (const sector of config.sectors) {
      for (const hazard of sector.hazards) {
        kinds.add(hazard.kind);
        expect(hazard.damagePerSecond).toBeGreaterThan(0);
        expect(hazard.x - hazard.radius).toBeGreaterThanOrEqual(0);
        expect(hazard.y - hazard.radius).toBeGreaterThanOrEqual(0);
        expect(hazard.x + hazard.radius).toBeLessThanOrEqual(sector.width);
        expect(hazard.y + hazard.radius).toBeLessThanOrEqual(sector.height);
      }
    }
    expect(kinds).toEqual(new Set(['debris-field', 'ion-storm', 'drifting-rock']));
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
    expect(getItemPrice(config, 'voidglass')).toBe(50);
    expect(getItemPrice(config, 'hull-panel')).toBe(85);
    expect(getItemPrice(config, 'missing')).toBeUndefined();
  });

  it('finds recipes, skill nodes, missions, sectors and gates', () => {
    expect(findRecipe(config, 'ingot')?.fee).toBe(2);
    expect(findRecipe(config, 'missing')).toBeUndefined();
    expect(findSkillNode(config, 'expanded-hold')?.branch).toBe('ship');
    expect(findSkillNode(config, 'missing')).toBeUndefined();
    expect(findSector(config, 'deep-field')?.asteroids.oreTypeId).toBe('deep-cobalt');
    expect(findSector(config, 'missing')).toBeUndefined();

    const sector = findSector(config, 'inner-rim');
    if (!sector) throw new Error('missing inner-rim');
    expect(findGate(sector, 'inner-deep-gate')?.destinationSectorId).toBe('deep-field');
    expect(findGate(sector, 'gate-missing')).toBeUndefined();

    expect(findMission(config, 'missing')).toBeUndefined();
    expect(findMission(config, 'm01')?.title).toBe('Wake-Up Call');
  });
});
