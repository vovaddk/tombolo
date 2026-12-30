import { describe, expect, it } from 'vitest';
import { contourRings, ringArea } from '../src/core/contours.ts';
import { createNoise, fractal } from '../src/core/random.ts';
import { simplifyRings } from '../src/core/simplify.ts';
import { crossings, distanceToRing, gridOf } from './helpers.ts';

const noise = createNoise(3);
const n = 121;
const grid = gridOf(n, (x, y) => 100 * fractal(noise, x * 0.06, y * 0.06, 6));
const levels = [-24, -16, -8, 0, 8, 16, 24];
const rings = levels.flatMap((level) => contourRings(grid, n, level, 100));

describe('simplification', () => {
  for (const tolerance of [0.05, 0.2, 1, 5]) {
    it(`keeps all lines apart at a tolerance of ${tolerance}`, () => {
      const simple = simplifyRings(rings, tolerance, 100);
      expect(simple).toHaveLength(rings.length);
      expect(
        crossings(
          simple.map((ring) => ring.points),
          100,
        ),
      ).toBe(0);
    });

    it(`stays within ${tolerance} of every original point`, () => {
      const simple = simplifyRings(rings, tolerance, 100);
      let worst = 0;
      rings.forEach((ring, r) => {
        for (let i = 0; i < ring.points.length; i += 2) worst = Math.max(worst, distanceToRing(ring.points[i], ring.points[i + 1], simple[r].points));
      });
      expect(worst).toBeLessThanOrEqual(tolerance + 1e-9);
    });
  }

  it('takes many points out and keeps the direction of every ring', () => {
    const simple = simplifyRings(rings, 0.2, 100);
    const count = (list: typeof rings) => list.reduce((sum, ring) => sum + ring.points.length / 2, 0);
    expect(count(simple)).toBeLessThan(count(rings) * 0.6);
    simple.forEach((ring, r) => {
      expect(ring.points.length).toBeGreaterThanOrEqual(8);
      const before = ringArea(rings[r].points);
      if (Math.abs(before) > 1) expect(Math.sign(ringArea(ring.points))).toBe(Math.sign(before));
    });
  });

  it('leaves the frame exactly where it was', () => {
    const [ring] = simplifyRings(
      contourRings(
        gridOf(51, (x) => x),
        51,
        31,
        100,
      ),
      0.5,
      100,
    );
    expect(ring.points.length).toBe(8);
    expect(ringArea(ring.points)).toBeCloseTo(6900, 6);
  });
});
