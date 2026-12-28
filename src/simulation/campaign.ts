import type {
  CraftedGoodDef,
  GameConfig,
  GateDef,
  OreType,
  RecipeDef,
  SectorDef,
  SkillNodeDef,
} from './types';
import type { MissionDef } from './story';

export type CargoItemDef = OreType | CraftedGoodDef;

export function findOreType(config: GameConfig, id: string): OreType | undefined {
  return config.oreTypes.find((oreType) => oreType.id === id);
}

export function findCraftedGood(
  config: GameConfig,
  id: string,
): CraftedGoodDef | undefined {
  return config.craftedGoods.find((good) => good.id === id);
}

/** Find a cargo item definition by id across ore types and crafted goods. */
export function findCargoItem(config: GameConfig, id: string): CargoItemDef | undefined {
  return findOreType(config, id) ?? findCraftedGood(config, id);
}

/**
 * Price per unit of a cargo item in credits, or undefined when the item is
 * unknown to the config's ore types and crafted goods.
 */
export function getItemPrice(config: GameConfig, id: string): number | undefined {
  return findCargoItem(config, id)?.pricePerUnit;
}

export function findRecipe(config: GameConfig, id: string): RecipeDef | undefined {
  return config.recipes.find((recipe) => recipe.id === id);
}

export function findSkillNode(config: GameConfig, id: string): SkillNodeDef | undefined {
  return config.skillTree.find((node) => node.id === id);
}

export function findMission(config: GameConfig, id: string): MissionDef | undefined {
  return config.story.missions.find((mission) => mission.id === id);
}

export function findSector(config: GameConfig, id: string): SectorDef | undefined {
  return config.sectors.find((sector) => sector.id === id);
}

export function findGate(sector: SectorDef, gateId: string): GateDef | undefined {
  return sector.gates.find((gate) => gate.id === gateId);
}
