import type { StoryConfig, StorySaveData } from './story';

export interface Vec2 {
  x: number;
  y: number;
}

export type DeviceKind = 'keyboard' | 'gamepad';

export type SkillBranchId = 'ship' | 'tool' | 'trade';

export type SkillStat =
  | 'cargoCapacity'
  | 'thrustAcceleration'
  | 'maxSpeed'
  | 'hullMax'
  | 'miningRange'
  | 'miningArcDegrees'
  | 'miningRate'
  | 'sellPriceMultiplier'
  | 'refineryYield'
  | 'contractRewardMultiplier';

export interface SkillEffect {
  stat: SkillStat;
  add?: number;
  multiplier?: number;
}

export interface SkillBranchDef {
  id: SkillBranchId;
  name: string;
}

export interface SkillNodeDef {
  id: string;
  branch: SkillBranchId;
  name: string;
  description: string;
  tier: number;
  requiredLevel: number;
  maxRank: number;
  requires: string | null;
  pointCostPerRank: number;
  effect: SkillEffect[];
}

export interface SkillStats {
  cargoCapacity: number;
  thrustAcceleration: number;
  maxSpeed: number;
  hullMax: number;
  miningRange: number;
  miningArcDegrees: number;
  miningRate: number;
  sellPriceMultiplier: number;
  refineryYield: number;
  contractRewardMultiplier: number;
}

export interface ProgressionConfig {
  xp: {
    missionComplete: number;
    miningPerOre: number;
    craftingPerItem: number;
  };
  /** Cumulative total XP needed for each level; index 0 is level 1 (0 XP). */
  xpThresholds: number[];
  skillPointsPerLevel: number;
  startingSkillPoints: number;
  respec: {
    baseCost: number;
    costPerPoint: number;
  };
  branches: SkillBranchDef[];
  nodes: SkillNodeDef[];
}

export type CharacterId = 'nine' | 'marrow' | 'vess';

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
  credits: number;
  progression: ProgressionState;
  /** Fractional refinery yield carried per output item id. */
  refineYieldCarry: Record<string, number>;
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

/** A scannable story landmark in a sector: fly inside its radius and interact to scan it. */
export interface ScanTargetDef {
  id: string;
  label: string;
  x: number;
  y: number;
  /** Interaction radius: the ship can scan this target from anywhere inside it. */
  radius: number;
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
  scanTargets: ScanTargetDef[];
  hazards: HazardsConfig;
  theme: SectorTheme;
}

export interface ToonLookConfig {
  sectorPlate: string;
  sectorPlateRim: string;
  ink: string;
  skyLight: string;
  groundLight: string;
  sunLight: string;
  sunIntensity: number;
  ambientIntensity: number;
  toonSteps: number;
  inkThickness: number;
  beamCore: string;
  beamGlow: string;
  reticle: string;
  flashWhite: string;
  hazardStorm: string;
  hazardDebris: string;
  hazardRock: string;
  scanMarker: string;
  scanMarkerScanned: string;
  flameOuter: string;
  flameInner: string;
  effectColors: {
    sparks: string[];
    pickup: string[];
    debris: string[];
    thrust: string[];
  };
}

/**
 * Environment prop placement is stored as a fraction of the sector size so
 * the same prop set works across all four sectors.
 */
export interface EnvironmentPropConfig {
  model: string;
  xFraction: number;
  yFraction: number;
  /** Larger horizontal extent in world units. */
  size: number;
  rotationDegrees: number;
}

export interface PresentationConfig {
  camera: {
    shadowMapSize: number;
  };
  look: ToonLookConfig;
  environment: {
    props: EnvironmentPropConfig[];
  };
  models: {
    asteroidVariants: string[];
  };
  audio: {
    musicFadeSeconds: number;
    loopFadeSeconds: number;
    beamLoopGain: number;
    thrustLoopGain: number;
    thrustMinSpeedRatio: number;
    thrustFullSpeedRatio: number;
  };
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
  progression: ProgressionConfig;
  economy: {
    startingCredits: number;
  };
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
  presentation: PresentationConfig;
}
