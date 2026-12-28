import { describe, expect, it } from 'vitest';
import { routeFrameInput, type FrameRouteResult, type FrameRouteState } from '../src/app/frameRouter';
import type { ShellEvent } from '../src/app/shellModel';
import type { UiAction } from '../src/simulation/uiInput';
import { DOCK_GAMEPAD_HINT, DOCK_KEYBOARD_HINT } from '../src/ui/hud';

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
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
    });

    const paused = route(flying, { uiActions: ['back'] });
    expect(paused).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [{ type: 'back' }],
      dockActions: [],
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
    });

    expect(route(flying, { uiActions: ['up', 'confirm'], interactPressed: true })).toEqual({
      simInteract: true,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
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
      expect(result.logAction).toBeNull();
    }
  });

  it('ignores toggle-log on every non-playing screen and still routes menu actions', () => {
    const screens = ['title', 'settings', 'paused', 'confirm-new-game'] as const;
    for (const screen of screens) {
      const onlyLog = route({ screen, docked: false }, { uiActions: ['toggle-log'] });
      expect(onlyLog).toEqual({
        simInteract: false,
        simCancel: false,
        shellEvents: [],
        dockActions: [],
        logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
      });

      const withMenu = route({ screen, docked: false }, {
        uiActions: ['toggle-log', 'confirm'],
      });
      expect(withMenu.shellEvents).toEqual([{ type: 'confirm' }]);
      expect(withMenu.logAction).toBeNull();
    }
  });

  it('ignores ui actions other than back while playing in flight', () => {
    expect(route(flying, { uiActions: ['up', 'down', 'left', 'right', 'confirm'] })).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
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
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
    });
    expect(route(dockedDialogue, { uiActions: ['down', 'confirm'] })).toEqual({
      simInteract: true,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
    });
    expect(route(dockedDialogue, { cancelPressed: true })).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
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
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
    });
    expect(route(flyingDialogue, { uiActions: ['back'] })).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
    });
    expect(route(flyingDialogue, { uiActions: ['confirm'] }).simInteract).toBe(true);
  });

  it('closes an open mission log on top of a blocking dialogue and swallows the rest', () => {
    const flyingDialogueLog: FrameRouteState = {
      screen: 'playing',
      docked: false,
      blockingDialogue: true,
      missionLogOpen: true,
    };
    expect(route(flyingDialogueLog, { uiActions: ['back'] })).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
      logAction: 'close',
      skillTreeAction: null,
      skillTreeActions: [],
    });
    expect(route(flyingDialogueLog, { cancelPressed: true }).logAction).toBe('close');
    expect(route(flyingDialogueLog, { uiActions: ['toggle-log'] }).logAction).toBe('close');
    expect(route(flyingDialogueLog, { uiActions: ['confirm'], interactPressed: true })).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
    });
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
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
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
    expect(nav.logAction).toBeNull();
  });

  it('backs out of the dock overlay through the simulation cancel path only', () => {
    const fromBack = route(docked, { uiActions: ['back'] });
    expect(fromBack).toEqual({
      simInteract: false,
      simCancel: true,
      shellEvents: [],
      dockActions: [],
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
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

describe('frame input routing: mission log overlay', () => {
  it('closes only the log on Esc/B while flying, with no pause and no sim edges', () => {
    const logOpenFlight: FrameRouteState = {
      screen: 'playing',
      docked: false,
      missionLogOpen: true,
    };
    for (const input of [
      { uiActions: ['back'] as UiAction[] },
      { uiActions: ['back'] as UiAction[], cancelPressed: true },
      { cancelPressed: true },
      { uiActions: ['toggle-log'] as UiAction[] },
    ]) {
      expect(route(logOpenFlight, input)).toEqual({
        simInteract: false,
        simCancel: false,
        shellEvents: [],
        dockActions: [],
        logAction: 'close',
      skillTreeAction: null,
      skillTreeActions: [],
      });
    }
  });

  it('closes only the log on Esc/B while docked, with no undock and no dock actions', () => {
    const logOpenDocked: FrameRouteState = {
      screen: 'playing',
      docked: true,
      missionLogOpen: true,
    };
    for (const input of [
      { uiActions: ['back'] as UiAction[] },
      { uiActions: ['back'] as UiAction[], cancelPressed: true },
      { cancelPressed: true },
      { uiActions: ['toggle-log'] as UiAction[] },
    ]) {
      expect(route(logOpenDocked, input)).toEqual({
        simInteract: false,
        simCancel: false,
        shellEvents: [],
        dockActions: [],
        logAction: 'close',
      skillTreeAction: null,
      skillTreeActions: [],
      });
    }
  });

  it('swallows confirm, interact, up/down and other inputs while the log is open', () => {
    const states: FrameRouteState[] = [
      { screen: 'playing', docked: false, missionLogOpen: true },
      { screen: 'playing', docked: true, missionLogOpen: true },
    ];
    for (const state of states) {
      expect(route(state, { uiActions: ['confirm'], interactPressed: true })).toEqual({
        simInteract: false,
        simCancel: false,
        shellEvents: [],
        dockActions: [],
        logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
      });
      expect(route(state, { uiActions: ['up', 'down'] })).toEqual({
        simInteract: false,
        simCancel: false,
        shellEvents: [],
        dockActions: [],
        logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
      });
      expect(route(state, { uiActions: ['left', 'right'], interactPressed: true })).toEqual({
        simInteract: false,
        simCancel: false,
        shellEvents: [],
        dockActions: [],
        logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
      });
    }
  });

  it('opens the log with toggle-log only while playing and swallows the rest of that frame', () => {
    const toggledFlight = route(flying, {
      uiActions: ['toggle-log', 'confirm', 'back'],
      interactPressed: true,
      cancelPressed: true,
    });
    expect(toggledFlight).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
      logAction: 'toggle',
      skillTreeAction: null,
      skillTreeActions: [],
    });

    const toggledDocked = route(docked, {
      uiActions: ['toggle-log', 'confirm', 'back'],
      interactPressed: true,
      cancelPressed: true,
    });
    expect(toggledDocked).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
      logAction: 'toggle',
      skillTreeAction: null,
      skillTreeActions: [],
    });
  });

  it('keeps log-closed routing unchanged when missionLogOpen is false', () => {
    const closed: FrameRouteState = {
      screen: 'playing',
      docked: false,
      missionLogOpen: false,
    };
    expect(route(closed, { uiActions: ['back'] }).shellEvents).toEqual([{ type: 'back' }]);
    expect(route(closed, { interactPressed: true }).simInteract).toBe(true);

    const closedDocked: FrameRouteState = {
      screen: 'playing',
      docked: true,
      missionLogOpen: false,
    };
    expect(route(closedDocked, { uiActions: ['back'] }).simCancel).toBe(true);
    expect(route(closedDocked, { interactPressed: true }).dockActions).toEqual(['confirm']);
  });
});

describe('dock control hints', () => {
  it('names confirm and back consistently with the dock routing for both layouts', () => {
    expect(DOCK_KEYBOARD_HINT).not.toMatch(/undock/i);
    expect(DOCK_GAMEPAD_HINT).not.toMatch(/undock/i);
    expect(DOCK_KEYBOARD_HINT).toMatch(/confirm/);
    expect(DOCK_KEYBOARD_HINT).toMatch(/Esc back/);
    expect(DOCK_GAMEPAD_HINT).toMatch(/confirm/);
    expect(DOCK_GAMEPAD_HINT).toMatch(/B back/);

    // The same logical confirm and back actions route as the hints describe.
    expect(route(docked, { interactPressed: true }).dockActions).toEqual(['confirm']);
    expect(route(docked, { uiActions: ['confirm'] }).dockActions).toEqual(['confirm']);
    expect(route(docked, { uiActions: ['back'] }).simCancel).toBe(true);
    expect(route(docked, { cancelPressed: true }).simCancel).toBe(true);
  });
});

describe('frame input routing: skill tree modal', () => {
  it('opens the skill tree anywhere during play and swallows the rest of that frame', () => {
    for (const state of [flying, docked] as FrameRouteState[]) {
      const opened = route(state, {
        uiActions: ['toggle-skill-tree', 'confirm', 'back'],
        interactPressed: true,
        cancelPressed: true,
      });
      expect(opened).toEqual({
        simInteract: false,
        simCancel: false,
        shellEvents: [],
        dockActions: [],
        logAction: null,
        skillTreeAction: 'toggle',
        skillTreeActions: [],
      });
    }
  });

  it('ignores the skill tree toggle on every non-playing screen', () => {
    const screens = ['title', 'settings', 'paused', 'confirm-new-game'] as const;
    for (const screen of screens) {
      const result = route({ screen, docked: false }, {
        uiActions: ['toggle-skill-tree'],
      });
      expect(result.skillTreeAction).toBeNull();
      expect(result.skillTreeActions).toEqual([]);
      expect(result.shellEvents).toEqual([]);
    }
  });

  it('closes only the modal on Esc/B/toggle while flying, with no pause and no sim edges', () => {
    const open: FrameRouteState = {
      screen: 'playing',
      docked: false,
      skillTreeOpen: true,
    };
    for (const input of [
      { uiActions: ['back'] as UiAction[] },
      { uiActions: ['back'] as UiAction[], cancelPressed: true },
      { cancelPressed: true },
      { uiActions: ['toggle-skill-tree'] as UiAction[] },
    ]) {
      expect(route(open, input)).toEqual({
        simInteract: false,
        simCancel: false,
        shellEvents: [],
        dockActions: [],
        logAction: null,
        skillTreeAction: 'close',
        skillTreeActions: [],
      });
    }
  });

  it('closes only the modal on Esc/B/toggle while docked, with no undock and no dock actions', () => {
    const open: FrameRouteState = {
      screen: 'playing',
      docked: true,
      skillTreeOpen: true,
    };
    for (const input of [
      { uiActions: ['back'] as UiAction[] },
      { uiActions: ['back'] as UiAction[], cancelPressed: true },
      { cancelPressed: true },
      { uiActions: ['toggle-skill-tree'] as UiAction[] },
    ]) {
      expect(route(open, input)).toEqual({
        simInteract: false,
        simCancel: false,
        shellEvents: [],
        dockActions: [],
        logAction: null,
        skillTreeAction: 'close',
        skillTreeActions: [],
      });
    }
  });

  it('routes arrows/d-pad and confirm to the skill tree grid and swallows everything else', () => {
    const open: FrameRouteState = {
      screen: 'playing',
      docked: false,
      skillTreeOpen: true,
    };
    expect(route(open, { uiActions: ['up', 'right', 'confirm'] })).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: ['up', 'right', 'confirm'],
    });
    expect(route(open, { uiActions: ['confirm', 'confirm'] }).skillTreeActions).toEqual([
      'confirm',
    ]);
    expect(route(open, { uiActions: ['confirm'], interactPressed: true })).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: ['confirm'],
    });
    expect(route(open, { uiActions: ['toggle-log'], interactPressed: true })).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
      logAction: null,
      skillTreeAction: null,
      skillTreeActions: [],
    });
  });

  it('lets the skill tree open over a blocking dialogue and swallows dialogue interact', () => {
    const dialogue: FrameRouteState = {
      screen: 'playing',
      docked: true,
      blockingDialogue: true,
    };
    expect(route(dialogue, { uiActions: ['toggle-skill-tree'], interactPressed: true })).toEqual({
      simInteract: false,
      simCancel: false,
      shellEvents: [],
      dockActions: [],
      logAction: null,
      skillTreeAction: 'toggle',
      skillTreeActions: [],
    });
  });

  it('keeps routing unchanged when the skill tree is closed', () => {
    const closed: FrameRouteState = {
      screen: 'playing',
      docked: false,
      skillTreeOpen: false,
    };
    expect(route(closed, { interactPressed: true }).simInteract).toBe(true);
    expect(route({ ...closed, docked: true }, { uiActions: ['confirm'] }).dockActions).toEqual([
      'confirm',
    ]);
  });

  it('opens the skill tree over an open mission log and swallows the rest of that frame', () => {
    const logOpenStates: FrameRouteState[] = [
      { screen: 'playing', docked: false, missionLogOpen: true },
      { screen: 'playing', docked: true, missionLogOpen: true },
      { screen: 'playing', docked: true, missionLogOpen: true, blockingDialogue: true },
    ];
    for (const state of logOpenStates) {
      expect(
        route(state, {
          uiActions: ['toggle-skill-tree', 'confirm', 'back', 'toggle-log'],
          interactPressed: true,
          cancelPressed: true,
        }),
      ).toEqual({
        simInteract: false,
        simCancel: false,
        shellEvents: [],
        dockActions: [],
        logAction: null,
        skillTreeAction: 'toggle',
        skillTreeActions: [],
      });
    }
  });

  it('closes only the skill tree on back/cancel while the mission log stays open underneath', () => {
    const overLog: FrameRouteState = {
      screen: 'playing',
      docked: false,
      missionLogOpen: true,
      skillTreeOpen: true,
    };
    for (const input of [
      { uiActions: ['back'] as UiAction[] },
      { uiActions: ['back'] as UiAction[], cancelPressed: true },
      { cancelPressed: true },
      { uiActions: ['toggle-skill-tree'] as UiAction[] },
    ]) {
      expect(route(overLog, input)).toEqual({
        simInteract: false,
        simCancel: false,
        shellEvents: [],
        dockActions: [],
        logAction: null,
        skillTreeAction: 'close',
        skillTreeActions: [],
      });
    }
  });

  it('closes the still-open mission log on the next back after the skill tree closed', () => {
    const overLog: FrameRouteState = {
      screen: 'playing',
      docked: true,
      missionLogOpen: true,
      skillTreeOpen: true,
    };
    const closedTree = route(overLog, { uiActions: ['back'] });
    expect(closedTree.skillTreeAction).toBe('close');
    expect(closedTree.logAction).toBeNull();

    const logStillOpen: FrameRouteState = {
      ...overLog,
      skillTreeOpen: false,
    };
    for (const input of [
      { uiActions: ['back'] as UiAction[] },
      { cancelPressed: true },
    ]) {
      expect(route(logStillOpen, input)).toEqual({
        simInteract: false,
        simCancel: false,
        shellEvents: [],
        dockActions: [],
        logAction: 'close',
        skillTreeAction: null,
        skillTreeActions: [],
      });
    }
    // A third back with the log now closed and flying pauses instead of closing anything else.
    const logClosedFlying: FrameRouteState = {
      screen: 'playing',
      docked: false,
      missionLogOpen: false,
    };
    expect(route(logClosedFlying, { uiActions: ['back'] }).shellEvents).toEqual([
      { type: 'back' },
    ]);
  });
});
