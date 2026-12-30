import { describe, expect, it } from 'vitest';
import { contourRings, ringArea, ringLength } from '../src/core/contours.ts';
import { innerPoint } from '../src/core/cutfile.ts';
import { assemble, dropScraps, pointInRing } from '../src/core/polygons.ts';
import { createNoise, fractal } from '../src/core/random.ts';
import { crossings, gridOf, totalArea } from './helpers.ts';

const cone = (cx: number, cy: number, top: number) => (x: number, y: number) => top - Math.hypot(x - cx, y - cy);

describe('contour rings of known shapes', () => {
  it('cuts a cone into circles of the right size', () => {
    const grid = gridOf(201, cone(50, 50, 40));
    for (const level of [5, 12.5, 20, 33]) {
      const rings = contourRings(grid, 201, level, 100);
      expect(rings).toHaveLength(1);
      const r = 40 - level;
      expect(ringArea(rings[0].points)).toBeCloseTo(Math.PI * r * r, -0.3);
      expect(Math.abs(ringArea(rings[0].points) / (Math.PI * r * r) - 1)).toBeLessThan(0.002);
      expect(Math.abs(ringLength(rings[0].points) / (2 * Math.PI * r) - 1)).toBeLessThan(0.002);
    }
  });

  it('joins two hills below the pass and parts them above it', () => {
    const two = (x: number, y: number) => Math.max(cone(32, 50, 30)(x, y), cone(68, 50, 30)(x, y));
    const grid = gridOf(201, two);
    // The pass lies half way, 18 away from both tops: height 12.
    expect(contourRings(grid, 201, 11, 100)).toHaveLength(1);
    const above = contourRings(grid, 201, 15, 100);
    expect(above).toHaveLength(2);
    for (const ring of above) expect(Math.abs(ringArea(ring.points) / (Math.PI * 15 * 15) - 1)).toBeLessThan(0.004);
  });

  it('gives a crater its hole, turning the other way', () => {
    const crater = (x: number, y: number) => 20 - Math.abs(Math.hypot(x - 50, y - 50) - 28);
    const rings = contourRings(gridOf(241, crater), 241, 12, 100);
    expect(rings).toHaveLength(2);
    const areas = rings.map((ring) => ringArea(ring.points)).sort((a, b) => a - b);
    expect(Math.abs(areas[0] / (-Math.PI * 20 * 20) - 1)).toBeLessThan(0.003);
    expect(Math.abs(areas[1] / (Math.PI * 36 * 36) - 1)).toBeLessThan(0.003);
    const pieces = assemble(rings);
    expect(pieces).toHaveLength(1);
    expect(pieces[0].holes).toHaveLength(1);
    expect(pieces[0].area).toBeCloseTo(areas[0] + areas[1], 6);
  });

  it('closes a ring along the frame, corners included', () => {
    const grid = gridOf(101, (x) => x);
    const rings = contourRings(grid, 101, 30.5, 100);
    expect(rings).toHaveLength(1);
    expect(ringArea(rings[0].points)).toBeCloseTo(69.5 * 100, 6);
    // A level that hits a row of nodes is moved off them by a ten-thousandth of a cell.
    expect(ringArea(contourRings(grid, 101, 30, 100)[0].points)).toBeCloseTo(70 * 100 + 0.01, 6);
    expect(contourRings(grid, 101, -1, 100).map((ring) => ringArea(ring.points))).toEqual([10000]);
    expect(contourRings(grid, 101, 101, 100)).toEqual([]);
  });

  it('puts a hole on an island in the right outline', () => {
    const ringHill = (cx: number) => (x: number, y: number) => 10 - Math.abs(Math.hypot(x - cx, y - 50) - 14);
    // The middle of the left one holds a small hill of its own.
    const shape = (x: number, y: number) => Math.max(ringHill(26)(x, y), ringHill(74)(x, y), cone(26, 50, 9)(x, y));
    const pieces = assemble(contourRings(gridOf(301, shape), 301, 5, 100));
    expect(pieces.map((piece) => piece.holes.length).sort()).toEqual([0, 1, 1]);
    for (const piece of pieces) for (const hole of piece.holes) expect(pointInRing(hole[0], hole[1], piece.outline)).toBe(true);
  });
});

describe('saddles', () => {
  // One cell with high corners at north-west and south-east; the saddle point lies at (a c - b d) / (a + c - b - d).
  const cell = (a: number, b: number, c: number, d: number) => Float64Array.of(a, b, d, c);

  it('joins the high corners when the saddle point is above the level', () => {
    // Saddle at (100 - 1) / (20 - 2) = 5.5
    expect(contourRings(cell(10, 1, 10, 1), 2, 5, 1)).toHaveLength(1);
    expect(contourRings(cell(1, 10, 1, 10), 2, 5, 1)).toHaveLength(1);
  });

  it('parts them when it is below', () => {
    expect(contourRings(cell(10, 1, 10, 1), 2, 6, 1)).toHaveLength(2);
    expect(contourRings(cell(1, 10, 1, 10), 2, 6, 1)).toHaveLength(2);
  });

  it('does not decide by the average of the corners', () => {
    // Average 6.5, saddle point (12 * 12 - 1 * 1) / (24 - 2) = 6.5; with uneven corners they differ:
    // corners 20, 1, 6, 1: average 7, saddle point (120 - 1) / (26 - 2) = 4.96.
    expect(contourRings(cell(20, 1, 6, 1), 2, 5.5, 1)).toHaveLength(2);
    expect(contourRings(cell(20, 1, 6, 1), 2, 4.5, 1)).toHaveLength(1);
  });
});

describe('rough ground', () => {
  const noise = createNoise(11);
  const n = 121;
  const grid = gridOf(n, (x, y) => 100 * fractal(noise, x * 0.05, y * 0.05, 5));
  const levels = [-30, -20, -10, 0, 10, 20, 30];
  const all = levels.map((level) => contourRings(grid, n, level, 100));

  it('never crosses itself or the next level', () => {
    expect(all.flat().length).toBeGreaterThan(40);
    expect(
      crossings(
        all.flat().map((ring) => ring.points),
        100,
      ),
    ).toBe(0);
  });

  it('covers less ground at each higher level, always inside the one below', () => {
    for (let i = 1; i < levels.length; i++) {
      expect(totalArea(all[i])).toBeLessThan(totalArea(all[i - 1]));
      const below = assemble(all[i - 1]);
      for (const piece of assemble(all[i])) {
        const [x, y] = innerPoint(piece.outline);
        const stands = below.some((b) => pointInRing(x, y, b.outline) && !b.holes.some((hole) => pointInRing(x, y, hole)));
        expect(stands).toBe(true);
      }
    }
  });

  it('measures the area above a level like counting fine squares', () => {
    const fine = gridOf(1201, (x, y) => 100 * fractal(noise, x * 0.05, y * 0.05, 2));
    const coarse = gridOf(201, (x, y) => 100 * fractal(noise, x * 0.05, y * 0.05, 2));
    let above = 0;
    for (const h of fine) if (h >= 5) above++;
    const counted = (above / fine.length) * 10000;
    expect(Math.abs(totalArea(contourRings(coarse, 201, 5, 100)) - counted)).toBeLessThan(25);
  });
});

describe('scraps', () => {
  it('drops small islands, fills small pools and counts both', () => {
    const shape = (x: number, y: number) =>
      Math.max(20 - Math.hypot(x - 40, y - 50) - (Math.hypot(x - 40, y - 50) < 2 ? 100 : 0), 3 - Math.hypot(x - 90, y - 10), 3 - Math.hypot(x - 90, y - 90));
    const pieces = assemble(contourRings(gridOf(401, shape), 401, 0.5, 100));
    expect(pieces).toHaveLength(3);
    const result = dropScraps(pieces, 30);
    expect(result.pieces).toHaveLength(1);
    expect(result.dropped).toBe(2);
    expect(result.filled).toBe(1);
    expect(result.pieces[0].holes).toHaveLength(0);
    expect(result.pieces[0].area).toBeCloseTo(ringArea(result.pieces[0].outline), 9);
  });
});
