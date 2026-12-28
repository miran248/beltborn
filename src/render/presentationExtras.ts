/**
 * Optional snapshot extras the presentation pass can render when the world,
 * progression and story tickets expose them on `SimSnapshot`:
 *
 *   chapter?: number            1..4, selects the sector plate tint
 *   gates?: readonly GateLike[] gate rings in the current sector
 *   hazards?: readonly HazardLike[] hazard zones in the current sector
 *
 * Everything is read structurally and validated, so the base slice snapshot
 * (which has none of these fields) renders unchanged and other tickets can add
 * them without importing renderer code.
 */

export interface GateLike {
  id: string | number;
  x: number;
  y: number;
  radius?: number;
  open?: boolean;
  locked?: boolean;
}

export interface HazardLike {
  id: string | number;
  x: number;
  y: number;
  radius?: number;
  kind?: string;
}

export interface PresentationSnapshotExtras {
  chapter: number | null;
  gates: GateLike[];
  hazards: HazardLike[];
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function normalizeGates(input: unknown): GateLike[] {
  if (!Array.isArray(input)) return [];
  const gates: GateLike[] = [];
  for (const raw of input) {
    if (!isRecord(raw)) continue;
    const x = finiteNumber(raw.x);
    const y = finiteNumber(raw.y);
    if (x === null || y === null) continue;
    const radius = finiteNumber(raw.radius);
    gates.push({
      id: typeof raw.id === 'string' || typeof raw.id === 'number' ? raw.id : gates.length,
      x,
      y,
      radius: radius === null ? 70 : Math.max(8, radius),
      open: raw.open === true,
      locked: raw.locked === true,
    });
  }
  return gates;
}

function normalizeHazards(input: unknown): HazardLike[] {
  if (!Array.isArray(input)) return [];
  const hazards: HazardLike[] = [];
  for (const raw of input) {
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

export function readPresentationExtras(snapshot: unknown): PresentationSnapshotExtras {
  if (!isRecord(snapshot)) {
    return { chapter: null, gates: [], hazards: [] };
  }
  const chapter = finiteNumber(snapshot.chapter);
  return {
    chapter: chapter === null ? null : Math.max(1, Math.min(4, Math.round(chapter))),
    gates: normalizeGates(snapshot.gates),
    hazards: normalizeHazards(snapshot.hazards),
  };
}
