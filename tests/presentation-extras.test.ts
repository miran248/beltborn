import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import { readPresentationExtras } from '../src/render/presentationExtras';

describe('optional presentation snapshot extras', () => {
  it('defaults to no chapter, gates or hazards for the base slice snapshot', () => {
    const sim = new Simulation(createDefaultConfig());
    expect(readPresentationExtras(sim.getSnapshot())).toEqual({
      chapter: null,
      gates: [],
      hazards: [],
    });
    expect(readPresentationExtras(null)).toEqual({ chapter: null, gates: [], hazards: [] });
  });

  it('clamps the chapter and sanitizes gate and hazard records', () => {
    const extras = readPresentationExtras({
      chapter: 9,
      gates: [
        { id: 'inner-rim', x: 200, y: 300, radius: 80, open: true },
        { id: 'broken', x: 'nope', y: 4 },
        { x: 10, y: 20 },
      ],
      hazards: [
        { id: 'storm-a', x: 500, y: 600, radius: 140, kind: 'storm' },
        { id: 'debris-b', x: 900, y: 100 },
        null,
      ],
    });
    expect(extras.chapter).toBe(4);
    expect(extras.gates).toEqual([
      { id: 'inner-rim', x: 200, y: 300, radius: 80, open: true, locked: false },
      { id: 1, x: 10, y: 20, radius: 70, open: false, locked: false },
    ]);
    expect(extras.hazards).toEqual([
      { id: 'storm-a', x: 500, y: 600, radius: 140, kind: 'storm' },
      { id: 'debris-b', x: 900, y: 100, radius: 90, kind: 'hazard' },
    ]);
  });

  it('clamps low chapters and ignores non-numeric chapters', () => {
    expect(readPresentationExtras({ chapter: 0 }).chapter).toBe(1);
    expect(readPresentationExtras({ chapter: 2.4 }).chapter).toBe(2);
    expect(readPresentationExtras({ chapter: 'two' }).chapter).toBeNull();
  });
});
