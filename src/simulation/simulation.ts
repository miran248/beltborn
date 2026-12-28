import type { DeviceKind, GameConfig, Vec2 } from './types';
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

export interface SimSnapshot {
  time: number;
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

export type OrderResult =
  | { ok: true }
  | { ok: false; reason: 'not-started' | 'not-docked' | 'unavailable' };

interface MutableAsteroid extends AsteroidSnapshot {}

function normalizeAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export class Simulation {
  private readonly config: GameConfig;
  private time = 0;
  private ship: ShipSnapshot;
  private asteroids: MutableAsteroid[];
  private cargo: Record<string, number> = {};
  private cargoCapacity: number;
  private credits: number;
  private ownedUpgrades: Record<string, boolean> = {};
  private miningRate: number;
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
  private story: StoryState | null = null;

  constructor(config: GameConfig) {
    this.config = config;
    this.cargoCapacity = config.cargo.capacity;
    this.credits = config.economy.startingCredits;
    this.miningRate = config.mining.baseRate;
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
        this.docked = false;
      }
      return;
    }

    this.updateAim(input);
    this.time += dt;
    this.story?.tick(dt);
    this.updateAsteroidTimers(dt);
    this.integrateShip(input.thrust, dt);
    this.resolveBoundary();
    this.resolveCollisions();
    this.resolveBoundary();

    if (input.interactPressed && !interactConsumed && this.isInDockRange()) {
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
    const delivered: Array<{ itemId: string; units: number }> = [];
    for (const oreType of this.config.oreTypes) {
      const count = this.cargo[oreType.id] ?? 0;
      if (count > 0) {
        creditsEarned += count * oreType.pricePerUnit;
        delivered.push({ itemId: oreType.id, units: count });
        this.cargo[oreType.id] = 0;
      }
    }
    this.credits += creditsEarned;
    for (const entry of delivered) {
      this.recordStoryEvent({
        type: 'deliver',
        itemId: entry.itemId,
        units: entry.units,
      });
    }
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
  }

  getSnapshot(): SimSnapshot {
    return {
      time: this.time,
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
      story: this.story ? this.story.getSnapshot() : null,
    };
  }

  private applyStoryUpdate(update: StoryUpdate): void {
    for (const reward of update.rewards) {
      this.credits += reward.credits;
    }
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
    this.recordStoryEvent({ type: 'dock', stationId: this.config.station.id });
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
