export interface SectorSize {
  width: number;
  height: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface CameraFit {
  /** Orthographic camera frustum extents in world units (camera space). */
  viewWidth: number;
  viewHeight: number;
  /** Ground-plane point the camera looks at (sector centre). */
  center: Point2D;
  tiltDegrees: number;
  tiltRadians: number;
  cosTilt: number;
  sinTilt: number;
}

/**
 * Pure fixed-camera fit for a tilted top-down orthographic camera.
 *
 * The camera looks down at the ground plane (the sector) tilted `tiltDegrees`
 * away from straight down. The ground depth axis (sector height) is foreshortened
 * by cos(tilt) on screen while the width is unchanged, so the padded sector
 * requires `(height + 2*padding) * cos(tilt)` of vertical camera extent.
 */
export function fitSectorToWindow(
  sector: SectorSize,
  padding: number,
  tiltDegrees: number,
  windowWidth: number,
  windowHeight: number,
): CameraFit {
  const tiltRadians = (tiltDegrees * Math.PI) / 180;
  const cosTilt = Math.cos(tiltRadians);
  const sinTilt = Math.sin(tiltRadians);
  const worldWidth = sector.width + padding * 2;
  const worldHeight = (sector.height + padding * 2) * cosTilt;
  const scale = Math.min(windowWidth / worldWidth, windowHeight / worldHeight);
  return {
    viewWidth: windowWidth / scale,
    viewHeight: windowHeight / scale,
    center: { x: sector.width / 2, y: sector.height / 2 },
    tiltDegrees,
    tiltRadians,
    cosTilt,
    sinTilt,
  };
}

/** Project a ground-plane point onto camera NDC (-1..1 on both axes). */
export function groundToNdc(point: Point2D, fit: CameraFit): Point2D {
  return {
    x: (point.x - fit.center.x) / (fit.viewWidth / 2),
    y: ((point.y - fit.center.y) * fit.cosTilt) / (fit.viewHeight / 2),
  };
}

/**
 * Screen-to-world ray onto the ground plane for the tilted orthographic camera.
 *
 * An orthographic ray through NDC `ndc` runs parallel to the camera forward
 * axis and hits the ground plane at:
 *   groundX = center.x + ndc.x * viewWidth / 2
 *   groundY = center.y + ndc.y * viewHeight / 2 / cos(tilt)
 * The 1/cos(tilt) factor is the ray travelling further along the ground for the
 * same vertical screen offset.
 */
export function ndcToGround(ndc: Point2D, fit: CameraFit): Point2D {
  return {
    x: fit.center.x + ndc.x * (fit.viewWidth / 2),
    y: fit.center.y + (ndc.y * (fit.viewHeight / 2)) / fit.cosTilt,
  };
}
