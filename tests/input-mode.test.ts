import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { resolveActiveDevice } from '../src/simulation/inputMode';

const thresholds = createDefaultConfig().input;

describe('input-mode switching', () => {
  it('switches to keyboard+mouse on any keyboard key or mouse button', () => {
    expect(resolveActiveDevice('gamepad', { kind: 'keyboardKey' }, thresholds)).toBe('keyboard');
    expect(resolveActiveDevice('gamepad', { kind: 'mouseButton' }, thresholds)).toBe('keyboard');
  });

  it('switches to keyboard+mouse only when mouse movement exceeds the threshold', () => {
    expect(
      resolveActiveDevice(
        'gamepad',
        { kind: 'mouseMove', distance: thresholds.mouseMoveThreshold },
        thresholds,
      ),
    ).toBe('gamepad');
    expect(
      resolveActiveDevice(
        'gamepad',
        { kind: 'mouseMove', distance: thresholds.mouseMoveThreshold + 0.1 },
        thresholds,
      ),
    ).toBe('keyboard');
  });

  it('switches to gamepad on a button or an axis beyond the deadzone', () => {
    expect(resolveActiveDevice('keyboard', { kind: 'gamepadButton' }, thresholds)).toBe('gamepad');
    expect(
      resolveActiveDevice(
        'keyboard',
        { kind: 'gamepadAxis', magnitude: thresholds.gamepadDeadzone },
        thresholds,
      ),
    ).toBe('keyboard');
    expect(
      resolveActiveDevice(
        'keyboard',
        { kind: 'gamepadAxis', magnitude: thresholds.gamepadDeadzone + 0.01 },
        thresholds,
      ),
    ).toBe('gamepad');
  });

  it('lets the last device win immediately', () => {
    let device = resolveActiveDevice('keyboard', { kind: 'keyboardKey' }, thresholds);
    expect(device).toBe('keyboard');
    device = resolveActiveDevice(device, { kind: 'gamepadAxis', magnitude: 0.8 }, thresholds);
    expect(device).toBe('gamepad');
    device = resolveActiveDevice(device, { kind: 'mouseMove', distance: 2 }, thresholds);
    expect(device).toBe('gamepad');
    device = resolveActiveDevice(
      device,
      { kind: 'mouseMove', distance: thresholds.mouseMoveThreshold + 1 },
      thresholds,
    );
    expect(device).toBe('keyboard');
    device = resolveActiveDevice(device, { kind: 'gamepadButton' }, thresholds);
    expect(device).toBe('gamepad');
  });
});
