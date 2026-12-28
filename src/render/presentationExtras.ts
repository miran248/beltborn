/**
 * Optional hazard snapshot extras. Gates, sector and chapter are first-class
 * snapshot fields; hazards arrive with the refining/hazards ticket (bel-glqw)
 * as an optional `hazards` array on `SimSnapshot`, validated structurally so
 * the base snapshot stays valid without it.
 */

export interface HazardLike {
  id: string | number;
  x: number;
  y: number;
  radius: number;
  kind: string;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function readHazardExtras(snapshot: unknown): HazardLike[] {
  if (!isRecord(snapshot) || !Array.isArray(snapshot.hazards)) return [];
  const hazards: HazardLike[] = [];
  for (const raw of snapshot.hazards) {
    if (!isRecord(raw)) continue;
    const x = finiteNumber(raw.x);
    const y = finiteNumber(raw.y);
    if (x === null || y === null) continue;
    const radius = finiteNumber(raw.radius);
    hazards.push({
      id: typeof raw.id === 'string' || typeof raw.id === 'number' ? raw.id : hazards.length,
      x,
      y,
      radius: radius === null ? 90 : Math.max(8, radius),
      kind: typeof raw.kind === 'string' ? raw.kind : 'hazard',
    });
  }
  return hazards;
}
