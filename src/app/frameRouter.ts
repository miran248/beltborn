import type { ShellEvent, ShellScreen } from './shellModel';
import type { UiAction } from '../simulation/uiInput';

export interface FrameRouteState {
  screen: ShellScreen;
  docked: boolean;
  /** A blocking story dialogue (the epilogue) owns the interact edge. */
  blockingDialogue?: boolean;
  /** The mission log overlay is open on top of play. */
  missionLogOpen?: boolean;
  /** The modal skill tree overlay is open on top of play. */
  skillTreeOpen?: boolean;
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
  /** Skill tree modal transition requested this frame. */
  skillTreeAction: 'toggle' | 'close' | null;
  /** Skill tree navigation/confirm actions to apply to the HUD skill tree grid. */
  skillTreeActions: UiAction[];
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
    case 'toggle-skill-tree':
      return null;
  }
}

function emptyRoute(
  logAction: 'toggle' | 'close' | null = null,
  skillTreeAction: 'toggle' | 'close' | null = null,
  skillTreeActions: UiAction[] = [],
): FrameRouteResult {
  return {
    simInteract: false,
    simCancel: false,
    shellEvents: [],
    dockActions: [],
    logAction,
    skillTreeAction,
    skillTreeActions,
  };
}

const SKILL_TREE_NAV_ACTIONS: readonly UiAction[] = [
  'up',
  'down',
  'left',
  'right',
  'confirm',
];

/**
 * Pure frame-level input routing shared by keyboard+mouse and gamepad.
 *
 * - Non-playing screens: UI actions drive the shell and simulation edges are swallowed;
 *   the mission log and skill tree toggles are ignored outside play.
 * - The skill tree is the topmost play modal: it opens anywhere during play (`K` / gamepad
 *   `X`) through `skillTreeAction` and swallows the rest of that frame; while it is open,
 *   arrows/D-pad move selection, confirm (Enter/Space/A) activates, and toggle/back/cancel
 *   close it via `skillTreeAction: 'close'` with every other input swallowed (no pause,
 *   no undock, no dock menu, no dialogue advance).
 * - The mission log is the next play overlay: while it is open, toggle/back/cancel close
 *   it via `logAction` and every other input is swallowed (no pause, no undock, no dock
 *   menu, no dialogue advance), except the skill tree toggle which still opens the
 *   skill tree above it. While it is closed, toggle-log opens it and swallows the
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

  const skillTreeOpen = state.skillTreeOpen === true;
  const missionLogOpen = state.missionLogOpen === true;
  const togglesLog = input.uiActions.includes('toggle-log');
  const togglesSkillTree = input.uiActions.includes('toggle-skill-tree');
  const closesLog =
    togglesLog || input.uiActions.includes('back') || input.cancelPressed;
  const closesSkillTree =
    togglesSkillTree || input.uiActions.includes('back') || input.cancelPressed;

  if (skillTreeOpen) {
    if (closesSkillTree) return emptyRoute(null, 'close');
    const skillTreeActions: UiAction[] = [];
    for (const action of input.uiActions) {
      if (!SKILL_TREE_NAV_ACTIONS.includes(action)) continue;
      if (action === 'confirm' && skillTreeActions.includes('confirm')) {
        continue;
      }
      skillTreeActions.push(action);
    }
    return emptyRoute(null, null, skillTreeActions);
  }

  // The skill tree is the topmost play modal, so its toggle opens it even while
  // the mission log or a blocking dialogue is up, swallowing the rest of the frame.
  if (togglesSkillTree) {
    return emptyRoute(null, 'toggle');
  }

  if (missionLogOpen) {
    return emptyRoute(closesLog ? 'close' : null);
  }

  if (state.blockingDialogue) {
    return {
      ...emptyRoute(),
      simInteract:
        input.interactPressed || input.uiActions.includes('confirm'),
    };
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
        case 'toggle-log':
        case 'toggle-skill-tree':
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
