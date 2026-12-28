import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { fitSectorToWindow, groundToNdc, ndcToGround } from '../src/render/cameraFit';

const TILT = 25;
const COS_TILT = Math.cos((TILT * Math.PI) / 180);

describe('tilted orthographic camera fit', () => {
  const config = createDefaultConfig();
  const sector = { width: 2000, height: 1200 };
  const padding = 60;

  it('fits the padded ground sector accounting for tilt foreshortening', () => {
    const paddedWidth = sector.width + padding * 2;
    const paddedHeight = (sector.height + padding * 2) * COS_TILT;
    const windows: Array<[number, number]> = [
      [1920, 1080],
      [2320, 1320],
      [1060, 1000],
      [800, 1200],
    ];
    for (const [windowWidth, windowHeight] of windows) {
      const fit = fitSectorToWindow(sector, padding, TILT, windowWidth, windowHeight);
      expect(fit.viewWidth).toBeGreaterThanOrEqual(paddedWidth - 1e-6);
      expect(fit.viewHeight).toBeGreaterThanOrEqual(paddedHeight - 1e-6);
      expect(fit.viewWidth / fit.viewHeight).toBeCloseTo(
        windowWidth / windowHeight,
        10,
      );
      // at least one axis is tight against the padded sector
      const widthTight = Math.abs(fit.viewWidth - paddedWidth) < 1e-6;
      const heightTight = Math.abs(fit.viewHeight - paddedHeight) < 1e-6;
      expect(widthTight || heightTight).toBe(true);
      expect(fit.center).toEqual({ x: 1000, y: 600 });
      expect(fit.tiltDegrees).toBe(TILT);
      expect(fit.tiltRadians).toBeCloseTo((TILT * Math.PI) / 180, 12);
      expect(fit.cosTilt).toBeCloseTo(COS_TILT, 12);
      expect(fit.sinTilt).toBeCloseTo(Math.sin((TILT * Math.PI) / 180), 12);
    }
  });

  it('uses the configured ~25 degree tilt and a flat fit needs more vertical extent', () => {
    expect(config.view.tiltDegrees).toBe(25);
    const flat = fitSectorToWindow(sector, padding, 0, 1920, 1080);
    const tilted = fitSectorToWindow(sector, padding, TILT, 1920, 1080);
    // Vertical ground depth is foreshortened by cos(25°), so the tilted frustum
    // can be shorter vertically to show the same sector.
    expect(tilted.viewHeight).toBeLessThan(flat.viewHeight);
    expect(tilted.viewHeight).toBeCloseTo(flat.viewHeight * COS_TILT, 6);
    expect(flat.viewHeight).toBeCloseTo((sector.height + padding * 2), 6);
    expect(tilted.viewHeight).toBeCloseTo(
      (sector.height + padding * 2) * COS_TILT,
      6,
    );
  });
});

describe('tilted screen ray onto the ground plane', () => {
  const fit = fitSectorToWindow(
    { width: 2000, height: 1200 },
    60,
    TILT,
    1920,
    1080,
  );

  it('maps the screen centre onto the sector centre', () => {
    const center = ndcToGround({ x: 0, y: 0 }, fit);
    expect(center.x).toBeCloseTo(1000, 10);
    expect(center.y).toBeCloseTo(600, 10);
  });

  it('maps screen x straight to ground x and stretches screen y by 1 / cos(tilt)', () => {
    const right = ndcToGround({ x: 1, y: 0 }, fit);
    expect(right.x).toBeCloseTo(1000 + fit.viewWidth / 2, 10);
    expect(right.y).toBeCloseTo(600, 10);

    const up = ndcToGround({ x: 0, y: 1 }, fit);
    expect(up.x).toBeCloseTo(1000, 10);
    expect(up.y).toBeCloseTo(600 + fit.viewHeight / 2 / COS_TILT, 10);
    // the ray travels further along the ground than the flat screen offset
    expect(up.y - 600).toBeGreaterThan(fit.viewHeight / 2);
    const stretch = (up.y - 600) / (fit.viewHeight / 2);
    expect(stretch).toBeCloseTo(1 / COS_TILT, 10);
    expect(1 / stretch).toBeCloseTo(0.9063, 4);
  });

  it('is the inverse of groundToNdc and foreshortens depth in projection', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 2000, y: 1200 },
      { x: 1000, y: 600 },
      { x: 320, y: 980 },
      { x: -100, y: 1300 },
    ];
    for (const point of points) {
      const ndc = groundToNdc(point, fit);
      const back = ndcToGround(ndc, fit);
      expect(back.x).toBeCloseTo(point.x, 10);
      expect(back.y).toBeCloseTo(point.y, 10);
    }
    const bottom = groundToNdc({ x: 1000, y: 0 }, fit);
    const top = groundToNdc({ x: 1000, y: 1200 }, fit);
    expect(top.y - bottom.y).toBeCloseTo(
      (1200 * COS_TILT) / (fit.viewHeight / 2),
      10,
    );
    // width is not foreshortened
    const left = groundToNdc({ x: 0, y: 600 }, fit);
    const right = groundToNdc({ x: 2000, y: 600 }, fit);
    expect(right.x - left.x).toBeCloseTo(2000 / (fit.viewWidth / 2), 10);
  });
});
