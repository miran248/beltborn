import type { GameConfig } from '../simulation/types';
import type { SimSnapshot } from '../simulation/simulation';
import type { ScreenPoint } from '../render/gameRenderer';

export const KEYBOARD_HINT = 'WASD thrust · Mouse aim · LMB mine · E dock/gate · M log';
export const GAMEPAD_HINT = 'LS thrust · RS aim · RT mine · A dock/gate · Y log';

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

function statChip(className: string, label: string): { chip: HTMLDivElement; value: HTMLSpanElement } {
  const chip = document.createElement('div');
  chip.className = `hud-chip ${className}`;
  const labelElement = document.createElement('span');
  labelElement.className = 'hud-chip-label';
  labelElement.textContent = label;
  const value = document.createElement('span');
  value.className = 'hud-chip-value';
  chip.append(labelElement, value);
  return { chip, value };
}

export class Hud {
  private readonly root: HTMLDivElement;
  private readonly creditsValue: HTMLSpanElement;
  private readonly cargoValue: HTMLSpanElement;
  private readonly sectorValue: HTMLSpanElement;
  private readonly dockPrompt: HTMLDivElement;
  private readonly gatePrompt: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly stationLabel: HTMLDivElement;
  private readonly overlay: HTMLDivElement;
  private readonly panelTitle: HTMLHeadingElement;
  private readonly sellDetail: HTMLDivElement;
  private readonly sellButton: HTMLButtonElement;
  private readonly upgradeRows: UpgradeRow[] = [];

  constructor(
    private readonly config: GameConfig,
    handlers: HudHandlers,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'hud-root';

    const stats = document.createElement('div');
    stats.className = 'hud-stats';
    const credits = statChip('hud-chip-credits', 'Credits');
    this.creditsValue = credits.value;
    const cargo = statChip('hud-chip-cargo', 'Cargo');
    this.cargoValue = cargo.value;
    const sector = statChip('hud-chip-sector', 'Sector');
    this.sectorValue = sector.value;
    stats.append(credits.chip, cargo.chip, sector.chip);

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
    subtitle.textContent = 'Trade · Refit · Orders';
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

    panel.append(sellSection, upgradesSection, footer);
    this.overlay.append(panel);

    this.root.append(
      stats,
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
    this.creditsValue.textContent = String(snapshot.credits);
    this.cargoValue.textContent = `${snapshot.cargo.used} / ${snapshot.cargo.capacity}`;
    this.sectorValue.textContent = snapshot.sector.name;
    this.stationLabel.textContent = snapshot.station.name;
    this.panelTitle.textContent = snapshot.station.name;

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

    this.sellDetail.textContent = this.config.oreTypes
      .map((oreType) => {
        const units = snapshot.cargo.units[oreType.id] ?? 0;
        return (
          `${oreType.name}: ${units} units × ${oreType.pricePerUnit} credits ` +
          `= ${units * oreType.pricePerUnit} credits`
        );
      })
      .join('\n');
    this.sellButton.disabled = snapshot.cargo.used <= 0;

    for (const row of this.upgradeRows) {
      const owned = snapshot.ownedUpgrades[row.id] === true;
      row.ownedBadge.classList.toggle('hidden', !owned);
      row.button.disabled = owned || snapshot.credits < row.cost;
    }
  }

  updateStationLabel(point: ScreenPoint): void {
    this.stationLabel.classList.toggle('hidden', !point.visible);
    if (!point.visible) return;
    this.stationLabel.style.transform =
      `translate(${Math.round(point.x)}px, ${Math.round(point.y)}px) ` +
      'translate(-50%, -240%)';
  }
}
