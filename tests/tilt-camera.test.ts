import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import {
  fitTiltedSector,
  groundNdcToWorld,
  groundPointToNdc,
  projectPointToNdc,
  sectorGroundCorners,
  tiltRadians,
} from '../src/render/tiltCamera';

const SECTOR = { width: 2000, height: 1200 };

describe('fixed tilted top-down orthographic camera', () => {
  it('tilts the configured 25 degrees', () => {
    const config = createDefaultConfig();
    expect(config.presentation.camera.tiltDegrees).toBeCloseTo(25, 6);
    expect(tiltRadians(25)).toBeCloseTo((25 * Math.PI) / 180, 9);
  });

  it('fits the whole sector plate plus headroom for a 16:9 window', () => {
    const fit = fitTiltedSector(SECTOR, 60, 25, 120, 1600, 900);
    expect(fit.viewWidth / fit.viewHeight).toBeCloseTo(1600 / 900, 6);
    expect(fit.viewWidth).toBeGreaterThanOrEqual(SECTOR.width + 120);

    for (const corner of sectorGroundCorners(SECTOR)) {
      const ndc = groundPointToNdc(fit, corner.x, corner.y);
      expect(Math.abs(ndc.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(ndc.y)).toBeLessThanOrEqual(1);
    }
  });

  it('keeps headroom for tall models above the sector centre inside the frame', () => {
    const fit = fitTiltedSector(SECTOR, 60, 25, 120, 1600, 900);
    const topOfHeadroom = projectPointToNdc(fit, {
      x: SECTOR.width / 2,
      y: SECTOR.height / 2,
      z: 120,
    });
    expect(topOfHeadroom.y).toBeLessThanOrEqual(1);
    expect(topOfHeadroom.y).toBeGreaterThan(0);
  });

  it('fits portrait windows too while preserving aspect ratio', () => {
    const fit = fitTiltedSector(SECTOR, 60, 25, 120, 900, 1200);
    expect(fit.viewWidth / fit.viewHeight).toBeCloseTo(900 / 1200, 6);
    for (const corner of sectorGroundCorners(SECTOR)) {
      const ndc = groundPointToNdc(fit, corner.x, corner.y);
      expect(Math.abs(ndc.x)).toBeLessThanOrEqual(1 + 1e-9);
      expect(Math.abs(ndc.y)).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('shifts the view so the sector centre sits below the screen centre (headroom above)', () => {
    const fit = fitTiltedSector(SECTOR, 60, 25, 120, 1600, 900);
    const worldAtViewCentre = groundNdcToWorld(fit, 0, 0);
    expect(worldAtViewCentre.x).toBeCloseTo(SECTOR.width / 2, 6);
    expect(worldAtViewCentre.y).toBeGreaterThan(SECTOR.height / 2);
  });

  it('round-trips screen-to-world aim on the ground plane through groundPointToNdc', () => {
    const fit = fitTiltedSector(SECTOR, 60, 25, 120, 1600, 900);
    const points = [
      { x: 1000, y: 600 },
      { x: 820, y: 600 },
      { x: 1280, y: 470 },
      { x: 100, y: 100 },
      { x: 1950, y: 1150 },
    ];
    for (const point of points) {
      const ndc = groundPointToNdc(fit, point.x, point.y);
      const back = groundNdcToWorld(fit, ndc.x, ndc.y);
      expect(back.x).toBeCloseTo(point.x, 6);
      expect(back.y).toBeCloseTo(point.y, 6);
    }
  });

  it('maps the screen centre to a point above the sector centre along +Y for the tilt', () => {
    const straightDown = fitTiltedSector(SECTOR, 60, 0, 120, 1600, 900);
    const centre = groundNdcToWorld(straightDown, 0, 0);
    expect(centre.y).toBeCloseTo(SECTOR.height / 2, 6);
  });

  it('aims at the ground plane for any ndc inside the view', () => {
    const fit = fitTiltedSector(SECTOR, 60, 25, 120, 1600, 900);
    const bottomWorld = groundNdcToWorld(fit, 0, -1);
    const topWorld = groundNdcToWorld(fit, 0, 1);
    expect(topWorld.y).toBeGreaterThan(bottomWorld.y);
    expect(fit.position.z).toBeGreaterThan(fit.target.z);
  });
});
