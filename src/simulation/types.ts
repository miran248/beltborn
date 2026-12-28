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

export interface CraftedGoodDef {
  id: string;
  name: string;
  pricePerUnit: number;
}

export interface RecipeInput {
  itemId?: string;
  category?: 'ore';
  amount: number;
}

export interface RecipeDef {
  id: string;
  name: string;
  tier: 1 | 2;
  inputs: RecipeInput[];
  output: { itemId: string; amount: number };
  fee: number;
  description: string;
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

export type HazardKind = 'drifting-rock' | 'debris-field' | 'ion-storm';

export interface HazardZoneDef {
  id: string;
  kind: HazardKind;
  x: number;
  y: number;
  radius: number;
  damagePerSecond: number;
  vx?: number;
  vy?: number;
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
  hazards: HazardZoneDef[];
  theme: SectorTheme;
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

export interface HazardsConfig {
  hull: {
    max: number;
    repairCostPerPoint: number;
    towCargoLossFraction: number;
    towHomeSectorId: string;
  };
  driftingRock: {
    damagePerHit: number;
    speed: number;
    radius: number;
  };
  debrisField: {
    damagePerSecond: number;
  };
  ionStorm: {
    damagePerSecond: number;
  };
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
  current: number;
  max: number;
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
  craftedGoods: CraftedGoodDef[];
  recipes: RecipeDef[];
  skillTree: SkillNodeDef[];
  progression: ProgressionConfig;
  hazards: HazardsConfig;
  economy: {
    startingCredits: number;
  };
  upgrades: UpgradeDef[];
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
