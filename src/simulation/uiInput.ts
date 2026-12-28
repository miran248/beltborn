export type UiAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'confirm'
  | 'back'
  | 'toggle-log';

export function uiActionsForKey(code: string, repeat = false): UiAction[] {
  if (repeat) return [];
  switch (code) {
    case 'ArrowUp':
      return ['up'];
    case 'ArrowDown':
      return ['down'];
    case 'ArrowLeft':
      return ['left'];
    case 'ArrowRight':
      return ['right'];
    case 'Enter':
    case 'NumpadEnter':
    case 'Space':
      return ['confirm'];
    case 'Escape':
      return ['back'];
    case 'KeyM':
      return ['toggle-log'];
    default:
      return [];
  }
}

export const GAMEPAD_BUTTONS = {
  confirm: 0,
  back: 1,
  log: 3,
  start: 9,
  dpadUp: 12,
  dpadDown: 13,
  dpadLeft: 14,
  dpadRight: 15,
} as const;

export function uiActionForGamepadButton(index: number): UiAction | null {
  switch (index) {
    case GAMEPAD_BUTTONS.confirm:
      return 'confirm';
    case GAMEPAD_BUTTONS.back:
    case GAMEPAD_BUTTONS.start:
      return 'back';
    case GAMEPAD_BUTTONS.log:
      return 'toggle-log';
    case GAMEPAD_BUTTONS.dpadUp:
      return 'up';
    case GAMEPAD_BUTTONS.dpadDown:
      return 'down';
    case GAMEPAD_BUTTONS.dpadLeft:
      return 'left';
    case GAMEPAD_BUTTONS.dpadRight:
      return 'right';
    default:
      return null;
  }
}
