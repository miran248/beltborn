import type { GameConfig, RecipeDef, RecipeIngredient } from './types';

export type RefineFailure =
  | 'not-docked'
  | 'unknown-recipe'
  | 'insufficient-ingredients'
  | 'insufficient-credits'
  | 'insufficient-cargo';

export interface CraftPlan {
  recipe: RecipeDef;
  consumed: Readonly<Record<string, number>>;
  outputId: string;
  outputCount: number;
  creditFee: number;
}

export type RefineCheck =
  | { ok: true; plan: CraftPlan }
  | { ok: false; reason: RefineFailure };

export interface RefineState {
  docked: boolean;
  cargo: Readonly<Record<string, number>>;
  credits: number;
  cargoCapacity: number;
}

export function cargoUnits(cargo: Readonly<Record<string, number>>): number {
  let total = 0;
  for (const amount of Object.values(cargo)) {
    total += amount;
  }
  return total;
}

/**
 * Pure refine check shared by the simulation and the dock UI.
 * "any-ore" ingredients consume ore deterministically across config.oreTypes order.
 */
export function checkRefine(
  config: GameConfig,
  recipeId: string,
  state: RefineState,
): RefineCheck {
  if (!state.docked) {
    return { ok: false, reason: 'not-docked' };
  }
  const recipe = config.recipes.find((candidate) => candidate.id === recipeId);
  if (!recipe) {
    return { ok: false, reason: 'unknown-recipe' };
  }

  const remaining: Record<string, number> = {};
  for (const [id, count] of Object.entries(state.cargo)) {
    remaining[id] = count;
  }
  const consumed: Record<string, number> = {};

  for (const ingredient of recipe.ingredients) {
    if (ingredient.kind === 'item') {
      const available = remaining[ingredient.itemId] ?? 0;
      if (available < ingredient.count) {
        return { ok: false, reason: 'insufficient-ingredients' };
      }
      remaining[ingredient.itemId] = available - ingredient.count;
      consumed[ingredient.itemId] =
        (consumed[ingredient.itemId] ?? 0) + ingredient.count;
      continue;
    }

    let need = ingredient.count;
    for (const oreType of config.oreTypes) {
      if (need <= 0) break;
      const available = remaining[oreType.id] ?? 0;
      if (available <= 0) continue;
      const take = Math.min(need, available);
      remaining[oreType.id] = available - take;
      consumed[oreType.id] = (consumed[oreType.id] ?? 0) + take;
      need -= take;
    }
    if (need > 0) {
      return { ok: false, reason: 'insufficient-ingredients' };
    }
  }

  if (state.credits < recipe.creditFee) {
    return { ok: false, reason: 'insufficient-credits' };
  }

  const used = cargoUnits(state.cargo);
  const consumedUnits = Object.values(consumed).reduce(
    (sum, count) => sum + count,
    0,
  );
  const nextUsed = used - consumedUnits + recipe.output.count;
  if (nextUsed > state.cargoCapacity) {
    return { ok: false, reason: 'insufficient-cargo' };
  }

  return {
    ok: true,
    plan: {
      recipe,
      consumed,
      outputId: recipe.output.itemId,
      outputCount: recipe.output.count,
      creditFee: recipe.creditFee,
    },
  };
}

export function itemPrice(config: GameConfig, itemId: string): number | null {
  const oreType = config.oreTypes.find((candidate) => candidate.id === itemId);
  if (oreType) return oreType.pricePerUnit;
  const good = config.goods.find((candidate) => candidate.id === itemId);
  return good ? good.pricePerUnit : null;
}

export function itemName(config: GameConfig, itemId: string): string {
  const oreType = config.oreTypes.find((candidate) => candidate.id === itemId);
  if (oreType) return oreType.name;
  const good = config.goods.find((candidate) => candidate.id === itemId);
  return good ? good.name : itemId;
}

export interface SellLine {
  itemId: string;
  name: string;
  count: number;
  pricePerUnit: number;
  total: number;
}

export interface SaleSummary {
  units: number;
  creditsEarned: number;
  lines: SellLine[];
}

/** Price every ore type and crafted good held in cargo at its per-item price. */
export function evaluateSale(
  config: GameConfig,
  cargo: Readonly<Record<string, number>>,
): SaleSummary {
  const lines: SellLine[] = [];
  let creditsEarned = 0;
  for (const item of [...config.oreTypes, ...config.goods]) {
    const count = cargo[item.id] ?? 0;
    if (count <= 0) continue;
    const total = count * item.pricePerUnit;
    creditsEarned += total;
    lines.push({
      itemId: item.id,
      name: item.name,
      count,
      pricePerUnit: item.pricePerUnit,
      total,
    });
  }
  return { units: cargoUnits(cargo), creditsEarned, lines };
}

export function describeIngredient(
  config: GameConfig,
  ingredient: RecipeIngredient,
): string {
  if (ingredient.kind === 'item') {
    return `${ingredient.count} × ${itemName(config, ingredient.itemId)}`;
  }
  return `${ingredient.count} × Raw ore (any type)`;
}

export function recipeOutputValue(config: GameConfig, recipe: RecipeDef): number {
  const price = itemPrice(config, recipe.output.itemId) ?? 0;
  return price * recipe.output.count;
}
