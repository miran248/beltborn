import type { RunState, SaveStateSnapshot } from './types';

export const SAVE_SCHEMA_VERSION = 1;

export interface SaveEnvelope {
  schemaVersion: number;
  savedAt: string;
  state: RunState;
}

export type DeserializeResult =
  | { ok: true; state: RunState; savedAt: string }
  | {
      ok: false;
      reason: 'invalid-json' | 'schema-mismatch' | 'invalid-state';
      message: string;
      foundVersion?: number;
    };

export function serializeRunState(
  state: RunState,
  savedAt: string = new Date().toISOString(),
): string {
  const envelope: SaveEnvelope = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt,
    state,
  };
  return JSON.stringify(envelope);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNumberRecord(value: unknown): value is Record<string, number> {
  if (!isRecord(value)) return false;
  return Object.values(value).every(isFiniteNumber);
}

function isBooleanRecord(value: unknown): value is Record<string, boolean> {
  if (!isRecord(value)) return false;
  return Object.values(value).every((entry) => typeof entry === 'boolean');
}

function runStateError(value: unknown): string | null {
  if (!isRecord(value)) return 'state is not an object';

  if (typeof value.sectorId !== 'string' || value.sectorId.length === 0) {
    return 'sectorId is invalid';
  }
  if (!isFiniteNumber(value.time)) return 'time is invalid';

  const ship = value.ship;
  if (!isRecord(ship)) return 'ship is invalid';
  for (const key of ['x', 'y', 'vx', 'vy', 'angle'] as const) {
    if (!isFiniteNumber(ship[key])) return `ship.${key} is invalid`;
  }

  if (!Array.isArray(value.asteroids)) return 'asteroids is invalid';
  for (const asteroid of value.asteroids) {
    if (!isRecord(asteroid)) return 'asteroid entry is invalid';
    if (!isFiniteNumber(asteroid.id)) return 'asteroid.id is invalid';
    if (typeof asteroid.active !== 'boolean') return 'asteroid.active is invalid';
    for (const key of ['integrity', 'respawnTimer', 'flashTimer'] as const) {
      if (!isFiniteNumber(asteroid[key])) return `asteroid.${key} is invalid`;
    }
  }

  if (!isNumberRecord(value.cargo)) return 'cargo is invalid';
  if (!isFiniteNumber(value.cargoCapacity)) return 'cargoCapacity is invalid';
  if (!isFiniteNumber(value.credits)) return 'credits is invalid';
  if (!isBooleanRecord(value.ownedUpgrades)) return 'ownedUpgrades is invalid';
  if (!isFiniteNumber(value.miningRate)) return 'miningRate is invalid';

  const progression = value.progression;
  if (!isRecord(progression)) return 'progression is invalid';
  for (const key of ['xp', 'level', 'skillPoints'] as const) {
    if (!isFiniteNumber(progression[key])) return `progression.${key} is invalid`;
  }
  if (!isNumberRecord(progression.skillRanks)) return 'progression.skillRanks is invalid';

  const hull = value.hull;
  if (!isRecord(hull)) return 'hull is invalid';
  if (!isFiniteNumber(hull.current) || !isFiniteNumber(hull.max)) {
    return 'hull values are invalid';
  }

  const missions = value.missions;
  if (!isRecord(missions)) return 'missions is invalid';
  if (!isFiniteNumber(missions.chapter)) return 'missions.chapter is invalid';
  if (missions.currentMissionId !== null && typeof missions.currentMissionId !== 'string') {
    return 'missions.currentMissionId is invalid';
  }
  if (
    !Array.isArray(missions.completedMissionIds) ||
    !missions.completedMissionIds.every((id) => typeof id === 'string')
  ) {
    return 'missions.completedMissionIds is invalid';
  }

  return null;
}

export function isRunState(value: unknown): value is RunState {
  return runStateError(value) === null;
}

export function deserializeRunState(raw: string): DeserializeResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      reason: 'invalid-json',
      message: 'Save data is not valid JSON; the save was discarded.',
    };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      reason: 'schema-mismatch',
      message: `Save schema version is unsupported (expected ${SAVE_SCHEMA_VERSION}); the save was discarded.`,
    };
  }

  const version = parsed.schemaVersion;
  if (typeof version !== 'number' || version !== SAVE_SCHEMA_VERSION) {
    const message =
      `Save schema version ${typeof version === 'number' ? version : 'missing'} ` +
      `does not match ${SAVE_SCHEMA_VERSION}; the save was discarded.`;
    return {
      ok: false,
      reason: 'schema-mismatch',
      message,
      ...(typeof version === 'number' ? { foundVersion: version } : {}),
    };
  }

  if (typeof parsed.savedAt !== 'string') {
    return {
      ok: false,
      reason: 'invalid-state',
      message: 'Save envelope savedAt is invalid; the save was discarded.',
    };
  }

  const error = runStateError(parsed.state);
  if (error) {
    return {
      ok: false,
      reason: 'invalid-state',
      message: `Save state is invalid (${error}); the save was discarded.`,
    };
  }

  return {
    ok: true,
    state: parsed.state as RunState,
    savedAt: parsed.savedAt,
  };
}

export function autoSaveShouldWrite(
  lastWrittenRevision: number,
  snapshot: SaveStateSnapshot,
): boolean {
  return snapshot.revision > 0 && snapshot.revision !== lastWrittenRevision;
}
