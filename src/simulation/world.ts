import type { GameConfig, GateDef, ScanTargetDef, SectorDef, Vec2 } from './types';

export interface ChapterProgress {
  chapter: number;
  postGame: boolean;
}

/** Look up a sector definition by id; throws when the config names an unknown sector. */
export function getSector(config: GameConfig, sectorId: string): SectorDef {
  const sector = config.sectors.find((candidate) => candidate.id === sectorId);
  if (!sector) {
    throw new Error(`beltborn: unknown sector ${sectorId}`);
  }
  return sector;
}

/**
 * Pure gate unlock rule: a gate opens once the run reaches its required chapter
 * (chapter 1 opens the inner rim, chapter 2 the deep field, chapter 3 the sealed
 * claim); the post-game sandbox opens every gate. A requiredChapter of 0 means
 * the gate is always open (the return gates toward home).
 */
export function isGateUnlocked(gate: GateDef, progress: ChapterProgress): boolean {
  return progress.postGame || progress.chapter >= gate.requiredChapter;
}

/** A ship or point is inside a gate ring at or within the ring radius. */
export function isPointInGateRing(gate: GateDef, point: Vec2): boolean {
  return Math.hypot(point.x - gate.x, point.y - gate.y) <= gate.radius;
}

/** The sector a gate leads to. */
export function gateDestination(config: GameConfig, gate: GateDef): SectorDef {
  return getSector(config, gate.destinationSectorId);
}

/**
 * Human-readable unlock condition for a gate, driven from the configured story:
 * the mission or chapter that unlocks the gate's destination sector. Return gates
 * (requiredChapter 0) are always open and have no condition.
 */
export function gateUnlockCondition(config: GameConfig, gate: GateDef): string | null {
  if (gate.requiredChapter === 0) return null;
  const destination = gate.destinationSectorId;
  const mission = config.story.missions.find((candidate) =>
    (candidate.unlockGateIds ?? []).includes(destination),
  );
  if (mission) {
    const chapter = config.story.chapters.find(
      (candidate) => candidate.id === mission.chapterId,
    );
    const chapterLabel = chapter
      ? `chapter ${chapter.number} (${chapter.title})`
      : 'the campaign';
    return `complete mission "${mission.title}" in ${chapterLabel}`;
  }
  const chapter = config.story.chapters.find((candidate) =>
    candidate.unlockGateIds.includes(destination),
  );
  if (chapter) {
    return `complete chapter ${chapter.number}: ${chapter.title}`;
  }
  return `reach chapter ${gate.requiredChapter}`;
}

/** The nearest scan target whose scan radius contains the point, or null. */
export function findScanTargetInRange(
  targets: readonly ScanTargetDef[],
  point: Vec2,
): ScanTargetDef | null {
  let best: ScanTargetDef | null = null;
  let bestDistance = Infinity;
  for (const target of targets) {
    const distance = Math.hypot(point.x - target.x, point.y - target.y);
    if (distance > target.radius) continue;
    if (distance < bestDistance) {
      best = target;
      bestDistance = distance;
    }
  }
  return best;
}

/** The nearest gate whose ring contains the point, or null when outside every ring. */
export function findGateInRange(gates: readonly GateDef[], point: Vec2): GateDef | null {
  let best: GateDef | null = null;
  let bestDistance = Infinity;
  for (const gate of gates) {
    if (!isPointInGateRing(gate, point)) continue;
    const distance = Math.hypot(point.x - gate.x, point.y - gate.y);
    if (distance < bestDistance) {
      best = gate;
      bestDistance = distance;
    }
  }
  return best;
}
