import type {
  AsteroidSlot,
  CommodityDef,
  DriftingRockDef,
  DebrisFieldDef,
  GameConfig,
  IonStormDef,
  RecipeDef,
} from './simulation/types';

const STATION_X = 1000;
const STATION_Y = 600;

const asteroidSlots: AsteroidSlot[] = [
  { id: 0, x: 1280, y: 470, radius: 42 },
  { id: 1, x: 1470, y: 650, radius: 36 },
  { id: 2, x: 1310, y: 900, radius: 44 },
  { id: 3, x: 1020, y: 1050, radius: 38 },
  { id: 4, x: 700, y: 1000, radius: 46 },
  { id: 5, x: 520, y: 760, radius: 40 },
  { id: 6, x: 600, y: 400, radius: 36 },
  { id: 7, x: 830, y: 260, radius: 44 },
  { id: 8, x: 1160, y: 240, radius: 34 },
  { id: 9, x: 1420, y: 330, radius: 40 },
  { id: 10, x: 740, y: 670, radius: 34 },
];

const goods: CommodityDef[] = [
  { id: 'refined-ingot', name: 'Refined ingot', pricePerUnit: 18 },
  { id: 'alloy', name: 'Alloy', pricePerUnit: 90 },
  { id: 'catalyst', name: 'Catalyst', pricePerUnit: 80 },
  { id: 'hull-panel', name: 'Hull panel', pricePerUnit: 130 },
];

const recipes: RecipeDef[] = [
  {
    id: 'refined-ingot',
    name: 'Refined ingot',
    description: 'Smelt 2 raw ore of any type into 1 refined ingot.',
    tier: 1,
    ingredients: [{ kind: 'any-ore', count: 2 }],
    output: { itemId: 'refined-ingot', count: 1 },
    creditFee: 2,
  },
  {
    id: 'alloy',
    name: 'Alloy',
    description: 'Combine 3 refined ingots into 1 alloy.',
    tier: 2,
    ingredients: [{ kind: 'item', itemId: 'refined-ingot', count: 3 }],
    output: { itemId: 'alloy', count: 1 },
    creditFee: 4,
  },
  {
    id: 'catalyst',
    name: 'Catalyst',
    description: 'Refine 2 ingots with 1 raw ore into 1 catalyst.',
    tier: 2,
    ingredients: [
      { kind: 'item', itemId: 'refined-ingot', count: 2 },
      { kind: 'any-ore', count: 1 },
    ],
    output: { itemId: 'catalyst', count: 1 },
    creditFee: 3,
  },
  {
    id: 'hull-panel',
    name: 'Hull panel',
    description: 'Forge 4 refined ingots into 1 hull panel.',
    tier: 2,
    ingredients: [{ kind: 'item', itemId: 'refined-ingot', count: 4 }],
    output: { itemId: 'hull-panel', count: 1 },
    creditFee: 5,
  },
];

// Slow drifting rocks, one debris field and one ion storm, tucked away from the
// station and the inner ring so the home belt stays navigable.
const driftingRocks: DriftingRockDef[] = [
  { id: 'rock-a', x: 420, y: 980, radius: 28, vx: 24, vy: 0, damage: 18 },
  { id: 'rock-b', x: 1660, y: 980, radius: 26, vx: -18, vy: 6, damage: 14 },
  { id: 'rock-c', x: 1760, y: 150, radius: 22, vx: 8, vy: 5, damage: 10 },
];

const debrisFields: DebrisFieldDef[] = [
  { id: 'debris-a', x: 620, y: 150, radius: 120, damagePerSecond: 8 },
];

const ionStorms: IonStormDef[] = [
  {
    id: 'storm-a',
    x: 1640,
    y: 820,
    radius: 170,
    damagePerSecond: 12,
    activeDuration: 4,
    calmDuration: 4,
    phaseOffset: 0,
  },
];

export function createDefaultConfig(): GameConfig {
  return {
    fixedTimestep: 1 / 60,
    sector: {
      width: 2000,
      height: 1200,
    },
    view: {
      padding: 60,
    },
    ship: {
      radius: 12,
      spawn: { x: 820, y: STATION_Y },
      thrustAcceleration: 340,
      drag: 0.55,
      maxSpeed: 240,
    },
    station: {
      id: 'belt-station',
      name: 'Belt Station',
      x: STATION_X,
      y: STATION_Y,
      radius: 55,
      dockRadius: 120,
    },
    asteroids: {
      slots: asteroidSlots.map((slot) => ({ ...slot })),
      oreTypeId: 'ore',
      orePerAsteroid: 10,
      respawnDelay: 10,
    },
    mining: {
      range: 170,
      arcDegrees: 40,
      baseRate: 4,
      aimReticleDistance: 150,
      flashDuration: 0.15,
      shakeAmplitude: 3.5,
    },
    cargo: {
      capacity: 20,
    },
    oreTypes: [{ id: 'ore', name: 'Raw ore', pricePerUnit: 5 }],
    goods: goods.map((good) => ({ ...good })),
    recipes: recipes.map((recipe) => ({
      ...recipe,
      ingredients: recipe.ingredients.map((ingredient) => ({ ...ingredient })),
      output: { ...recipe.output },
    })),
    economy: {
      startingCredits: 0,
    },
    upgrades: [
      {
        id: 'expanded-hold',
        kind: 'ship',
        name: 'Expanded hold',
        description: 'Adds +20 cargo capacity (20 → 40).',
        cost: 60,
        effect: { stat: 'cargoCapacity', add: 20 },
      },
      {
        id: 'improved-mining-laser',
        kind: 'tool',
        name: 'Improved mining laser',
        description: 'Doubles mining rate.',
        cost: 40,
        effect: { stat: 'miningRate', multiplier: 2 },
      },
    ],
    hull: {
      max: 100,
      repairCostPerUnit: 1,
      towCargoLossFraction: 0.25,
      towRestoredHullFraction: 0.25,
    },
    hazards: {
      driftingRocks: driftingRocks.map((rock) => ({ ...rock })),
      debrisFields: debrisFields.map((field) => ({ ...field })),
      ionStorms: ionStorms.map((storm) => ({ ...storm })),
    },
    input: {
      gamepadDeadzone: 0.25,
      mouseMoveThreshold: 6,
    },
  };
}

export const defaultConfig: GameConfig = createDefaultConfig();
