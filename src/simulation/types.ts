import type { StoryConfig } from './story';

export interface Vec2 {
  x: number;
  y: number;
}

export type DeviceKind = 'keyboard' | 'gamepad';

export type UpgradeKind = 'ship' | 'tool';

export type UpgradeStat = 'cargoCapacity' | 'miningRate';

export type CharacterId = 'nine' | 'marrow' | 'vess';

export interface OreType {
  id: string;
  name: string;
  pricePerUnit: number;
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
    masterVolume: number;
    musicVolume: number;
    sfxVolume: number;
    musicFadeSeconds: number;
    loopFadeSeconds: number;
    beamLoopGain: number;
    thrustLoopGain: number;
    thrustMinSpeedRatio: number;
    thrustFullSpeedRatio: number;
    storageKey: string;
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
  economy: {
    startingCredits: number;
  };
  upgrades: UpgradeDef[];
  input: {
    gamepadDeadzone: number;
    mouseMoveThreshold: number;
  };
  story: StoryConfig;
  presentation: PresentationConfig;
}
