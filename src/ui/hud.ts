import type { GameConfig, SkillNodeDef } from '../simulation/types';
import type { SimSnapshot } from '../simulation/simulation';
import type { SkillPurchaseFailure } from '../simulation/progression';
import type { ScreenPoint } from '../render/gameRenderer';
import type { UiNav } from '../input/inputController';

export const KEYBOARD_HINT =
  'WASD thrust · Mouse aim · LMB mine · E dock/gate · K skills · M log';
export const GAMEPAD_HINT =
  'LS thrust · RS aim · RT mine · A dock/gate · X skills · Y log';

export interface HudHandlers {
  onSellAll: () => void;
  onUndock: () => void;
  onBuySkillNode: (id: string) => void;
  onRespec: () => void;
  onOpenSkillTree: () => void;
  onCloseSkillTree: () => void;
}

interface SkillNodeRow {
  node: SkillNodeDef;
  rowElement: HTMLDivElement;
  rankBadge: HTMLSpanElement;
  reason: HTMLDivElement;
  button: HTMLButtonElement;
}

export class Hud {
  private readonly root: HTMLDivElement;
  private readonly creditsValue: HTMLSpanElement;
  private readonly cargoValue: HTMLSpanElement;
  private readonly levelValue: HTMLSpanElement;
  private readonly xpValue: HTMLSpanElement;
  private readonly pointsValue: HTMLSpanElement;
  private readonly sectorValue: HTMLSpanElement;
  private readonly gatePrompt: HTMLDivElement;
  private readonly dockPrompt: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly stationLabel: HTMLDivElement;
  private readonly overlay: HTMLDivElement;
  private readonly panelTitle: HTMLHeadingElement;
  private readonly sellDetail: HTMLDivElement;
  private readonly sellButton: HTMLButtonElement;
  private readonly skillTreeButton: HTMLButtonElement;
  private readonly skillTreeOverlay: HTMLDivElement;
  private readonly skillTreeSummary: HTMLDivElement;
  private readonly skillNodeRows: SkillNodeRow[] = [];
  private readonly branchRows: SkillNodeRow[][] = [];
  private readonly respecButton: HTMLButtonElement;
  private readonly respecReason: HTMLDivElement;
  private readonly closeSkillTreeButton: HTMLButtonElement;
  private skillTreeVisible = false;
  private selectedColumn = 0;
  private selectedRow = 0;
  private footerIndex = 0;
  private lastSelectionKey = '';

  constructor(
    private readonly config: GameConfig,
    handlers: HudHandlers,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'hud-root';

    const stats = document.createElement('div');
    stats.className = 'hud-stats';
    const creditsLine = document.createElement('div');
    creditsLine.append('Credits: ');
    this.creditsValue = document.createElement('span');
    creditsLine.append(this.creditsValue);
    const cargoLine = document.createElement('div');
    cargoLine.append('Cargo: ');
    this.cargoValue = document.createElement('span');
    cargoLine.append(this.cargoValue);
    const levelLine = document.createElement('div');
    levelLine.append('Level ');
    this.levelValue = document.createElement('span');
    levelLine.append(this.levelValue, ' · ');
    this.xpValue = document.createElement('span');
    levelLine.append(this.xpValue);
    const pointsLine = document.createElement('div');
    pointsLine.append('Skill points: ');
    this.pointsValue = document.createElement('span');
    pointsLine.append(this.pointsValue);
    const sectorLine = document.createElement('div');
    sectorLine.append('Sector: ');
    this.sectorValue = document.createElement('span');
    sectorLine.append(this.sectorValue);
    stats.append(creditsLine, cargoLine, levelLine, pointsLine, sectorLine);

    this.skillTreeButton = document.createElement('button');
    this.skillTreeButton.type = 'button';
    this.skillTreeButton.className = 'hud-skill-button';
    this.skillTreeButton.textContent = 'Skill tree (K)';
    this.skillTreeButton.addEventListener('click', handlers.onOpenSkillTree);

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

    const title = document.createElement('h2');
    this.panelTitle = title;
    panel.append(title);

    const sellSection = document.createElement('section');
    const sellTitle = document.createElement('h3');
    sellTitle.textContent = 'Sell';
    this.sellDetail = document.createElement('div');
    this.sellDetail.className = 'sell-detail';
    this.sellButton = document.createElement('button');
    this.sellButton.type = 'button';
    this.sellButton.textContent = 'Sell all';
    this.sellButton.addEventListener('click', handlers.onSellAll);
    sellSection.append(sellTitle, this.sellDetail, this.sellButton);

    const dockActions = document.createElement('div');
    dockActions.className = 'dock-actions';
    const dockSkillTreeButton = document.createElement('button');
    dockSkillTreeButton.type = 'button';
    dockSkillTreeButton.textContent = 'Skill tree';
    dockSkillTreeButton.addEventListener('click', handlers.onOpenSkillTree);
    const undockButton = document.createElement('button');
    undockButton.type = 'button';
    undockButton.textContent = 'Undock';
    undockButton.addEventListener('click', handlers.onUndock);
    dockActions.append(dockSkillTreeButton, undockButton);

    panel.append(sellSection, dockActions);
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
      this.dockPrompt,
      this.gatePrompt,
      this.hint,
      this.stationLabel,
      this.overlay,
      this.skillTreeOverlay,
    );

    const container = document.getElementById('hud') ?? document.body;
    container.replaceChildren(this.root);
    window.addEventListener('keydown', this.handleWindowKeyDown);
  }

  update(snapshot: SimSnapshot): void {
    this.creditsValue.textContent = String(snapshot.credits);
    this.cargoValue.textContent = `${snapshot.cargo.used} / ${snapshot.cargo.capacity}`;
    const progression = snapshot.progression;
    this.levelValue.textContent = String(progression.level);
    this.xpValue.textContent =
      progression.xpForNextLevel === null
        ? `${progression.xpIntoLevel} XP (max)`
        : `${progression.xpIntoLevel} / ${progression.xpForNextLevel} XP`;
    this.pointsValue.textContent = String(progression.skillPoints);
    this.sectorValue.textContent = snapshot.sector.name;
    this.stationLabel.textContent = snapshot.station.name;
    this.panelTitle.textContent = snapshot.station.name;

    const gamepad = snapshot.activeDevice === 'gamepad';
    this.hint.textContent = gamepad ? GAMEPAD_HINT : KEYBOARD_HINT;
    this.dockPrompt.textContent = gamepad ? 'Press A to dock' : 'Press E to dock';
    this.skillTreeButton.textContent = gamepad ? 'Skill tree (X)' : 'Skill tree (K)';
    this.dockPrompt.classList.toggle(
      'hidden',
      !(snapshot.canDock && !snapshot.docked && !progression.skillTreeOpen),
    );
    this.overlay.classList.toggle(
      'hidden',
      !(snapshot.docked && !progression.skillTreeOpen),
    );

    const sellMultiplier = snapshot.skillStats.sellPriceMultiplier;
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
        this.gatePrompt.textContent =
          `Gate to ${prompt.destinationName} sealed — opens at chapter ${prompt.requiredChapter}`;
      }
    }
    this.sellDetail.textContent = this.config.oreTypes
      .map((oreType) => {
        const units = snapshot.cargo.units[oreType.id] ?? 0;
        const total = Math.round(units * oreType.pricePerUnit * sellMultiplier);
        return (
          `${oreType.name}: ${units} units × ${oreType.pricePerUnit} credits ` +
          `= ${total} credits`
        );
      })
      .join('\n');
    this.sellButton.disabled = snapshot.cargo.used <= 0;

    const wasOpen = this.skillTreeVisible;
    if (progression.skillTreeOpen && !wasOpen) {
      this.selectedColumn = 0;
      this.selectedRow = 0;
      this.footerIndex = 0;
      this.lastSelectionKey = '';
    }
    this.skillTreeVisible = progression.skillTreeOpen;
    this.skillTreeOverlay.classList.toggle('hidden', !progression.skillTreeOpen);
    if (progression.skillTreeOpen) {
      this.updateSkillTree(snapshot);
    }
  }

  handleUiNav(nav: UiNav): void {
    if (!this.skillTreeVisible) return;
    if (!nav.up && !nav.down && !nav.left && !nav.right && !nav.confirm) {
      return;
    }
    if (nav.up) this.moveSelection('up');
    if (nav.down) this.moveSelection('down');
    if (nav.left) this.moveSelection('left');
    if (nav.right) this.moveSelection('right');
    if (nav.confirm) this.activateSelection();
    this.applySelection();
  }

  updateStationLabel(point: ScreenPoint): void {
    this.stationLabel.classList.toggle('hidden', !point.visible);
    if (!point.visible) return;
    this.stationLabel.style.transform =
      `translate(${Math.round(point.x)}px, ${Math.round(point.y)}px) ` +
      'translate(-50%, -150%)';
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

  private readonly handleWindowKeyDown = (event: KeyboardEvent): void => {
    if (!this.skillTreeVisible) return;
    switch (event.code) {
      case 'ArrowUp':
        event.preventDefault();
        this.moveSelection('up');
        break;
      case 'ArrowDown':
        event.preventDefault();
        this.moveSelection('down');
        break;
      case 'ArrowLeft':
        event.preventDefault();
        this.moveSelection('left');
        break;
      case 'ArrowRight':
        event.preventDefault();
        this.moveSelection('right');
        break;
      case 'Enter':
      case 'Space':
        event.preventDefault();
        if (!event.repeat) this.activateSelection();
        break;
      case 'Tab':
        event.preventDefault();
        break;
      default:
        return;
    }
    this.applySelection();
  };
}
