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
  ];
}

function hazardCircles(sector: SectorDef): Circle[] {
  return [
    ...sector.hazards.driftingRocks.map((rock) => ({
      name: `drifting rock ${rock.id}`,
      x: rock.x,
      y: rock.y,
      radius: rock.radius,
    })),
    ...sector.hazards.debrisFields.map((field) => ({
      name: `debris field ${field.id}`,
      x: field.x,
      y: field.y,
      radius: field.radius,
    })),
    ...sector.hazards.ionStorms.map((storm) => ({
      name: `ion storm ${storm.id}`,
      x: storm.x,
      y: storm.y,
      radius: storm.radius,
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
    expect(home.hazards.driftingRocks.length).toBeGreaterThan(0);
    expect(home.hazards.debrisFields.length).toBeGreaterThan(0);
    expect(home.hazards.ionStorms.length).toBeGreaterThan(0);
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

  it('keeps stations, asteroids and gates inside bounds and non-overlapping', () => {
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
    expect(config.goods.map((good) => [good.id, good.pricePerUnit])).toEqual([
      ['refined-ingot', 18],
      ['alloy', 90],
      ['catalyst', 80],
      ['hull-panel', 130],
    ]);
    expect(findCraftedGood(config, 'refined-ingot')?.storyItemId).toBe('ingot');
    const recipes = new Map(config.recipes.map((recipe) => [recipe.id, recipe]));
    expect(recipes.size).toBe(4);

    const ingot = recipes.get('refined-ingot');
    expect(ingot?.tier).toBe(1);
    expect(ingot?.ingredients).toEqual([{ kind: 'any-ore', count: 2 }]);
    expect(ingot?.output).toEqual({ itemId: 'refined-ingot', count: 1 });
    expect(ingot?.creditFee).toBe(2);

    const alloy = recipes.get('alloy');
    expect(alloy?.tier).toBe(2);
    expect(alloy?.ingredients).toEqual([
      { kind: 'item', itemId: 'refined-ingot', count: 3 },
    ]);
    expect(alloy?.output).toEqual({ itemId: 'alloy', count: 1 });
    expect(alloy?.creditFee).toBe(4);

    const catalyst = recipes.get('catalyst');
    expect(catalyst?.tier).toBe(2);
    expect(catalyst?.ingredients).toEqual([
      { kind: 'item', itemId: 'refined-ingot', count: 2 },
      { kind: 'any-ore', count: 1 },
    ]);
    expect(catalyst?.output).toEqual({ itemId: 'catalyst', count: 1 });

    const panel = recipes.get('hull-panel');
    expect(panel?.tier).toBe(2);
    expect(panel?.ingredients).toEqual([
      { kind: 'item', itemId: 'refined-ingot', count: 4 },
    ]);
    expect(panel?.output).toEqual({ itemId: 'hull-panel', count: 1 });

    for (const recipe of config.recipes) {
      expect(findCraftedGood(config, recipe.output.itemId)).toBeDefined();
      expect(recipe.ingredients.length).toBeGreaterThan(0);
      for (const ingredient of recipe.ingredients) {
        expect(ingredient.count).toBeGreaterThan(0);
        if (ingredient.kind === 'item') {
          expect(findCargoItem(config, ingredient.itemId)).toBeDefined();
        } else {
          expect(ingredient.kind).toBe('any-ore');
        }
      }
    }
  });

  it('defines 18 valid skill tree nodes across three branches with level prerequisites', () => {
    const nodes = config.progression.nodes;
    expect(nodes).toHaveLength(18);
    const branches = ['ship', 'tool', 'trade'] as const;
    for (const branch of branches) {
      expect(nodes.filter((node) => node.branch === branch)).toHaveLength(6);
    }
    const ids = new Set(nodes.map((node) => node.id));
    expect(ids.size).toBe(18);
    const byId = new Map(nodes.map((node) => [node.id, node]));

    for (const node of nodes) {
      expect(branches).toContain(node.branch);
      expect(node.tier).toBeGreaterThanOrEqual(1);
      expect(node.tier).toBeLessThanOrEqual(3);
      expect(node.requiredLevel).toBeGreaterThanOrEqual(1);
      expect(node.maxRank).toBeGreaterThanOrEqual(1);
      expect(node.maxRank).toBeLessThanOrEqual(3);
      expect(node.pointCostPerRank).toBeGreaterThanOrEqual(1);
      expect(node.effect.length).toBeGreaterThan(0);
      if (node.tier === 1) {
        expect(node.requires).toBeNull();
      } else {
        expect(node.requires).not.toBeNull();
        const prerequisite = node.requires ? byId.get(node.requires) : undefined;
        expect(prerequisite).toBeDefined();
        expect(prerequisite?.branch).toBe(node.branch);
        expect(prerequisite?.tier).toBeLessThan(node.tier);
      }
    }

    const expandedHold = byId.get('expanded-hold');
    expect(expandedHold?.branch).toBe('ship');
    expect(expandedHold?.name).toBe('Expanded hold');
    expect(expandedHold?.maxRank).toBe(2);
    expect(expandedHold?.effect).toContainEqual({ stat: 'cargoCapacity', add: 20 });

    const laser = byId.get('improved-mining-laser');
    expect(laser?.branch).toBe('tool');
    expect(laser?.name).toBe('Improved mining laser');
    expect(laser?.maxRank).toBe(2);
    expect(laser?.effect).toContainEqual({ stat: 'miningRate', add: 4 });
  });

  it('defines progression, hazards, story campaigns and audio defaults', () => {
    expect(config.progression).toMatchObject({
      xp: { missionComplete: 120, miningPerOre: 1, craftingPerItem: 5 },
      xpThresholds: [0, 100, 250, 450, 700, 1000, 1350, 1750, 2200, 2700],
      skillPointsPerLevel: 1,
      startingSkillPoints: 0,
      respec: { baseCost: 50, costPerPoint: 10 },
    });
    expect(config.progression.branches.map((branch) => branch.id)).toEqual([
      'ship',
      'tool',
      'trade',
    ]);
    expect(config.progression.nodes).toHaveLength(18);
    for (let i = 1; i < config.progression.xpThresholds.length; i += 1) {
      expect(config.progression.xpThresholds[i]).toBeGreaterThan(
        config.progression.xpThresholds[i - 1] as number,
      );
    }

    expect(config.hull).toEqual({
      max: 100,
      repairCostPerUnit: 1,
      towCargoLossFraction: 0.25,
      towRestoredHullFraction: 0.25,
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
    let rockCount = 0;
    let debrisCount = 0;
    let stormCount = 0;
    for (const sector of config.sectors) {
      for (const hazard of hazardCircles(sector)) {
        expect(hazard.x - hazard.radius, `${sector.id} ${hazard.name} left`).toBeGreaterThanOrEqual(0);
        expect(hazard.y - hazard.radius, `${sector.id} ${hazard.name} top`).toBeGreaterThanOrEqual(0);
        expect(hazard.x + hazard.radius, `${sector.id} ${hazard.name} right`).toBeLessThanOrEqual(sector.width);
        expect(hazard.y + hazard.radius, `${sector.id} ${hazard.name} bottom`).toBeLessThanOrEqual(sector.height);
      }
      rockCount += sector.hazards.driftingRocks.length;
      debrisCount += sector.hazards.debrisFields.length;
      stormCount += sector.hazards.ionStorms.length;
      for (const rock of sector.hazards.driftingRocks) {
        expect(rock.damage).toBeGreaterThan(0);
      }
      for (const field of sector.hazards.debrisFields) {
        expect(field.damagePerSecond).toBeGreaterThan(0);
      }
      for (const storm of sector.hazards.ionStorms) {
        expect(storm.damagePerSecond).toBeGreaterThan(0);
        expect(storm.activeDuration + storm.calmDuration).toBeGreaterThan(0);
      }
    }
    expect(rockCount).toBeGreaterThan(0);
    expect(debrisCount).toBeGreaterThan(0);
    expect(stormCount).toBeGreaterThan(0);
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
    expect(findCargoItem(config, 'refined-ingot')?.id).toBe('refined-ingot');
    expect(findCargoItem(config, 'missing')).toBeUndefined();

    expect(getItemPrice(config, 'ore')).toBe(5);
    expect(getItemPrice(config, 'voidglass')).toBe(50);
    expect(getItemPrice(config, 'hull-panel')).toBe(130);
    expect(getItemPrice(config, 'missing')).toBeUndefined();
  });

  it('finds recipes, skill nodes, missions, sectors and gates', () => {
    expect(findRecipe(config, 'refined-ingot')?.creditFee).toBe(2);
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
