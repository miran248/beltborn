import { describe, expect, it } from 'vitest';
import {
  GAMEPAD_BUTTONS,
  uiActionForGamepadButton,
  uiActionsForKey,
  type UiAction,
} from '../src/simulation/uiInput';
import {
  initialShellState,
  reduceShell,
  shellItems,
  type ShellEvent,
  type ShellState,
} from '../src/app/shellModel';
import { SLIDER_STEP } from '../src/app/settingsModel';
import { SaveStore, createMemoryStorage } from '../src/app/saveStore';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';

const settings = { music: 0.5, sfx: 0.5 };

function apply(state: ShellState, event: ShellEvent): ReturnType<typeof reduceShell> {
  return reduceShell(state, event);
}

function choose(state: ShellState, id: string): ShellState {
  return apply(state, { type: 'focus', id }).state;
}

describe('UI input parity', () => {
  it('maps keyboard keys to UI actions and ignores held repeats', () => {
    expect(uiActionsForKey('ArrowUp')).toEqual(['up']);
    expect(uiActionsForKey('ArrowDown')).toEqual(['down']);
    expect(uiActionsForKey('ArrowLeft')).toEqual(['left']);
    expect(uiActionsForKey('ArrowRight')).toEqual(['right']);
    expect(uiActionsForKey('Enter')).toEqual(['confirm']);
    expect(uiActionsForKey('NumpadEnter')).toEqual(['confirm']);
    expect(uiActionsForKey('Space')).toEqual(['confirm']);
    expect(uiActionsForKey('Escape')).toEqual(['back']);
    expect(uiActionsForKey('KeyM')).toEqual(['toggle-log']);
    expect(uiActionsForKey('KeyK')).toEqual(['toggle-skill-tree']);
    expect(uiActionsForKey('KeyE')).toEqual([]);
    expect(uiActionsForKey('ArrowUp', true)).toEqual([]);
    expect(uiActionsForKey('Enter', true)).toEqual([]);
    expect(uiActionsForKey('Escape', true)).toEqual([]);
    expect(uiActionsForKey('KeyM', true)).toEqual([]);
    expect(uiActionsForKey('KeyK', true)).toEqual([]);
  });

  it('maps standard gamepad buttons to the same actions as the keyboard', () => {
    const pairs: Array<[string, number, UiAction]> = [
      ['ArrowUp', GAMEPAD_BUTTONS.dpadUp, 'up'],
      ['ArrowDown', GAMEPAD_BUTTONS.dpadDown, 'down'],
      ['ArrowLeft', GAMEPAD_BUTTONS.dpadLeft, 'left'],
      ['ArrowRight', GAMEPAD_BUTTONS.dpadRight, 'right'],
      ['Enter', GAMEPAD_BUTTONS.confirm, 'confirm'],
      ['Escape', GAMEPAD_BUTTONS.back, 'back'],
      ['KeyM', GAMEPAD_BUTTONS.log, 'toggle-log'],
      ['KeyK', GAMEPAD_BUTTONS.skillTree, 'toggle-skill-tree'],
    ];
    for (const [key, button, action] of pairs) {
      expect(uiActionsForKey(key)).toEqual([action]);
      expect(uiActionForGamepadButton(button)).toBe(action);
    }
    expect(GAMEPAD_BUTTONS).toEqual({
      confirm: 0,
      back: 1,
      skillTree: 2,
      log: 3,
      start: 9,
      dpadUp: 12,
      dpadDown: 13,
      dpadLeft: 14,
      dpadRight: 15,
    });
    expect(GAMEPAD_BUTTONS.log).toBe(3);
    expect(GAMEPAD_BUTTONS.skillTree).toBe(2);
    expect(uiActionForGamepadButton(GAMEPAD_BUTTONS.start)).toBe('back');
    expect(uiActionForGamepadButton(99)).toBeNull();
  });
});

describe('app shell reducer', () => {
  it('starts on the title screen with Continue disabled without a save', () => {
    const state = initialShellState(settings, false);
    expect(state.screen).toBe('title');
    expect(state.focus).toBe(0);
    expect(state.message).toBeNull();
    const items = shellItems(state);
    expect(items.map((item) => item.id)).toEqual(['new-game', 'continue', 'settings']);
    expect(items.map((item) => item.label)).toEqual(['New game', 'Continue', 'Settings']);
    expect(items[1]?.disabled).toBe(true);
    expect(shellItems({ ...state, hasSave: true })[1]?.disabled).toBe(false);
    expect(shellItems({ ...state, screen: 'playing' })).toEqual([]);
  });

  it('starts a new game directly without a save and asks before overwriting with one', () => {
    const fresh = initialShellState(settings, false);
    const started = apply(fresh, { type: 'confirm' });
    expect(started.state.screen).toBe('playing');
    expect(started.effects).toEqual([{ type: 'new-game' }]);
    expect(started.state).not.toBe(fresh);

    const saved = initialShellState(settings, true);
    const ask = apply(saved, { type: 'confirm' });
    expect(ask.state.screen).toBe('confirm-new-game');
    expect(ask.state.focus).toBe(0);
    expect(ask.effects).toEqual([]);
    const confirmItems = shellItems(ask.state);
    expect(confirmItems.map((item) => item.id)).toEqual(['confirm-overwrite', 'cancel']);
    expect(confirmItems[0]?.label).toBe('Start new game (overwrite save)');

    const overwrite = apply(ask.state, { type: 'confirm' });
    expect(overwrite.state.screen).toBe('playing');
    expect(overwrite.effects).toEqual([{ type: 'new-game' }]);

    const cancelFocused = choose(ask.state, 'cancel');
    const cancelled = apply(cancelFocused, { type: 'confirm' });
    expect(cancelled.state.screen).toBe('title');
    expect(cancelled.state.focus).toBe(0);
    expect(cancelled.effects).toEqual([]);

    const backedOut = apply(ask.state, { type: 'back' });
    expect(backedOut.state.screen).toBe('title');
    expect(backedOut.state.focus).toBe(0);
  });

  it('continues only when a save exists and ignores disabled items', () => {
    const saved = choose(initialShellState(settings, true), 'continue');
    expect(saved.focus).toBe(1);
    const continued = apply(saved, { type: 'confirm' });
    expect(continued.state.screen).toBe('playing');
    expect(continued.effects).toEqual([{ type: 'continue-game' }]);

    const noSave = initialShellState(settings, false);
    const focusDisabled = apply(noSave, { type: 'focus', id: 'continue' });
    expect(focusDisabled.state.focus).toBe(0);
    const forcedDisabled: ShellState = { ...noSave, focus: 1 };
    const ignored = apply(forcedDisabled, { type: 'confirm' });
    expect(ignored.state.screen).toBe('title');
    expect(ignored.effects).toEqual([]);
  });

  it('navigates enabled items with wrap-around, skipping disabled entries', () => {
    const noSave = initialShellState(settings, false);
    expect(apply(noSave, { type: 'navigate', direction: 1 }).state.focus).toBe(2);
    expect(
      apply({ ...noSave, focus: 2 }, { type: 'navigate', direction: 1 }).state.focus,
    ).toBe(0);
    expect(apply(noSave, { type: 'navigate', direction: -1 }).state.focus).toBe(2);

    const saved = initialShellState(settings, true);
    expect(apply(saved, { type: 'navigate', direction: 1 }).state.focus).toBe(1);
    expect(
      apply({ ...saved, focus: 2 }, { type: 'navigate', direction: 1 }).state.focus,
    ).toBe(0);
  });

  it('opens settings, adjusts volumes with clamping and saves settings', () => {
    const title = choose(initialShellState(settings, true), 'settings');
    const opened = apply(title, { type: 'confirm' });
    expect(opened.state.screen).toBe('settings');
    expect(opened.state.focus).toBe(0);
    expect(opened.effects).toEqual([]);

    const items = shellItems(opened.state);
    expect(items.map((item) => item.id)).toEqual(['music', 'sfx', 'back']);
    expect(items[0]).toMatchObject({ kind: 'slider', value: 0.5 });
    expect(items[1]).toMatchObject({ kind: 'slider', value: 0.5 });

    const louder = apply(opened.state, { type: 'adjust', direction: 1 });
    expect(louder.state.settings.music).toBeCloseTo(0.5 + SLIDER_STEP, 6);
    expect(louder.effects).toEqual([{ type: 'save-settings' }]);

    const maxed = apply(
      { ...opened.state, settings: { music: 1, sfx: 0.5 } },
      { type: 'adjust', direction: 1 },
    );
    expect(maxed.state.settings.music).toBe(1);

    const floored = apply(
      { ...opened.state, settings: { music: 0, sfx: 0.5 } },
      { type: 'adjust', direction: -1 },
    );
    expect(floored.state.settings.music).toBe(0);

    const sfx = choose(opened.state, 'sfx');
    const slider = apply(
      { ...sfx, focus: 1 },
      { type: 'set-slider', id: 'sfx', value: 1.4 },
    );
    expect(slider.state.settings.sfx).toBe(1);
    expect(slider.effects).toEqual([{ type: 'save-settings' }]);

    const clampedSet = apply(opened.state, {
      type: 'set-slider',
      id: 'music',
      value: -0.5,
    });
    expect(clampedSet.state.settings.music).toBe(0);

    const noSlider = apply(choose(opened.state, 'back'), {
      type: 'adjust',
      direction: 1,
    });
    expect(noSlider.effects).toEqual([]);
    expect(noSlider.state.settings).toEqual(opened.state.settings);

    const backButton = apply(choose(opened.state, 'back'), { type: 'confirm' });
    expect(backButton.state.screen).toBe('title');
    expect(backButton.state.focus).toBe(0);

    const backEvent = apply(opened.state, { type: 'back' });
    expect(backEvent.state.screen).toBe('title');
    expect(backEvent.state.focus).toBe(0);
  });

  it('opens the pause overlay from playing and resumes or quits to title', () => {
    const playing: ShellState = {
      ...initialShellState(settings, false),
      screen: 'playing',
      focus: 0,
    };
    const paused = apply(playing, { type: 'back' });
    expect(paused.state.screen).toBe('paused');
    expect(paused.state.focus).toBe(0);
    const items = shellItems(paused.state);
    expect(items.map((item) => item.id)).toEqual([
      'resume',
      'music',
      'sfx',
      'quit-to-title',
    ]);

    const resumed = apply(paused.state, { type: 'confirm' });
    expect(resumed.state.screen).toBe('playing');
    expect(resumed.effects).toEqual([]);

    const resumedByBack = apply(paused.state, { type: 'back' });
    expect(resumedByBack.state.screen).toBe('playing');
    expect(resumedByBack.state.focus).toBe(0);

    const quit = apply(choose(paused.state, 'quit-to-title'), { type: 'confirm' });
    expect(quit.state.screen).toBe('title');
    expect(quit.state.focus).toBe(0);
    expect(quit.effects).toEqual([{ type: 'quit-to-title' }]);

    const pausedSfx = apply(
      { ...paused.state, focus: 2 },
      { type: 'adjust', direction: -1 },
    );
    expect(pausedSfx.state.settings.sfx).toBeCloseTo(0.5 - SLIDER_STEP, 6);
    expect(pausedSfx.effects).toEqual([{ type: 'save-settings' }]);
  });

  it('keeps focus valid when hasSave changes and survives unknown ids', () => {
    const saved = choose(initialShellState(settings, true), 'continue');
    expect(saved.focus).toBe(1);
    const noSave = apply(saved, { type: 'set-has-save', hasSave: false });
    expect(noSave.state.hasSave).toBe(false);
    expect(noSave.state.focus).toBe(0);
    expect(shellItems(noSave.state)[1]?.disabled).toBe(true);

    const unknown = apply(saved, { type: 'focus', id: 'missing-item' });
    expect(unknown.state.focus).toBe(1);
    expect(unknown.state).not.toBe(saved);

    const titleBack = apply(initialShellState(settings, false), { type: 'back' });
    expect(titleBack.state.screen).toBe('title');
    expect(titleBack.state).not.toBe(noSave.state);
  });

  it('confirmed New-game overwrite clears the save slot so Continue stays disabled', () => {
    const store = new SaveStore(createMemoryStorage());
    const state = new Simulation(createDefaultConfig()).getRunState();
    expect(store.writeSave(state, '2026-12-28T12:00:00.000Z')).toBe(true);
    expect(store.hasSave()).toBe(true);

    const title = initialShellState(settings, store.hasSave());
    expect(shellItems(title)[1]?.disabled).toBe(false);

    const ask = apply(title, { type: 'confirm' });
    expect(ask.state.screen).toBe('confirm-new-game');
    expect(ask.effects).toEqual([]);

    const overwrite = apply(ask.state, { type: 'confirm' });
    expect(overwrite.state.screen).toBe('playing');
    expect(overwrite.effects).toEqual([{ type: 'new-game' }]);

    // What main.ts does for the new-game effect: drop the slot, then sync hasSave.
    store.clearSave();
    expect(store.hasSave()).toBe(false);
    expect(store.loadSave()).toEqual({ status: 'empty' });
    const playing = apply(overwrite.state, {
      type: 'set-has-save',
      hasSave: store.hasSave(),
    }).state;
    expect(playing.hasSave).toBe(false);

    const paused = apply(playing, { type: 'back' }).state;
    expect(paused.screen).toBe('paused');
    const quit = apply(choose(paused, 'quit-to-title'), { type: 'confirm' });
    expect(quit.state.screen).toBe('title');
    expect(quit.effects).toEqual([{ type: 'quit-to-title' }]);
    const items = shellItems(quit.state);
    expect(items.find((item) => item.id === 'continue')?.disabled).toBe(true);
    expect(items[quit.state.focus]?.disabled).toBe(false);
  });
});
