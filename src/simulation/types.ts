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

export type CharacterId = 'nine' | 'marrow' | 'vess';

export interface ToonLookConfig {
  background: string;
  sectorPlate: string;
  sectorPlateRim: string;
  sectorPlateTints: [string, string, string, string];
  ink: string;
  starColor: string;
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
  asteroidFlash: string;
  flashWhite: string;
  gateOpen: string;
  gateLocked: string;
  hazardStorm: string;
  hazardDebris: string;
}

export interface EnvironmentPropConfig {
  model: string;
  x: number;
  y: number;
  size: number;
  rotationDegrees: number;
}

export interface PresentationConfig {
  camera: {
    tiltDegrees: number;
    heightHeadroom: number;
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
  economy: {
    startingCredits: number;
  };
  upgrades: UpgradeDef[];
  input: {
    gamepadDeadzone: number;
    mouseMoveThreshold: number;
  };
  presentation: PresentationConfig;
}
