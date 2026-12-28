import type { AsteroidSlot, GameConfig } from './simulation/types';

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
    input: {
      gamepadDeadzone: 0.25,
      mouseMoveThreshold: 6,
    },
    presentation: {
      camera: {
        tiltDegrees: 25,
        heightHeadroom: 120,
        shadowMapSize: 2048,
      },
      look: {
        background: '#0b1022',
        sectorPlate: '#2f4468',
        sectorPlateRim: '#101a30',
        sectorPlateTints: ['#2f4468', '#3b5672', '#3d4a6e', '#4a3f6a'],
        ink: '#0b1220',
        starColor: '#cfe6ff',
        skyLight: '#dff1ff',
        groundLight: '#3a4a66',
        sunLight: '#fff1d0',
        sunIntensity: 1.25,
        ambientIntensity: 0.55,
        toonSteps: 3,
        inkThickness: 5.5,
        beamCore: '#7df9ff',
        beamGlow: '#2fd6e8',
        reticle: '#ffd166',
        asteroidFlash: '#ffffff',
        flashWhite: '#ffffff',
        gateOpen: '#7df9ff',
        gateLocked: '#ff7a59',
        hazardStorm: '#b58cff',
        hazardDebris: '#ffa25c',
      },
      environment: {
        props: [
          { model: 'satelliteDish_large', x: 330, y: 300, size: 120, rotationDegrees: 20 },
          { model: 'structure', x: 1690, y: 300, size: 86, rotationDegrees: -15 },
          { model: 'satelliteDish_large', x: 330, y: 940, size: 110, rotationDegrees: -35 },
          { model: 'rocks_smallA', x: 1700, y: 930, size: 110, rotationDegrees: 40 },
        ],
      },
      models: {
        asteroidVariants: [
          'rock_largeA',
          'rock_largeB',
          'rock_crystalsLargeA',
          'rock',
          'meteor_detailed',
          'rock_crystals',
        ],
      },
      audio: {
        masterVolume: 0.8,
        musicVolume: 0.55,
        sfxVolume: 0.8,
        musicFadeSeconds: 1.2,
        loopFadeSeconds: 0.08,
        beamLoopGain: 0.45,
        thrustLoopGain: 0.5,
        thrustMinSpeedRatio: 0.05,
        thrustFullSpeedRatio: 0.7,
        storageKey: 'beltborn.audio.v1',
      },
    },
  };
}

export const defaultConfig: GameConfig = createDefaultConfig();
