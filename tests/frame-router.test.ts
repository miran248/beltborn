import { describe, expect, it } from 'vitest';
import { routeFrameInput, type FrameRouteResult, type FrameRouteState } from '../src/app/frameRouter';
import type { ShellEvent } from '../src/app/shellModel';
import type { UiAction } from '../src/simulation/uiInput';

const flying: FrameRouteState = { screen: 'playing', docked: false };
const docked: FrameRouteState = { screen: 'playing', docked: true };

function route(
  state: FrameRouteState,
  input: { uiActions?: UiAction[]; interactPressed?: boolean; cancelPressed?: boolean } = {},
): FrameRouteResult {
  return routeFrameInput(state, {
    uiActions: input.uiActions ?? [],
    interactPressed: input.interactPressed ?? false,
    cancelPressed: input.cancelPressed ?? false,
  });
}

describe('frame input routing: flight and shell', () => {
  it('passes the interact edge to the simulation in flight and opens pause on back', () => {
    expect(route(flying, { interactPressed: true })).toEqual({
      simInteract: true,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
    });

    const paused = route(flying, { uiActions: ['back'] });
    expect(paused).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [{ type: 'back' }],
      dockActions: [],
    });

    expect(route(flying, { uiActions: ['up', 'confirm'], interactPressed: true })).toEqual({
      simInteract: true,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
    });
  });

  it('maps UI actions to shell events on every non-playing screen and swallows sim edges', () => {
    const actions: UiAction[] = ['up', 'down', 'left', 'right', 'confirm', 'back'];
    const expected: ShellEvent[] = [
      { type: 'navigate', direction: -1 },
      { type: 'navigate', direction: 1 },
      { type: 'adjust', direction: -1 },
      { type: 'adjust', direction: 1 },
      { type: 'confirm' },
      { type: 'back' },
    ];
    const screens = ['title', 'settings', 'paused', 'confirm-new-game'] as const;
    for (const screen of screens) {
      const result = route({ screen, docked: false }, {
        uiActions: actions,
        interactPressed: true,
        cancelPressed: true,
      });
      expect(result.shellEvents).toEqual(expected);
      expect(result.simInteract).toBe(false);
      expect(result.simCancel).toBe(false);
      expect(result.dockActions).toEqual([]);
    }
  });

  it('ignores ui actions other than back while playing in flight', () => {
    expect(route(flying, { uiActions: ['up', 'down', 'left', 'right', 'confirm'] })).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
    });
  });
});

describe('frame input routing: blocking story dialogue', () => {
  it('gives the interact edge to the simulation even while docked during the epilogue', () => {
    const dockedDialogue: FrameRouteState = {
      screen: 'playing',
      docked: true,
      blockingDialogue: true,
    };
    expect(route(dockedDialogue, { interactPressed: true, uiActions: ['confirm'] })).toEqual({
      simInteract: true,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
    });
    expect(route(dockedDialogue, { uiActions: ['down', 'confirm'] })).toEqual({
      simInteract: true,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
    });
    expect(route(dockedDialogue, { cancelPressed: true })).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
    });
  });

  it('passes interact through and suppresses pause while flying during a blocking dialogue', () => {
    const flyingDialogue: FrameRouteState = {
      screen: 'playing',
      docked: false,
      blockingDialogue: true,
    };
    expect(route(flyingDialogue, { interactPressed: true })).toEqual({
      simInteract: true,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
    });
    expect(route(flyingDialogue, { uiActions: ['back'] })).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
    });
    expect(route(flyingDialogue, { uiActions: ['confirm'] }).simInteract).toBe(true);
  });
});

describe('frame input routing: dock overlay parity', () => {
  it('routes gamepad A (interact + confirm) to exactly one dock confirm and never to the simulation', () => {
    const result = route(docked, { uiActions: ['confirm'], interactPressed: true });
    expect(result).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: ['confirm'],
    });
  });

  it('gives keyboard E the identical result to gamepad A while docked', () => {
    const gamepadA = route(docked, { uiActions: ['confirm'], interactPressed: true });
    const keyboardE = route(docked, { interactPressed: true });
    const keyboardEnter = route(docked, { uiActions: ['confirm'] });
    expect(keyboardE).toEqual(gamepadA);
    expect(keyboardEnter).toEqual(gamepadA);
  });

  it('emits a single confirm when both the interact edge and a confirm action arrive', () => {
    const result = route(docked, {
      uiActions: ['confirm', 'confirm'],
      interactPressed: true,
    });
    expect(result.dockActions).toEqual(['confirm']);
    expect(result.simInteract).toBe(false);
  });

  it('moves dock focus with arrows and d-pad and ignores left/right', () => {
    const nav = route(docked, { uiActions: ['down', 'up', 'left', 'right'] });
    expect(nav.dockActions).toEqual(['down', 'up']);
    expect(nav.simInteract).toBe(false);
    expect(nav.simCancel).toBe(false);
    expect(nav.shellEvents).toEqual([]);
  });

  it('backs out of the dock overlay through the simulation cancel path only', () => {
    const fromBack = route(docked, { uiActions: ['back'] });
    expect(fromBack).toEqual({
      simInteract: false,
      simCancel: true,
      shellEvents: [],
      dockActions: [],
    });

    const fromCancel = route(docked, { cancelPressed: true });
    expect(fromCancel).toEqual(fromBack);

    const gamepadB = route(docked, { uiActions: ['back'], cancelPressed: true });
    expect(gamepadB).toEqual(fromBack);
    expect(gamepadB.shellEvents).toEqual([]);
  });

  it('never leaks the interact edge to the simulation while docked', () => {
    const cases: Array<Parameters<typeof route>[1]> = [
      { interactPressed: true },
      { interactPressed: true, uiActions: ['confirm'] },
      { interactPressed: true, uiActions: ['up', 'confirm'] },
      { interactPressed: true, uiActions: ['down', 'back'] },
      { uiActions: ['left', 'right'] },
    ];
    for (const input of cases) {
      expect(route(docked, input).simInteract).toBe(false);
    }
  });
});
