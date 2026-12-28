import type { GameConfig, RunState, SaveStateSnapshot } from './types';
import { StoryState, STORY_SAVE_VERSION, type StoryPhase } from './story';
import {
  deriveSkillStats,
  findSkillNode,
  levelFromXp,
  unspentSkillPoints,
} from './progression';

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

function isNonNegativeNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0;
}

function isNumberRecord(value: unknown): value is Record<string, number> {
  if (!isRecord(value)) return false;
  return Object.values(value).every(isFiniteNumber);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

const STORY_PHASES: readonly StoryPhase[] = ['story', 'epilogue', 'post-game'];

function storyStateError(raw: unknown): string | null {
  if (!isRecord(raw)) return 'story is not an object';
  if (raw.schemaVersion !== STORY_SAVE_VERSION) return 'story.schemaVersion is invalid';
  if (!STORY_PHASES.includes(raw.phase as StoryPhase)) return 'story.phase is invalid';
  if (
    !isFiniteNumber(raw.currentMissionIndex) ||
    !Number.isInteger(raw.currentMissionIndex) ||
    raw.currentMissionIndex < 0
  ) {
    return 'story.currentMissionIndex is invalid';
  }
  if (!isStringArray(raw.completedMissionIds)) {
    return 'story.completedMissionIds is invalid';
  }
  if (!isStringArray(raw.completedChapterIds)) {
    return 'story.completedChapterIds is invalid';
  }

  if (!isRecord(raw.missionProgress)) return 'story.missionProgress is invalid';
  for (const [missionId, objectives] of Object.entries(raw.missionProgress)) {
    if (!isRecord(objectives)) {
      return `story.missionProgress.${missionId} is invalid`;
    }
    for (const [objectiveId, value] of Object.entries(objectives)) {
      if (!isNonNegativeNumber(value)) {
        return `story.missionProgress.${missionId}.${objectiveId} is invalid`;
      }
    }
  }

  if (!isRecord(raw.sideOrders)) return 'story.sideOrders is invalid';
  for (const [id, state] of Object.entries(raw.sideOrders)) {
    if (!isRecord(state)) return `story.sideOrders.${id} is invalid`;
    if (
      typeof state.accepted !== 'boolean' ||
      !isNonNegativeNumber(state.progress) ||
      !isNonNegativeNumber(state.completedCount)
    ) {
      return `story.sideOrders.${id} is invalid`;
    }
  }

  if (!Array.isArray(raw.generatedOrders)) return 'story.generatedOrders is invalid';
  for (const order of raw.generatedOrders) {
    if (!isRecord(order)) return 'story.generatedOrders entry is invalid';
    if (
      typeof order.id !== 'string' ||
      (order.verb !== 'mine' && order.verb !== 'deliver') ||
      typeof order.itemId !== 'string' ||
      !isNonNegativeNumber(order.amount) ||
      !isFiniteNumber(order.rewardCredits) ||
      !isFiniteNumber(order.rewardXp) ||
      typeof order.accepted !== 'boolean' ||
      !isNonNegativeNumber(order.progress)
    ) {
      return 'story.generatedOrders entry is invalid';
    }
  }

  if (!isNonNegativeNumber(raw.generatedCounter)) {
    return 'story.generatedCounter is invalid';
  }

  if (!Array.isArray(raw.messages)) return 'story.messages is invalid';
  for (const message of raw.messages) {
    if (!isRecord(message)) return 'story.messages entry is invalid';
    if (
      (message.kind !== 'transmission' && message.kind !== 'dialogue') ||
      typeof message.speaker !== 'string' ||
      typeof message.text !== 'string' ||
      !isFiniteNumber(message.duration) ||
      !isFiniteNumber(message.remaining)
    ) {
      return 'story.messages entry is invalid';
    }
  }

  if (!isFiniteNumber(raw.xpEarned)) return 'story.xpEarned is invalid';
  if (!isFiniteNumber(raw.creditsEarned)) return 'story.creditsEarned is invalid';
  return null;
}

function runStateError(value: unknown, config?: GameConfig): string | null {
  if (!isRecord(value)) return 'state is not an object';

  if (typeof value.sectorId !== 'string' || value.sectorId.length === 0) {
    return 'sectorId is invalid';
  }
  if (config && !config.sectors.some((sector) => sector.id === value.sectorId)) {
    return 'sectorId is unknown';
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
  if (!isFiniteNumber(value.credits)) return 'credits is invalid';

  const progression = value.progression;
  if (!isRecord(progression)) return 'progression is invalid';
  if (!isNonNegativeNumber(progression.xp)) return 'progression.xp is invalid';
  if (
    !isNonNegativeNumber(progression.level) ||
    !Number.isInteger(progression.level) ||
    progression.level < 1
  ) {
    return 'progression.level is invalid';
  }
  if (
    !isNonNegativeNumber(progression.skillPoints) ||
    !Number.isInteger(progression.skillPoints)
  ) {
    return 'progression.skillPoints is invalid';
  }
  if (!isNumberRecord(progression.skillRanks)) return 'progression.skillRanks is invalid';
  for (const [nodeId, rank] of Object.entries(progression.skillRanks)) {
    if (!Number.isInteger(rank) || rank < 0) {
      return `progression.skillRanks.${nodeId} is invalid`;
    }
  }
  if (config) {
    const levelInfo = levelFromXp(config, progression.xp);
    if (progression.level !== levelInfo.level) {
      return 'progression.level does not match xp';
    }
    if (
      progression.skillPoints !==
      unspentSkillPoints(config, levelInfo.level, progression.skillRanks)
    ) {
      return 'progression.skillPoints does not match ranks';
    }
    for (const [nodeId, rank] of Object.entries(progression.skillRanks)) {
      const node = findSkillNode(config, nodeId);
      if (!node) return `progression.skillRanks.${nodeId} is unknown`;
      if (rank > node.maxRank) return `progression.skillRanks.${nodeId} exceeds max rank`;
    }
  }

  if (!isRecord(value.refineYieldCarry)) return 'refineYieldCarry is invalid';
  for (const [itemId, carry] of Object.entries(value.refineYieldCarry)) {
    if (!isNonNegativeNumber(carry)) {
      return `refineYieldCarry.${itemId} is invalid`;
    }
  }

  const hull = value.hull;
  if (!isRecord(hull)) return 'hull is invalid';
  if (!isNonNegativeNumber(hull.value) || !isNonNegativeNumber(hull.max)) {
    return 'hull values are invalid';
  }
  if (hull.value > hull.max) {
    return 'hull.value exceeds hull.max';
  }
  if (config) {
    const stats = deriveSkillStats(config, progression.skillRanks as Record<string, number>);
    if (hull.max !== stats.hullMax) {
      return 'hull.max does not match skill ranks';
    }
  }

  if (!isNonNegativeNumber(value.towCount) || !Number.isInteger(value.towCount)) {
    return 'towCount is invalid';
  }
  if (!isNumberRecord(value.lastTowCargoLost)) return 'lastTowCargoLost is invalid';

  if (!Array.isArray(value.rocks)) return 'rocks is invalid';
  for (const rock of value.rocks) {
    if (!isRecord(rock)) return 'rock entry is invalid';
    if (typeof rock.id !== 'string') return 'rock.id is invalid';
    for (const key of ['x', 'y', 'vx', 'vy'] as const) {
      if (!isFiniteNumber(rock[key])) return `rock.${key} is invalid`;
    }
  }

  if (!isFiniteNumber(value.chapter)) return 'chapter is invalid';
  if (typeof value.postGame !== 'boolean') return 'postGame is invalid';

  if (value.story !== null) {
    const storyError = storyStateError(value.story);
    if (storyError) return storyError;
    if (config) {
      const storyResult = StoryState.fromSave(config.story, value.story);
      if (!storyResult.ok) {
        return `story state rejected (${storyResult.reason})`;
      }
    }
  }

  return null;
}

export function isRunState(value: unknown, config?: GameConfig): value is RunState {
  return runStateError(value, config) === null;
}

export function deserializeRunState(
  raw: string,
  config?: GameConfig,
): DeserializeResult {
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
      reason: 'invalid-state',
      message: 'Save data is not a save object; the save was discarded.',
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

  const error = runStateError(parsed.state, config);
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
