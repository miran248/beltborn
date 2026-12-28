import type { StoryConfig } from './story';

export interface Vec2 {
  x: number;
  y: number;
}

export type DeviceKind = 'keyboard' | 'gamepad';

export type UpgradeKind = 'ship' | 'tool';

export type UpgradeStat = 'cargoCapacity' | 'miningRate';

export interface OreType {
  id: string;
  name: string;
  pricePerUnit: number;
}

/** A crafted good made at the station refinery and sellable alongside ore. */
export interface CommodityDef {
  id: string;
  name: string;
  pricePerUnit: number;
  /** Optional story/mission item id when the story vocabulary names it differently. */
  storyItemId?: string;
}

export type RecipeIngredient =
  | { kind: 'any-ore'; count: number }
  | { kind: 'item'; itemId: string; count: number };

export interface RecipeOutput {
  itemId: string;
  count: number;
}

export interface RecipeDef {
  id: string;
  name: string;
  description: string;
  tier: number;
  ingredients: RecipeIngredient[];
  output: RecipeOutput;
  creditFee: number;
}

export interface DriftingRockDef {
  id: string;
  x: number;
  y: number;
  radius: number;
  vx: number;
  vy: number;
  damage: number;
}

export interface DebrisFieldDef {
  id: string;
  x: number;
  y: number;
  radius: number;
  damagePerSecond: number;
}

export interface IonStormDef {
  id: string;
  x: number;
  y: number;
  radius: number;
  damagePerSecond: number;
  activeDuration: number;
  calmDuration: number;
  phaseOffset: number;
}

export interface HazardsConfig {
  driftingRocks: DriftingRockDef[];
  debrisFields: DebrisFieldDef[];
  ionStorms: IonStormDef[];
}

export interface HullConfig {
  max: number;
  repairCostPerUnit: number;
  towCargoLossFraction: number;
  towRestoredHullFraction: number;
}

export interface UpgradeDef {
  id: string;
  kind: UpgradeKind;
  name: string;
  description: string;
  cost: number;
  effect: {
    stat: UpgradeStat;
    add?: number;
    multiplier?: number;
  };
}

export interface AsteroidSlot {
  id: number;
  x: number;
  y: number;
  radius: number;
}

export interface GameConfig {
  fixedTimestep: number;
  sector: {
    width: number;
    height: number;
  };
  view: {
    padding: number;
  };
  ship: {
    radius: number;
    spawn: Vec2;
    thrustAcceleration: number;
    drag: number;
    maxSpeed: number;
  };
  station: {
    id: string;
    name: string;
    x: number;
    y: number;
    radius: number;
    dockRadius: number;
  };
  asteroids: {
    slots: AsteroidSlot[];
    oreTypeId: string;
    orePerAsteroid: number;
    respawnDelay: number;
  };
  mining: {
    range: number;
    arcDegrees: number;
    baseRate: number;
    aimReticleDistance: number;
    flashDuration: number;
    shakeAmplitude: number;
  };
  cargo: {
    capacity: number;
  };
  oreTypes: OreType[];
  goods: CommodityDef[];
  recipes: RecipeDef[];
  economy: {
    startingCredits: number;
  };
  upgrades: UpgradeDef[];
  hull: HullConfig;
  hazards: HazardsConfig;
  input: {
    gamepadDeadzone: number;
    mouseMoveThreshold: number;
  };
  story: StoryConfig;
}
