import type {
  GameConfig,
  RecipeDef,
  RecipeIngredient,
} from '../simulation/types';
import type { SimSnapshot } from '../simulation/simulation';
import type { ScreenPoint } from '../render/gameRenderer';
import type { RefineFailure } from '../simulation/refining';

export const KEYBOARD_HINT = 'WASD thrust · Mouse aim · LMB mine · E dock/gate · M log';
export const GAMEPAD_HINT = 'LS thrust · RS aim · RT mine · A dock/gate · Y log';
export const DOCK_KEYBOARD_HINT = 'Arrows select · Enter confirm · E/Esc undock';
export const DOCK_GAMEPAD_HINT = 'D-pad select · A confirm · B undock';

export interface HudHandlers {
  onSellAll: () => void;
  onBuyUpgrade: (id: string) => void;
  onUndock: () => void;
  onRefine: (recipeId: string) => void;
  onRepair: () => void;
}

export interface DockMenuEdges {
  up: boolean;
  down: boolean;
  confirm: boolean;
}

interface UpgradeRow {
  id: string;
  cost: number;
  ownedBadge: HTMLSpanElement;
  button: HTMLButtonElement;
}

interface RecipeRow {
  recipe: RecipeDef;
  reason: HTMLSpanElement;
  button: HTMLButtonElement;
}

const REFINE_REASON_TEXT: Record<RefineFailure, string> = {
  'not-docked': '',
  'unknown-recipe': 'Recipe unavailable',
  'insufficient-ingredients': 'Not enough ingredients',
  'insufficient-credits': 'Not enough credits for the fee',
  'insufficient-cargo': 'Not enough cargo space',
};

function displayHull(value: number): number {
  return Math.max(0, Math.ceil(value));
}

function itemName(config: GameConfig, itemId: string): string {
  const oreType = config.oreTypes.find((candidate) => candidate.id === itemId);
  if (oreType) return oreType.name;
  const good = config.goods.find((candidate) => candidate.id === itemId);
  return good ? good.name : itemId;
}

function itemPrice(config: GameConfig, itemId: string): number {
  const oreType = config.oreTypes.find((candidate) => candidate.id === itemId);
  if (oreType) return oreType.pricePerUnit;
  const good = config.goods.find((candidate) => candidate.id === itemId);
  return good ? good.pricePerUnit : 0;
}

function recipeOutputValue(config: GameConfig, recipe: RecipeDef): number {
  return itemPrice(config, recipe.output.itemId) * recipe.output.count;
}

function describeIngredient(
  config: GameConfig,
  ingredient: RecipeIngredient,
): string {
  if (ingredient.kind === 'item') {
    return `${ingredient.count} × ${itemName(config, ingredient.itemId)}`;
  }
  return `${ingredient.count} × Raw ore (any type)`;
}

function pointInCircle(
  px: number,
  py: number,
  cx: number,
  cy: number,
  radius: number,
): boolean {
  return Math.hypot(px - cx, py - cy) <= radius;
}

export class Hud {
  private readonly root: HTMLDivElement;
  private readonly creditsValue: HTMLSpanElement;
  private readonly cargoValue: HTMLSpanElement;
  private readonly hullValue: HTMLSpanElement;
  private readonly hullBarFill: HTMLDivElement;
  private readonly sectorValue: HTMLSpanElement;
  private readonly hazardWarning: HTMLDivElement;
  private readonly towNotice: HTMLDivElement;
  private readonly dockPrompt: HTMLDivElement;
  private readonly gatePrompt: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly stationLabel: HTMLDivElement;
  private readonly overlay: HTMLDivElement;
  private readonly panelTitle: HTMLHeadingElement;
  private readonly sellDetail: HTMLDivElement;
  private readonly sellButton: HTMLButtonElement;
  private readonly recipeRows: RecipeRow[] = [];
  private readonly repairHullLine: HTMLDivElement;
  private readonly repairReason: HTMLSpanElement;
  private readonly repairButton: HTMLButtonElement;
  private readonly upgradeRows: UpgradeRow[] = [];
  private docked = false;
  private blockingDialogue = false;
  private lastTowCount = 0;
  private towNoticeTimer: number | null = null;

  constructor(
    private readonly config: GameConfig,
    handlers: HudHandlers,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'hud-root';

    const stats = document.createElement('div');
    stats.className = 'hud-stats';
    const makeChip = (className: string, label: string): HTMLDivElement => {
      const chip = document.createElement('div');
      chip.className = `hud-chip ${className}`;
      const labelElement = document.createElement('span');
      labelElement.className = 'hud-chip-label';
      labelElement.textContent = label;
      chip.append(labelElement);
      return chip;
    };
    const creditsChip = makeChip('hud-chip-credits', 'Credits');
    this.creditsValue = document.createElement('span');
    this.creditsValue.className = 'hud-chip-value';
    creditsChip.append(this.creditsValue);
    const cargoChip = makeChip('hud-chip-cargo', 'Cargo');
    this.cargoValue = document.createElement('span');
    this.cargoValue.className = 'hud-chip-value';
    cargoChip.append(this.cargoValue);
    const hullChip = makeChip('hud-chip-hull', 'Hull');
    this.hullValue = document.createElement('span');
    this.hullValue.className = 'hud-chip-value';
    hullChip.append(this.hullValue);
    const hullBar = document.createElement('div');
    hullBar.className = 'hull-bar';
    this.hullBarFill = document.createElement('div');
    this.hullBarFill.className = 'hull-bar-fill';
    hullBar.append(this.hullBarFill);
    hullChip.append(hullBar);
    const sectorChip = makeChip('hud-chip-sector', 'Sector');
    this.sectorValue = document.createElement('span');
    this.sectorValue.className = 'hud-chip-value';
    sectorChip.append(this.sectorValue);
    stats.append(creditsChip, cargoChip, hullChip, sectorChip);

    this.hazardWarning = document.createElement('div');
    this.hazardWarning.className = 'hud-warning hidden';

    this.towNotice = document.createElement('div');
    this.towNotice.className = 'hud-notice hidden';

    this.dockPrompt = document.createElement('div');
    this.dockPrompt.className = 'hud-prompt hidden';

    this.gatePrompt = document.createElement('div');
    this.gatePrompt.className = 'hud-prompt hud-gate-prompt hidden';

    this.hint = document.createElement('div');
    this.hint.className = 'hud-hint';

    this.stationLabel = document.createElement('div');
    this.stationLabel.className = 'station-label hidden';

    this.overlay = document.createElement('div');
    this.overlay.className = 'dock-overlay hidden';

    const panel = document.createElement('div');
    panel.className = 'dock-panel';

    const header = document.createElement('div');
    header.className = 'dock-header';
    const title = document.createElement('h2');
    title.className = 'dock-title';
    this.panelTitle = title;
    const subtitle = document.createElement('div');
    subtitle.className = 'dock-subtitle';
    subtitle.textContent = 'Trade · Refine · Refit · Orders';
    header.append(title, subtitle);
    panel.append(header);

    const sellSection = document.createElement('section');
    const sellTitle = document.createElement('h3');
    sellTitle.textContent = 'Sell';
    this.sellDetail = document.createElement('div');
    this.sellDetail.className = 'sell-detail';
    this.sellButton = document.createElement('button');
    this.sellButton.type = 'button';
    this.sellButton.className = 'btn btn-primary';
    this.sellButton.textContent = 'Sell all';
    this.sellButton.addEventListener('click', handlers.onSellAll);
    sellSection.append(sellTitle, this.sellDetail, this.sellButton);

    const refineSection = document.createElement('section');
    const refineTitle = document.createElement('h3');
    refineTitle.textContent = 'Refine';
    const refineList = document.createElement('div');
    refineList.className = 'recipe-list';
    for (const recipe of config.recipes) {
      const row = document.createElement('div');
      row.className = 'recipe-row';

      const info = document.createElement('div');
      info.className = 'recipe-info';
      const nameLine = document.createElement('div');
      nameLine.className = 'recipe-name';
      nameLine.append(recipe.name);
      const tier = document.createElement('span');
      tier.className = 'tier-badge';
      tier.textContent = `Tier ${recipe.tier}`;
      nameLine.append(' ', tier);
      const description = document.createElement('div');
      description.className = 'recipe-desc';
      description.textContent = recipe.description;
      const detail = document.createElement('div');
      detail.className = 'recipe-detail';
      const inputs = recipe.ingredients
        .map((ingredient) => describeIngredient(config, ingredient))
        .join(' + ');
      const output = `${recipe.output.count} × ${itemName(config, recipe.output.itemId)}`;
      detail.textContent =
        `${inputs} → ${output} · fee ${recipe.creditFee} credits · value ` +
        `${recipeOutputValue(config, recipe)} credits`;
      info.append(nameLine, description, detail);

      const actions = document.createElement('div');
      actions.className = 'recipe-actions';
      const reason = document.createElement('span');
      reason.className = 'action-reason hidden';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.textContent = 'Refine';
      button.addEventListener('click', () => handlers.onRefine(recipe.id));
      actions.append(reason, button);

      row.append(info, actions);
      refineList.append(row);
      this.recipeRows.push({ recipe, reason, button });
    }
    refineSection.append(refineTitle, refineList);

    const hullSection = document.createElement('section');
    const hullTitle = document.createElement('h3');
    hullTitle.textContent = 'Hull';
    this.repairHullLine = document.createElement('div');
    this.repairHullLine.className = 'repair-hull';
    const repairActions = document.createElement('div');
    repairActions.className = 'repair-actions';
    this.repairReason = document.createElement('span');
    this.repairReason.className = 'action-reason hidden';
    this.repairButton = document.createElement('button');
    this.repairButton.type = 'button';
    this.repairButton.className = 'btn';
    this.repairButton.textContent = 'Repair hull';
    this.repairButton.addEventListener('click', handlers.onRepair);
    repairActions.append(this.repairReason, this.repairButton);
    hullSection.append(hullTitle, this.repairHullLine, repairActions);

    const upgradesSection = document.createElement('section');
    const upgradesTitle = document.createElement('h3');
    upgradesTitle.textContent = 'Upgrades';
    const upgradeList = document.createElement('div');
    upgradeList.className = 'upgrade-list';
    for (const upgrade of config.upgrades) {
      const row = document.createElement('div');
      row.className = 'upgrade-row';

      const info = document.createElement('div');
      info.className = 'upgrade-info';
      const nameLine = document.createElement('div');
      nameLine.className = 'upgrade-name';
      nameLine.append(upgrade.name);
      const ownedBadge = document.createElement('span');
      ownedBadge.className = 'owned-badge hidden';
      ownedBadge.textContent = 'Owned';
      nameLine.append(' ', ownedBadge);
      const description = document.createElement('div');
      description.className = 'upgrade-desc';
      description.textContent = upgrade.description;
      info.append(nameLine, description);

      const cost = document.createElement('div');
      cost.className = 'upgrade-cost';
      cost.textContent = `${upgrade.cost} credits`;

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.textContent = 'Buy';
      button.addEventListener('click', () => handlers.onBuyUpgrade(upgrade.id));

      row.append(info, cost, button);
      upgradeList.append(row);
      this.upgradeRows.push({ id: upgrade.id, cost: upgrade.cost, ownedBadge, button });
    }
    upgradesSection.append(upgradesTitle, upgradeList);

    const footer = document.createElement('div');
    footer.className = 'dock-footer';
    const undockButton = document.createElement('button');
    undockButton.type = 'button';
    undockButton.className = 'btn btn-ghost';
    undockButton.textContent = 'Undock';
    undockButton.addEventListener('click', handlers.onUndock);
    footer.append(undockButton);

    panel.append(
      sellSection,
      refineSection,
      hullSection,
      upgradesSection,
      footer,
    );
    this.overlay.append(panel);

    this.root.append(
      stats,
      this.hazardWarning,
      this.towNotice,
      this.dockPrompt,
      this.gatePrompt,
      this.hint,
      this.stationLabel,
      this.overlay,
    );

    const container = document.getElementById('hud') ?? document.body;
    container.replaceChildren(this.root);
  }

  update(snapshot: SimSnapshot): void {
    const wasDocked = this.docked;
    const wasBlockingDialogue = this.blockingDialogue;
    this.docked = snapshot.docked;
    this.blockingDialogue = snapshot.story?.blockingDialogue === true;

    this.creditsValue.textContent = String(snapshot.credits);
    this.cargoValue.textContent = `${snapshot.cargo.used} / ${snapshot.cargo.capacity}`;
    this.hullValue.textContent =
      `${displayHull(snapshot.hull.value)} / ${snapshot.hull.max}`;
    const hullFraction =
      snapshot.hull.max > 0
        ? Math.max(0, Math.min(1, snapshot.hull.value / snapshot.hull.max))
        : 0;
    this.hullBarFill.style.width = `${Math.round(hullFraction * 100)}%`;
    this.sectorValue.textContent = snapshot.sector.name;
    this.stationLabel.textContent = snapshot.station.name;
    this.panelTitle.textContent = snapshot.station.name;

    this.updateHazardWarning(snapshot);
    this.updateTowNotice(snapshot);

    const gamepad = snapshot.activeDevice === 'gamepad';
    if (snapshot.docked) {
      this.hint.textContent = gamepad ? DOCK_GAMEPAD_HINT : DOCK_KEYBOARD_HINT;
    } else {
      this.hint.textContent = gamepad ? GAMEPAD_HINT : KEYBOARD_HINT;
    }
    this.dockPrompt.textContent = gamepad ? 'Press A to dock' : 'Press E to dock';
    this.dockPrompt.classList.toggle(
      'hidden',
      !(snapshot.canDock && !snapshot.docked),
    );
    this.overlay.classList.toggle('hidden', !snapshot.docked);

    const prompt = snapshot.gatePrompt;
    const showGate = prompt !== null && !snapshot.docked;
    this.gatePrompt.classList.toggle('hidden', !showGate);
    this.gatePrompt.classList.toggle(
      'gate-locked',
      showGate && prompt !== null && !prompt.unlocked,
    );
    if (prompt && showGate) {
      if (prompt.unlocked) {
        this.gatePrompt.textContent = gamepad
          ? `Press A to travel to ${prompt.destinationName}`
          : `Press E to travel to ${prompt.destinationName}`;
      } else {
        this.gatePrompt.textContent =
          `Gate to ${prompt.destinationName} sealed — opens at chapter ${prompt.requiredChapter}`;
      }
    }

    const saleLines = [...this.config.oreTypes, ...this.config.goods]
      .map((item) => {
        const count = snapshot.cargo.units[item.id] ?? 0;
        if (count <= 0) return null;
        return (
          `${item.name}: ${count} units × ${item.pricePerUnit} credits ` +
          `= ${count * item.pricePerUnit} credits`
        );
      })
      .filter((line): line is string => line !== null);
    this.sellDetail.textContent =
      saleLines.length > 0 ? saleLines.join(' · ') : 'Cargo hold is empty.';
    this.sellButton.disabled = snapshot.cargo.used <= 0;

    for (const row of this.recipeRows) {
      const option = snapshot.refineOptions.find(
        (candidate) => candidate.recipeId === row.recipe.id,
      );
      const available = option?.available === true;
      const reason: RefineFailure = option?.reason ?? 'not-docked';
      row.button.disabled = !available;
      const reasonText = available ? '' : REFINE_REASON_TEXT[reason];
      row.reason.textContent = reasonText;
      row.reason.classList.toggle('hidden', reasonText.length === 0);
    }

    this.repairHullLine.textContent =
      `Hull: ${displayHull(snapshot.hull.value)} / ${snapshot.hull.max}`;
    const repair = snapshot.repairOption;
    this.repairButton.disabled = !repair.available;
    this.repairButton.textContent = repair.available
      ? `Repair hull (${repair.cost} credits)`
      : 'Repair hull';
    let repairReasonText = '';
    if (!repair.available) {
      if (repair.reason === 'hull-full') {
        repairReasonText = 'Hull at maximum';
      } else if (repair.reason === 'insufficient-credits') {
        repairReasonText = `Need ${repair.cost} credits`;
      }
    }
    this.repairReason.textContent = repairReasonText;
    this.repairReason.classList.toggle('hidden', repairReasonText.length === 0);

    for (const row of this.upgradeRows) {
      const owned = snapshot.ownedUpgrades[row.id] === true;
      row.ownedBadge.classList.toggle('hidden', !owned);
      row.button.disabled = owned || snapshot.credits < row.cost;
    }

    this.syncDockFocus(wasDocked, wasBlockingDialogue);
  }

  /** Navigate and activate dock overlay buttons from the sampled menu edges. */
  handleMenuEdges(edges: DockMenuEdges): void {
    if (!this.docked || this.blockingDialogue) return;
    const buttons = this.enabledDockButtons();
    if (buttons.length === 0) return;

    if (edges.up || edges.down) {
      const current = document.activeElement;
      const activeIndex =
        current instanceof HTMLButtonElement ? buttons.indexOf(current) : -1;
      let nextIndex: number;
      if (activeIndex < 0) {
        nextIndex = edges.down ? 0 : buttons.length - 1;
      } else {
        const step = edges.down ? 1 : -1;
        nextIndex = (activeIndex + step + buttons.length) % buttons.length;
      }
      buttons[nextIndex]?.focus();
    }

    if (edges.confirm) {
      const current = document.activeElement;
      if (
        current instanceof HTMLButtonElement &&
        this.overlay.contains(current) &&
        !current.disabled
      ) {
        current.click();
      } else {
        buttons[0]?.focus();
      }
    }
  }

  updateStationLabel(point: ScreenPoint): void {
    this.stationLabel.classList.toggle('hidden', !point.visible);
    if (!point.visible) return;
    this.stationLabel.style.transform =
      `translate(${Math.round(point.x)}px, ${Math.round(point.y)}px) ` +
      'translate(-50%, -240%)';
  }

  private updateHazardWarning(snapshot: SimSnapshot): void {
    let warning = '';
    if (!snapshot.docked) {
      const { x, y } = snapshot.ship;
      const inDebris = snapshot.hazards.debrisFields.some((field) =>
        pointInCircle(x, y, field.x, field.y, field.radius),
      );
      const inStorm = snapshot.hazards.ionStorms.some(
        (storm) =>
          storm.active && pointInCircle(x, y, storm.x, storm.y, storm.radius),
      );
      if (inDebris && inStorm) {
        warning = 'WARNING: debris field and ion storm — hull taking damage';
      } else if (inDebris) {
        warning = 'WARNING: debris field — hull taking damage';
      } else if (inStorm) {
        warning = 'WARNING: ion storm — hull taking damage';
      }
    }
    this.hazardWarning.textContent = warning;
    this.hazardWarning.classList.toggle('hidden', warning.length === 0);
  }

  private updateTowNotice(snapshot: SimSnapshot): void {
    if (snapshot.towCount <= this.lastTowCount) return;
    this.lastTowCount = snapshot.towCount;
    const lostParts = Object.entries(snapshot.lastTowCargoLost)
      .filter(([, count]) => count > 0)
      .map(([id, count]) => `${count} × ${itemName(this.config, id)}`);
    const lostText =
      lostParts.length > 0
        ? ` Cargo lost: ${lostParts.join(', ')}.`
        : ' No cargo lost.';
    this.towNotice.textContent =
      `Hull breached — towed to ${snapshot.station.name}.${lostText}`;
    this.towNotice.classList.remove('hidden');
    if (this.towNoticeTimer !== null) {
      window.clearTimeout(this.towNoticeTimer);
    }
    this.towNoticeTimer = window.setTimeout(() => {
      this.towNotice.classList.add('hidden');
      this.towNoticeTimer = null;
    }, 6000);
  }

  private enabledDockButtons(): HTMLButtonElement[] {
    return Array.from(this.overlay.querySelectorAll('button')).filter(
      (button): button is HTMLButtonElement => !button.disabled,
    );
  }

  private syncDockFocus(wasDocked: boolean, wasBlockingDialogue: boolean): void {
    if (this.blockingDialogue && !wasBlockingDialogue) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && this.overlay.contains(active)) {
        active.blur();
      }
      return;
    }
    if (!this.blockingDialogue && wasBlockingDialogue) {
      if (this.docked) this.enabledDockButtons()[0]?.focus();
      return;
    }
    if (this.blockingDialogue) return;
    if (this.docked && !wasDocked) {
      this.enabledDockButtons()[0]?.focus();
      return;
    }
    if (!this.docked && wasDocked) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && this.overlay.contains(active)) {
        active.blur();
      }
      return;
    }
    if (this.docked) {
      const active = document.activeElement;
      if (
        active instanceof HTMLButtonElement &&
        this.overlay.contains(active) &&
        active.disabled
      ) {
        this.enabledDockButtons()[0]?.focus();
      }
    }
  }
}
