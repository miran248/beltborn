import type { SimSnapshot } from '../simulation/simulation';

/**
 * Pure presentation cues derived from two consecutive read-only simulation
 * snapshots. The renderer (particles/effects) and the audio engine (SFX and
 * continuous loops) both consume this frame; nothing here touches Three.js,
 * the DOM or the browser.
 */

export type PresentationCue =
  | { kind: 'ore-collected'; amount: number; x: number; y: number }
  | { kind: 'cargo-sold'; credits: number }
  | { kind: 'docked' }
  | { kind: 'undocked' }
  | { kind: 'upgrade-bought'; id: string }
  | { kind: 'asteroid-destroyed'; id: number; x: number; y: number };

export interface FrameLoops {
  miningBeam: boolean;
  /** 0..1 thrust intensity used for the thruster flame and thrust hum. */
  thrust: number;
}

export interface PresentationFrame {
  cues: PresentationCue[];
  loops: FrameLoops;
}

export interface FrameOptions {
  /** Speed at or below which the thrust hum is silent. */
  minThrustSpeed: number;
  /** Speed at which the thrust hum reaches full gain. */
  fullThrustSpeed: number;
}

const DEFAULT_OPTIONS: FrameOptions = {
  minThrustSpeed: 12,
  fullThrustSpeed: 168,
};

function shipSpeed(snapshot: SimSnapshot): number {
  return Math.hypot(snapshot.ship.vx, snapshot.ship.vy);
}

export function thrustIntensity(speed: number, options: FrameOptions): number {
  const span = options.fullThrustSpeed - options.minThrustSpeed;
  if (span <= 0) {
    return speed > options.minThrustSpeed ? 1 : 0;
  }
  const normalized = (speed - options.minThrustSpeed) / span;
  if (!Number.isFinite(normalized) || normalized <= 0) return 0;
  return Math.min(1, normalized);
}

function loopState(snapshot: SimSnapshot, options: FrameOptions): FrameLoops {
  return {
    miningBeam: snapshot.beam.active && !snapshot.docked,
    thrust: snapshot.docked ? 0 : thrustIntensity(shipSpeed(snapshot), options),
  };
}

export function derivePresentationFrame(
  previous: SimSnapshot | null,
  next: SimSnapshot,
  options: Partial<FrameOptions> = {},
): PresentationFrame {
  const resolved: FrameOptions = {
    minThrustSpeed: options.minThrustSpeed ?? DEFAULT_OPTIONS.minThrustSpeed,
    fullThrustSpeed: options.fullThrustSpeed ?? DEFAULT_OPTIONS.fullThrustSpeed,
  };
  const cues: PresentationCue[] = [];

  // The very first snapshot only establishes loop state; it must not fire
  // one-shot cues (for example a restored autosave with cargo or docked state).
  if (!previous) {
    return { cues, loops: loopState(next, resolved) };
  }

  const cargoDelta = next.cargo.used - previous.cargo.used;
  if (cargoDelta > 0) {
    const beam = next.beam;
    const x = beam.active ? beam.endX : next.ship.x;
    const y = beam.active ? beam.endY : next.ship.y;
    cues.push({ kind: 'ore-collected', amount: cargoDelta, x, y });
  }

  if (next.credits > previous.credits && cargoDelta < 0) {
    cues.push({ kind: 'cargo-sold', credits: next.credits - previous.credits });
  }

  if (!previous.docked && next.docked) {
    cues.push({ kind: 'docked' });
  } else if (previous.docked && !next.docked) {
    cues.push({ kind: 'undocked' });
  }

  for (const [id, owned] of Object.entries(next.ownedUpgrades)) {
    if (owned && previous.ownedUpgrades[id] !== true) {
      cues.push({ kind: 'upgrade-bought', id });
    }
  }

  for (const asteroid of next.asteroids) {
    if (!asteroid.active) {
      const before = previous.asteroids.find((candidate) => candidate.id === asteroid.id);
      if (before && before.active) {
        cues.push({
          kind: 'asteroid-destroyed',
          id: asteroid.id,
          x: asteroid.x,
          y: asteroid.y,
        });
      }
    }
  }

  return { cues, loops: loopState(next, resolved) };
}
