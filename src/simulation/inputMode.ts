import type { DeviceKind, Vec2 } from './types';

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

/** Clamp a keyboard thrust vector to unit length so diagonals are not faster. */
export function normalizeThrust(x: number, y: number): Vec2 {
  const length = Math.hypot(x, y);
  if (length > 1) {
    return { x: x / length, y: y / length };
  }
  return { x, y };
}

/** Rescale a stick vector beyond the deadzone into magnitude 0..1, keeping direction. */
export function applyDeadzone(ax: number, ay: number, deadzone: number): Vec2 {
  const magnitude = Math.hypot(ax, ay);
  if (magnitude <= deadzone) {
    return { x: 0, y: 0 };
  }
  const scaled = Math.min(1, (magnitude - deadzone) / (1 - deadzone));
  return { x: (ax / magnitude) * scaled, y: (ay / magnitude) * scaled };
}

/**
 * Rotate thrust from the ship's frame into world space.
 * Local x is strafe right and local y is forward along the nose;
 * facing is the world angle of the ship's nose.
 */
export function thrustToWorld(localThrust: Vec2, facing: number): Vec2 {
  const cos = Math.cos(facing);
  const sin = Math.sin(facing);
  return {
    x: cos * localThrust.y + sin * localThrust.x,
    y: sin * localThrust.y - cos * localThrust.x,
  };
}

/** World point of the nose-attached aim reticle, sitting ahead of the ship. */
export function noseReticlePoint(ship: Vec2, facing: number, distance: number): Vec2 {
  const cos = Math.cos(facing);
  const sin = Math.sin(facing);
  return {
    x: ship.x + cos * distance,
    y: ship.y + sin * distance,
  };
}
