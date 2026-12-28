import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { fitSectorToWindow } from '../src/render/cameraFit';
import {
  applyDeadzone,
  noseReticlePoint,
  normalizeThrust,
  resolveActiveDevice,
  thrustToWorld,
} from '../src/simulation/inputMode';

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

describe('ship-frame thrust', () => {
  const expectVec = (actual: { x: number; y: number }, x: number, y: number): void => {
    expect(actual.x).toBeCloseTo(x, 10);
    expect(actual.y).toBeCloseTo(y, 10);
  };

  it('rotates WASD thrust by the ship facing angle', () => {
    // Facing +x: W forward, S back, D right (screen down), A left.
    expectVec(thrustToWorld({ x: 0, y: 1 }, 0), 1, 0);
    expectVec(thrustToWorld({ x: 0, y: -1 }, 0), -1, 0);
    expectVec(thrustToWorld({ x: 1, y: 0 }, 0), 0, -1);
    expectVec(thrustToWorld({ x: -1, y: 0 }, 0), 0, 1);

    // Facing +y: forward along +y, right along +x.
    expectVec(thrustToWorld({ x: 0, y: 1 }, Math.PI / 2), 0, 1);
    expectVec(thrustToWorld({ x: 1, y: 0 }, Math.PI / 2), 1, 0);
    expectVec(thrustToWorld({ x: 0, y: -1 }, Math.PI / 2), 0, -1);
    expectVec(thrustToWorld({ x: -1, y: 0 }, Math.PI / 2), -1, 0);

    // Arbitrary facing: forward is the nose direction, right is 90° clockwise.
    const facing = 2.2;
    const cos = Math.cos(facing);
    const sin = Math.sin(facing);
    expectVec(thrustToWorld({ x: 0, y: 1 }, facing), cos, sin);
    expectVec(thrustToWorld({ x: 1, y: 0 }, facing), sin, -cos);
    expectVec(thrustToWorld({ x: 1, y: 1 }, facing), cos + sin, sin - cos);
  });

  it('normalizes diagonal keyboard thrust without shortening single keys', () => {
    expectVec(normalizeThrust(0, 0), 0, 0);
    expectVec(normalizeThrust(1, 0), 1, 0);
    expectVec(normalizeThrust(0, -1), 0, -1);
    const diagonal = normalizeThrust(1, 1);
    expectVec(diagonal, Math.SQRT1_2, Math.SQRT1_2);
    expect(Math.hypot(diagonal.x, diagonal.y)).toBeCloseTo(1, 10);
    const opposite = normalizeThrust(-1, -1);
    expect(Math.hypot(opposite.x, opposite.y)).toBeCloseTo(1, 10);
  });

  it('scales gamepad stick vectors past the deadzone and rotates them by facing', () => {
    const deadzone = 0.25;
    expectVec(applyDeadzone(0.1, 0.1, deadzone), 0, 0);
    expectVec(applyDeadzone(0.25, 0, deadzone), 0, 0);
    expectVec(applyDeadzone(1, 0, deadzone), 1, 0);
    expectVec(applyDeadzone(0, -1, deadzone), 0, -1);
    // 0.625 is a quarter of the way past the deadzone -> 0.5 output magnitude.
    const partial = applyDeadzone(0.625, 0, deadzone);
    expectVec(partial, 0.5, 0);
    // Direction is preserved for an off-axis stick.
    const diagonal = applyDeadzone(0.5, 0.5, deadzone);
    const magnitude = Math.hypot(0.5, 0.5);
    const expected = (magnitude - deadzone) / (1 - deadzone);
    expectVec(diagonal, (0.5 / magnitude) * expected, (0.5 / magnitude) * expected);
    // The stick vector flows through the same ship-frame rotation as WASD.
    expectVec(thrustToWorld(partial, Math.PI / 2), 0.5, 0);
  });
});

describe('nose reticle placement', () => {
  it('places the reticle ahead of the ship along its facing', () => {
    const ship = { x: 100, y: 200 };
    const reticle = noseReticlePoint(ship, 0, 150);
    expect(reticle.x).toBeCloseTo(250, 10);
    expect(reticle.y).toBeCloseTo(200, 10);

    const up = noseReticlePoint(ship, Math.PI / 2, 150);
    expect(up.x).toBeCloseTo(100, 10);
    expect(up.y).toBeCloseTo(350, 10);

    const facing = 2.2;
    const arbitrary = noseReticlePoint(ship, facing, 150);
    expect(arbitrary.x).toBeCloseTo(100 + Math.cos(facing) * 150, 10);
    expect(arbitrary.y).toBeCloseTo(200 + Math.sin(facing) * 150, 10);
    expect(Math.hypot(arbitrary.x - ship.x, arbitrary.y - ship.y)).toBeCloseTo(150, 10);
  });
});

describe('fixed camera fit', () => {
  const config = createDefaultConfig();

  it('fits the padded sector inside the window and keeps the aspect ratio', () => {
    const paddedWidth = config.sector.width + config.view.padding * 2;
    const paddedHeight = config.sector.height + config.view.padding * 2;

    // Height-limited window: exact padded height, extra width.
    const heightLimited = fitSectorToWindow(
      config.sector,
      config.view.padding,
      2320,
      1320,
    );
    expect(heightLimited.viewHeight).toBeCloseTo(paddedHeight, 10);
    expect(heightLimited.viewWidth).toBeGreaterThanOrEqual(paddedWidth);
    expect(heightLimited.viewWidth / heightLimited.viewHeight).toBeCloseTo(2320 / 1320, 10);

    // Width-limited window: exact padded width, extra height.
    const widthLimited = fitSectorToWindow(
      config.sector,
      config.view.padding,
      1060,
      1000,
    );
    expect(widthLimited.viewWidth).toBeCloseTo(paddedWidth, 10);
    expect(widthLimited.viewHeight).toBeGreaterThanOrEqual(paddedHeight);
    expect(widthLimited.viewWidth / widthLimited.viewHeight).toBeCloseTo(1060 / 1000, 10);
  });
});
