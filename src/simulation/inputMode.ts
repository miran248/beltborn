import type { DeviceKind } from './types';

export interface DeviceThresholds {
  gamepadDeadzone: number;
  mouseMoveThreshold: number;
}

export type InputActivity =
  | { kind: 'keyboardKey' }
  | { kind: 'mouseButton' }
  | { kind: 'mouseMove'; distance: number }
  | { kind: 'gamepadButton' }
  | { kind: 'gamepadAxis'; magnitude: number };

/**
 * Pure input-layout rule: last device to produce activity wins.
 * Mouse movement only counts once it exceeds the configured pixel threshold,
 * and gamepad axes only count beyond the configured deadzone.
 */
export function resolveActiveDevice(
  current: DeviceKind,
  activity: InputActivity,
  thresholds: DeviceThresholds,
): DeviceKind {
  switch (activity.kind) {
    case 'keyboardKey':
    case 'mouseButton':
      return 'keyboard';
    case 'mouseMove':
      return activity.distance > thresholds.mouseMoveThreshold ? 'keyboard' : current;
    case 'gamepadButton':
      return 'gamepad';
    case 'gamepadAxis':
      return activity.magnitude > thresholds.gamepadDeadzone ? 'gamepad' : current;
  }
}
