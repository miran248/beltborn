/** Minimal shape of a focusable dock control, kept DOM-free for headless tests. */
export interface DockFocusItem {
  id: string;
  isEnabled: () => boolean;
}

/** Control id of the dock overlay's Undock button and default focus. */
export const DOCK_DEFAULT_FOCUS_ID = 'undock';

/**
 * Composes the dock overlay's focus order: the base dock controls with the order
 * board's Accept buttons inserted before Undock, matching DOM order.
 */
export function dockFocusOrder<T extends { id: string }>(
  base: readonly T[],
  orderBoard: readonly T[],
): T[] {
  const undockIndex = base.findIndex(
    (control) => control.id === DOCK_DEFAULT_FOCUS_ID,
  );
  if (undockIndex < 0) return [...base, ...orderBoard];
  return [
    ...base.slice(0, undockIndex),
    ...orderBoard,
    ...base.slice(undockIndex),
  ];
}

/** Index of the first enabled control, preferring `preferredId`, else 0. */
export function preferredEnabledIndex(
  controls: readonly DockFocusItem[],
  preferredId?: string,
): number {
  if (preferredId !== undefined) {
    const preferred = controls.findIndex(
      (control) => control.id === preferredId && control.isEnabled(),
    );
    if (preferred >= 0) return preferred;
  }
  const enabled = controls.findIndex((control) => control.isEnabled());
  return enabled >= 0 ? enabled : 0;
}

/**
 * Default dock focus when the overlay opens: Undock when enabled so the first
 * confirm cannot trigger a destructive action, else the first enabled control.
 */
export function dockDefaultFocusIndex(
  controls: readonly DockFocusItem[],
): number {
  return preferredEnabledIndex(controls, DOCK_DEFAULT_FOCUS_ID);
}
