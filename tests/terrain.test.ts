import { describe, expect, it } from 'vitest';
import { NAMED_COASTS, coastFromNumber, findCoast } from '../src/core/coasts.ts';
import { heightAt, makeTerrain, sampleGrid, type Terrain } from '../src/core/terrain.ts';

const terrains = new Map(NAMED_COASTS.map((coast) => [coast.id, makeTerrain(coast)]));

/** Can one walk from a to b without wetting one's feet? */
function connected(terrain: Terrain, a: [number, number], b: [number, number]): boolean {
  const { size, heights, km } = terrain;
  const cell = ([x, y]: [number, number]) => Math.round((y / km) * (size - 1)) * size + Math.round((x / km) * (size - 1));
  const goal = cell(b);
  const seen = new Uint8Array(size * size);
  const queue = [cell(a)];
  seen[queue[0]] = 1;
  while (queue.length) {
    const k = queue.pop()!;
    if (k === goal) return true;
    for (const next of [k - 1, k + 1, k - size, k + size]) {
      if (next < 0 || next >= seen.length || seen[next] || heights[next] <= 0) continue;
      seen[next] = 1;
      queue.push(next);
    }
  }
  return false;
}

describe('terrain', () => {
  it('is the same every time for the same coast', () => {
    const again = makeTerrain(NAMED_COASTS[0]);
    expect(again.heights).toEqual(terrains.get('orrin')!.heights);
    const one = makeTerrain(coastFromNumber(5));
    const other = makeTerrain(coastFromNumber(6));
    expect(one.heights).not.toEqual(other.heights);
  });

  it('has land, sea and a shore on every coast', () => {
    const made = [1, 2, 3, 77, 99999].map((number) => makeTerrain(coastFromNumber(number)));
    for (const terrain of [...terrains.values(), ...made]) {
      const land = terrain.heights.filter((h) => h > 0).length / terrain.heights.length;
      expect(land).toBeGreaterThan(0.03);
      expect(land).toBeLessThan(0.7);
      expect(terrain.lowest).toBeLessThan(-40);
      expect(terrain.heights.every(Number.isFinite)).toBe(true);
    }
  });

  it('reaches the height it was asked for', () => {
    for (const coast of NAMED_COASTS) {
      if (coast.hollows) continue;
      expect(Math.abs(terrains.get(coast.id)!.highest - coast.peak)).toBeLessThan(3);
    }
  });

  it('ties Orrin Isle to the shore by the sand bar alone', () => {
    const coast = NAMED_COASTS[0];
    const island: [number, number] = [9.6, 5.6];
    const mainland: [number, number] = [3.4, 13];
    const terrain = terrains.get('orrin')!;
    expect(heightAt(terrain, ...island)).toBeGreaterThan(10);
    expect(heightAt(terrain, ...mainland)).toBeGreaterThan(10);
    expect(connected(terrain, island, mainland)).toBe(true);
    expect(connected(makeTerrain({ ...coast, bar: undefined }), island, mainland)).toBe(false);
  });

  it('drains: away from dug hollows, no land cell is lower than all its neighbours', () => {
    const { size, heights } = terrains.get('morrow')!;
    let pits = 0;
    let land = 0;
    for (let j = 1; j < size - 1; j++) {
      for (let i = 1; i < size - 1; i++) {
        const k = j * size + i;
        if (heights[k] < 15) continue;
        land++;
        let lowest = Infinity;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (di || dj) lowest = Math.min(lowest, heights[k + dj * size + di]);
        if (heights[k] < lowest) pits++;
      }
    }
    // Creep after the last river pass leaves a few shallow ones.
    expect(pits / land).toBeLessThan(0.01);
  });

  it('knows its coasts by name and by number, and refuses the rest', () => {
    expect(findCoast('orrin')?.name).toBe('Orrin Isle');
    expect(findCoast('n42')?.id).toBe('n42');
    for (const bad of ['', 'n0', 'n100000', 'n-3', 'x', '<b>', 'n1e4']) expect(findCoast(bad)).toBeNull();
  });
});

describe('sampling between nodes', () => {
  it('passes through the nodes and keeps a slope straight', () => {
    const size = 8;
    const grid = Float64Array.from({ length: 64 }, (_, k) => 3 * (k % size) - 2 * Math.floor(k / size));
    expect(sampleGrid(grid, size, 3, 4)).toBeCloseTo(1, 10);
    expect(sampleGrid(grid, size, 3.25, 4.5)).toBeCloseTo(0.75, 10);
    expect(sampleGrid(grid, size, -5, 100)).toBeCloseTo(-14, 10);
  });
});
