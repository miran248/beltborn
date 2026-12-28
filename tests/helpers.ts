import type { TickInput } from '../src/simulation/simulation';
import type { Vec2 } from '../src/simulation/types';

export function input(overrides: Partial<TickInput> = {}): TickInput {
  return {
    thrust: { x: 0, y: 0 },
    aimDirection: null,
    aimPoint: null,
    mine: false,
    interactPressed: false,
    cancelPressed: false,
    skillTreePressed: false,
    activeDevice: 'keyboard',
    ...overrides,
  };
}

export function vecLength(v: Vec2): number {
  return Math.hypot(v.x, v.y);
}
