export interface SectorSize {
  width: number;
  height: number;
}

export interface ViewSize {
  viewWidth: number;
  viewHeight: number;
}

/**
 * Pure fixed-camera fit: choose an orthographic view that shows the whole
 * sector plus padding inside the window, preserving aspect ratio.
 */
export function fitSectorToWindow(
  sector: SectorSize,
  padding: number,
  windowWidth: number,
  windowHeight: number,
): ViewSize {
  const worldWidth = sector.width + padding * 2;
  const worldHeight = sector.height + padding * 2;
  const scale = Math.min(windowWidth / worldWidth, windowHeight / worldHeight);
  return {
    viewWidth: windowWidth / scale,
    viewHeight: windowHeight / scale,
  };
}
