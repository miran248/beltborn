import { SLIDER_STEP, clampVolume, type VolumeSettings } from './settingsModel';

export type ShellScreen = 'title' | 'settings' | 'playing' | 'paused' | 'confirm-new-game';

export interface ShellState {
  screen: ShellScreen;
  focus: number;
  settings: VolumeSettings;
  hasSave: boolean;
  settingsReturn: 'title' | 'paused';
  message: string | null;
}

export type ShellEffect =
  | { type: 'new-game' }
  | { type: 'continue-game' }
  | { type: 'save-settings' }
  | { type: 'quit-to-title' };

export type ShellEvent =
  | { type: 'navigate'; direction: -1 | 1 }
  | { type: 'adjust'; direction: -1 | 1 }
  | { type: 'focus'; id: string }
  | { type: 'confirm' }
  | { type: 'back' }
  | { type: 'set-slider'; id: 'music' | 'sfx'; value: number }
  | { type: 'set-has-save'; hasSave: boolean }
  | { type: 'set-message'; message: string | null }
  | { type: 'set-settings'; settings: VolumeSettings };

export interface ShellItem {
  id: string;
  label: string;
  kind: 'button' | 'slider';
  disabled: boolean;
  value?: number;
}

export interface ShellResult {
  state: ShellState;
  effects: ShellEffect[];
}

function cloneState(state: ShellState, effects: ShellEffect[] = []): ShellResult {
  return {
    state: { ...state, settings: { ...state.settings } },
    effects,
  };
}

function roundVolume(value: number): number {
  return clampVolume(Math.round(value * 1000) / 1000);
}

export function initialShellState(
  settings: VolumeSettings,
  hasSave: boolean,
): ShellState {
  return {
    screen: 'title',
    focus: 0,
    settings: {
      music: clampVolume(settings.music),
      sfx: clampVolume(settings.sfx),
    },
    hasSave,
    settingsReturn: 'title',
    message: null,
  };
}

export function shellItems(state: ShellState): ShellItem[] {
  switch (state.screen) {
    case 'title':
      return [
        { id: 'new-game', label: 'New game', kind: 'button', disabled: false },
        { id: 'continue', label: 'Continue', kind: 'button', disabled: !state.hasSave },
        { id: 'settings', label: 'Settings', kind: 'button', disabled: false },
      ];
    case 'confirm-new-game':
      return [
        {
          id: 'confirm-overwrite',
          label: 'Start new game (overwrite save)',
          kind: 'button',
          disabled: false,
        },
        { id: 'cancel', label: 'Cancel', kind: 'button', disabled: false },
      ];
    case 'settings':
      return [
        {
          id: 'music',
          label: 'Music volume',
          kind: 'slider',
          disabled: false,
          value: state.settings.music,
        },
        {
          id: 'sfx',
          label: 'SFX volume',
          kind: 'slider',
          disabled: false,
          value: state.settings.sfx,
        },
        { id: 'back', label: 'Back', kind: 'button', disabled: false },
      ];
    case 'paused':
      return [
        { id: 'resume', label: 'Resume', kind: 'button', disabled: false },
        {
          id: 'music',
          label: 'Music volume',
          kind: 'slider',
          disabled: false,
          value: state.settings.music,
        },
        {
          id: 'sfx',
          label: 'SFX volume',
          kind: 'slider',
          disabled: false,
          value: state.settings.sfx,
        },
        { id: 'quit-to-title', label: 'Quit to title', kind: 'button', disabled: false },
      ];
    case 'playing':
      return [];
  }
}

function normalizeFocus(state: ShellState): ShellState {
  const items = shellItems(state);
  if (items.length === 0) {
    return state.focus === 0 ? state : { ...state, focus: 0 };
  }
  const current = items[state.focus];
  if (current && !current.disabled) return state;
  const firstEnabled = items.findIndex((item) => !item.disabled);
  const focus = firstEnabled >= 0 ? firstEnabled : 0;
  return focus === state.focus ? state : { ...state, focus };
}

export function reduceShell(state: ShellState, event: ShellEvent): ShellResult {
  switch (event.type) {
    case 'navigate': {
      const items = shellItems(state);
      if (items.length === 0) return cloneState(state);
      const base = ((state.focus % items.length) + items.length) % items.length;
      for (let step = 1; step <= items.length; step += 1) {
        const candidate =
          ((base + event.direction * step) % items.length + items.length) % items.length;
        const item = items[candidate];
        if (item && !item.disabled) {
          return { state: { ...state, settings: { ...state.settings }, focus: candidate }, effects: [] };
        }
      }
      return cloneState(state);
    }

    case 'adjust': {
      const items = shellItems(state);
      const item = items[state.focus];
      if (!item || item.disabled || item.kind !== 'slider') return cloneState(state);
      if (item.id !== 'music' && item.id !== 'sfx') return cloneState(state);
      const current = state.settings[item.id];
      const settings: VolumeSettings = {
        ...state.settings,
        [item.id]: roundVolume(current + event.direction * SLIDER_STEP),
      };
      return {
        state: { ...state, settings },
        effects: [{ type: 'save-settings' }],
      };
    }

    case 'set-slider': {
      const settings: VolumeSettings = {
        ...state.settings,
        [event.id]: roundVolume(event.value),
      };
      return {
        state: { ...state, settings },
        effects: [{ type: 'save-settings' }],
      };
    }

    case 'focus': {
      const items = shellItems(state);
      const index = items.findIndex((item) => item.id === event.id);
      if (index < 0) return cloneState(state);
      const item = items[index];
      if (!item || item.disabled) return cloneState(state);
      return { state: { ...state, settings: { ...state.settings }, focus: index }, effects: [] };
    }

    case 'confirm': {
      const items = shellItems(state);
      const item = items[state.focus];
      if (!item || item.disabled) return cloneState(state);
      const next: ShellState = { ...state, settings: { ...state.settings } };

      if (state.screen === 'title') {
        if (item.id === 'new-game') {
          if (state.hasSave) {
            next.screen = 'confirm-new-game';
            next.focus = 0;
            return { state: next, effects: [] };
          }
          next.screen = 'playing';
          next.focus = 0;
          return { state: next, effects: [{ type: 'new-game' }] };
        }
        if (item.id === 'continue') {
          if (!state.hasSave) return cloneState(state);
          next.screen = 'playing';
          next.focus = 0;
          return { state: next, effects: [{ type: 'continue-game' }] };
        }
        if (item.id === 'settings') {
          next.screen = 'settings';
          next.settingsReturn = 'title';
          next.focus = 0;
          return { state: next, effects: [] };
        }
        return cloneState(state);
      }

      if (state.screen === 'confirm-new-game') {
        if (item.id === 'confirm-overwrite') {
          next.screen = 'playing';
          next.focus = 0;
          return { state: next, effects: [{ type: 'new-game' }] };
        }
        if (item.id === 'cancel') {
          next.screen = 'title';
          next.focus = 0;
          return { state: next, effects: [] };
        }
        return cloneState(state);
      }

      if (state.screen === 'settings') {
        if (item.id === 'back') {
          next.screen = state.settingsReturn;
          next.focus = 0;
          return { state: next, effects: [] };
        }
        return cloneState(state);
      }

      if (state.screen === 'paused') {
        if (item.id === 'resume') {
          next.screen = 'playing';
          next.focus = 0;
          return { state: next, effects: [] };
        }
        if (item.id === 'quit-to-title') {
          next.screen = 'title';
          next.focus = 0;
          return { state: next, effects: [{ type: 'quit-to-title' }] };
        }
        return cloneState(state);
      }

      return cloneState(state);
    }

    case 'back': {
      const next: ShellState = { ...state, settings: { ...state.settings } };
      switch (state.screen) {
        case 'title':
          return cloneState(state);
        case 'settings':
          next.screen = state.settingsReturn;
          next.focus = 0;
          return { state: next, effects: [] };
        case 'paused':
          next.screen = 'playing';
          next.focus = 0;
          return { state: next, effects: [] };
        case 'confirm-new-game':
          next.screen = 'title';
          next.focus = 0;
          return { state: next, effects: [] };
        case 'playing':
          next.screen = 'paused';
          next.focus = 0;
          return { state: next, effects: [] };
      }
    }

    case 'set-message':
      return { state: { ...state, settings: { ...state.settings }, message: event.message }, effects: [] };

    case 'set-settings': {
      const settings: VolumeSettings = {
        music: clampVolume(event.settings.music),
        sfx: clampVolume(event.settings.sfx),
      };
      return { state: { ...state, settings }, effects: [] };
    }

    case 'set-has-save': {
      const updated: ShellState = {
        ...state,
        settings: { ...state.settings },
        hasSave: event.hasSave,
      };
      return { state: normalizeFocus(updated), effects: [] };
    }
  }
}
