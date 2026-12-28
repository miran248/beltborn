import type { HullConfig, IonStormDef } from './types';

/** Ion storms are active for activeDuration then calm for calmDuration, shifted by phaseOffset. */
export function isIonStormActive(storm: IonStormDef, time: number): boolean {
  const active = Math.max(0, storm.activeDuration);
  const calm = Math.max(0, storm.calmDuration);
  const cycle = active + calm;
  if (cycle <= 0 || active <= 0) return false;
  if (calm <= 0) return true;
  const phase = (((time + storm.phaseOffset) % cycle) + cycle) % cycle;
  return phase < active;
}

export function pointInCircle(
  px: number,
  py: number,
  cx: number,
  cy: number,
  radius: number,
): boolean {
  return Math.hypot(px - cx, py - cy) <= radius;
}

export function hullRepairCost(hull: HullConfig, currentHull: number): number {
  const missing = Math.max(0, hull.max - Math.max(0, currentHull));
  return Math.ceil(missing * hull.repairCostPerUnit);
}

export type RepairFailure = 'not-docked' | 'hull-full' | 'insufficient-credits';

export type RepairCheck =
  | { ok: true; repaired: number; cost: number }
  | { ok: false; reason: RepairFailure };

/** Pure hull repair check shared by the simulation and the dock UI. */
export function checkRepair(
  hull: HullConfig,
  currentHull: number,
  credits: number,
  docked: boolean,
): RepairCheck {
  if (!docked) {
    return { ok: false, reason: 'not-docked' };
  }
  const missing = Math.max(0, hull.max - currentHull);
  if (missing <= 0) {
    return { ok: false, reason: 'hull-full' };
  }
  const cost = Math.ceil(missing * hull.repairCostPerUnit);
  if (credits < cost) {
    return { ok: false, reason: 'insufficient-credits' };
  }
  return { ok: true, repaired: missing, cost };
}

export interface TowCargoLoss {
  lost: Record<string, number>;
  remaining: Record<string, number>;
}

/** Lose ceil(count * fraction) per held item stack (capped at the stack). */
export function computeTowCargoLoss(
  cargo: Readonly<Record<string, number>>,
  fraction: number,
): TowCargoLoss {
  const lost: Record<string, number> = {};
  const remaining: Record<string, number> = {};
  const share = Math.min(1, Math.max(0, fraction));
  for (const [id, count] of Object.entries(cargo)) {
    if (count <= 0) {
      remaining[id] = count;
      continue;
    }
    const loss = share <= 0 ? 0 : Math.min(count, Math.ceil(count * share));
    if (loss > 0) lost[id] = loss;
    remaining[id] = count - loss;
  }
  return { lost, remaining };
}

/** Hull restored on tow, rounded up and at least 1 so the run can always continue. */
export function restoredHull(hull: HullConfig): number {
  if (hull.max <= 0) return 0;
  const fraction = Math.min(1, Math.max(0, hull.towRestoredHullFraction));
  const restored = Math.ceil(hull.max * fraction);
  return Math.min(hull.max, Math.max(1, restored));
}
