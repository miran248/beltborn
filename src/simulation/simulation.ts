import type {
  AutoSaveTrigger,
  DeviceKind,
  GameConfig,
  HullState,
  MissionRunState,
  ProgressionState,
  RunState,
  SaveStateSnapshot,
  Vec2,
} from './types';
import { findMission } from './campaign';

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

export interface ProgressionSnapshot {
  xp: number;
  level: number;
  skillPoints: number;
  nextLevelXp: number | null;
}

export interface SimSnapshot {
  time: number;
  sectorId: string;
  ship: ShipSnapshot;
  asteroids: readonly AsteroidSnapshot[];
  station: StationSnapshot;
  cargo: CargoSnapshot;
  credits: number;
  ownedUpgrades: Readonly<Record<string, boolean>>;
  miningRate: number;
  docked: boolean;
  canDock: boolean;
  beam: BeamSnapshot;
  aim: Vec2;
  activeDevice: DeviceKind;
  progression: ProgressionSnapshot;
  objective: string | null;
  hull: { current: number; max: number };
  save: SaveStateSnapshot;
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

interface MutableAsteroid extends AsteroidSnapshot {}

function normalizeAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export class Simulation {
  private readonly config: GameConfig;
  private sectorId: string;
  private time = 0;
  private ship: ShipSnapshot;
  private asteroids: MutableAsteroid[];
  private cargo: Record<string, number> = {};
  private cargoCapacity: number;
  private credits: number;
  private ownedUpgrades: Record<string, boolean> = {};
  private miningRate: number;
  private progression: ProgressionState;
  private hull: HullState;
  private missions: MissionRunState;
  private autoSaveRevision = 0;
  private lastAutoSaveTrigger: AutoSaveTrigger | null = null;
  private docked = false;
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

  constructor(config: GameConfig, initialState?: RunState) {
    this.config = config;
    const startingSector = config.sectors[0];
    if (!startingSector) {
      throw new Error('beltborn: config.sectors must define at least one sector');
    }
    this.sectorId = startingSector.id;
    this.cargoCapacity = config.cargo.capacity;
    this.credits = config.economy.startingCredits;
    this.miningRate = config.mining.baseRate;
    this.progression = {
      xp: 0,
      level: config.progression.startingLevel,
      skillPoints: config.progression.skillPointsAtStart,
      skillRanks: {},
    };
    this.hull = {
      current: config.hazards.hull.max,
      max: config.hazards.hull.max,
    };
    this.missions = {
      chapter: config.missions.startingChapter,
      currentMissionId: null,
      completedMissionIds: [],
    };
    this.ship = {
      x: config.ship.spawn.x,
      y: config.ship.spawn.y,
      vx: 0,
      vy: 0,
      angle: 0,
      radius: config.ship.radius,
    };
    this.aim = {
      x: this.ship.x + config.mining.aimReticleDistance,
      y: this.ship.y,
    };
    this.asteroids = config.asteroids.slots.map((slot) => ({
      id: slot.id,
      x: slot.x,
      y: slot.y,
      radius: slot.radius,
      active: true,
      integrity: config.asteroids.orePerAsteroid,
      maxIntegrity: config.asteroids.orePerAsteroid,
      respawnTimer: 0,
      flashTimer: 0,
      oreTypeId: config.asteroids.oreTypeId,
    }));

    if (initialState) {
      this.restoreFrom(initialState);
    }
  }

  private restoreFrom(state: RunState): void {
    this.sectorId = state.sectorId;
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

    const savedAsteroids = new Map(
      state.asteroids.map((asteroid) => [asteroid.id, asteroid]),
    );
    this.asteroids = this.config.asteroids.slots.map((slot) => {
      const saved = savedAsteroids.get(slot.id);
      if (!saved) {
        return {
          id: slot.id,
          x: slot.x,
          y: slot.y,
          radius: slot.radius,
          active: true,
          integrity: this.config.asteroids.orePerAsteroid,
          maxIntegrity: this.config.asteroids.orePerAsteroid,
          respawnTimer: 0,
          flashTimer: 0,
          oreTypeId: this.config.asteroids.oreTypeId,
        };
      }
      return {
        id: slot.id,
        x: slot.x,
        y: slot.y,
        radius: slot.radius,
        active: saved.active,
        integrity: saved.integrity,
        maxIntegrity: this.config.asteroids.orePerAsteroid,
        respawnTimer: saved.respawnTimer,
        flashTimer: saved.flashTimer,
        oreTypeId: this.config.asteroids.oreTypeId,
      };
    });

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
    this.hull = {
      current: state.hull.current,
      max: state.hull.max,
    };
    this.missions = {
      chapter: state.missions.chapter,
      currentMissionId: state.missions.currentMissionId,
      completedMissionIds: [...state.missions.completedMissionIds],
    };
    this.autoSaveRevision = 0;
    this.lastAutoSaveTrigger = null;
    this.docked = false;
    this.beam = { active: false, targetId: null, startX: 0, startY: 0, endX: 0, endY: 0 };
    this.miningProgress = 0;
    this.miningTargetId = null;
  }

  tick(input: TickInput, dt: number): void {
    this.activeDevice = input.activeDevice;

    if (this.docked) {
      this.ship.vx = 0;
      this.ship.vy = 0;
      this.clearBeam();
      this.resetMiningProgress();
      if (input.interactPressed || input.cancelPressed) {
        this.undock();
      }
      return;
    }

    this.updateAim(input);
    this.time += dt;
    this.updateAsteroidTimers(dt);
    this.integrateShip(input.thrust, dt);
    this.resolveBoundary();
    this.resolveCollisions();
    this.resolveBoundary();

    if (input.interactPressed && this.isInDockRange()) {
      this.dock();
      return;
    }

    this.updateMining(input.mine, dt);
  }

  sellAll(): SellResult {
    if (!this.docked) {
      return { ok: false, reason: 'not-docked' };
    }
    const units = this.cargoUsed();
    if (units <= 0) {
      return { ok: false, reason: 'empty-cargo' };
    }
    let creditsEarned = 0;
    for (const oreType of this.config.oreTypes) {
      const count = this.cargo[oreType.id] ?? 0;
      if (count > 0) {
        creditsEarned += count * oreType.pricePerUnit;
        this.cargo[oreType.id] = 0;
      }
    }
    for (const good of this.config.craftedGoods) {
      const count = this.cargo[good.id] ?? 0;
      if (count > 0) {
        creditsEarned += count * good.pricePerUnit;
        this.cargo[good.id] = 0;
      }
    }
    this.credits += creditsEarned;
    return { ok: true, units, creditsEarned };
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

  undock(): void {
    if (!this.docked) return;
    this.docked = false;
    this.ship.vx = 0;
    this.ship.vy = 0;
    this.clearBeam();
    this.resetMiningProgress();
    this.recordAutoSave('undock');
  }

  notifyMissionCompleted(missionId: string): void {
    if (this.missions.completedMissionIds.includes(missionId)) return;
    this.missions.completedMissionIds.push(missionId);
    this.recordAutoSave('mission-complete');
  }

  getRunState(): RunState {
    return {
      sectorId: this.sectorId,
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
      hull: { current: this.hull.current, max: this.hull.max },
      missions: {
        chapter: this.missions.chapter,
        currentMissionId: this.missions.currentMissionId,
        completedMissionIds: [...this.missions.completedMissionIds],
      },
    };
  }

  getSnapshot(): SimSnapshot {
    const mission = this.missions.currentMissionId
      ? findMission(this.config, this.missions.currentMissionId)
      : undefined;
    return {
      time: this.time,
      sectorId: this.sectorId,
      ship: { ...this.ship },
      asteroids: this.asteroids.map((asteroid) => ({ ...asteroid })),
      station: {
        id: this.config.station.id,
        name: this.config.station.name,
        x: this.config.station.x,
        y: this.config.station.y,
        radius: this.config.station.radius,
        dockRadius: this.config.station.dockRadius,
      },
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
      progression: {
        xp: this.progression.xp,
        level: this.progression.level,
        skillPoints: this.progression.skillPoints,
        nextLevelXp:
          this.config.progression.xpThresholds[this.progression.level - 1] ?? null,
      },
      objective: mission ? mission.title : null,
      hull: { current: this.hull.current, max: this.hull.max },
      save: {
        revision: this.autoSaveRevision,
        lastTrigger: this.lastAutoSaveTrigger,
      },
    };
  }

  private recordAutoSave(trigger: AutoSaveTrigger): void {
    this.autoSaveRevision += 1;
    this.lastAutoSaveTrigger = trigger;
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
    const maxX = this.config.sector.width - radius;
    const minY = radius;
    const maxY = this.config.sector.height - radius;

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

  private resolveCollisions(): void {
    for (let pass = 0; pass < 2; pass += 1) {
      this.collideWithCircle(
        this.config.station.x,
        this.config.station.y,
        this.config.station.radius,
      );
      for (const asteroid of this.asteroids) {
        if (!asteroid.active) continue;
        this.collideWithCircle(asteroid.x, asteroid.y, asteroid.radius);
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

  private isInDockRange(): boolean {
    return (
      Math.hypot(
        this.ship.x - this.config.station.x,
        this.ship.y - this.config.station.y,
      ) <= this.config.station.dockRadius
    );
  }

  private dock(): void {
    this.docked = true;
    this.ship.vx = 0;
    this.ship.vy = 0;
    this.clearBeam();
    this.resetMiningProgress();
    this.recordAutoSave('dock');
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

    if (target.integrity <= 0) {
      target.integrity = 0;
      target.active = false;
      target.respawnTimer = this.config.asteroids.respawnDelay;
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
    let total = 0;
    for (const amount of Object.values(this.cargo)) {
      total += amount;
    }
    return total;
  }
}
