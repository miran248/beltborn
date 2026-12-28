import type {
  GameConfig,
  SkillNodeDef,
  SkillStats,
} from './types';

export interface LevelProgress {
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number | null;
}

export type SkillPurchaseFailure =
  | 'unknown-node'
  | 'max-rank'
  | 'level-too-low'
  | 'prerequisite-missing'
  | 'insufficient-points';

export type SkillPurchaseResult =
  | { ok: true }
  | { ok: false; reason: SkillPurchaseFailure };

export interface SkillPurchaseContext {
  level: number;
  skillPoints: number;
  nodeRanks: Readonly<Record<string, number>>;
}

export interface SkillNodeStatus {
  rank: number;
  canBuy: boolean;
  blockedReason: SkillPurchaseFailure | null;
}

export function levelFromXp(config: GameConfig, xp: number): LevelProgress {
  const thresholds = config.progression.xpThresholds;
  const totalXp = Math.max(0, xp);
  let levelIndex = 0;
  for (let index = 0; index < thresholds.length; index += 1) {
    const threshold = thresholds[index];
    if (threshold !== undefined && totalXp >= threshold) {
      levelIndex = index;
    } else {
      break;
    }
  }
  const currentThreshold = thresholds[levelIndex] ?? 0;
  const nextThreshold = thresholds[levelIndex + 1];
  const xpIntoLevel = totalXp - currentThreshold;
  if (nextThreshold === undefined) {
    return { level: levelIndex + 1, xpIntoLevel, xpForNextLevel: null };
  }
  return {
    level: levelIndex + 1,
    xpIntoLevel,
    xpForNextLevel: nextThreshold - currentThreshold,
  };
}

export function totalSkillPoints(config: GameConfig, level: number): number {
  const progression = config.progression;
  return (
    progression.startingSkillPoints +
    Math.max(0, level - 1) * progression.skillPointsPerLevel
  );
}

export function findSkillNode(
  config: GameConfig,
  nodeId: string,
): SkillNodeDef | undefined {
  return config.progression.nodes.find((node) => node.id === nodeId);
}

export function spentSkillPoints(
  config: GameConfig,
  nodeRanks: Readonly<Record<string, number>>,
): number {
  let spent = 0;
  for (const node of config.progression.nodes) {
    const rank = nodeRanks[node.id] ?? 0;
    if (rank > 0) {
      spent += rank * node.pointCostPerRank;
    }
  }
  return spent;
}

export function unspentSkillPoints(
  config: GameConfig,
  level: number,
  nodeRanks: Readonly<Record<string, number>>,
): number {
  return totalSkillPoints(config, level) - spentSkillPoints(config, nodeRanks);
}

export function respecCost(
  config: GameConfig,
  nodeRanks: Readonly<Record<string, number>>,
): number {
  const spent = spentSkillPoints(config, nodeRanks);
  if (spent <= 0) return 0;
  return (
    config.progression.respec.baseCost +
    spent * config.progression.respec.costPerPoint
  );
}

export function checkSkillNodePurchase(
  node: SkillNodeDef,
  context: SkillPurchaseContext,
): SkillPurchaseResult {
  const rank = context.nodeRanks[node.id] ?? 0;
  if (rank >= node.maxRank) {
    return { ok: false, reason: 'max-rank' };
  }
  if (context.level < node.requiredLevel) {
    return { ok: false, reason: 'level-too-low' };
  }
  if (node.requires !== null) {
    const prerequisiteRank = context.nodeRanks[node.requires] ?? 0;
    if (prerequisiteRank < 1) {
      return { ok: false, reason: 'prerequisite-missing' };
    }
  }
  if (context.skillPoints < node.pointCostPerRank) {
    return { ok: false, reason: 'insufficient-points' };
  }
  return { ok: true };
}

export function canBuySkillNode(
  config: GameConfig,
  context: SkillPurchaseContext,
  nodeId: string,
): SkillPurchaseResult {
  const node = findSkillNode(config, nodeId);
  if (!node) {
    return { ok: false, reason: 'unknown-node' };
  }
  return checkSkillNodePurchase(node, context);
}

/** Per-node rank and purchase availability for the read-only UI snapshot. */
export function skillNodeStatuses(
  config: GameConfig,
  context: SkillPurchaseContext,
): Record<string, SkillNodeStatus> {
  const statuses: Record<string, SkillNodeStatus> = {};
  for (const node of config.progression.nodes) {
    const result = checkSkillNodePurchase(node, context);
    statuses[node.id] = {
      rank: context.nodeRanks[node.id] ?? 0,
      canBuy: result.ok,
      blockedReason: result.ok ? null : result.reason,
    };
  }
  return statuses;
}

export function baseSkillStats(config: GameConfig): SkillStats {
  return {
    cargoCapacity: config.cargo.capacity,
    thrustAcceleration: config.ship.thrustAcceleration,
    maxSpeed: config.ship.maxSpeed,
    hullMax: config.ship.hullMax,
    miningRange: config.mining.range,
    miningArcDegrees: config.mining.arcDegrees,
    miningRate: config.mining.baseRate,
    sellPriceMultiplier: 1,
    refineryYield: 1,
    contractRewardMultiplier: 1,
  };
}

export function deriveSkillStats(
  config: GameConfig,
  nodeRanks: Readonly<Record<string, number>>,
): SkillStats {
  const stats = baseSkillStats(config);
  for (const node of config.progression.nodes) {
    const rank = Math.min(
      node.maxRank,
      Math.max(0, nodeRanks[node.id] ?? 0),
    );
    for (let currentRank = 0; currentRank < rank; currentRank += 1) {
      for (const effect of node.effect) {
        stats[effect.stat] =
          (stats[effect.stat] + (effect.add ?? 0)) * (effect.multiplier ?? 1);
      }
    }
  }
  return stats;
}
