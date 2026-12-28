import type { GameConfig } from '../simulation/types';
import type { SimSnapshot } from '../simulation/simulation';
import type { ScreenPoint } from '../render/gameRenderer';
import type { UiAction } from '../simulation/uiInput';
import { FocusNav, type FocusableControl } from './focusNav';

export const KEYBOARD_HINT =
  'WASD thrust · Mouse aim · LMB mine · E dock/gate · M log · Esc pause';
export const GAMEPAD_HINT =
  'LS thrust · RS aim · RT mine · A dock/gate · Y log · B pause';

export interface HudHandlers {
  onSellAll: () => void;
  onBuyUpgrade: (id: string) => void;
  onUndock: () => void;
}

interface UpgradeRow {
  id: string;
  cost: number;
  ownedBadge: HTMLSpanElement;
  button: HTMLButtonElement;
}

export class Hud {
  private readonly root: HTMLDivElement;
  private readonly creditsValue: HTMLSpanElement;
  private readonly cargoValue: HTMLSpanElement;
  private readonly sectorValue: HTMLSpanElement;
  private readonly progressionValue: HTMLDivElement;
  private readonly objectiveValue: HTMLDivElement;
  private readonly gatePrompt: HTMLDivElement;
  private readonly dockPrompt: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly stationLabel: HTMLDivElement;
  private readonly overlay: HTMLDivElement;
  private readonly panelTitle: HTMLHeadingElement;
  private readonly sellDetail: HTMLDivElement;
  private readonly sellButton: HTMLButtonElement;
  private readonly undockButton: HTMLButtonElement;
  private readonly upgradeRows: UpgradeRow[] = [];
  private readonly focusNav: FocusNav;
  private wasDocked = false;
  private visible = true;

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
    const sectorLine = document.createElement('div');
    sectorLine.append('Sector: ');
    this.sectorValue = document.createElement('span');
    sectorLine.append(this.sectorValue);
    this.progressionValue = document.createElement('div');
    this.progressionValue.className = 'hud-progression';
    this.objectiveValue = document.createElement('div');
    this.objectiveValue.className = 'hud-objective';
    stats.append(
      creditsLine,
      cargoLine,
      sectorLine,
      this.progressionValue,
      this.objectiveValue,
    );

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
    this.sellButton.tabIndex = -1;
    this.sellButton.textContent = 'Sell all';
    this.sellButton.addEventListener('click', handlers.onSellAll);
    sellSection.append(sellTitle, this.sellDetail, this.sellButton);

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
      button.tabIndex = -1;
      button.textContent = 'Buy';
      button.addEventListener('click', () => handlers.onBuyUpgrade(upgrade.id));

      row.append(info, cost, button);
      upgradeList.append(row);
      this.upgradeRows.push({ id: upgrade.id, cost: upgrade.cost, ownedBadge, button });
    }
    upgradesSection.append(upgradesTitle, upgradeList);

    this.undockButton = document.createElement('button');
    this.undockButton.type = 'button';
    this.undockButton.tabIndex = -1;
    this.undockButton.textContent = 'Undock';
    this.undockButton.addEventListener('click', handlers.onUndock);

    panel.append(sellSection, upgradesSection, this.undockButton);
    this.overlay.append(panel);

    this.root.append(
      stats,
      this.dockPrompt,
      this.gatePrompt,
      this.hint,
      this.stationLabel,
      this.overlay,
    );

    const controls: FocusableControl[] = [
      {
        id: 'sell-all',
        element: this.sellButton,
        isEnabled: () => !this.sellButton.disabled,
      },
      ...this.upgradeRows.map((row) => ({
        id: `upgrade-${row.id}`,
        element: row.button,
        isEnabled: () => !row.button.disabled,
      })),
      {
        id: 'undock',
        element: this.undockButton,
        isEnabled: () => !this.undockButton.disabled,
      },
    ];
    for (const control of controls) {
      control.element.addEventListener('pointerenter', () => {
        this.focusNav.focus(control.id);
      });
    }
    this.focusNav = new FocusNav(controls);

    const container = document.getElementById('hud') ?? document.body;
    container.replaceChildren(this.root);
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
    if (!this.wasDocked) return false;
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

  update(snapshot: SimSnapshot): void {
    this.creditsValue.textContent = String(snapshot.credits);
    this.cargoValue.textContent = `${snapshot.cargo.used} / ${snapshot.cargo.capacity}`;
    this.sectorValue.textContent = snapshot.sector.name;
    this.stationLabel.textContent = snapshot.station.name;
    this.panelTitle.textContent = snapshot.station.name;

    const progression = snapshot.progression;
    this.progressionValue.textContent =
      progression.nextLevelXp === null
        ? `Level ${progression.level} · XP ${progression.xp}`
        : `Level ${progression.level} · XP ${progression.xp} / ${progression.nextLevelXp}`;
    this.objectiveValue.textContent =
      `Objective: ${snapshot.objective ?? 'no active objective'}`;

    const gamepad = snapshot.activeDevice === 'gamepad';
    this.hint.textContent = gamepad ? GAMEPAD_HINT : KEYBOARD_HINT;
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

    const sellLines: string[] = [];
    for (const oreType of this.config.oreTypes) {
      const units = snapshot.cargo.units[oreType.id] ?? 0;
      sellLines.push(
        `${oreType.name}: ${units} units × ${oreType.pricePerUnit} credits ` +
          `= ${units * oreType.pricePerUnit} credits`,
      );
    }
    for (const good of this.config.craftedGoods) {
      const units = snapshot.cargo.units[good.id] ?? 0;
      if (units <= 0) continue;
      sellLines.push(
        `${good.name}: ${units} units × ${good.pricePerUnit} credits ` +
          `= ${units * good.pricePerUnit} credits`,
      );
    }
    this.sellDetail.textContent = sellLines.join('\n');
    this.sellButton.disabled = snapshot.cargo.used <= 0;

    for (const row of this.upgradeRows) {
      const owned = snapshot.ownedUpgrades[row.id] === true;
      row.ownedBadge.classList.toggle('hidden', !owned);
      row.button.disabled = owned || snapshot.credits < row.cost;
    }

    const justDocked = snapshot.docked && !this.wasDocked;
    this.wasDocked = snapshot.docked;
    this.focusNav.setVisible(snapshot.docked && this.visible);
    if (justDocked) {
      this.focusNav.reset();
    } else {
      this.focusNav.refresh();
    }
  }

  updateStationLabel(point: ScreenPoint): void {
    this.stationLabel.classList.toggle('hidden', !point.visible || !this.visible);
    if (!point.visible || !this.visible) return;
    this.stationLabel.style.transform =
      `translate(${Math.round(point.x)}px, ${Math.round(point.y)}px) ` +
      'translate(-50%, -150%)';
  }
}
