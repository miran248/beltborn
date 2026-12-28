import type { DeviceKind } from '../simulation/types';
import {
  shellItems,
  type ShellEvent,
  type ShellItem,
  type ShellState,
  type ShellScreen,
} from '../app/shellModel';
import { SLIDER_STEP } from '../app/settingsModel';

export interface ShellUiHandlers {
  onEvent: (event: ShellEvent) => void;
}

interface ControlRefs {
  item: ShellItem;
  root: HTMLElement;
  button?: HTMLButtonElement;
  input?: HTMLInputElement;
  valueLabel?: HTMLSpanElement;
}

const KEYBOARD_HINTS = [
  'Flight: WASD thrust · Mouse aim · LMB mine · E dock · Esc pause',
  'Menus: Arrow keys navigate · Left/Right adjust · Enter confirm · Esc back',
];

const GAMEPAD_HINTS = [
  'Flight: LS thrust · RS aim · RT mine · A dock · B pause',
  'Menus: D-pad navigate · Left/Right adjust · A confirm · B back',
];

export class ShellUi {
  private readonly root: HTMLDivElement;
  private renderedScreen: ShellScreen | null = null;
  private controls: ControlRefs[] = [];
  private messageElement: HTMLDivElement | null = null;
  private keyboardHints: HTMLDivElement | null = null;
  private gamepadHints: HTMLDivElement | null = null;

  constructor(private readonly handlers: ShellUiHandlers) {
    this.root = document.createElement('div');
    this.root.className = 'shell-root hidden';
    document.body.append(this.root);
  }

  dispose(): void {
    this.root.remove();
  }

  update(state: ShellState, activeDevice: DeviceKind): void {
    if (state.screen === 'playing') {
      if (this.renderedScreen !== 'playing') {
        this.root.classList.add('hidden');
        this.root.replaceChildren();
        this.renderedScreen = 'playing';
        this.controls = [];
        this.messageElement = null;
        this.keyboardHints = null;
        this.gamepadHints = null;
      }
      return;
    }

    if (this.renderedScreen !== state.screen) {
      this.renderedScreen = state.screen;
      this.build(state);
    }
    this.root.classList.remove('hidden');
    this.root.dataset.device = activeDevice;
    this.sync(state, activeDevice);
  }

  private build(state: ShellState): void {
    this.controls = [];
    this.messageElement = null;
    this.keyboardHints = null;
    this.gamepadHints = null;
    this.root.replaceChildren();

    const items = shellItems(state);
    if (state.screen === 'title') {
      this.root.append(this.buildTitle(state, items));
    } else if (state.screen === 'confirm-new-game') {
      this.root.append(this.buildConfirm(items));
    } else if (state.screen === 'settings') {
      this.root.append(this.buildPanel('Settings', items, true));
    } else if (state.screen === 'paused') {
      this.root.append(this.buildPanel('Paused', items, true));
    }
  }

  private buildTitle(state: ShellState, items: ShellItem[]): HTMLElement {
    const screen = document.createElement('div');
    screen.className = 'shell-screen title-screen';

    const heading = document.createElement('h1');
    heading.className = 'shell-title';
    heading.textContent = 'BELTBORN';

    const subtitle = document.createElement('div');
    subtitle.className = 'shell-subtitle';
    subtitle.textContent = 'A broke miner, an old claim and one half-abandoned station.';

    this.messageElement = document.createElement('div');
    this.messageElement.className = 'shell-message hidden';
    if (state.message !== null) {
      this.messageElement.textContent = state.message;
      this.messageElement.classList.remove('hidden');
    }

    const menu = document.createElement('div');
    menu.className = 'shell-menu';
    for (const item of items) {
      menu.append(this.buildButton(item));
    }
    screen.append(heading, subtitle, this.messageElement, menu);
    return screen;
  }

  private buildConfirm(items: ShellItem[]): HTMLElement {
    const screen = document.createElement('div');
    screen.className = 'shell-screen shell-modal';
    const panel = document.createElement('div');
    panel.className = 'shell-panel';

    const heading = document.createElement('h2');
    heading.textContent = 'New game';
    const warning = document.createElement('p');
    warning.className = 'shell-warning';
    warning.textContent =
      'A saved game already exists. Starting a new game will overwrite it.';

    const menu = document.createElement('div');
    menu.className = 'shell-menu';
    for (const item of items) {
      menu.append(this.buildButton(item));
    }
    panel.append(heading, warning, menu);
    screen.append(panel);
    return screen;
  }

  private buildPanel(
    headingText: string,
    items: ShellItem[],
    showHints: boolean,
  ): HTMLElement {
    const screen = document.createElement('div');
    screen.className = 'shell-screen shell-modal';
    const panel = document.createElement('div');
    panel.className = 'shell-panel';

    const heading = document.createElement('h2');
    heading.textContent = headingText;

    const list = document.createElement('div');
    list.className = 'shell-items';
    for (const item of items) {
      if (item.kind === 'slider') {
        list.append(this.buildSlider(item));
      } else {
        list.append(this.buildButton(item));
      }
    }
    panel.append(heading, list);

    if (showHints) {
      const hints = document.createElement('div');
      hints.className = 'shell-hints';
      this.keyboardHints = document.createElement('div');
      this.keyboardHints.className = 'shell-hints-device';
      this.keyboardHints.textContent = KEYBOARD_HINTS.join(' · ');
      this.gamepadHints = document.createElement('div');
      this.gamepadHints.className = 'shell-hints-device';
      this.gamepadHints.textContent = GAMEPAD_HINTS.join(' · ');
      hints.append(this.keyboardHints, this.gamepadHints);
      panel.append(hints);
    }

    screen.append(panel);
    return screen;
  }

  private buildButton(item: ShellItem): HTMLElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'shell-item shell-button';
    button.tabIndex = -1;
    button.textContent = item.label;
    button.addEventListener('pointerenter', () => {
      this.handlers.onEvent({ type: 'focus', id: item.id });
    });
    button.addEventListener('click', () => {
      this.handlers.onEvent({ type: 'focus', id: item.id });
      this.handlers.onEvent({ type: 'confirm' });
    });
    this.controls.push({ item, root: button, button });
    return button;
  }

  private buildSlider(item: ShellItem): HTMLElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'shell-item shell-slider';

    const label = document.createElement('span');
    label.className = 'shell-slider-label';
    label.textContent = item.label;

    const value = document.createElement('span');
    value.className = 'shell-slider-value';

    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'shell-slider-input';
    input.min = '0';
    input.max = '100';
    input.step = String(Math.round(SLIDER_STEP * 100));
    input.tabIndex = -1;
    const id = item.id === 'music' || item.id === 'sfx' ? item.id : null;
    input.addEventListener('input', () => {
      if (!id) return;
      const numeric = Number(input.value);
      if (!Number.isFinite(numeric)) return;
      this.handlers.onEvent({ type: 'set-slider', id, value: numeric / 100 });
    });
    input.addEventListener('pointerenter', () => {
      this.handlers.onEvent({ type: 'focus', id: item.id });
    });
    input.addEventListener('pointerdown', () => {
      this.handlers.onEvent({ type: 'focus', id: item.id });
    });

    wrapper.append(label, value, input);
    this.controls.push({ item, root: wrapper, input, valueLabel: value });
    return wrapper;
  }

  private sync(state: ShellState, activeDevice: DeviceKind): void {
    if (this.messageElement) {
      if (state.message === null) {
        this.messageElement.classList.add('hidden');
        this.messageElement.textContent = '';
      } else {
        this.messageElement.textContent = state.message;
        this.messageElement.classList.remove('hidden');
      }
    }

    this.keyboardHints?.classList.toggle(
      'active-device',
      activeDevice === 'keyboard',
    );
    this.gamepadHints?.classList.toggle('active-device', activeDevice === 'gamepad');

    const items = shellItems(state);
    for (const ref of this.controls) {
      const index = items.findIndex((item) => item.id === ref.item.id);
      const current = index >= 0 ? items[index] : undefined;
      if (!current) {
        ref.root.classList.add('hidden');
        continue;
      }
      ref.root.classList.remove('hidden');
      const focused = index === state.focus && !current.disabled;
      ref.root.classList.toggle('focused', focused);

      if (ref.button) {
        ref.button.disabled = current.disabled;
      }
      if (ref.input) {
        const value = current.value ?? 0;
        const percent = Math.round(value * 100);
        if (document.activeElement !== ref.input || inputValueDiffers(ref.input, percent)) {
          ref.input.value = String(percent);
        }
        if (ref.valueLabel) {
          ref.valueLabel.textContent = `${percent}%`;
        }
      }
    }
  }
}

function inputValueDiffers(input: HTMLInputElement, percent: number): boolean {
  return input.value !== String(percent);
}
