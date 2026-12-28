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
  sectorId?: string;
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
  radius: number;
  targetSectorId: string;
  unlockChapter: number;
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
  unlockChapter: number;
  oreTypeId: string;
  station: StationDef;
  asteroidSlots: AsteroidSlot[];
  gates: GateDef[];
  hazards: HazardZoneDef[];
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

export type ObjectiveVerb = 'mine' | 'deliver' | 'dock' | 'travel' | 'scan';

export interface MissionObjectiveDef {
  verb: ObjectiveVerb;
  targetId?: string;
  amount?: number;
  description?: string;
}

export interface MissionRewardDef {
  xp: number;
  credits: number;
}

export interface TransmissionDef {
  speaker: string;
  text: string;
}

export interface MissionDef {
  id: string;
  chapter: number;
  order: number;
  title: string;
  objective: MissionObjectiveDef;
  rewards: MissionRewardDef;
  transmission: TransmissionDef;
}

export interface ChapterDef {
  chapter: number;
  title: string;
}

export interface MissionConfig {
  /** Chapter a fresh run starts at. */
  startingChapter: number;
  chapters: ChapterDef[];
  missions: MissionDef[];
  sideOrders: {
    unlockedAfterChapter: number;
    baseXp: number;
    baseCredits: number;
  };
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

export interface MissionRunState {
  chapter: number;
  currentMissionId: string | null;
  completedMissionIds: string[];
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
  missions: MissionRunState;
}

export type AutoSaveTrigger = 'dock' | 'undock' | 'mission-complete';

export interface SaveStateSnapshot {
  revision: number;
  lastTrigger: AutoSaveTrigger | null;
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
  station: StationDef;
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
  craftedGoods: CraftedGoodDef[];
  recipes: RecipeDef[];
  sectors: SectorDef[];
  skillTree: SkillNodeDef[];
  progression: ProgressionConfig;
  missions: MissionConfig;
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
}
