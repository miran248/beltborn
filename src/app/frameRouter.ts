import type { ShellEvent, ShellScreen } from './shellModel';
import type { UiAction } from '../simulation/uiInput';

export interface FrameRouteState {
  screen: ShellScreen;
  docked: boolean;
  /** A blocking story dialogue (the epilogue) owns the interact edge. */
  blockingDialogue?: boolean;
  /** The mission log overlay is open on top of play. */
  missionLogOpen?: boolean;
}

export interface FrameRouteInput {
  uiActions: UiAction[];
  interactPressed: boolean;
  cancelPressed: boolean;
}

export interface FrameRouteResult {
  /** Interact edge for the simulation tick (flight docking only). */
  simInteract: boolean;
  /** Cancel edge for the simulation tick (backs out of the dock overlay). */
  simCancel: boolean;
  /** Shell events to dispatch before the simulation step. */
  shellEvents: ShellEvent[];
  /** Dock overlay actions to apply to the HUD focus navigation. */
  dockActions: UiAction[];
  /** Mission log overlay transition requested this frame. */
  logAction: 'toggle' | 'close' | null;
}

function shellEventForUiAction(action: UiAction): ShellEvent | null {
  switch (action) {
    case 'up':
      return { type: 'navigate', direction: -1 };
    case 'down':
      return { type: 'navigate', direction: 1 };
    case 'left':
      return { type: 'adjust', direction: -1 };
    case 'right':
      return { type: 'adjust', direction: 1 };
    case 'confirm':
      return { type: 'confirm' };
    case 'back':
      return { type: 'back' };
    case 'toggle-log':
      return null;
  }
}

function emptyRoute(
  logAction: 'toggle' | 'close' | null = null,
): FrameRouteResult {
  return {
    simInteract: false,
    simCancel: false,
    shellEvents: [],
    dockActions: [],
    logAction,
  };
}

/**
 * Pure frame-level input routing shared by keyboard+mouse and gamepad.
 *
 * - Non-playing screens: UI actions drive the shell and simulation edges are swallowed;
 *   the mission log toggle is ignored outside play.
 * - The mission log is the topmost play overlay: while it is open, toggle/back/cancel close
 *   it via `logAction` and every other input is swallowed (no pause, no undock, no dock
 *   menu, no dialogue advance). While it is closed, toggle-log opens it and swallows the
 *   rest of that frame's routing.
 * - Playing with a blocking story dialogue: interact (and Enter/Space/A confirm) advances
 *   the dialogue through the simulation even while docked; dock menu actions, cancel and
 *   pause/back are suppressed while the dialogue modal is up.
 * - Playing while docked: the dock overlay is a menu on both layouts. Arrows/d-pad move
 *   focus, confirm (Enter/Space/A or the interact key E) activates the focused control,
 *   and back (Esc/B/Start) cancels out of the dock through the simulation's cancel path.
 *   The interact edge never reaches the simulation while docked.
 * - Playing in flight: back opens the pause screen and interact reaches the simulation.
 */
export function routeFrameInput(
  state: FrameRouteState,
  input: FrameRouteInput,
): FrameRouteResult {
  if (state.screen !== 'playing') {
    const shellEvents: ShellEvent[] = [];
    for (const action of input.uiActions) {
      const event = shellEventForUiAction(action);
      if (event !== null) shellEvents.push(event);
    }
    return { ...emptyRoute(), shellEvents };
  }

  const missionLogOpen = state.missionLogOpen === true;
  const togglesLog = input.uiActions.includes('toggle-log');
  const closesLog =
    togglesLog || input.uiActions.includes('back') || input.cancelPressed;

  if (state.blockingDialogue) {
    if (missionLogOpen) {
      return emptyRoute(closesLog ? 'close' : null);
    }
    return {
      ...emptyRoute(),
      simInteract:
        input.interactPressed || input.uiActions.includes('confirm'),
    };
  }

  if (missionLogOpen) {
    return emptyRoute(closesLog ? 'close' : null);
  }

  if (togglesLog) {
    return emptyRoute('toggle');
  }

  if (state.docked) {
    const dockActions: UiAction[] = [];
    let confirmed = false;
    let cancel = false;
    for (const action of input.uiActions) {
      switch (action) {
        case 'up':
        case 'down':
          dockActions.push(action);
          break;
        case 'confirm':
          if (!confirmed) {
            confirmed = true;
            dockActions.push('confirm');
          }
          break;
        case 'back':
          cancel = true;
          break;
        case 'left':
        case 'right':
          break;
      }
    }
    if (!confirmed && input.interactPressed) {
      dockActions.push('confirm');
    }
    if (input.cancelPressed) {
      cancel = true;
    }
    return {
      ...emptyRoute(),
      simCancel: cancel,
      dockActions,
    };
  }

  return {
    ...emptyRoute(),
    simInteract: input.interactPressed,
    shellEvents: input.uiActions.includes('back') ? [{ type: 'back' }] : [],
  };
}
