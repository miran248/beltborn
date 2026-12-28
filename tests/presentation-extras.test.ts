import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/config';
import { Simulation } from '../src/simulation/simulation';
import { readHazardExtras } from '../src/render/presentationExtras';

describe('optional hazard snapshot extras', () => {
  it('defaults to no hazards for the base snapshot', () => {
    const sim = new Simulation(createDefaultConfig());
    expect(readHazardExtras(sim.getSnapshot())).toEqual([]);
    expect(readHazardExtras(null)).toEqual([]);
    expect(readHazardExtras({ hazards: 'nope' })).toEqual([]);
  });

  it('validates hazard records and fills defaults', () => {
    const hazards = readHazardExtras({
      hazards: [
        { id: 'storm-a', x: 500, y: 600, radius: 140, kind: 'storm' },
        { id: 'debris-b', x: 900, y: 100 },
        { id: 'broken', x: 'nope', y: 4 },
        null,
      ],
    });
    expect(hazards).toEqual([
      { id: 'storm-a', x: 500, y: 600, radius: 140, kind: 'storm' },
      { id: 'debris-b', x: 900, y: 100, radius: 90, kind: 'hazard' },
    ]);
  });

  it('clamps tiny radii and synthesizes ids for unnamed hazards', () => {
    expect(readHazardExtras({ hazards: [{ x: 1, y: 2, radius: 0.5 }] })).toEqual([
      { id: 0, x: 1, y: 2, radius: 8, kind: 'hazard' },
    ]);
  });
});
