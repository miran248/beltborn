import type {
  GameConfig,
  RecipeDef,
  RecipeIngredient,
  SkillNodeDef,
} from '../simulation/types';
import type { SimSnapshot } from '../simulation/simulation';
import type { ScreenPoint } from '../render/gameRenderer';
import type { RefineFailure } from '../simulation/refining';
import type { SkillPurchaseFailure } from '../simulation/progression';
import type { UiAction } from '../simulation/uiInput';
import { FocusNav, type FocusableControl } from './focusNav';
import {
  DOCK_DEFAULT_FOCUS_ID,
  DOCK_SKILL_TREE_FOCUS_ID,
  dockFocusOrder,
} from './dockFocus';

export const KEYBOARD_HINT =
  'WASD thrust · Mouse aim · LMB mine · E dock/gate · K skills · M log · Esc pause';
export const GAMEPAD_HINT =
  'LS thrust · RS aim · RT mine · A dock/gate · X skills · Y log · B pause';
export const DOCK_KEYBOARD_HINT =
  'Arrows select · Enter/E confirm · K skills · Esc back';
export const DOCK_GAMEPAD_HINT =
  'D-pad select · A confirm · X skills · B back';
export const SKILL_KEYBOARD_HINT = 'Arrows select · Enter confirm · Esc close';
export const SKILL_GAMEPAD_HINT = 'D-pad select · A confirm · B close';

export interface HudHandlers {
  onSellAll: () => void;
  onUndock: () => void;
  onBuySkillNode: (id: string) => void;
  onRespec: () => void;
  onOpenSkillTree: () => void;
  onCloseSkillTree: () => void;
  onRefine: (recipeId: string) => void;
  onRepair: () => void;
}

interface SkillNodeRow {
  node: SkillNodeDef;
  rowElement: HTMLDivElement;
  rankBadge: HTMLSpanElement;
  reason: HTMLDivElement;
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
  private readonly levelValue: HTMLSpanElement;
  private readonly xpValue: HTMLSpanElement;
  private readonly pointsValue: HTMLSpanElement;
  private readonly sectorValue: HTMLSpanElement;
  private readonly objectiveValue: HTMLDivElement;
  private readonly hazardWarning: HTMLDivElement;
  private readonly towNotice: HTMLDivElement;
  private readonly dockPrompt: HTMLDivElement;
  private readonly gatePrompt: HTMLDivElement;
  private readonly scanPrompt: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly stationLabel: HTMLDivElement;
  private readonly overlay: HTMLDivElement;
  private readonly panel: HTMLDivElement;
  private readonly panelTitle: HTMLHeadingElement;
  private readonly sellDetail: HTMLDivElement;
  private readonly sellButton: HTMLButtonElement;
  private readonly undockButton: HTMLButtonElement;
  private readonly recipeRows: RecipeRow[] = [];
  private readonly repairHullLine: HTMLDivElement;
  private readonly repairReason: HTMLSpanElement;
  private readonly repairButton: HTMLButtonElement;
  private readonly skillTreeButton: HTMLButtonElement;
  private readonly skillTreeOverlay: HTMLDivElement;
  private readonly skillTreeSummary: HTMLDivElement;
  private readonly skillNodeRows: SkillNodeRow[] = [];
  private readonly branchRows: SkillNodeRow[][] = [];
  private readonly respecButton: HTMLButtonElement;
  private readonly respecReason: HTMLDivElement;
  private readonly closeSkillTreeButton: HTMLButtonElement;
  private readonly baseControls: FocusableControl[];
  private readonly focusNav: FocusNav;
  private docked = false;
  private blockingDialogue = false;
  private visible = true;
  private skillTreeVisible = false;
  private selectedColumn = 0;
  private selectedRow = 0;
  private footerIndex = 0;
  private lastSelectionKey = '';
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
    const makeChip = (className: string, label: string): { chip: HTMLDivElement; value: HTMLSpanElement } => {
      const chip = document.createElement('div');
      chip.className = `hud-chip ${className}`;
      const labelElement = document.createElement('span');
      labelElement.className = 'hud-chip-label';
      labelElement.textContent = label;
      const value = document.createElement('span');
      value.className = 'hud-chip-value';
      chip.append(labelElement, value);
      return { chip, value };
    };
    const credits = makeChip('hud-chip-credits', 'Credits');
    this.creditsValue = credits.value;
    const cargo = makeChip('hud-chip-cargo', 'Cargo');
    this.cargoValue = cargo.value;
    const hull = makeChip('hud-chip-hull', 'Hull');
    this.hullValue = hull.value;
    const hullBar = document.createElement('div');
    hullBar.className = 'hull-bar';
    this.hullBarFill = document.createElement('div');
    this.hullBarFill.className = 'hull-bar-fill';
    hullBar.append(this.hullBarFill);
    hull.chip.append(hullBar);
    const level = makeChip('hud-chip-level', 'Level');
    this.levelValue = level.value;
    this.xpValue = document.createElement('span');
    this.xpValue.className = 'hud-chip-xp';
    level.chip.append(this.xpValue);
    const points = makeChip('hud-chip-points', 'Points');
    this.pointsValue = points.value;
    const sector = makeChip('hud-chip-sector', 'Sector');
    this.sectorValue = sector.value;
    this.objectiveValue = document.createElement('div');
    this.objectiveValue.className = 'hud-objective';
    stats.append(
      credits.chip,
      cargo.chip,
      hull.chip,
      level.chip,
      points.chip,
      sector.chip,
      this.objectiveValue,
    );

    this.skillTreeButton = document.createElement('button');
    this.skillTreeButton.type = 'button';
    this.skillTreeButton.className = 'hud-skill-button';
    this.skillTreeButton.textContent = 'Skill tree (K)';
    this.skillTreeButton.addEventListener('click', handlers.onOpenSkillTree);

    this.hazardWarning = document.createElement('div');
    this.hazardWarning.className = 'hud-warning hidden';

    this.towNotice = document.createElement('div');
    this.towNotice.className = 'hud-notice hidden';

    this.dockPrompt = document.createElement('div');
    this.dockPrompt.className = 'hud-prompt hidden';

    this.gatePrompt = document.createElement('div');
    this.gatePrompt.className = 'hud-prompt hud-gate-prompt hidden';

    this.scanPrompt = document.createElement('div');
    this.scanPrompt.className = 'hud-prompt hud-scan-prompt hidden';

    this.hint = document.createElement('div');
    this.hint.className = 'hud-hint';

    this.stationLabel = document.createElement('div');
    this.stationLabel.className = 'station-label hidden';

    this.overlay = document.createElement('div');
    this.overlay.className = 'dock-overlay hidden';

    const panel = document.createElement('div');
    panel.className = 'dock-panel';
    this.panel = panel;

    const header = document.createElement('div');
    header.className = 'dock-header';
    const title = document.createElement('h2');
    title.className = 'dock-title';
    this.panelTitle = title;
    const subtitle = document.createElement('div');
    subtitle.className = 'dock-subtitle';
    subtitle.textContent = 'Trade · Refine · Refit · Skills · Orders';
    header.append(title, subtitle);
    panel.append(header);

    const sellSection = document.createElement('section');
    const sellTitle = document.createElement('h3');
    sellTitle.textContent = 'Sell';
    this.sellDetail = document.createElement('div');
    this.sellDetail.className = 'sell-detail';
    this.sellButton = document.createElement('button');
    this.sellButton.type = 'button';
    this.sellButton.tabIndex = -1;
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
      button.tabIndex = -1;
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
    this.repairButton.tabIndex = -1;
    this.repairButton.textContent = 'Repair hull';
    this.repairButton.addEventListener('click', handlers.onRepair);
    repairActions.append(this.repairReason, this.repairButton);
    hullSection.append(hullTitle, this.repairHullLine, repairActions);

    const dockActions = document.createElement('div');
    dockActions.className = 'dock-actions dock-footer';
    const dockSkillTreeButton = document.createElement('button');
    dockSkillTreeButton.type = 'button';
    dockSkillTreeButton.tabIndex = -1;
    dockSkillTreeButton.textContent = 'Skill tree';
    dockSkillTreeButton.addEventListener('click', handlers.onOpenSkillTree);
    this.undockButton = document.createElement('button');
    this.undockButton.type = 'button';
    this.undockButton.tabIndex = -1;
    this.undockButton.textContent = 'Undock';
    this.undockButton.addEventListener('click', handlers.onUndock);
    dockActions.append(dockSkillTreeButton, this.undockButton);

    panel.append(sellSection, refineSection, hullSection, dockActions);
    this.overlay.append(panel);

    this.skillTreeOverlay = document.createElement('div');
    this.skillTreeOverlay.className = 'skilltree-overlay hidden';
    const skillTreePanel = document.createElement('div');
    skillTreePanel.className = 'skilltree-panel';
    const skillTreeTitle = document.createElement('h2');
    skillTreeTitle.textContent = 'Skill tree';
    this.skillTreeSummary = document.createElement('div');
    this.skillTreeSummary.className = 'skilltree-summary';

    const branches = document.createElement('div');
    branches.className = 'skilltree-branches';
    config.progression.branches.forEach((branch, columnIndex) => {
      const column = document.createElement('section');
      column.className = 'skilltree-branch';
      const heading = document.createElement('h3');
      heading.textContent = branch.name;
      column.append(heading);

      const rows: SkillNodeRow[] = [];
      const nodes = config.progression.nodes.filter(
        (node) => node.branch === branch.id,
      );
      for (const node of nodes) {
        const rowElement = document.createElement('div');
        rowElement.className = 'skill-node';

        const head = document.createElement('div');
        head.className = 'skill-node-head';
        const name = document.createElement('span');
        name.className = 'skill-node-name';
        name.textContent = node.name;
        const rankBadge = document.createElement('span');
        rankBadge.className = 'skill-node-rank';
        head.append(name, rankBadge);

        const description = document.createElement('div');
        description.className = 'skill-node-desc';
        description.textContent = node.description;

        const meta = document.createElement('div');
        meta.className = 'skill-node-meta';
        const metaParts = [`Tier ${node.tier}`, `Level ${node.requiredLevel}`];
        if (node.requires !== null) {
          metaParts.push(`Requires ${this.skillNodeName(node.requires)}`);
        }
        meta.textContent = metaParts.join(' · ');

        const reason = document.createElement('div');
        reason.className = 'skill-node-reason';

        const action = document.createElement('div');
        action.className = 'skill-node-action';
        const cost = document.createElement('span');
        cost.className = 'skill-node-cost';
        cost.textContent =
          node.pointCostPerRank === 1 ? '1 pt' : `${node.pointCostPerRank} pts`;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Learn';
        button.addEventListener('click', () => {
          if (button.disabled) return;
          button.blur();
          handlers.onBuySkillNode(node.id);
        });
        action.append(cost, button);

        rowElement.append(head, description, meta, reason, action);
        column.append(rowElement);

        const row: SkillNodeRow = {
          node,
          rowElement,
          rankBadge,
          reason,
          button,
        };
        rows.push(row);
        this.skillNodeRows.push(row);
      }
      this.branchRows[columnIndex] = rows;
      branches.append(column);
    });

    const footer = document.createElement('div');
    footer.className = 'skilltree-footer';
    const respecGroup = document.createElement('div');
    respecGroup.className = 'skilltree-respec';
    this.respecButton = document.createElement('button');
    this.respecButton.type = 'button';
    this.respecButton.textContent = 'Respec';
    this.respecButton.addEventListener('click', () => {
      this.respecButton.blur();
      handlers.onRespec();
    });
    this.respecReason = document.createElement('div');
    this.respecReason.className = 'skilltree-reason';
    respecGroup.append(this.respecButton, this.respecReason);
    this.closeSkillTreeButton = document.createElement('button');
    this.closeSkillTreeButton.type = 'button';
    this.closeSkillTreeButton.textContent = 'Close';
    this.closeSkillTreeButton.addEventListener('click', () => {
      this.closeSkillTreeButton.blur();
      handlers.onCloseSkillTree();
    });
    footer.append(respecGroup, this.closeSkillTreeButton);

    skillTreePanel.append(skillTreeTitle, this.skillTreeSummary, branches, footer);
    this.skillTreeOverlay.append(skillTreePanel);

    this.root.append(
      stats,
      this.skillTreeButton,
      this.hazardWarning,
      this.towNotice,
      this.dockPrompt,
      this.gatePrompt,
      this.scanPrompt,
      this.hint,
      this.stationLabel,
      this.overlay,
      this.skillTreeOverlay,
    );

    const controls: FocusableControl[] = [
      {
        id: 'sell-all',
        element: this.sellButton,
        isEnabled: () => !this.sellButton.disabled,
      },
      ...this.recipeRows.map((row) => ({
        id: `refine-${row.recipe.id}`,
        element: row.button,
        isEnabled: () => !row.button.disabled,
      })),
      {
        id: 'repair-hull',
        element: this.repairButton,
        isEnabled: () => !this.repairButton.disabled,
      },
      {
        id: DOCK_SKILL_TREE_FOCUS_ID,
        element: dockSkillTreeButton,
        isEnabled: () => !dockSkillTreeButton.disabled,
      },
      {
        id: DOCK_DEFAULT_FOCUS_ID,
        element: this.undockButton,
        isEnabled: () => !this.undockButton.disabled,
      },
    ];
    this.baseControls = controls;
    for (const control of controls) {
      control.element.addEventListener('pointerenter', () => {
        this.focusNav.focus(control.id);
      });
    }
    // The order board's Accept buttons are rebuilt by StoryUi; keep pointer hover
    // and native Tab focus in sync with the custom focus highlight via delegation.
    panel.addEventListener('pointerover', (event) => {
      const button = this.buttonFromTarget(event.target);
      if (button) this.focusNav.focusByElement(button);
    });
    panel.addEventListener('focusin', (event) => {
      const button = this.buttonFromTarget(event.target);
      if (button) this.focusNav.focusByElement(button);
    });
    this.focusNav = new FocusNav(controls);

    const container = document.getElementById('hud') ?? document.body;
    container.replaceChildren(this.root);
  }

  private buttonFromTarget(target: EventTarget | null): HTMLButtonElement | null {
    if (!(target instanceof HTMLElement)) return null;
    const button = target.closest('button');
    return button instanceof HTMLButtonElement ? button : null;
  }

  private collectOrderBoardControls(): FocusableControl[] {
    const board = this.panel.querySelector('.order-board');
    if (!board || board.classList.contains('hidden')) return [];
    const controls: FocusableControl[] = [];
    const buttons = this.panel.querySelectorAll<HTMLButtonElement>(
      'button[data-order-kind]',
    );
    for (const button of Array.from(buttons)) {
      const kind = button.dataset.orderKind;
      const id = button.dataset.orderId;
      if (!kind || !id) continue;
      controls.push({
        id: `order-${kind}-${id}`,
        element: button,
        isEnabled: () => !button.disabled,
      });
    }
    return controls;
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.classList.toggle('hidden', !visible);
    if (!visible) {
      this.stationLabel.classList.add('hidden');
    }
  }

  /** Feed a UI action to the dock overlay focus navigation. Returns true if handled. */
  handleDockUiAction(action: UiAction): boolean {
    if (!this.docked || this.blockingDialogue || this.skillTreeVisible) return false;
    switch (action) {
      case 'up':
        this.focusNav.move(-1);
        return true;
      case 'down':
        this.focusNav.move(1);
        return true;
      case 'confirm':
        return this.focusNav.activate();
      case 'back':
        return false;
      default:
        return false;
    }
  }

  /** Feed a UI action to the open skill tree grid. Returns true if handled. */
  handleSkillTreeAction(action: UiAction): boolean {
    if (!this.skillTreeVisible) return false;
    switch (action) {
      case 'up':
        this.moveSelection('up');
        break;
      case 'down':
        this.moveSelection('down');
        break;
      case 'left':
        this.moveSelection('left');
        break;
      case 'right':
        this.moveSelection('right');
        break;
      case 'confirm':
        this.activateSelection();
        break;
      default:
        return false;
    }
    this.applySelection();
    return true;
  }

  update(snapshot: SimSnapshot): void {
    const wasDocked = this.docked;
    const wasSkillTreeOpen = this.skillTreeVisible;
    this.docked = snapshot.docked;
    this.blockingDialogue = snapshot.story?.blockingDialogue === true;
    const progression = snapshot.progression;
    this.skillTreeVisible = progression.skillTreeOpen;

    this.creditsValue.textContent = String(snapshot.credits);
    this.cargoValue.textContent = `${snapshot.cargo.used} / ${snapshot.cargo.capacity}`;
    this.hullValue.textContent =
      `${displayHull(snapshot.hull.value)} / ${snapshot.hull.max}`;
    const hullFraction =
      snapshot.hull.max > 0
        ? Math.max(0, Math.min(1, snapshot.hull.value / snapshot.hull.max))
        : 0;
    this.hullBarFill.style.width = `${Math.round(hullFraction * 100)}%`;
    this.levelValue.textContent = String(progression.level);
    this.xpValue.textContent =
      progression.xpForNextLevel === null
        ? `${progression.xpIntoLevel} XP (max)`
        : `${progression.xpIntoLevel} / ${progression.xpForNextLevel} XP`;
    this.pointsValue.textContent = String(progression.skillPoints);
    this.sectorValue.textContent = snapshot.sector.name;
    this.objectiveValue.textContent =
      `Objective: ${snapshot.objective ?? 'no active objective'}`;
    this.stationLabel.textContent = snapshot.station.name;
    this.panelTitle.textContent = snapshot.station.name;

    this.updateHazardWarning(snapshot);
    this.updateTowNotice(snapshot);

    const gamepad = snapshot.activeDevice === 'gamepad';
    this.skillTreeButton.textContent = gamepad ? 'Skill tree (X)' : 'Skill tree (K)';
    if (progression.skillTreeOpen) {
      this.hint.textContent = gamepad ? SKILL_GAMEPAD_HINT : SKILL_KEYBOARD_HINT;
    } else if (snapshot.docked) {
      this.hint.textContent = gamepad ? DOCK_GAMEPAD_HINT : DOCK_KEYBOARD_HINT;
    } else {
      this.hint.textContent = gamepad ? GAMEPAD_HINT : KEYBOARD_HINT;
    }
    this.dockPrompt.textContent = gamepad ? 'Press A to dock' : 'Press E to dock';
    this.dockPrompt.classList.toggle(
      'hidden',
      !(snapshot.canDock && !snapshot.docked && !progression.skillTreeOpen),
    );
    this.overlay.classList.toggle(
      'hidden',
      !(snapshot.docked && !progression.skillTreeOpen),
    );

    const prompt = snapshot.gatePrompt;
    const showGate =
      prompt !== null && !snapshot.docked && !progression.skillTreeOpen;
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
        const unlockHint =
          prompt.unlockCondition ?? `reach chapter ${prompt.requiredChapter}`;
        this.gatePrompt.textContent =
          `Gate to ${prompt.destinationName} sealed — ${unlockHint}`;
      }
    }

    const scanPrompt = snapshot.scanPrompt;
    const showScan =
      scanPrompt !== null && !snapshot.docked && !progression.skillTreeOpen;
    this.scanPrompt.classList.toggle('hidden', !showScan);
    if (scanPrompt && showScan) {
      this.scanPrompt.textContent = gamepad
        ? `Press A to scan ${scanPrompt.label}`
        : `Press E to scan ${scanPrompt.label}`;
    }

    const sellMultiplier = snapshot.skillStats.sellPriceMultiplier;
    const saleLines = [...this.config.oreTypes, ...this.config.goods]
      .map((item) => {
        const count = snapshot.cargo.units[item.id] ?? 0;
        if (count <= 0) return null;
        const total = Math.round(count * item.pricePerUnit * sellMultiplier);
        return (
          `${item.name}: ${count} units × ${item.pricePerUnit} credits ` +
          `= ${total} credits`
        );
      })
      .filter((line): line is string => line !== null);
    this.sellDetail.textContent =
      saleLines.length > 0 ? saleLines.join('\n') : 'Cargo hold is empty.';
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

    if (progression.skillTreeOpen && !wasSkillTreeOpen) {
      this.selectedColumn = 0;
      this.selectedRow = 0;
      this.footerIndex = 0;
      this.lastSelectionKey = '';
      const active = document.activeElement;
      if (active instanceof HTMLElement && this.overlay.contains(active)) {
        active.blur();
      }
    }
    this.skillTreeOverlay.classList.toggle('hidden', !progression.skillTreeOpen);
    if (progression.skillTreeOpen) {
      this.updateSkillTree(snapshot);
    }

    const justDocked = this.docked && !wasDocked;
    this.focusNav.setControls(
      dockFocusOrder(this.baseControls, this.collectOrderBoardControls()),
    );
    this.focusNav.setVisible(
      snapshot.docked &&
        !progression.skillTreeOpen &&
        !this.blockingDialogue &&
        this.visible,
    );
    if (
      justDocked ||
      (wasSkillTreeOpen && !progression.skillTreeOpen && snapshot.docked)
    ) {
      this.focusNav.reset(DOCK_DEFAULT_FOCUS_ID);
    } else {
      this.focusNav.refresh();
    }
  }

  updateStationLabel(point: ScreenPoint): void {
    this.stationLabel.classList.toggle(
      'hidden',
      !point.visible || !this.visible,
    );
    if (!point.visible || !this.visible) return;
    this.stationLabel.style.transform =
      `translate(${Math.round(point.x)}px, ${Math.round(point.y)}px) ` +
      'translate(-50%, -240%)';
  }

  private updateSkillTree(snapshot: SimSnapshot): void {
    const progression = snapshot.progression;
    this.skillTreeSummary.textContent =
      `Level ${progression.level} · ${progression.skillPoints} ` +
      `skill point${progression.skillPoints === 1 ? '' : 's'} · ` +
      `${progression.xp} XP`;

    for (const row of this.skillNodeRows) {
      const status = progression.nodeStatus[row.node.id];
      const rank = status?.rank ?? 0;
      row.rankBadge.textContent = `${rank}/${row.node.maxRank}`;
      row.rowElement.classList.toggle('owned', rank > 0);
      row.button.disabled = status ? !status.canBuy : true;
      row.button.textContent =
        rank >= row.node.maxRank ? 'Maxed' : 'Learn';
      row.reason.textContent =
        status && status.blockedReason
          ? this.buyFailureText(status.blockedReason, row.node)
          : '';
    }

    const spent = progression.spentSkillPoints;
    const respecCost = progression.respecCost;
    this.respecButton.disabled =
      !snapshot.docked || spent <= 0 || snapshot.credits < respecCost;
    this.respecButton.textContent =
      respecCost > 0 ? `Respec (${respecCost} credits)` : 'Respec';
    if (!snapshot.docked) {
      this.respecReason.textContent = 'Dock at the station to respec';
    } else if (spent <= 0) {
      this.respecReason.textContent = 'No points spent';
    } else if (snapshot.credits < respecCost) {
      this.respecReason.textContent =
        `Need ${respecCost - snapshot.credits} more credits`;
    } else {
      this.respecReason.textContent = 'Refunds every spent skill point';
    }

    this.applySelection();
  }

  private buyFailureText(reason: SkillPurchaseFailure, node: SkillNodeDef): string {
    switch (reason) {
      case 'max-rank':
        return 'Maxed';
      case 'level-too-low':
        return `Requires level ${node.requiredLevel}`;
      case 'prerequisite-missing':
        return `Requires ${this.skillNodeName(node.requires ?? 'prerequisite')}`;
      case 'insufficient-points':
        return `Needs ${node.pointCostPerRank} skill point${
          node.pointCostPerRank === 1 ? '' : 's'
        }`;
      case 'unknown-node':
        return '';
    }
  }

  private skillNodeName(nodeId: string): string {
    return (
      this.config.progression.nodes.find((node) => node.id === nodeId)?.name ??
      nodeId
    );
  }

  private maxBranchRows(): number {
    let max = 0;
    for (const rows of this.branchRows) {
      max = Math.max(max, rows.length);
    }
    return Math.max(1, max);
  }

  private moveSelection(direction: 'up' | 'down' | 'left' | 'right'): void {
    const columnCount = this.branchRows.length;
    if (columnCount === 0) return;
    const maxRows = this.maxBranchRows();

    if (this.selectedRow >= maxRows) {
      if (direction === 'left' || direction === 'right') {
        this.footerIndex = this.footerIndex === 0 ? 1 : 0;
      } else if (direction === 'up') {
        const rows = this.branchRows[this.selectedColumn];
        this.selectedRow = Math.max(0, (rows?.length ?? 1) - 1);
      }
      return;
    }

    const currentRows = this.branchRows[this.selectedColumn];
    const currentCount = currentRows?.length ?? 1;
    if (direction === 'left' || direction === 'right') {
      const delta = direction === 'right' ? 1 : -1;
      this.selectedColumn = (this.selectedColumn + delta + columnCount) % columnCount;
      const nextCount = this.branchRows[this.selectedColumn]?.length ?? 1;
      this.selectedRow = Math.min(this.selectedRow, Math.max(0, nextCount - 1));
    } else if (direction === 'up') {
      if (this.selectedRow > 0) this.selectedRow -= 1;
    } else if (this.selectedRow >= currentCount - 1) {
      this.selectedRow = maxRows;
    } else {
      this.selectedRow += 1;
    }
  }

  private selectedButton(): HTMLButtonElement | null {
    const maxRows = this.maxBranchRows();
    if (this.selectedRow >= maxRows) {
      return this.footerIndex === 0 ? this.respecButton : this.closeSkillTreeButton;
    }
    return this.branchRows[this.selectedColumn]?.[this.selectedRow]?.button ?? null;
  }

  private activateSelection(): void {
    const button = this.selectedButton();
    if (button && !button.disabled) {
      button.click();
    }
  }

  private applySelection(): void {
    for (const row of this.skillNodeRows) {
      row.rowElement.classList.remove('selected');
    }
    this.respecButton.classList.remove('selected');
    this.closeSkillTreeButton.classList.remove('selected');

    const rows = this.branchRows[this.selectedColumn];
    if (!rows) return;
    const maxRows = this.maxBranchRows();
    let target: HTMLElement | null;
    if (this.selectedRow >= maxRows) {
      target = this.footerIndex === 0 ? this.respecButton : this.closeSkillTreeButton;
    } else {
      target = rows[this.selectedRow]?.rowElement ?? null;
    }
    if (!target) return;
    target.classList.add('selected');
    const key = `${this.selectedColumn}:${this.selectedRow}:${this.footerIndex}`;
    if (key !== this.lastSelectionKey) {
      this.lastSelectionKey = key;
      target.scrollIntoView({ block: 'nearest' });
    }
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
}
