import { describe, expect, it } from 'vitest';
import { interpolateMeasurement } from '../src/state/benchMeasurements';

describe('bench interpolation in sweep order', () => {
  it('interpolates descending curves and refuses to bridge a missing sample', () => {
    expect(interpolateMeasurement(2.5, [{ x: 3, y: 10 }, { x: 2, y: 20 }])).toBe(15);
    expect(interpolateMeasurement(2.5, [{ x: 3, y: 10 }, { x: 2, y: NaN }, { x: 1, y: 20 }])).toBeNaN();
  });

  it('reports ambiguity when different branches share the queried coordinate', () => {
    const loop = [{ x: 0, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 4 }];
    expect(interpolateMeasurement(1, loop)).toBeNaN();
    expect(interpolateMeasurement(2, loop)).toBe(2);
  });
});
