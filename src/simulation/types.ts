import type { StoryConfig } from './story';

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

export interface OreType {
  id: string;
  name: string;
  pricePerUnit: number;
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
    hullMax: number;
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
  economy: {
    startingCredits: number;
  };
  progression: ProgressionConfig;
  input: {
    gamepadDeadzone: number;
    mouseMoveThreshold: number;
  };
  story: StoryConfig;
}
