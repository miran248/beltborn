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
  economy: {
    startingCredits: number;
  };
  upgrades: UpgradeDef[];
  input: {
    gamepadDeadzone: number;
    mouseMoveThreshold: number;
  };
  story: StoryConfig;
}
