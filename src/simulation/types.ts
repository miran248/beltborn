import type { StoryConfig, StorySaveData } from './story';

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


export type SkillBranch = 'ship' | 'tool' | 'trade';

export type SkillStat =
  | 'cargoCapacity'
  | 'miningRate'
  | 'miningRange'
  | 'miningArcDegrees'
  | 'thrustAcceleration'
  | 'maxSpeed'
  | 'dragMultiplier'
  | 'hullMax'
  | 'damageResistance'
  | 'sellPriceMultiplier'
  | 'refineYieldMultiplier'
  | 'refineFeeMultiplier'
  | 'contractRewardMultiplier';

export interface SkillNodeEffect {
  stat: SkillStat;
  add?: number;
  multiplier?: number;
}

export interface SkillNodeDef {
  id: string;
  branch: SkillBranch;
  name: string;
  description: string;
  tier: number;
  requiredLevel: number;
  maxRank: number;
  costPerRank: number;
  prerequisiteId: string | null;
  effects: SkillNodeEffect[];
}

export interface ProgressionConfig {
  /** Cumulative total XP needed to reach level index + 2. */
  xpThresholds: number[];
  /** Level a fresh run starts at. */
  startingLevel: number;
  skillPointsPerLevel: number;
  skillPointsAtStart: number;
  miningXpPerUnit: number;
  craftingXpPerRecipe: number;
  respecBaseCost: number;
  respecCostPerSpentPoint: number;
}

export interface ShipState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
}

export interface AsteroidRunState {
  id: number;
  active: boolean;
  integrity: number;
  respawnTimer: number;
  flashTimer: number;
}

export interface ProgressionState {
  xp: number;
  level: number;
  skillPoints: number;
  skillRanks: Record<string, number>;
}

export interface HullState {
  value: number;
  max: number;
}

export interface RockRunState {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface RunState {
  sectorId: string;
  time: number;
  ship: ShipState;
  asteroids: AsteroidRunState[];
  cargo: Record<string, number>;
  cargoCapacity: number;
  credits: number;
  ownedUpgrades: Record<string, boolean>;
  miningRate: number;
  progression: ProgressionState;
  hull: HullState;
  towCount: number;
  lastTowCargoLost: Record<string, number>;
  rocks: RockRunState[];
  chapter: number;
  postGame: boolean;
  /** Versioned story/world campaign state, or null for a run without a started story. */
  story: StorySaveData | null;
}

export type AutoSaveTrigger = 'dock' | 'undock' | 'mission-complete';

export interface SaveStateSnapshot {
  revision: number;
  lastTrigger: AutoSaveTrigger | null;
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

export interface StationDef {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  dockRadius: number;
}

export interface GateDef {
  id: string;
  name: string;
  x: number;
  y: number;
  /** Radius of the gate ring; the ship is "inside the ring" at or below this distance. */
  radius: number;
  destinationSectorId: string;
  /** Chapter progress needed to open the gate (0 = always open). */
  requiredChapter: number;
}

export interface AsteroidFieldDef {
  slots: AsteroidSlot[];
  oreTypeId: string;
  orePerAsteroid: number;
  respawnDelay: number;
}

export interface SectorTheme {
  background: number;
  asteroidFill: number;
  asteroidOutline: number;
  asteroidFlash: number;
  stationColor: number;
  stationAccent: number;
  gateColor: number;
  gateLockedColor: number;
  starColor: number;
}

export interface SectorDef {
  id: string;
  name: string;
  width: number;
  height: number;
  spawn: Vec2;
  station: StationDef;
  asteroids: AsteroidFieldDef;
  gates: GateDef[];
  hazards: HazardsConfig;
  theme: SectorTheme;
}

export interface GameConfig {
  fixedTimestep: number;
  startSectorId: string;
  startingChapter: number;
  sectors: SectorDef[];
  view: {
    padding: number;
    tiltDegrees: number;
  };
  ship: {
    radius: number;
    thrustAcceleration: number;
    drag: number;
    maxSpeed: number;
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
  skillTree: SkillNodeDef[];
  progression: ProgressionConfig;
  economy: {
    startingCredits: number;
  };
  upgrades: UpgradeDef[];
  hull: HullConfig;
  audio: {
    defaultMusicVolume: number;
    defaultSfxVolume: number;
  };
  input: {
    gamepadDeadzone: number;
    mouseMoveThreshold: number;
  };
  story: StoryConfig;
}
