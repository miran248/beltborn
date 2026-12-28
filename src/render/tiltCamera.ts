/**
 * Pure math for the fixed tilted top-down orthographic camera.
 *
 * World convention: the sector floor is the XY plane, +Z is up, and the
 * camera sits toward -Y looking down at the sector centre with a tilt of
 * `tiltDegrees` from straight down (0 = straight top-down, 90 = horizontal).
 * Screen coordinates are the camera's: right is +X, up is the camera up
 * vector (0, cos(tilt), sin(tilt)).
 *
 * The renderer builds its Three.js camera from the exact same fit, and uses
 * `groundNdcToWorld` for screen-to-world aim (a ray onto the ground plane).
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface SectorExtent {
  width: number;
  height: number;
}

export interface TiltedCameraFit {
  tiltRadians: number;
  sin: number;
  cos: number;
  viewWidth: number;
  viewHeight: number;
  target: Vec3;
  position: Vec3;
  up: Vec3;
  distance: number;
}

export interface NdcPoint {
  x: number;
  y: number;
}

export function tiltRadians(tiltDegrees: number): number {
  return (tiltDegrees * Math.PI) / 180;
}

export function fitTiltedSector(
  sector: SectorExtent,
  padding: number,
  tiltDegrees: number,
  heightHeadroom: number,
  windowWidth: number,
  windowHeight: number,
  distance = 4000,
): TiltedCameraFit {
  const tilt = tiltRadians(tiltDegrees);
  const sin = Math.sin(tilt);
  const cos = Math.cos(tilt);
  const safePadding = Math.max(0, padding);
  const headroom = Math.max(0, heightHeadroom);

  const halfWidth = sector.width / 2 + safePadding;
  const halfHeight = sector.height / 2 + safePadding;

  // Extents of the sector plate (ground z=0) plus headroom for model heights,
  // measured along the camera's right and up axes relative to the centre.
  const vMin = -halfHeight * cos;
  const vMax = halfHeight * cos + headroom * sin;
  const worldWidth = halfWidth * 2;
  const worldHeight = vMax - vMin;

  const safeWindowWidth = Math.max(1, windowWidth);
  const safeWindowHeight = Math.max(1, windowHeight);
  const scale = Math.min(safeWindowWidth / worldWidth, safeWindowHeight / worldHeight);
  const viewWidth = safeWindowWidth / scale;
  const viewHeight = safeWindowHeight / scale;

  // Shift the look target up along the camera up axis so the headroom above
  // the plate is centred and nothing clips at the top of the window.
  const vCenter = (vMin + vMax) / 2;
  const centerX = sector.width / 2;
  const centerY = sector.height / 2;
  const up: Vec3 = { x: 0, y: cos, z: sin };
  const target: Vec3 = {
    x: centerX,
    y: centerY + up.y * vCenter,
    z: up.z * vCenter,
  };
  const position: Vec3 = {
    x: target.x,
    y: target.y - sin * distance,
    z: target.z + cos * distance,
  };

  return {
    tiltRadians: tilt,
    sin,
    cos,
    viewWidth,
    viewHeight,
    target,
    position,
    up,
    distance,
  };
}

/** Project a world point to normalised device coordinates (-1..1). */
export function projectPointToNdc(fit: TiltedCameraFit, point: Vec3): NdcPoint {
  const dx = point.x - fit.target.x;
  const dy = point.y - fit.target.y;
  const dz = point.z - fit.target.z;
  const up = dy * fit.cos + dz * fit.sin;
  return {
    x: dx / (fit.viewWidth / 2),
    y: up / (fit.viewHeight / 2),
  };
}

/**
 * Screen-to-world on the ground plane (z = 0): the closed-form ray/plane
 * intersection for an orthographic camera.
 */
export function groundNdcToWorld(fit: TiltedCameraFit, ndcX: number, ndcY: number): { x: number; y: number } {
  const right = ndcX * (fit.viewWidth / 2);
  const up = ndcY * (fit.viewHeight / 2);
  // For a ground point (groundY, z=0):
  // up = (groundY - target.y) * cos + (0 - target.z) * sin
  const groundY = fit.target.y + (up + fit.target.z * fit.sin) / fit.cos;
  return { x: fit.target.x + right, y: groundY };
}

export function groundPointToNdc(fit: TiltedCameraFit, x: number, y: number): NdcPoint {
  return projectPointToNdc(fit, { x, y, z: 0 });
}

/** World point of the sector ground corner; useful for fit assertions. */
export function sectorGroundCorners(sector: SectorExtent): Array<{ x: number; y: number }> {
  return [
    { x: 0, y: 0 },
    { x: sector.width, y: 0 },
    { x: 0, y: sector.height },
    { x: sector.width, y: sector.height },
  ];
}
