import type {
  AsteroidSlot,
  CommodityDef,
  GameConfig,
  GateDef,
  HazardsConfig,
  ProgressionConfig,
  RecipeDef,
  ScanTargetDef,
  SectorDef,
  SectorTheme,
} from './simulation/types';
import type { StoryConfig } from './simulation/story';
import { PORTRAIT_ASSETS, assetUrl } from './presentation/assets';

function cloneSlots(slots: AsteroidSlot[]): AsteroidSlot[] {
  return slots.map((slot) => ({ ...slot }));
}

function cloneGates(gates: GateDef[]): GateDef[] {
  return gates.map((gate) => ({ ...gate }));
}

function cloneScanTargets(targets: ScanTargetDef[]): ScanTargetDef[] {
  return targets.map((target) => ({ ...target }));
}

function cloneHazards(hazards: HazardsConfig): HazardsConfig {
  return {
    driftingRocks: hazards.driftingRocks.map((rock) => ({ ...rock })),
    debrisFields: hazards.debrisFields.map((field) => ({ ...field })),
    ionStorms: hazards.ionStorms.map((storm) => ({ ...storm })),
  };
}

const GOODS: CommodityDef[] = [
  {
    id: 'refined-ingot',
    name: 'Refined ingot',
    pricePerUnit: 18,
    storyItemId: 'ingot',
  },
  { id: 'alloy', name: 'Alloy', pricePerUnit: 90 },
  { id: 'catalyst', name: 'Catalyst', pricePerUnit: 80 },
  { id: 'hull-panel', name: 'Hull panel', pricePerUnit: 130 },
];

const RECIPES: RecipeDef[] = [
  {
    id: 'refined-ingot',
    name: 'Refined ingot',
    description: 'Smelt 2 raw ore of any type into 1 refined ingot.',
    tier: 1,
    ingredients: [{ kind: 'any-ore', count: 2 }],
    output: { itemId: 'refined-ingot', count: 1 },
    creditFee: 2,
  },
  {
    id: 'alloy',
    name: 'Alloy',
    description: 'Combine 3 refined ingots into 1 alloy.',
    tier: 2,
    ingredients: [{ kind: 'item', itemId: 'refined-ingot', count: 3 }],
    output: { itemId: 'alloy', count: 1 },
    creditFee: 4,
  },
  {
    id: 'catalyst',
    name: 'Catalyst',
    description: 'Refine 2 ingots with 1 raw ore into 1 catalyst.',
    tier: 2,
    ingredients: [
      { kind: 'item', itemId: 'refined-ingot', count: 2 },
      { kind: 'any-ore', count: 1 },
    ],
    output: { itemId: 'catalyst', count: 1 },
    creditFee: 3,
  },
  {
    id: 'hull-panel',
    name: 'Hull panel',
    description: 'Forge 4 refined ingots into 1 hull panel.',
    tier: 2,
    ingredients: [{ kind: 'item', itemId: 'refined-ingot', count: 4 }],
    output: { itemId: 'hull-panel', count: 1 },
    creditFee: 5,
  },
];

// Per-sector hazards live in each SectorDef. Slow drifting rocks, one debris
// field and one cycling ion storm per sector, placed clear of stations, spawns,
// gates and the inner ring so each sector stays navigable.
const HOME_HAZARDS: HazardsConfig = {
  driftingRocks: [
    { id: 'home-rock-a', x: 420, y: 980, radius: 28, vx: 24, vy: 0, damage: 18 },
    { id: 'home-rock-b', x: 1660, y: 980, radius: 26, vx: -18, vy: 6, damage: 14 },
    { id: 'home-rock-c', x: 1760, y: 150, radius: 22, vx: 8, vy: 5, damage: 10 },
  ],
  debrisFields: [
    { id: 'home-debris-a', x: 620, y: 150, radius: 120, damagePerSecond: 8 },
  ],
  ionStorms: [
    {
      id: 'home-storm-a',
      x: 1640,
      y: 820,
      radius: 170,
      damagePerSecond: 12,
      activeDuration: 4,
      calmDuration: 4,
      phaseOffset: 0,
    },
  ],
};

const INNER_RIM_HAZARDS: HazardsConfig = {
  driftingRocks: [
    { id: 'inner-rock-a', x: 1200, y: 1050, radius: 30, vx: -20, vy: 0, damage: 18 },
    { id: 'inner-rock-b', x: 420, y: 1050, radius: 26, vx: 12, vy: 0, damage: 15 },
  ],
  debrisFields: [
    { id: 'inner-debris-a', x: 1500, y: 1080, radius: 130, damagePerSecond: 10 },
  ],
  ionStorms: [
    {
      id: 'inner-storm-a',
      x: 1050,
      y: 180,
      radius: 160,
      damagePerSecond: 12,
      activeDuration: 5,
      calmDuration: 5,
      phaseOffset: 1,
    },
  ],
};

const DEEP_FIELD_HAZARDS: HazardsConfig = {
  driftingRocks: [
    { id: 'deep-rock-a', x: 600, y: 1100, radius: 32, vx: 18, vy: 0, damage: 20 },
    { id: 'deep-rock-b', x: 1900, y: 1100, radius: 26, vx: -14, vy: 0, damage: 16 },
  ],
  debrisFields: [
    { id: 'deep-debris-a', x: 500, y: 280, radius: 130, damagePerSecond: 10 },
  ],
  ionStorms: [
    {
      id: 'deep-storm-a',
      x: 1750,
      y: 280,
      radius: 160,
      damagePerSecond: 14,
      activeDuration: 5,
      calmDuration: 5,
      phaseOffset: 2,
    },
  ],
};

const SEALED_CLAIM_HAZARDS: HazardsConfig = {
  driftingRocks: [
    { id: 'sealed-rock-a', x: 400, y: 150, radius: 26, vx: 16, vy: 0, damage: 22 },
    { id: 'sealed-rock-b', x: 1600, y: 1050, radius: 30, vx: -18, vy: 0, damage: 18 },
  ],
  debrisFields: [
    { id: 'sealed-debris-a', x: 1500, y: 160, radius: 130, damagePerSecond: 12 },
  ],
  ionStorms: [
    {
      id: 'sealed-storm-a',
      x: 300,
      y: 1000,
      radius: 160,
      damagePerSecond: 14,
      activeDuration: 4,
      calmDuration: 5,
      phaseOffset: 3,
    },
  ],
};

const HOME_SLOTS: AsteroidSlot[] = [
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

const progression: ProgressionConfig = {
  xp: {
    missionComplete: 120,
    miningPerOre: 1,
    craftingPerItem: 5,
  },
  xpThresholds: [0, 100, 250, 450, 700, 1000, 1350, 1750, 2200, 2700],
  skillPointsPerLevel: 1,
  startingSkillPoints: 0,
  respec: {
    baseCost: 50,
    costPerPoint: 10,
  },
  branches: [
    { id: 'ship', name: 'Ship' },
    { id: 'tool', name: 'Tool' },
    { id: 'trade', name: 'Trade' },
  ],
  nodes: [
    // Ship: handling, hull, cargo.
    {
      id: 'expanded-hold',
      branch: 'ship',
      name: 'Expanded hold',
      description: 'Adds +20 cargo capacity per rank.',
      tier: 1,
      requiredLevel: 1,
      maxRank: 2,
      requires: null,
      pointCostPerRank: 1,
      effect: [{ stat: 'cargoCapacity', add: 20 }],
    },
    {
      id: 'thruster-tuning',
      branch: 'ship',
      name: 'Thruster tuning',
      description: 'Increases thrust acceleration by 12% per rank.',
      tier: 1,
      requiredLevel: 1,
      maxRank: 2,
      requires: null,
      pointCostPerRank: 1,
      effect: [{ stat: 'thrustAcceleration', multiplier: 1.12 }],
    },
    {
      id: 'hull-plating',
      branch: 'ship',
      name: 'Hull plating',
      description: 'Adds +25 maximum hull per rank.',
      tier: 1,
      requiredLevel: 1,
      maxRank: 2,
      requires: null,
      pointCostPerRank: 1,
      effect: [{ stat: 'hullMax', add: 25 }],
    },
    {
      id: 'vector-thrusters',
      branch: 'ship',
      name: 'Vector thrusters',
      description: 'Increases top speed by 10% per rank.',
      tier: 2,
      requiredLevel: 3,
      maxRank: 2,
      requires: 'thruster-tuning',
      pointCostPerRank: 1,
      effect: [{ stat: 'maxSpeed', multiplier: 1.1 }],
    },
    {
      id: 'bulk-hold',
      branch: 'ship',
      name: 'Bulk hold',
      description: 'Adds a further +20 cargo capacity per rank.',
      tier: 2,
      requiredLevel: 3,
      maxRank: 2,
      requires: 'expanded-hold',
      pointCostPerRank: 1,
      effect: [{ stat: 'cargoCapacity', add: 20 }],
    },
    {
      id: 'ablative-layer',
      branch: 'ship',
      name: 'Ablative layer',
      description: 'Multiplies maximum hull by 1.2 per rank.',
      tier: 3,
      requiredLevel: 6,
      maxRank: 2,
      requires: 'hull-plating',
      pointCostPerRank: 1,
      effect: [{ stat: 'hullMax', multiplier: 1.2 }],
    },
    // Tool: mining range, arc and rate.
    {
      id: 'improved-mining-laser',
      branch: 'tool',
      name: 'Improved mining laser',
      description: 'Adds +4 mining rate per rank (doubles the starter rate at rank 1).',
      tier: 1,
      requiredLevel: 1,
      maxRank: 2,
      requires: null,
      pointCostPerRank: 1,
      effect: [{ stat: 'miningRate', add: 4 }],
    },
    {
      id: 'extended-focus',
      branch: 'tool',
      name: 'Extended focus',
      description: 'Adds +25 mining range per rank.',
      tier: 1,
      requiredLevel: 1,
      maxRank: 3,
      requires: null,
      pointCostPerRank: 1,
      effect: [{ stat: 'miningRange', add: 25 }],
    },
    {
      id: 'wide-beam',
      branch: 'tool',
      name: 'Wide beam',
      description: 'Widens the mining arc by 8 degrees per rank.',
      tier: 1,
      requiredLevel: 1,
      maxRank: 3,
      requires: null,
      pointCostPerRank: 1,
      effect: [{ stat: 'miningArcDegrees', add: 8 }],
    },
    {
      id: 'focused-emitter',
      branch: 'tool',
      name: 'Focused emitter',
      description: 'Multiplies mining rate by 1.25 per rank.',
      tier: 2,
      requiredLevel: 3,
      maxRank: 2,
      requires: 'improved-mining-laser',
      pointCostPerRank: 1,
      effect: [{ stat: 'miningRate', multiplier: 1.25 }],
    },
    {
      id: 'deep-prospector',
      branch: 'tool',
      name: 'Deep prospector',
      description: 'Adds a further +40 mining range per rank.',
      tier: 2,
      requiredLevel: 3,
      maxRank: 2,
      requires: 'extended-focus',
      pointCostPerRank: 1,
      effect: [{ stat: 'miningRange', add: 40 }],
    },
    {
      id: 'sweeping-array',
      branch: 'tool',
      name: 'Sweeping array',
      description: 'Widens the mining arc by a further 12 degrees per rank.',
      tier: 3,
      requiredLevel: 6,
      maxRank: 2,
      requires: 'wide-beam',
      pointCostPerRank: 1,
      effect: [{ stat: 'miningArcDegrees', add: 12 }],
    },
    // Trade: prices, refinery yield, contracts.
    {
      id: 'market-contacts',
      branch: 'trade',
      name: 'Market contacts',
      description: 'Increases ore sale prices by 8% per rank.',
      tier: 1,
      requiredLevel: 1,
      maxRank: 3,
      requires: null,
      pointCostPerRank: 1,
      effect: [{ stat: 'sellPriceMultiplier', multiplier: 1.08 }],
    },
    {
      id: 'refinery-tuning',
      branch: 'trade',
      name: 'Refinery tuning',
      description: 'Increases refinery yield by 10% per rank.',
      tier: 1,
      requiredLevel: 1,
      maxRank: 3,
      requires: null,
      pointCostPerRank: 1,
      effect: [{ stat: 'refineryYield', add: 0.1 }],
    },
    {
      id: 'contract-broker',
      branch: 'trade',
      name: 'Contract broker',
      description: 'Increases mission credit rewards by 10% per rank.',
      tier: 1,
      requiredLevel: 1,
      maxRank: 3,
      requires: null,
      pointCostPerRank: 1,
      effect: [{ stat: 'contractRewardMultiplier', multiplier: 1.1 }],
    },
    {
      id: 'premium-buyers',
      branch: 'trade',
      name: 'Premium buyers',
      description: 'Increases ore sale prices by a further 5% per rank.',
      tier: 2,
      requiredLevel: 3,
      maxRank: 2,
      requires: 'market-contacts',
      pointCostPerRank: 1,
      effect: [{ stat: 'sellPriceMultiplier', multiplier: 1.05 }],
    },
    {
      id: 'yield-catalysts',
      branch: 'trade',
      name: 'Yield catalysts',
      description: 'Increases refinery yield by a further 15% per rank.',
      tier: 2,
      requiredLevel: 3,
      maxRank: 2,
      requires: 'refinery-tuning',
      pointCostPerRank: 1,
      effect: [{ stat: 'refineryYield', add: 0.15 }],
    },
    {
      id: 'broker-network',
      branch: 'trade',
      name: 'Broker network',
      description: 'Increases mission credit rewards by a further 15% per rank.',
      tier: 3,
      requiredLevel: 6,
      maxRank: 2,
      requires: 'contract-broker',
      pointCostPerRank: 1,
      effect: [{ stat: 'contractRewardMultiplier', multiplier: 1.15 }],
    },
  ],
};
const INNER_RIM_SLOTS: AsteroidSlot[] = [
  { id: 0, x: 1420, y: 360, radius: 44 },
  { id: 1, x: 1630, y: 540, radius: 38 },
  { id: 2, x: 1700, y: 820, radius: 46 },
  { id: 3, x: 1430, y: 1030, radius: 40 },
  { id: 4, x: 1080, y: 1080, radius: 42 },
  { id: 5, x: 760, y: 940, radius: 38 },
  { id: 6, x: 560, y: 760, radius: 44 },
  { id: 7, x: 470, y: 430, radius: 40 },
  { id: 8, x: 720, y: 260, radius: 36 },
  { id: 9, x: 1020, y: 200, radius: 42 },
  { id: 10, x: 1300, y: 180, radius: 34 },
  { id: 11, x: 860, y: 560, radius: 32 },
];

const DEEP_FIELD_SLOTS: AsteroidSlot[] = [
  { id: 0, x: 1520, y: 330, radius: 46 },
  { id: 1, x: 1760, y: 520, radius: 40 },
  { id: 2, x: 1880, y: 860, radius: 48 },
  { id: 3, x: 1620, y: 1060, radius: 42 },
  { id: 4, x: 1250, y: 1140, radius: 38 },
  { id: 5, x: 900, y: 1080, radius: 46 },
  { id: 6, x: 620, y: 900, radius: 40 },
  { id: 7, x: 480, y: 620, radius: 38 },
  { id: 8, x: 620, y: 360, radius: 44 },
  { id: 9, x: 940, y: 200, radius: 40 },
  { id: 10, x: 1280, y: 180, radius: 46 },
  { id: 11, x: 1600, y: 220, radius: 34 },
  { id: 12, x: 1480, y: 700, radius: 30 },
];

const SEALED_CLAIM_SLOTS: AsteroidSlot[] = [
  { id: 0, x: 1360, y: 330, radius: 48 },
  { id: 1, x: 1580, y: 520, radius: 40 },
  { id: 2, x: 1640, y: 820, radius: 44 },
  { id: 3, x: 1340, y: 1000, radius: 40 },
  { id: 4, x: 1000, y: 1060, radius: 46 },
  { id: 5, x: 680, y: 980, radius: 38 },
  { id: 6, x: 440, y: 760, radius: 44 },
  { id: 7, x: 360, y: 420, radius: 40 },
  { id: 8, x: 650, y: 240, radius: 46 },
  { id: 9, x: 1000, y: 180, radius: 34 },
  { id: 10, x: 1220, y: 580, radius: 30 },
];

// Story scan targets live per sector. Each id matches a scan objective targetId
// in createStoryConfig(); positions stay clear of the station, dock radius,
// asteroid slots and gate rings so scanning never competes with docking or travel.
const HOME_SCAN_TARGETS: ScanTargetDef[] = [
  {
    id: 'founders-plaque',
    label: "Founders' plaque",
    x: 1160,
    y: 760,
    radius: 90,
  },
];

const INNER_RIM_SCAN_TARGETS: ScanTargetDef[] = [
  {
    id: 'vess-beacon',
    label: "Vess's beacon",
    x: 1520,
    y: 780,
    radius: 90,
  },
  {
    id: 'derelict-log-1',
    label: 'Derelict log shard 1',
    x: 1180,
    y: 880,
    radius: 90,
  },
  {
    id: 'derelict-log-2',
    label: 'Derelict log shard 2',
    x: 640,
    y: 520,
    radius: 90,
  },
  {
    id: 'vess-transponder',
    label: "Vess's transponder",
    x: 360,
    y: 680,
    radius: 90,
  },
];

const DEEP_FIELD_SCAN_TARGETS: ScanTargetDef[] = [
  {
    id: 'deep-relay-1',
    label: 'Deep field relay fragment 1',
    x: 1160,
    y: 900,
    radius: 90,
  },
  {
    id: 'deep-relay-2',
    label: 'Deep field relay fragment 2',
    x: 1000,
    y: 420,
    radius: 90,
  },
];

const SEALED_CLAIM_SCAN_TARGETS: ScanTargetDef[] = [
  {
    id: 'claim-core',
    label: "Claim's core ledger",
    x: 840,
    y: 420,
    radius: 90,
  },
];

const HOME_THEME: SectorTheme = {
  background: 0x05070d,
  asteroidFill: 0x3b4350,
  asteroidOutline: 0x8b96a8,
  asteroidFlash: 0xd6e8ff,
  stationColor: 0xe7c77d,
  stationAccent: 0x9b8552,
  gateColor: 0x7df9ff,
  gateLockedColor: 0xb35c5c,
  starColor: 0x9fb4d8,
};

const INNER_RIM_THEME: SectorTheme = {
  background: 0x100b08,
  asteroidFill: 0x5a4335,
  asteroidOutline: 0xb08b6a,
  asteroidFlash: 0xffe0b8,
  stationColor: 0xf0b06a,
  stationAccent: 0xa4764b,
  gateColor: 0x8dffc4,
  gateLockedColor: 0xc05a4a,
  starColor: 0xe0c3a0,
};

const DEEP_FIELD_THEME: SectorTheme = {
  background: 0x040a14,
  asteroidFill: 0x273a5e,
  asteroidOutline: 0x6f8fc4,
  asteroidFlash: 0xcfe6ff,
  stationColor: 0x9cc9ff,
  stationAccent: 0x5c7fb5,
  gateColor: 0x7df9ff,
  gateLockedColor: 0xc05a4a,
  starColor: 0x8fb4ff,
};

const SEALED_CLAIM_THEME: SectorTheme = {
  background: 0x0a0712,
  asteroidFill: 0x3f2f5a,
  asteroidOutline: 0x9a7ed0,
  asteroidFlash: 0xf0d8ff,
  stationColor: 0xd8b4ff,
  stationAccent: 0x7d5fa8,
  gateColor: 0xc8a6ff,
  gateLockedColor: 0xd05a8a,
  starColor: 0xc3b4e8,
};

function createSectors(): SectorDef[] {
  return [
    {
      id: 'home-belt',
      name: 'Home Belt',
      width: 2000,
      height: 1200,
      spawn: { x: 820, y: 600 },
      station: {
        id: 'belt-station',
        name: 'Belt Station 9',
        x: 1000,
        y: 600,
        radius: 55,
        dockRadius: 120,
      },
      asteroids: {
        slots: cloneSlots(HOME_SLOTS),
        oreTypeId: 'ore',
        orePerAsteroid: 10,
        respawnDelay: 10,
      },
      gates: cloneGates([
        {
          id: 'home-inner-gate',
          name: 'Rim Gate',
          x: 1760,
          y: 600,
          radius: 70,
          destinationSectorId: 'inner-rim',
          requiredChapter: 1,
        },
      ]),
      scanTargets: cloneScanTargets(HOME_SCAN_TARGETS),
      hazards: cloneHazards(HOME_HAZARDS),
      theme: { ...HOME_THEME },
    },
    {
      id: 'inner-rim',
      name: 'Inner Rim',
      width: 2200,
      height: 1250,
      spawn: { x: 920, y: 625 },
      station: {
        id: 'inner-rim-outpost',
        name: 'Inner Rim Outpost',
        x: 1100,
        y: 625,
        radius: 55,
        dockRadius: 120,
      },
      asteroids: {
        slots: cloneSlots(INNER_RIM_SLOTS),
        oreTypeId: 'rimstone',
        orePerAsteroid: 10,
        respawnDelay: 10,
      },
      gates: cloneGates([
        {
          id: 'inner-home-gate',
          name: 'Home Gate',
          x: 200,
          y: 625,
          radius: 70,
          destinationSectorId: 'home-belt',
          requiredChapter: 0,
        },
        {
          id: 'inner-deep-gate',
          name: 'Deep Gate',
          x: 2000,
          y: 625,
          radius: 70,
          destinationSectorId: 'deep-field',
          requiredChapter: 2,
        },
      ]),
      scanTargets: cloneScanTargets(INNER_RIM_SCAN_TARGETS),
      hazards: cloneHazards(INNER_RIM_HAZARDS),
      theme: { ...INNER_RIM_THEME },
    },
    {
      id: 'deep-field',
      name: 'Deep Field',
      width: 2400,
      height: 1300,
      spawn: { x: 1040, y: 650 },
      station: {
        id: 'deep-field-relay',
        name: 'Deep Field Relay',
        x: 1200,
        y: 650,
        radius: 55,
        dockRadius: 120,
      },
      asteroids: {
        slots: cloneSlots(DEEP_FIELD_SLOTS),
        oreTypeId: 'deep-cobalt',
        orePerAsteroid: 10,
        respawnDelay: 10,
      },
      gates: cloneGates([
        {
          id: 'deep-inner-gate',
          name: 'Inner Gate',
          x: 220,
          y: 650,
          radius: 70,
          destinationSectorId: 'inner-rim',
          requiredChapter: 0,
        },
        {
          id: 'deep-sealed-gate',
          name: 'Claim Gate',
          x: 2180,
          y: 650,
          radius: 70,
          destinationSectorId: 'sealed-claim',
          requiredChapter: 3,
        },
      ]),
      scanTargets: cloneScanTargets(DEEP_FIELD_SCAN_TARGETS),
      hazards: cloneHazards(DEEP_FIELD_HAZARDS),
      theme: { ...DEEP_FIELD_THEME },
    },
    {
      id: 'sealed-claim',
      name: 'The Sealed Claim',
      width: 2100,
      height: 1200,
      spawn: { x: 900, y: 600 },
      station: {
        id: 'sealed-claim-station',
        name: 'Sealed Claim Station',
        x: 1050,
        y: 600,
        radius: 55,
        dockRadius: 120,
      },
      asteroids: {
        slots: cloneSlots(SEALED_CLAIM_SLOTS),
        oreTypeId: 'voidglass',
        orePerAsteroid: 10,
        respawnDelay: 10,
      },
      gates: cloneGates([
        {
          id: 'sealed-deep-gate',
          name: 'Return Gate',
          x: 1900,
          y: 600,
          radius: 70,
          destinationSectorId: 'deep-field',
          requiredChapter: 0,
        },
      ]),
      scanTargets: cloneScanTargets(SEALED_CLAIM_SCAN_TARGETS),
      hazards: cloneHazards(SEALED_CLAIM_HAZARDS),
      theme: { ...SEALED_CLAIM_THEME },
    },
  ];
}

function createStoryConfig(): StoryConfig {
  return {
    speakers: [
      // Speaker portraits come from the asset manifest and resolve against the
      // Vite base (e.g. /portraits/... locally, /beltborn/portraits/... on Pages).
      ...PORTRAIT_ASSETS.map((portrait) => ({
        id: portrait.id,
        name: portrait.name,
        portrait: assetUrl(portrait.path),
      })),
      { id: 'log', name: "Previous owner's log" },
    ],
    gateIds: ['inner-rim', 'deep-field', 'sealed-claim'],
    itemNames: {
      ore: 'raw ore',
      rimstone: 'rimstone',
      'deep-cobalt': 'deep cobalt',
      voidglass: 'voidglass',
      ingot: 'refined ingot',
      alloy: 'alloy',
      catalyst: 'catalyst',
      'hull-panel': 'hull panel',
    },
    timing: {
      transmissionLineSeconds: 4.5,
    },
    chapters: [
      {
        id: 'chapter-1',
        number: 1,
        title: 'Wake the Belt',
        unlockGateIds: ['inner-rim'],
        outro: [
          {
            speaker: 'nine',
            text: "Scan logged: 'For the claim that keeps its promises.' I don't remember installing that plaque.",
          },
          {
            speaker: 'marrow',
            text: 'Inner rim gate is open. Try not to spend my credits on rocks.',
          },
        ],
      },
      {
        id: 'chapter-2',
        number: 2,
        title: 'Outer Sectors',
        unlockGateIds: ['deep-field'],
        outro: [
          {
            speaker: 'vess',
            text: 'Deep field relay is the last stop before the sealed claim. Whoever is sealing the belt reroutes cargo through it.',
          },
          {
            speaker: 'marrow',
            text: 'Deep field gate unlocked. The Consortium is asking questions. Do not answer them.',
          },
        ],
      },
      {
        id: 'chapter-3',
        number: 3,
        title: 'The Sealed Claim',
        unlockGateIds: ['sealed-claim'],
      },
    ],
    missions: [
      {
        id: 'm01',
        chapterId: 'chapter-1',
        title: 'Wake-Up Call',
        speaker: 'nine',
        transmission: [
          {
            speaker: 'nine',
            text: 'Berth Nine, ship online. Good morning, miner. Or evening. Time is a little loose out here.',
          },
          {
            speaker: 'nine',
            text: "The claim is decommissioned, the reactor is sulking, and the broker wants a word. Let's prove the old rig still bites — mine six units of raw ore.",
          },
        ],
        objectives: [
          {
            id: 'mine-ore',
            verb: 'mine',
            oreTypeId: 'ore',
            amount: 6,
            description: 'Mine 6 units of raw ore',
          },
        ],
        rewards: { credits: 40, xp: 30 },
        completionLines: [
          {
            speaker: 'nine',
            text: 'Six units and no explosions. I call that a roaring success.',
          },
        ],
      },
      {
        id: 'm02',
        chapterId: 'chapter-1',
        title: "Broker's Due",
        speaker: 'marrow',
        transmission: [
          {
            speaker: 'marrow',
            text: "I'm Marrow. I hold the paper on your berth and most of your air.",
          },
          {
            speaker: 'marrow',
            text: 'Dock at Belt Station 9 and sell me six units of raw ore. Consider it a first installment on my patience.',
          },
        ],
        objectives: [
          {
            id: 'deliver-ore',
            verb: 'deliver',
            itemId: 'ore',
            amount: 6,
            description: 'Deliver 6 units of raw ore to the station',
          },
        ],
        rewards: { credits: 60, xp: 35 },
        completionLines: [
          {
            speaker: 'marrow',
            text: 'Huh. You actually pay. Mark the calendar.',
          },
        ],
      },
      {
        id: 'm03',
        chapterId: 'chapter-1',
        title: 'Feed the Furnace',
        speaker: 'nine',
        transmission: [
          {
            speaker: 'nine',
            text: "Marrow's order book wants shiny things, not rocks. The refinery is still warm.",
          },
          {
            speaker: 'nine',
            text: 'Turn two refined ingots into the station hopper. The assay office counts them as delivered.',
          },
        ],
        objectives: [
          {
            id: 'deliver-ingots',
            verb: 'deliver',
            itemId: 'ingot',
            amount: 2,
            description: 'Deliver 2 refined ingots',
          },
        ],
        rewards: { credits: 80, xp: 40 },
        completionLines: [
          {
            speaker: 'nine',
            text: "Ingots accepted. The furnace coughs, but it's a happy cough.",
          },
        ],
      },
      {
        id: 'm04',
        chapterId: 'chapter-1',
        title: 'First Order',
        speaker: 'marrow',
        transmission: [
          {
            speaker: 'marrow',
            text: 'A buyer in the inner rim wants one alloy sample before they trust a decommissioned berth.',
          },
          {
            speaker: 'marrow',
            text: "Bring one alloy to the order board and dock at Belt Station 9. Don't make me send Vess.",
          },
        ],
        objectives: [
          {
            id: 'dock-station',
            verb: 'dock',
            stationId: 'belt-station',
            amount: 1,
            description: 'Dock at Belt Station 9',
          },
          {
            id: 'deliver-alloy',
            verb: 'deliver',
            itemId: 'alloy',
            amount: 1,
            description: 'Deliver 1 alloy',
          },
        ],
        rewards: { credits: 100, xp: 50 },
        completionLines: [
          {
            speaker: 'marrow',
            text: 'First order filled. Your berth is officially less of a liability. Barely.',
          },
        ],
      },
      {
        id: 'm05',
        chapterId: 'chapter-1',
        title: 'The Old Berth',
        speaker: 'nine',
        transmission: [
          {
            speaker: 'nine',
            text: 'One more thing before the outer gates open. The previous owner left a plaque on the old berth.',
          },
          {
            speaker: 'nine',
            text: "Scan the founders' plaque, then dock. I want to know whose ghost I've been dusting around.",
          },
        ],
        objectives: [
          {
            id: 'scan-plaque',
            verb: 'scan',
            targetId: 'founders-plaque',
            amount: 1,
            description: "Scan the previous owner's plaque",
          },
          {
            id: 'dock-station',
            verb: 'dock',
            stationId: 'belt-station',
            amount: 1,
            description: 'Dock at Belt Station 9',
          },
        ],
        rewards: { credits: 120, xp: 60 },
      },
      {
        id: 'm06',
        chapterId: 'chapter-2',
        title: 'Inner Rim Run',
        speaker: 'marrow',
        transmission: [
          {
            speaker: 'marrow',
            text: 'Inner rim gate is open. Rimstone runs deep and pays better than dirt.',
          },
          {
            speaker: 'marrow',
            text: 'Fly through, mine eight units of rimstone, and come back richer.',
          },
        ],
        objectives: [
          {
            id: 'travel-inner-rim',
            verb: 'travel',
            sectorId: 'inner-rim',
            amount: 1,
            description: 'Travel to the inner rim',
          },
          {
            id: 'mine-rimstone',
            verb: 'mine',
            oreTypeId: 'rimstone',
            amount: 8,
            description: 'Mine 8 units of rimstone',
          },
        ],
        rewards: { credits: 150, xp: 70 },
        completionLines: [
          {
            speaker: 'nine',
            text: "Rimstone signature confirmed. You're in the outer rim now.",
          },
        ],
      },
      {
        id: 'm07',
        chapterId: 'chapter-2',
        title: 'Rival Salvager',
        speaker: 'vess',
        transmission: [
          {
            speaker: 'vess',
            text: "You're the new name on Berth Nine? Cute. I'm Vess. I salvage what the belt forgets.",
          },
          {
            speaker: 'vess',
            text: "There's a beacon of mine in the inner rim. Scan it so I know you're not a claim jumper — then deliver eight rimstone to prove you can pay your way.",
          },
        ],
        objectives: [
          {
            id: 'scan-vess-beacon',
            verb: 'scan',
            targetId: 'vess-beacon',
            amount: 1,
            description: "Scan Vess's beacon",
          },
          {
            id: 'deliver-rimstone',
            verb: 'deliver',
            itemId: 'rimstone',
            amount: 8,
            description: 'Deliver 8 rimstone',
          },
        ],
        rewards: { credits: 180, xp: 80 },
        completionLines: [
          {
            speaker: 'vess',
            text: "Fine. You can read a scanner. Maybe we'll get along. Maybe.",
          },
        ],
      },
      {
        id: 'm08',
        chapterId: 'chapter-2',
        title: 'The Derelict Claim',
        speaker: 'nine',
        transmission: [
          {
            speaker: 'nine',
            text: 'Vess mentioned a derelict in the inner rim — older than my records. Two log shards are still broadcasting.',
          },
          {
            speaker: 'nine',
            text: 'Scan both. I have a bad feeling about the punctuation in that sentence.',
          },
        ],
        objectives: [
          {
            id: 'scan-log-1',
            verb: 'scan',
            targetId: 'derelict-log-1',
            amount: 1,
            description: 'Scan the first derelict log shard',
          },
          {
            id: 'scan-log-2',
            verb: 'scan',
            targetId: 'derelict-log-2',
            amount: 1,
            description: 'Scan the second derelict log shard',
          },
        ],
        rewards: { credits: 200, xp: 90 },
        completionLines: [
          {
            speaker: 'log',
            text: "Log recovered: 'They sealed the claim because it keeps its promises. Do not let them open it.'",
          },
          {
            speaker: 'nine',
            text: "Well. That's not ominous at all.",
          },
        ],
      },
      {
        id: 'm09',
        chapterId: 'chapter-2',
        title: "Marrow's Margin",
        speaker: 'marrow',
        transmission: [
          {
            speaker: 'marrow',
            text: 'I have a station that runs on credit and a miner who runs on stubborn. Catalyst moves fast on the exchange.',
          },
          {
            speaker: 'marrow',
            text: 'Bring one catalyst and six rimstone to the board.',
          },
        ],
        objectives: [
          {
            id: 'deliver-catalyst',
            verb: 'deliver',
            itemId: 'catalyst',
            amount: 1,
            description: 'Deliver 1 catalyst',
          },
          {
            id: 'deliver-rimstone',
            verb: 'deliver',
            itemId: 'rimstone',
            amount: 6,
            description: 'Deliver 6 rimstone',
          },
        ],
        rewards: { credits: 240, xp: 100 },
        completionLines: [
          {
            speaker: 'marrow',
            text: "Margin made. You're learning.",
          },
        ],
      },
      {
        id: 'm10',
        chapterId: 'chapter-2',
        title: 'Sealed Frequencies',
        speaker: 'vess',
        transmission: [
          {
            speaker: 'vess',
            text: "The beacon chirped something odd. Someone's sealing the outer sectors, and it's not the belt authority.",
          },
          {
            speaker: 'vess',
            text: 'Scan my transponder, then dock at Belt Station 9. I will meet you on your station comms.',
          },
        ],
        objectives: [
          {
            id: 'scan-vess-transponder',
            verb: 'scan',
            targetId: 'vess-transponder',
            amount: 1,
            description: "Scan Vess's transponder",
          },
          {
            id: 'dock-station',
            verb: 'dock',
            stationId: 'belt-station',
            amount: 1,
            description: 'Dock at Belt Station 9',
          },
        ],
        rewards: { credits: 280, xp: 110 },
      },
      {
        id: 'm11',
        chapterId: 'chapter-3',
        title: 'Deep Field',
        speaker: 'nine',
        transmission: [
          {
            speaker: 'nine',
            text: "Deep field. Cold, dark, and full of rock that thinks it's a business model.",
          },
          {
            speaker: 'nine',
            text: 'Mine eight units of deep cobalt. And yes, the cobalt is judging you.',
          },
        ],
        objectives: [
          {
            id: 'travel-deep-field',
            verb: 'travel',
            sectorId: 'deep-field',
            amount: 1,
            description: 'Travel to the deep field',
          },
          {
            id: 'mine-cobalt',
            verb: 'mine',
            oreTypeId: 'deep-cobalt',
            amount: 8,
            description: 'Mine 8 units of deep cobalt',
          },
        ],
        rewards: { credits: 300, xp: 120 },
        completionLines: [
          {
            speaker: 'nine',
            text: 'Cobalt secured. The relay should be nearby.',
          },
        ],
      },
      {
        id: 'm12',
        chapterId: 'chapter-3',
        title: 'The Relay',
        speaker: 'nine',
        transmission: [
          {
            speaker: 'nine',
            text: "Two relay fragments are still humming. I'm going to want to hear this.",
          },
          {
            speaker: 'nine',
            text: "Scan them both. Then I'll tell you what the punctuation means.",
          },
        ],
        objectives: [
          {
            id: 'scan-relay-1',
            verb: 'scan',
            targetId: 'deep-relay-1',
            amount: 1,
            description: 'Scan the first deep field relay fragment',
          },
          {
            id: 'scan-relay-2',
            verb: 'scan',
            targetId: 'deep-relay-2',
            amount: 1,
            description: 'Scan the second deep field relay fragment',
          },
        ],
        rewards: { credits: 350, xp: 130 },
        unlockGateIds: ['sealed-claim'],
        completionLines: [
          {
            speaker: 'log',
            text: "Log recovered: 'I sealed the claim to keep the Consortium's debt collectors out. The debt is not the ore. The debt is the signature.'",
          },
          {
            speaker: 'marrow',
            text: "That's enough archaeology. The sealed claim gate is unlocked. Come home.",
          },
        ],
      },
      {
        id: 'm13',
        chapterId: 'chapter-3',
        title: 'Into the Sealed Claim',
        speaker: 'vess',
        transmission: [
          {
            speaker: 'vess',
            text: "The sealed claim gate just cracked. I'm not brave enough to go first.",
          },
          {
            speaker: 'vess',
            text: 'Go through. Voidglass runs there, and so do answers.',
          },
        ],
        objectives: [
          {
            id: 'travel-sealed-claim',
            verb: 'travel',
            sectorId: 'sealed-claim',
            amount: 1,
            description: 'Travel to the sealed claim',
          },
          {
            id: 'mine-voidglass',
            verb: 'mine',
            oreTypeId: 'voidglass',
            amount: 8,
            description: 'Mine 8 units of voidglass',
          },
        ],
        rewards: { credits: 400, xp: 140 },
      },
      {
        id: 'm14',
        chapterId: 'chapter-3',
        title: 'The Truth in the Void',
        speaker: 'nine',
        transmission: [
          {
            speaker: 'nine',
            text: "The claim's core is still awake. It's the previous owner's last ledger.",
          },
          {
            speaker: 'nine',
            text: 'Scan the core and bring six units of voidglass back to the board. The truth has a delivery fee.',
          },
        ],
        objectives: [
          {
            id: 'scan-claim-core',
            verb: 'scan',
            targetId: 'claim-core',
            amount: 1,
            description: "Scan the claim's core ledger",
          },
          {
            id: 'deliver-voidglass',
            verb: 'deliver',
            itemId: 'voidglass',
            amount: 6,
            description: 'Deliver 6 voidglass',
          },
        ],
        rewards: { credits: 450, xp: 150 },
        completionLines: [
          {
            speaker: 'log',
            text: "Log recovered: 'The debt is in Marrow's name, not yours. I hid the claim so it could not be used as collateral. Forgive me.'",
          },
          {
            speaker: 'marrow',
            text: 'That... explains the paperwork. And my blood pressure.',
          },
        ],
      },
      {
        id: 'm15',
        chapterId: 'chapter-3',
        title: 'The Debt',
        speaker: 'marrow',
        transmission: [
          {
            speaker: 'marrow',
            text: 'So the claim is yours, the debt is mine, and the Consortium is furious at both of us. Partnership material.',
          },
          {
            speaker: 'marrow',
            text: 'Build one hull panel from the claim goods and dock at Belt Station 9. I will sign the ledger myself.',
          },
        ],
        objectives: [
          {
            id: 'deliver-hull-panel',
            verb: 'deliver',
            itemId: 'hull-panel',
            amount: 1,
            description: 'Deliver 1 hull panel',
          },
          {
            id: 'dock-station',
            verb: 'dock',
            stationId: 'belt-station',
            amount: 1,
            description: 'Dock at Belt Station 9',
          },
        ],
        rewards: { credits: 600, xp: 200 },
      },
    ],
    sideOrders: [
      {
        id: 'side-ore-quota',
        title: 'Station Ore Quota',
        description: 'Deliver 12 units of raw ore to the station order board.',
        minChapter: 1,
        objective: { verb: 'deliver', itemId: 'ore', amount: 12 },
        rewards: { credits: 90, xp: 20 },
      },
      {
        id: 'side-rimstone-run',
        title: 'Rimstone Run',
        description: 'Deliver 8 units of rimstone to the station order board.',
        minChapter: 2,
        objective: { verb: 'deliver', itemId: 'rimstone', amount: 8 },
        rewards: { credits: 130, xp: 30 },
      },
      {
        id: 'side-voidglass-errand',
        title: 'Voidglass Errand',
        description: 'Deliver 4 units of voidglass to the station order board.',
        minChapter: 3,
        objective: { verb: 'deliver', itemId: 'voidglass', amount: 4 },
        rewards: { credits: 220, xp: 45 },
      },
    ],
    generatedOrders: {
      boardSize: 3,
      items: [
        { verb: 'mine', itemId: 'ore', minAmount: 8, maxAmount: 14, creditsPerUnit: 10, xpPerUnit: 3 },
        { verb: 'deliver', itemId: 'rimstone', minAmount: 4, maxAmount: 10, creditsPerUnit: 16, xpPerUnit: 5 },
        { verb: 'deliver', itemId: 'deep-cobalt', minAmount: 4, maxAmount: 8, creditsPerUnit: 22, xpPerUnit: 7 },
        { verb: 'deliver', itemId: 'voidglass', minAmount: 3, maxAmount: 6, creditsPerUnit: 32, xpPerUnit: 10 },
        { verb: 'deliver', itemId: 'ingot', minAmount: 2, maxAmount: 4, creditsPerUnit: 45, xpPerUnit: 12 },
        { verb: 'deliver', itemId: 'alloy', minAmount: 1, maxAmount: 2, creditsPerUnit: 80, xpPerUnit: 20 },
        { verb: 'deliver', itemId: 'catalyst', minAmount: 1, maxAmount: 2, creditsPerUnit: 75, xpPerUnit: 18 },
        { verb: 'deliver', itemId: 'hull-panel', minAmount: 1, maxAmount: 1, creditsPerUnit: 140, xpPerUnit: 30 },
      ],
    },
    epilogue: [
      {
        speaker: 'nine',
        text: 'Ledger closed. Berth Nine registered to a miner with a questionable ship and excellent taste in inherited debts.',
      },
      {
        speaker: 'marrow',
        text: "We're square. Not friends. Square. Though I will admit the belt looks better with a station that works.",
      },
      {
        speaker: 'vess',
        text: "Don't get sentimental. I will still out-salvage you next season.",
      },
      {
        speaker: 'log',
        text: "Log closed: 'To whoever kept the promise — the belt remembers. Spend it well.'",
      },
      {
        speaker: 'nine',
        text: 'Post-game sandbox active: all gates open, order board spinning new contracts. The stars, as they say, are the limit.',
      },
    ],
  };
}

export function createDefaultConfig(): GameConfig {
  return {
    fixedTimestep: 1 / 60,
    startSectorId: 'home-belt',
    startingChapter: 1,
    sectors: createSectors(),
    view: {
      padding: 60,
      tiltDegrees: 25,
    },
    ship: {
      radius: 12,
      thrustAcceleration: 340,
      drag: 0.55,
      maxSpeed: 240,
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
    oreTypes: [
      { id: 'ore', name: 'Raw ore', pricePerUnit: 5 },
      { id: 'rimstone', name: 'Rimstone', pricePerUnit: 12 },
      { id: 'deep-cobalt', name: 'Deep cobalt', pricePerUnit: 25 },
      { id: 'voidglass', name: 'Voidglass', pricePerUnit: 50 },
    ],
    goods: GOODS.map((good) => ({ ...good })),
    recipes: RECIPES.map((recipe) => ({
      ...recipe,
      ingredients: recipe.ingredients.map((ingredient) => ({ ...ingredient })),
      output: { ...recipe.output },
    })),
    progression: {
      ...progression,
      xp: { ...progression.xp },
      xpThresholds: [...progression.xpThresholds],
      respec: { ...progression.respec },
      branches: progression.branches.map((branch) => ({ ...branch })),
      nodes: progression.nodes.map((node) => ({
        ...node,
        effect: node.effect.map((effect) => ({ ...effect })),
      })),
    },
    economy: {
      startingCredits: 0,
    },
    hull: {
      max: 100,
      repairCostPerUnit: 1,
      towCargoLossFraction: 0.25,
      towRestoredHullFraction: 0.25,
    },
    audio: {
      defaultMusicVolume: 0.6,
      defaultSfxVolume: 0.8,
    },
    input: {
      gamepadDeadzone: 0.25,
      mouseMoveThreshold: 6,
    },
    story: createStoryConfig(),
    presentation: {
      camera: {
        shadowMapSize: 2048,
      },
      look: {
        sectorPlate: '#2f4468',
        sectorPlateRim: '#101a30',
        ink: '#0b1220',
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
        flashWhite: '#ffffff',
        hazardStorm: '#b58cff',
        hazardDebris: '#ffa25c',
        hazardRock: '#b0503a',
        scanMarker: '#ffd166',
        scanMarkerScanned: '#6c7a94',
        flameOuter: '#ffb347',
        flameInner: '#fff3b0',
        effectColors: {
          sparks: ['#7df9ff', '#cfe6ff', '#ffd166'],
          pickup: ['#ffd166', '#f7e2b4', '#7df9ff'],
          debris: ['#d98a62', '#f2a23a', '#f7e2b4', '#2fb6a8', '#ff7a59'],
          thrust: ['#cfe6ff', '#9fd8ff', '#f7e2b4'],
        },
      },
      environment: {
        props: [
          { model: 'satelliteDish_large', xFraction: 0.165, yFraction: 0.25, size: 120, rotationDegrees: 20 },
          { model: 'structure', xFraction: 0.845, yFraction: 0.25, size: 86, rotationDegrees: -15 },
          { model: 'satelliteDish_large', xFraction: 0.165, yFraction: 0.783, size: 110, rotationDegrees: -35 },
          { model: 'rocks_smallA', xFraction: 0.85, yFraction: 0.775, size: 110, rotationDegrees: 40 },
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
        musicFadeSeconds: 1.2,
        loopFadeSeconds: 0.08,
        beamLoopGain: 0.45,
        thrustLoopGain: 0.5,
        thrustMinSpeedRatio: 0.05,
        thrustFullSpeedRatio: 0.7,
      },
    },
  };
}

export const defaultConfig: GameConfig = createDefaultConfig();
