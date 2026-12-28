import type { GameConfig } from '../simulation/types';
import type { SimSnapshot } from '../simulation/simulation';
import type { ScreenPoint } from '../render/gameRenderer';

export const KEYBOARD_HINT = 'WASD thrust · Mouse aim · LMB mine · E dock';
export const GAMEPAD_HINT = 'LS thrust · RS aim · RT mine · A dock';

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
  private readonly dockPrompt: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly stationLabel: HTMLDivElement;
  private readonly overlay: HTMLDivElement;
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
    const creditsChip = document.createElement('div');
    creditsChip.className = 'hud-chip hud-chip-credits';
    const creditsLabel = document.createElement('span');
    creditsLabel.className = 'hud-chip-label';
    creditsLabel.textContent = 'Credits';
    this.creditsValue = document.createElement('span');
    this.creditsValue.className = 'hud-chip-value';
    creditsChip.append(creditsLabel, this.creditsValue);

    const cargoChip = document.createElement('div');
    cargoChip.className = 'hud-chip hud-chip-cargo';
    const cargoLabel = document.createElement('span');
    cargoLabel.className = 'hud-chip-label';
    cargoLabel.textContent = 'Cargo';
    this.cargoValue = document.createElement('span');
    this.cargoValue.className = 'hud-chip-value';
    cargoChip.append(cargoLabel, this.cargoValue);
    stats.append(creditsChip, cargoChip);

    this.dockPrompt = document.createElement('div');
    this.dockPrompt.className = 'hud-prompt hidden';

    this.hint = document.createElement('div');
    this.hint.className = 'hud-hint';

    this.stationLabel = document.createElement('div');
    this.stationLabel.className = 'station-label hidden';
    this.stationLabel.textContent = config.station.name;

    this.overlay = document.createElement('div');
    this.overlay.className = 'dock-overlay hidden';

    const panel = document.createElement('div');
    panel.className = 'dock-panel';

    const header = document.createElement('div');
    header.className = 'dock-header';
    const title = document.createElement('h2');
    title.className = 'dock-title';
    title.textContent = config.station.name;
    const subtitle = document.createElement('div');
    subtitle.className = 'dock-subtitle';
    subtitle.textContent = 'Berth 9 · Trade & Refit';
    header.append(title, subtitle);
    panel.append(header);

    const sellSection = document.createElement('section');
    sellSection.className = 'dock-section';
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
    upgradesSection.className = 'dock-section';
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

    const gamepad = snapshot.activeDevice === 'gamepad';
    this.hint.textContent = gamepad ? GAMEPAD_HINT : KEYBOARD_HINT;
    this.dockPrompt.textContent = gamepad ? 'Press A to dock' : 'Press E to dock';
    this.dockPrompt.classList.toggle(
      'hidden',
      !(snapshot.canDock && !snapshot.docked),
    );
    this.overlay.classList.toggle('hidden', !snapshot.docked);

    this.sellDetail.textContent = this.config.oreTypes
      .map((oreType) => {
        const units = snapshot.cargo.units[oreType.id] ?? 0;
        return (
          `${oreType.name}: ${units} units × ${oreType.pricePerUnit} credits ` +
          `= ${units * oreType.pricePerUnit} credits`
        );
      })
      .join(' · ');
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
