import type {
  AutoSaveTrigger,
  DeviceKind,
  GameConfig,
  GateDef,
  ProgressionState,
  RunState,
  SaveStateSnapshot,
  SectorDef,
  Vec2,
} from './types';
import {
  findGateInRange,
  gateDestination,
  getSector,
  isGateUnlocked,
  isPointInGateRing,
  type ChapterProgress,
} from './world';
import {
  cargoUnits,
  checkRefine,
  evaluateSale,
  type RefineFailure,
} from './refining';
import {
  checkRepair,
  computeTowCargoLoss,
  hullRepairCost,
  isIonStormActive,
  pointInCircle,
  restoredHull,
  type RepairFailure,
} from './hazards';
import {
  StoryState,
  type StoryEvent,
  type StoryRestoreResult,
  type StorySaveData,
  type StorySnapshot,
  type StoryUpdate,
} from './story';

export interface TickInput {
  thrust: Vec2;
  aimDirection: Vec2 | null;
  aimPoint: Vec2 | null;
  mine: boolean;
  interactPressed: boolean;
  cancelPressed: boolean;
  activeDevice: DeviceKind;
}

export interface AsteroidSnapshot {
  id: number;
  x: number;
  y: number;
  radius: number;
  active: boolean;
  integrity: number;
  maxIntegrity: number;
  respawnTimer: number;
  flashTimer: number;
  oreTypeId: string;
}

export interface ShipSnapshot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
}

export interface BeamSnapshot {
  active: boolean;
  targetId: number | null;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

export interface CargoSnapshot {
  used: number;
  capacity: number;
  units: Readonly<Record<string, number>>;
}

export interface StationSnapshot {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  dockRadius: number;
}

export interface HullSnapshot {
  value: number;
  max: number;
}

export interface DriftingRockSnapshot {
  id: string;
  x: number;
  y: number;
  radius: number;
  vx: number;
  vy: number;
  damage: number;
}

export interface DebrisFieldSnapshot {
  id: string;
  x: number;
  y: number;
  radius: number;
  damagePerSecond: number;
}

export interface IonStormSnapshot {
  id: string;
  x: number;
  y: number;
  radius: number;
  damagePerSecond: number;
  active: boolean;
}

export interface HazardsSnapshot {
  driftingRocks: readonly DriftingRockSnapshot[];
  debrisFields: readonly DebrisFieldSnapshot[];
  ionStorms: readonly IonStormSnapshot[];
}

export interface RefineOptionSnapshot {
  recipeId: string;
  available: boolean;
  reason: RefineFailure | null;
}

export interface RepairOptionSnapshot {
  available: boolean;
  cost: number;
  reason: RepairFailure | null;
}

export interface ProgressionSnapshot {
  xp: number;
  level: number;
  skillPoints: number;
  nextLevelXp: number | null;
}

export interface SectorSnapshot {
  id: string;
  name: string;
  width: number;
  height: number;
  oreTypeId: string;
}

export interface GateSnapshot {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  destinationSectorId: string;
  destinationName: string;
  requiredChapter: number;
  unlocked: boolean;
}

export interface GatePromptSnapshot {
  gateId: string;
  destinationSectorId: string;
  destinationName: string;
  requiredChapter: number;
  unlocked: boolean;
}

export type GateTravelFailure =
  | 'docked'
  | 'unknown-gate'
  | 'not-in-gate-range'
  | 'gate-locked';

export type GateTravelResult =
  | { ok: true; sectorId: string }
  | { ok: false; reason: GateTravelFailure };

export interface SimSnapshot {
  time: number;
  ship: ShipSnapshot;
  asteroids: readonly AsteroidSnapshot[];
  sector: SectorSnapshot;
  station: StationSnapshot;
  gates: readonly GateSnapshot[];
  gatePrompt: GatePromptSnapshot | null;
  chapter: number;
  postGame: boolean;
  cargo: CargoSnapshot;
  credits: number;
  ownedUpgrades: Readonly<Record<string, boolean>>;
  miningRate: number;
  docked: boolean;
  canDock: boolean;
  beam: BeamSnapshot;
  aim: Vec2;
  activeDevice: DeviceKind;
  hull: HullSnapshot;
  hazards: HazardsSnapshot;
  towCount: number;
  lastTowCargoLost: Readonly<Record<string, number>>;
  refineOptions: readonly RefineOptionSnapshot[];
  repairOption: RepairOptionSnapshot;
  progression: ProgressionSnapshot;
  objective: string | null;
  save: SaveStateSnapshot;
  story: StorySnapshot | null;
}

export type PurchaseFailure =
  | 'not-docked'
  | 'unknown-upgrade'
  | 'already-owned'
  | 'insufficient-credits';

export type PurchaseResult = { ok: true } | { ok: false; reason: PurchaseFailure };

export type SellResult =
  | { ok: true; units: number; creditsEarned: number }
  | { ok: false; reason: 'not-docked' | 'empty-cargo' };

export type RefineResult = { ok: true } | { ok: false; reason: RefineFailure };

export type RepairResult =
  | { ok: true; repaired: number; cost: number }
  | { ok: false; reason: RepairFailure };

export type OrderResult =
  | { ok: true }
  | { ok: false; reason: 'not-started' | 'not-docked' | 'unavailable' };

interface MutableAsteroid extends AsteroidSnapshot {}

interface MutableRock extends DriftingRockSnapshot {
  touchingShip: boolean;
}

function normalizeAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export class Simulation {
  private readonly config: GameConfig;
  private time = 0;
  private ship: ShipSnapshot;
  private asteroids: MutableAsteroid[];
  private currentSector: SectorDef;
  private chapter: number;
  private postGame = false;
  private rocks: MutableRock[] = [];
  private debrisFields: DebrisFieldSnapshot[] = [];
  private ionStorms: Array<{
    id: string;
    x: number;
    y: number;
    radius: number;
    damagePerSecond: number;
    activeDuration: number;
    calmDuration: number;
    phaseOffset: number;
  }> = [];
  private cargo: Record<string, number> = {};
  private cargoCapacity: number;
  private credits: number;
  private ownedUpgrades: Record<string, boolean> = {};
  private miningRate: number;
  private docked = false;
  private hull: number;
  private towCount = 0;
  private lastTowCargoLost: Record<string, number> = {};
  private beam: BeamSnapshot = {
    active: false,
    targetId: null,
    startX: 0,
    startY: 0,
    endX: 0,
    endY: 0,
  };
  private aim: Vec2;
  private activeDevice: DeviceKind = 'keyboard';
  private miningProgress = 0;
  private miningTargetId: number | null = null;
  private story: StoryState | null = null;
  private progression: ProgressionState;
  private autoSaveRevision = 0;
  private lastAutoSaveTrigger: AutoSaveTrigger | null = null;

  constructor(config: GameConfig, initialState?: RunState) {
    this.config = config;
    this.cargoCapacity = config.cargo.capacity;
    this.credits = config.economy.startingCredits;
    this.miningRate = config.mining.baseRate;
    this.hull = config.hull.max;
    this.chapter = config.startingChapter;
    this.currentSector = getSector(config, config.startSectorId);
    this.asteroids = this.buildAsteroids(this.currentSector);
    this.buildHazards(this.currentSector);
    this.progression = {
      xp: 0,
      level: config.progression.startingLevel,
      skillPoints: config.progression.skillPointsAtStart,
      skillRanks: {},
    };
    this.ship = {
      x: this.currentSector.spawn.x,
      y: this.currentSector.spawn.y,
      vx: 0,
      vy: 0,
      angle: 0,
      radius: config.ship.radius,
    };
    this.aim = {
      x: this.ship.x + config.mining.aimReticleDistance,
      y: this.ship.y,
    };
    if (initialState) {
      this.restoreFrom(initialState);
    }
  }

  private restoreFrom(state: RunState): void {
    this.currentSector = getSector(this.config, state.sectorId);
    this.time = state.time;
    this.ship = {
      x: state.ship.x,
      y: state.ship.y,
      vx: state.ship.vx,
      vy: state.ship.vy,
      angle: state.ship.angle,
      radius: this.config.ship.radius,
    };
    const reticleDistance = this.config.mining.aimReticleDistance;
    this.aim = {
      x: this.ship.x + Math.cos(this.ship.angle) * reticleDistance,
      y: this.ship.y + Math.sin(this.ship.angle) * reticleDistance,
    };

    const sector = this.currentSector;
    const savedAsteroids = new Map(
      state.asteroids.map((asteroid) => [asteroid.id, asteroid]),
    );
    this.asteroids = sector.asteroids.slots.map((slot) => {
      const saved = savedAsteroids.get(slot.id);
      if (!saved) {
        return {
          id: slot.id,
          x: slot.x,
          y: slot.y,
          radius: slot.radius,
          active: true,
          integrity: sector.asteroids.orePerAsteroid,
          maxIntegrity: sector.asteroids.orePerAsteroid,
          respawnTimer: 0,
          flashTimer: 0,
          oreTypeId: sector.asteroids.oreTypeId,
        };
      }
      return {
        id: slot.id,
        x: slot.x,
        y: slot.y,
        radius: slot.radius,
        active: saved.active,
        integrity: saved.integrity,
        maxIntegrity: sector.asteroids.orePerAsteroid,
        respawnTimer: saved.respawnTimer,
        flashTimer: saved.flashTimer,
        oreTypeId: sector.asteroids.oreTypeId,
      };
    });

    this.buildHazards(sector);
    const savedRocks = new Map(state.rocks.map((rock) => [rock.id, rock]));
    for (const rock of this.rocks) {
      const saved = savedRocks.get(rock.id);
      if (!saved) continue;
      rock.x = saved.x;
      rock.y = saved.y;
      rock.vx = saved.vx;
      rock.vy = saved.vy;
    }

    this.cargo = { ...state.cargo };
    this.cargoCapacity = state.cargoCapacity;
    this.credits = state.credits;
    this.ownedUpgrades = { ...state.ownedUpgrades };
    this.miningRate = state.miningRate;
    this.progression = {
      xp: state.progression.xp,
      level: state.progression.level,
      skillPoints: state.progression.skillPoints,
      skillRanks: { ...state.progression.skillRanks },
    };
    this.hull = Math.max(
      0,
      Math.min(this.config.hull.max, state.hull.value),
    );
    this.towCount = state.towCount;
    this.lastTowCargoLost = { ...state.lastTowCargoLost };
    this.chapter = state.chapter;
    this.postGame = state.postGame;
    this.story = null;
    if (state.story !== null) {
      const restored = this.restoreStory(state.story);
      if (!restored.ok) {
        throw new Error(`beltborn: invalid story state (${restored.reason})`);
      }
    }
    this.autoSaveRevision = 0;
    this.lastAutoSaveTrigger = null;
    this.docked = false;
    this.beam = {
      active: false,
      targetId: null,
      startX: 0,
      startY: 0,
      endX: 0,
      endY: 0,
    };
    this.miningProgress = 0;
    this.miningTargetId = null;
    for (const rock of this.rocks) {
      rock.touchingShip = false;
    }
  }

  tick(input: TickInput, dt: number): void {
    this.activeDevice = input.activeDevice;

    let interactConsumed = false;
    if (this.story?.hasBlockingDialogue() && input.interactPressed) {
      this.advanceStoryDialogue();
      interactConsumed = true;
    }

    if (this.docked) {
      this.ship.vx = 0;
      this.ship.vy = 0;
      this.clearBeam();
      this.resetMiningProgress();
      if ((input.interactPressed && !interactConsumed) || input.cancelPressed) {
        this.undock();
      }
      return;
    }

    this.updateAim(input);
    this.time += dt;
    this.story?.tick(dt);
    this.updateAsteroidTimers(dt);
    this.updateRocks(dt);
    this.integrateShip(input.thrust, dt);
    this.resolveBoundary();
    this.updateRockContacts();
    this.resolveCollisions();
    this.resolveBoundary();

    if (this.hull <= 0) {
      this.towToStation();
      return;
    }

    if (input.interactPressed && !interactConsumed) {
      if (this.isInDockRange()) {
        this.dock();
        return;
      }
      const gate = findGateInRange(this.currentSector.gates, this.ship);
      if (gate) {
        const result = this.travelThroughGate(gate.id);
        if (result.ok) return;
      }
    }

    this.applyFieldDamage(dt);
    if (this.hull <= 0) {
      this.towToStation();
      return;
    }

    this.updateMining(input.mine, dt);
  }

  sellAll(): SellResult {
    if (!this.docked) {
      return { ok: false, reason: 'not-docked' };
    }
    const sale = evaluateSale(this.config, this.cargo);
    if (sale.units <= 0) {
      return { ok: false, reason: 'empty-cargo' };
    }
    for (const line of sale.lines) {
      this.cargo[line.itemId] = 0;
    }
    this.credits += sale.creditsEarned;
    for (const line of sale.lines) {
      this.recordStoryEvent({
        type: 'deliver',
        itemId: this.storyItemIdFor(line.itemId),
        units: line.count,
      });
    }
    return { ok: true, units: sale.units, creditsEarned: sale.creditsEarned };
  }

  refine(recipeId: string): RefineResult {
    const check = checkRefine(this.config, recipeId, {
      docked: this.docked,
      cargo: this.cargo,
      credits: this.credits,
      cargoCapacity: this.cargoCapacity,
    });
    if (!check.ok) {
      return { ok: false, reason: check.reason };
    }
    const { plan } = check;
    for (const [id, count] of Object.entries(plan.consumed)) {
      this.cargo[id] = Math.max(0, (this.cargo[id] ?? 0) - count);
    }
    this.cargo[plan.outputId] =
      (this.cargo[plan.outputId] ?? 0) + plan.outputCount;
    this.credits -= plan.creditFee;
    return { ok: true };
  }

  repairHull(): RepairResult {
    const check = checkRepair(
      this.config.hull,
      this.hull,
      this.credits,
      this.docked,
    );
    if (!check.ok) {
      return { ok: false, reason: check.reason };
    }
    this.credits -= check.cost;
    this.hull = this.config.hull.max;
    return { ok: true, repaired: check.repaired, cost: check.cost };
  }

  buyUpgrade(id: string): PurchaseResult {
    if (!this.docked) {
      return { ok: false, reason: 'not-docked' };
    }
    const upgrade = this.config.upgrades.find((candidate) => candidate.id === id);
    if (!upgrade) {
      return { ok: false, reason: 'unknown-upgrade' };
    }
    if (this.ownedUpgrades[id] === true) {
      return { ok: false, reason: 'already-owned' };
    }
    if (this.credits < upgrade.cost) {
      return { ok: false, reason: 'insufficient-credits' };
    }
    this.credits -= upgrade.cost;
    this.ownedUpgrades[id] = true;
    switch (upgrade.effect.stat) {
      case 'cargoCapacity':
        this.cargoCapacity += upgrade.effect.add ?? 0;
        break;
      case 'miningRate':
        this.miningRate *= upgrade.effect.multiplier ?? 1;
        break;
    }
    return { ok: true };
  }

  startStory(): void {
    this.story = new StoryState(this.config.story);
  }

  getStorySave(): StorySaveData | null {
    return this.story ? this.story.serialize() : null;
  }

  restoreStory(raw: unknown): StoryRestoreResult {
    const result = StoryState.fromSave(this.config.story, raw);
    if (!result.ok) return result;
    this.story = result.state;
    return result;
  }

  recordStoryEvent(event: StoryEvent): StoryUpdate | null {
    if (!this.story) return null;
    const update = this.story.record(event);
    this.applyStoryUpdate(update);
    return update;
  }

  reportTravel(sectorId: string): StoryUpdate | null {
    return this.recordStoryEvent({ type: 'travel', sectorId });
  }

  reportScan(targetId: string): StoryUpdate | null {
    return this.recordStoryEvent({ type: 'scan', targetId });
  }

  reportDelivery(itemId: string, units: number): StoryUpdate | null {
    if (units <= 0) return null;
    return this.recordStoryEvent({ type: 'deliver', itemId, units });
  }

  advanceStoryDialogue(): boolean {
    if (!this.story || !this.story.hasBlockingDialogue()) return false;
    const update = this.story.advanceMessage();
    this.applyStoryUpdate(update);
    return true;
  }

  acceptSideOrder(id: string): OrderResult {
    if (!this.story) return { ok: false, reason: 'not-started' };
    if (!this.docked) return { ok: false, reason: 'not-docked' };
    if (!this.story.acceptSideOrder(id)) return { ok: false, reason: 'unavailable' };
    return { ok: true };
  }

  acceptGeneratedOrder(id: string): OrderResult {
    if (!this.story) return { ok: false, reason: 'not-started' };
    if (!this.docked) return { ok: false, reason: 'not-docked' };
    if (!this.story.acceptGeneratedOrder(id)) {
      return { ok: false, reason: 'unavailable' };
    }
    return { ok: true };
  }

  undock(): void {
    if (!this.docked) return;
    this.docked = false;
    this.ship.vx = 0;
    this.ship.vy = 0;
    this.clearBeam();
    this.resetMiningProgress();
    this.recordAutoSave('undock');
  }

  getRunState(): RunState {
    return {
      sectorId: this.currentSector.id,
      time: this.time,
      ship: {
        x: this.ship.x,
        y: this.ship.y,
        vx: this.ship.vx,
        vy: this.ship.vy,
        angle: this.ship.angle,
      },
      asteroids: this.asteroids.map((asteroid) => ({
        id: asteroid.id,
        active: asteroid.active,
        integrity: asteroid.integrity,
        respawnTimer: asteroid.respawnTimer,
        flashTimer: asteroid.flashTimer,
      })),
      cargo: { ...this.cargo },
      cargoCapacity: this.cargoCapacity,
      credits: this.credits,
      ownedUpgrades: { ...this.ownedUpgrades },
      miningRate: this.miningRate,
      progression: {
        xp: this.progression.xp,
        level: this.progression.level,
        skillPoints: this.progression.skillPoints,
        skillRanks: { ...this.progression.skillRanks },
      },
      hull: { value: this.hull, max: this.config.hull.max },
      towCount: this.towCount,
      lastTowCargoLost: { ...this.lastTowCargoLost },
      rocks: this.rocks.map((rock) => ({
        id: rock.id,
        x: rock.x,
        y: rock.y,
        vx: rock.vx,
        vy: rock.vy,
      })),
      chapter: this.chapter,
      postGame: this.postGame,
      story: this.story ? this.story.serialize() : null,
    };
  }

  /** Current chapter reached in the run (story drives this through setChapter). */
  setChapter(chapter: number): void {
    this.chapter = Math.max(1, Math.floor(chapter));
  }

  /** Post-game sandbox flag: opens every gate regardless of chapter. */
  setPostGame(enabled: boolean): void {
    this.postGame = enabled;
  }

  /**
   * Travel through a gate ring by id. The ship must sit inside the ring, the run
   * must have unlocked the gate, and travelling rebuilds the destination sector's
   * station and asteroid field from config while carrying ship state over.
   */
  travelThroughGate(gateId: string): GateTravelResult {
    if (this.docked) {
      return { ok: false, reason: 'docked' };
    }
    const gate = this.currentSector.gates.find((candidate) => candidate.id === gateId);
    if (!gate) {
      return { ok: false, reason: 'unknown-gate' };
    }
    if (!isPointInGateRing(gate, this.ship)) {
      return { ok: false, reason: 'not-in-gate-range' };
    }
    if (!this.gateUnlocked(gate)) {
      return { ok: false, reason: 'gate-locked' };
    }
    this.enterSector(gate.destinationSectorId);
    this.recordStoryEvent({
      type: 'travel',
      sectorId: gate.destinationSectorId,
    });
    return { ok: true, sectorId: gate.destinationSectorId };
  }

  getSnapshot(): SimSnapshot {
    const sector = this.currentSector;
    const progress = this.progress();
    const storySnapshot = this.story ? this.story.getSnapshot() : null;
    const refineOptions: RefineOptionSnapshot[] = this.config.recipes.map(
      (recipe) => {
        const check = checkRefine(this.config, recipe.id, {
          docked: this.docked,
          cargo: this.cargo,
          credits: this.credits,
          cargoCapacity: this.cargoCapacity,
        });
        return check.ok
          ? { recipeId: recipe.id, available: true, reason: null }
          : { recipeId: recipe.id, available: false, reason: check.reason };
      },
    );
    const repairCheck = checkRepair(
      this.config.hull,
      this.hull,
      this.credits,
      this.docked,
    );
    const repairOption: RepairOptionSnapshot = repairCheck.ok
      ? { available: true, cost: repairCheck.cost, reason: null }
      : {
          available: false,
          cost: hullRepairCost(this.config.hull, this.hull),
          reason: repairCheck.reason,
        };
    return {
      time: this.time,
      ship: { ...this.ship },
      asteroids: this.asteroids.map((asteroid) => ({ ...asteroid })),
      sector: {
        id: sector.id,
        name: sector.name,
        width: sector.width,
        height: sector.height,
        oreTypeId: sector.asteroids.oreTypeId,
      },
      station: {
        id: sector.station.id,
        name: sector.station.name,
        x: sector.station.x,
        y: sector.station.y,
        radius: sector.station.radius,
        dockRadius: sector.station.dockRadius,
      },
      gates: sector.gates.map((gate) => ({
        id: gate.id,
        name: gate.name,
        x: gate.x,
        y: gate.y,
        radius: gate.radius,
        destinationSectorId: gate.destinationSectorId,
        destinationName: gateDestination(this.config, gate).name,
        requiredChapter: gate.requiredChapter,
        unlocked: this.gateUnlocked(gate, storySnapshot, progress),
      })),
      gatePrompt: this.gatePrompt(storySnapshot, progress),
      chapter: storySnapshot?.chapter?.number ?? this.chapter,
      postGame: storySnapshot?.postGame ?? this.postGame,
      cargo: {
        used: this.cargoUsed(),
        capacity: this.cargoCapacity,
        units: { ...this.cargo },
      },
      credits: this.credits,
      ownedUpgrades: { ...this.ownedUpgrades },
      miningRate: this.miningRate,
      docked: this.docked,
      canDock: this.isInDockRange(),
      beam: { ...this.beam },
      aim: { ...this.aim },
      activeDevice: this.activeDevice,
      hull: { value: this.hull, max: this.config.hull.max },
      hazards: {
        driftingRocks: this.rocks.map((rock) => ({
          id: rock.id,
          x: rock.x,
          y: rock.y,
          radius: rock.radius,
          vx: rock.vx,
          vy: rock.vy,
          damage: rock.damage,
        })),
        debrisFields: this.debrisFields.map((field) => ({ ...field })),
        ionStorms: this.ionStorms.map((storm) => ({
          id: storm.id,
          x: storm.x,
          y: storm.y,
          radius: storm.radius,
          damagePerSecond: storm.damagePerSecond,
          active: isIonStormActive(storm, this.time),
        })),
      },
      towCount: this.towCount,
      lastTowCargoLost: { ...this.lastTowCargoLost },
      refineOptions,
      repairOption,
      progression: {
        xp: this.progression.xp,
        level: this.progression.level,
        skillPoints: this.progression.skillPoints,
        nextLevelXp:
          this.config.progression.xpThresholds[this.progression.level - 1] ?? null,
      },
      objective: this.currentObjective(storySnapshot),
      save: {
        revision: this.autoSaveRevision,
        lastTrigger: this.lastAutoSaveTrigger,
      },
      story: storySnapshot,
    };
  }

  private currentObjective(storySnapshot: StorySnapshot | null): string | null {
    if (!storySnapshot) return null;
    if (storySnapshot.activeMission) {
      const active = storySnapshot.activeMission;
      const pending = active.objectives.find((objective) => !objective.done);
      return pending ? pending.description : active.title;
    }
    if (storySnapshot.phase === 'epilogue') {
      return 'Finish the epilogue dialogue';
    }
    if (storySnapshot.postGame) {
      return 'Post-game contracts at the station order board';
    }
    return null;
  }

  private addXp(amount: number): void {
    if (amount <= 0) return;
    this.progression.xp += amount;
    let level = this.config.progression.startingLevel;
    for (const threshold of this.config.progression.xpThresholds) {
      if (this.progression.xp >= threshold) level += 1;
      else break;
    }
    while (this.progression.level < level) {
      this.progression.level += 1;
      this.progression.skillPoints += this.config.progression.skillPointsPerLevel;
    }
  }

  private recordAutoSave(trigger: AutoSaveTrigger): void {
    this.autoSaveRevision += 1;
    this.lastAutoSaveTrigger = trigger;
  }

  private applyStoryUpdate(update: StoryUpdate): void {
    for (const reward of update.rewards) {
      this.credits += reward.credits;
      this.addXp(reward.xp);
    }
    if (update.completedMissionIds.length > 0) {
      this.recordAutoSave('mission-complete');
    }
  }

  private storyItemIdFor(itemId: string): string {
    const good = this.config.goods.find((candidate) => candidate.id === itemId);
    return good?.storyItemId ?? itemId;
  }

  private progress(): ChapterProgress {
    return { chapter: this.chapter, postGame: this.postGame };
  }

  private gateUnlocked(
    gate: GateDef,
    storySnapshot?: StorySnapshot | null,
    progress = this.progress(),
  ): boolean {
    if (gate.requiredChapter === 0) return true;
    if (this.story) {
      const story = storySnapshot ?? this.story.getSnapshot();
      if (story.postGame) return true;
      return story.unlockedGateIds.includes(gate.destinationSectorId);
    }
    return isGateUnlocked(gate, progress);
  }

  private buildAsteroids(sector: SectorDef): MutableAsteroid[] {
    return sector.asteroids.slots.map((slot) => ({
      id: slot.id,
      x: slot.x,
      y: slot.y,
      radius: slot.radius,
      active: true,
      integrity: sector.asteroids.orePerAsteroid,
      maxIntegrity: sector.asteroids.orePerAsteroid,
      respawnTimer: 0,
      flashTimer: 0,
      oreTypeId: sector.asteroids.oreTypeId,
    }));
  }

  private buildHazards(sector: SectorDef): void {
    this.rocks = sector.hazards.driftingRocks.map((rock) => ({
      id: rock.id,
      x: rock.x,
      y: rock.y,
      radius: rock.radius,
      vx: rock.vx,
      vy: rock.vy,
      damage: rock.damage,
      touchingShip: false,
    }));
    this.debrisFields = sector.hazards.debrisFields.map((field) => ({
      id: field.id,
      x: field.x,
      y: field.y,
      radius: field.radius,
      damagePerSecond: field.damagePerSecond,
    }));
    this.ionStorms = sector.hazards.ionStorms.map((storm) => ({
      id: storm.id,
      x: storm.x,
      y: storm.y,
      radius: storm.radius,
      damagePerSecond: storm.damagePerSecond,
      activeDuration: storm.activeDuration,
      calmDuration: storm.calmDuration,
      phaseOffset: storm.phaseOffset,
    }));
  }

  private enterSector(sectorId: string): void {
    const next = getSector(this.config, sectorId);
    this.currentSector = next;
    this.asteroids = this.buildAsteroids(next);
    this.buildHazards(next);
    this.ship = {
      x: next.spawn.x,
      y: next.spawn.y,
      vx: 0,
      vy: 0,
      angle: 0,
      radius: this.config.ship.radius,
    };
    this.aim = {
      x: next.spawn.x + this.config.mining.aimReticleDistance,
      y: next.spawn.y,
    };
    this.clearBeam();
    this.resetMiningProgress();
  }

  private gatePrompt(
    storySnapshot?: StorySnapshot | null,
    progress = this.progress(),
  ): GatePromptSnapshot | null {
    if (this.docked) return null;
    const gate = findGateInRange(this.currentSector.gates, this.ship);
    if (!gate) return null;
    return {
      gateId: gate.id,
      destinationSectorId: gate.destinationSectorId,
      destinationName: gateDestination(this.config, gate).name,
      requiredChapter: gate.requiredChapter,
      unlocked: this.gateUnlocked(gate, storySnapshot, progress),
    };
  }

  private updateAim(input: TickInput): void {
    if (input.aimDirection) {
      const length = Math.hypot(input.aimDirection.x, input.aimDirection.y);
      if (length > 1e-6) {
        this.ship.angle = Math.atan2(input.aimDirection.y, input.aimDirection.x);
      }
    }
    if (input.aimPoint) {
      this.aim = { x: input.aimPoint.x, y: input.aimPoint.y };
    } else {
      const facingX = Math.cos(this.ship.angle);
      const facingY = Math.sin(this.ship.angle);
      const reach = this.config.mining.aimReticleDistance;
      this.aim = {
        x: this.ship.x + facingX * reach,
        y: this.ship.y + facingY * reach,
      };
    }
  }

  private updateAsteroidTimers(dt: number): void {
    for (const asteroid of this.asteroids) {
      if (asteroid.flashTimer > 0) {
        asteroid.flashTimer = Math.max(0, asteroid.flashTimer - dt);
      }
      if (!asteroid.active && asteroid.respawnTimer > 0) {
        asteroid.respawnTimer -= dt;
        if (asteroid.respawnTimer <= 0) {
          asteroid.active = true;
          asteroid.integrity = asteroid.maxIntegrity;
          asteroid.respawnTimer = 0;
          asteroid.flashTimer = 0;
        }
      }
    }
  }

  private updateRocks(dt: number): void {
    const width = this.currentSector.width;
    const height = this.currentSector.height;
    for (const rock of this.rocks) {
      let x = rock.x + rock.vx * dt;
      let y = rock.y + rock.vy * dt;
      let vx = rock.vx;
      let vy = rock.vy;
      if (x < rock.radius) {
        x = rock.radius;
        vx = Math.abs(vx);
      } else if (x > width - rock.radius) {
        x = width - rock.radius;
        vx = -Math.abs(vx);
      }
      if (y < rock.radius) {
        y = rock.radius;
        vy = Math.abs(vy);
      } else if (y > height - rock.radius) {
        y = height - rock.radius;
        vy = -Math.abs(vy);
      }
      rock.x = x;
      rock.y = y;
      rock.vx = vx;
      rock.vy = vy;
    }
  }

  private integrateShip(thrust: Vec2, dt: number): void {
    let tx = thrust.x;
    let ty = thrust.y;
    const thrustLength = Math.hypot(tx, ty);
    if (thrustLength > 1) {
      tx /= thrustLength;
      ty /= thrustLength;
    }
    this.ship.vx += tx * this.config.ship.thrustAcceleration * dt;
    this.ship.vy += ty * this.config.ship.thrustAcceleration * dt;

    const damping = Math.max(0, 1 - this.config.ship.drag * dt);
    this.ship.vx *= damping;
    this.ship.vy *= damping;

    const speed = Math.hypot(this.ship.vx, this.ship.vy);
    if (speed > this.config.ship.maxSpeed) {
      const scale = this.config.ship.maxSpeed / speed;
      this.ship.vx *= scale;
      this.ship.vy *= scale;
    }

    this.ship.x += this.ship.vx * dt;
    this.ship.y += this.ship.vy * dt;
  }

  private resolveBoundary(): void {
    const radius = this.ship.radius;
    const minX = radius;
    const maxX = this.currentSector.width - radius;
    const minY = radius;
    const maxY = this.currentSector.height - radius;

    if (this.ship.x < minX) {
      this.ship.x = minX;
      if (this.ship.vx < 0) this.ship.vx = 0;
    } else if (this.ship.x > maxX) {
      this.ship.x = maxX;
      if (this.ship.vx > 0) this.ship.vx = 0;
    }

    if (this.ship.y < minY) {
      this.ship.y = minY;
      if (this.ship.vy < 0) this.ship.vy = 0;
    } else if (this.ship.y > maxY) {
      this.ship.y = maxY;
      if (this.ship.vy > 0) this.ship.vy = 0;
    }
  }

  /** Impact damage once per contact; contact only resets after clear separation. */
  private updateRockContacts(): void {
    for (const rock of this.rocks) {
      const minDistance = this.ship.radius + rock.radius;
      const distance = Math.hypot(
        this.ship.x - rock.x,
        this.ship.y - rock.y,
      );
      if (distance < minDistance) {
        if (!rock.touchingShip) {
          rock.touchingShip = true;
          this.damageHull(rock.damage);
        }
      } else if (distance > minDistance + 0.5) {
        rock.touchingShip = false;
      }
    }
  }

  private resolveCollisions(): void {
    for (let pass = 0; pass < 2; pass += 1) {
      const station = this.currentSector.station;
      this.collideWithCircle(station.x, station.y, station.radius);
      for (const asteroid of this.asteroids) {
        if (!asteroid.active) continue;
        this.collideWithCircle(asteroid.x, asteroid.y, asteroid.radius);
      }
      for (const rock of this.rocks) {
        this.collideWithCircle(rock.x, rock.y, rock.radius);
      }
    }
  }

  private collideWithCircle(cx: number, cy: number, radius: number): void {
    const dx = this.ship.x - cx;
    const dy = this.ship.y - cy;
    const minDistance = this.ship.radius + radius;
    const distance = Math.hypot(dx, dy);
    if (distance >= minDistance) return;

    let nx: number;
    let ny: number;
    if (distance < 1e-9) {
      nx = 1;
      ny = 0;
    } else {
      nx = dx / distance;
      ny = dy / distance;
    }
    const overlap = minDistance - distance;
    this.ship.x += nx * overlap;
    this.ship.y += ny * overlap;

    const inwardSpeed = this.ship.vx * nx + this.ship.vy * ny;
    if (inwardSpeed < 0) {
      this.ship.vx -= inwardSpeed * nx;
      this.ship.vy -= inwardSpeed * ny;
    }
  }

  private applyFieldDamage(dt: number): void {
    const x = this.ship.x;
    const y = this.ship.y;
    let damage = 0;
    for (const field of this.debrisFields) {
      if (pointInCircle(x, y, field.x, field.y, field.radius)) {
        damage += field.damagePerSecond * dt;
      }
    }
    for (const storm of this.ionStorms) {
      if (
        isIonStormActive(storm, this.time) &&
        pointInCircle(x, y, storm.x, storm.y, storm.radius)
      ) {
        damage += storm.damagePerSecond * dt;
      }
    }
    if (damage > 0) {
      this.damageHull(damage);
    }
  }

  private damageHull(amount: number): void {
    if (amount <= 0) return;
    this.hull = Math.max(0, this.hull - amount);
  }

  private towToStation(): void {
    const { lost, remaining } = computeTowCargoLoss(
      this.cargo,
      this.config.hull.towCargoLossFraction,
    );
    this.cargo = remaining;
    this.lastTowCargoLost = lost;
    this.towCount += 1;
    this.hull = restoredHull(this.config.hull);
    this.enterSector(this.config.startSectorId);
    const station = this.currentSector.station;
    const dockLimit = Math.max(
      station.radius + this.ship.radius,
      station.dockRadius - 1,
    );
    const berth = Math.min(
      station.radius + this.ship.radius + 8,
      dockLimit,
    );
    this.ship.x = station.x + berth;
    this.ship.y = station.y;
    for (const rock of this.rocks) {
      rock.touchingShip = false;
    }
    this.dock();
  }

  private isInDockRange(): boolean {
    const station = this.currentSector.station;
    return (
      Math.hypot(this.ship.x - station.x, this.ship.y - station.y) <=
      station.dockRadius
    );
  }

  private dock(): void {
    this.docked = true;
    this.ship.vx = 0;
    this.ship.vy = 0;
    this.clearBeam();
    this.resetMiningProgress();
    this.recordAutoSave('dock');
    this.recordStoryEvent({ type: 'dock', stationId: this.currentSector.station.id });
  }

  private updateMining(mine: boolean, dt: number): void {
    this.clearBeam();
    if (!mine) {
      this.resetMiningProgress();
      return;
    }

    const facingX = Math.cos(this.ship.angle);
    const facingY = Math.sin(this.ship.angle);
    const startX = this.ship.x + facingX * this.ship.radius;
    const startY = this.ship.y + facingY * this.ship.radius;
    const target = this.findMiningTarget();

    this.beam.active = true;
    this.beam.startX = startX;
    this.beam.startY = startY;

    if (!target) {
      this.beam.targetId = null;
      this.beam.endX = this.ship.x + facingX * this.config.mining.range;
      this.beam.endY = this.ship.y + facingY * this.config.mining.range;
      this.resetMiningProgress();
      return;
    }

    this.beam.targetId = target.id;
    const dx = target.x - this.ship.x;
    const dy = target.y - this.ship.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 1e-6) {
      const hitDistance = Math.max(this.ship.radius, distance - target.radius);
      this.beam.endX = this.ship.x + (dx / distance) * hitDistance;
      this.beam.endY = this.ship.y + (dy / distance) * hitDistance;
    } else {
      this.beam.endX = startX;
      this.beam.endY = startY;
    }

    if (this.miningTargetId !== target.id) {
      this.miningTargetId = target.id;
      this.miningProgress = 0;
    }

    const space = this.cargoCapacity - this.cargoUsed();
    if (space <= 0 || target.integrity <= 0) {
      this.miningProgress = 0;
      return;
    }

    this.miningProgress += this.miningRate * dt;
    const extract = Math.min(
      Math.floor(this.miningProgress + 1e-9),
      target.integrity,
      space,
    );
    if (extract <= 0) return;

    this.miningProgress -= extract;
    target.integrity -= extract;
    this.cargo[target.oreTypeId] = (this.cargo[target.oreTypeId] ?? 0) + extract;
    target.flashTimer = this.config.mining.flashDuration;
    this.recordStoryEvent({
      type: 'mine',
      oreTypeId: target.oreTypeId,
      units: extract,
    });

    if (target.integrity <= 0) {
      target.integrity = 0;
      target.active = false;
      target.respawnTimer = this.currentSector.asteroids.respawnDelay;
      this.beam.targetId = null;
      this.resetMiningProgress();
    }
  }

  private findMiningTarget(): MutableAsteroid | null {
    const halfArc = (this.config.mining.arcDegrees * Math.PI) / 360;
    let best: MutableAsteroid | null = null;
    let bestDistance = Infinity;

    for (const asteroid of this.asteroids) {
      if (!asteroid.active) continue;
      const dx = asteroid.x - this.ship.x;
      const dy = asteroid.y - this.ship.y;
      const distance = Math.hypot(dx, dy);
      const surfaceDistance = distance - asteroid.radius;
      if (surfaceDistance > this.config.mining.range) continue;

      if (distance > 1e-6) {
        const angle = Math.atan2(dy, dx);
        const difference = Math.abs(normalizeAngle(angle - this.ship.angle));
        if (difference > halfArc) continue;
      }

      if (distance < bestDistance) {
        best = asteroid;
        bestDistance = distance;
      }
    }

    return best;
  }

  private clearBeam(): void {
    this.beam.active = false;
    this.beam.targetId = null;
  }

  private resetMiningProgress(): void {
    this.miningProgress = 0;
    this.miningTargetId = null;
  }

  private cargoUsed(): number {
    return cargoUnits(this.cargo);
  }
}
