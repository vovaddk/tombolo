/**
 * Makes a landscape from a coast description.
 *
 * 1. Soft shapes and noise say where land may be.
 * 2. The land is lifted while rivers cut it down, until ridges and valleys appear.
 *    River cutting follows the stream power law, dh/dt = U - K * A^m * S, solved from the
 *    river mouths upwards (Braun and Willett, Geomorphology 180-181, 2013).
 *    Water leaves every hollow by the priority-flood method (Barnes, Lehman and Mulla,
 *    Computers & Geosciences 62, 2014).
 * 3. The sea rises into the valleys, which gives the coast its bays.
 * 4. The sand bar, lochs, reefs and the sea floor are added.
 *
 * Heights are metres above the sea; negative means under water.
 */
import { DOMAIN_KM, type Bar, type Coast } from './coasts.ts';
import { createNoise, createRandom, fractal, type Random } from './random.ts';

export interface Terrain {
  coastId: string;
  /** Nodes along one side. */
  size: number;
  /** Kilometres along one side. */
  km: number;
  /** Row by row from the north-west corner. */
  heights: Float32Array;
  highest: number;
  lowest: number;
}

export const COARSE = 129;
export const FINE = 321;

const DX = [1, 1, 0, -1, -1, -1, 0, 1];
const DY = [0, 1, 1, 1, 0, -1, -1, -1];
const DIAGONAL = Math.SQRT2;

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Maximum with a rounded corner of size k. */
const softMax = (a: number, b: number, k: number) => {
  const h = clamp01(0.5 + (0.5 * (a - b)) / k);
  return b + (a - b) * h + k * h * (1 - h);
};

/** Kilometres inside (+) or outside (-) the land shapes, roughly. */
function landField(coast: Coast, size: number): { inside: Float32Array; lift: Float32Array } {
  const warp = createNoise(coast.seed);
  const wobble = createNoise(coast.seed + 1);
  const rock = createNoise(coast.seed + 2);
  const inside = new Float32Array(size * size);
  const lift = new Float32Array(size * size);
  const step = DOMAIN_KM / (size - 1);
  const shapes = coast.lands.map((land) => ({
    ...land,
    cos: Math.cos((land.turn * Math.PI) / 180),
    sin: Math.sin((land.turn * Math.PI) / 180),
  }));
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = i * step;
      const y = j * step;
      const wx = x + 2.6 * fractal(warp, x * 0.24, y * 0.24, 5);
      const wy = y + 2.6 * fractal(wobble, x * 0.24 + 40, y * 0.24, 5);
      let best = -1e9;
      let uplift = 0;
      let weight = 0;
      for (const land of shapes) {
        const dx = wx - land.x;
        const dy = wy - land.y;
        const u = (dx * land.cos + dy * land.sin) / land.rx;
        const v = (-dx * land.sin + dy * land.cos) / land.ry;
        const distance = (1 - Math.hypot(u, v)) * Math.min(land.rx, land.ry);
        best = softMax(best, distance, 0.5);
        const w = Math.exp(2 * distance);
        uplift += w * land.uplift;
        weight += w;
      }
      const k = j * size + i;
      inside[k] = best;
      const hard = Math.max(0.25, 1 + 1.5 * fractal(rock, x * 0.42, y * 0.42, 4));
      lift[k] = (uplift / weight) * hard * (0.35 + 0.65 * smoothstep(0, 1.8, best));
    }
  }
  return { inside, lift };
}

/** A small binary heap of cells ordered by height. */
class CellHeap {
  private readonly cells: Int32Array;
  private readonly keys: Float64Array;
  length = 0;
  constructor(capacity: number) {
    this.cells = new Int32Array(capacity);
    this.keys = new Float64Array(capacity);
  }
  push(cell: number, key: number): void {
    let at = this.length++;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (this.keys[parent] <= key) break;
      this.keys[at] = this.keys[parent];
      this.cells[at] = this.cells[parent];
      at = parent;
    }
    this.keys[at] = key;
    this.cells[at] = cell;
  }
  pop(): number {
    const top = this.cells[0];
    const last = --this.length;
    const key = this.keys[last];
    const cell = this.cells[last];
    let at = 0;
    for (;;) {
      let child = 2 * at + 1;
      if (child >= last) break;
      if (child + 1 < last && this.keys[child + 1] < this.keys[child]) child++;
      if (this.keys[child] >= key) break;
      this.keys[at] = this.keys[child];
      this.cells[at] = this.cells[child];
      at = child;
    }
    this.keys[at] = key;
    this.cells[at] = cell;
    return top;
  }
}

/** Lets rivers and slides shape the land. `fixed` cells stay at zero: they are the shore. */
class Erosion {
  readonly height: Float64Array;
  private readonly size: number;
  private readonly fixed: Uint8Array;
  private readonly lift: Float32Array;
  private readonly cellKm: number;
  private readonly receiver: Int32Array;
  private readonly order: Int32Array;
  private readonly area: Float64Array;
  private readonly spare: Float64Array;
  private readonly seen: Uint8Array;
  private readonly heap: CellHeap;

  constructor(height: Float64Array, fixed: Uint8Array, lift: Float32Array, size: number) {
    this.height = height;
    this.fixed = fixed;
    this.lift = lift;
    this.size = size;
    this.cellKm = DOMAIN_KM / (size - 1);
    const cells = size * size;
    this.receiver = new Int32Array(cells);
    this.order = new Int32Array(cells);
    this.area = new Float64Array(cells);
    this.spare = new Float64Array(cells);
    this.seen = new Uint8Array(cells);
    this.heap = new CellHeap(cells);
  }

  /** Floods inwards from the shore, so every cell learns where its water goes. */
  private drain(): number {
    const { size, height, receiver, order, seen, heap, fixed } = this;
    seen.fill(0);
    heap.length = 0;
    let count = 0;
    for (let cell = 0; cell < fixed.length; cell++) {
      if (!fixed[cell]) continue;
      seen[cell] = 1;
      receiver[cell] = cell;
      const i = cell % size;
      const j = (cell - i) / size;
      for (let d = 0; d < 8; d++) {
        const ni = i + DX[d];
        const nj = j + DY[d];
        if (ni < 0 || nj < 0 || ni >= size || nj >= size) continue;
        if (!fixed[nj * size + ni]) {
          heap.push(cell, height[cell]);
          break;
        }
      }
    }
    while (heap.length > 0) {
      const cell = heap.pop();
      order[count++] = cell;
      const i = cell % size;
      const j = (cell - i) / size;
      const level = height[cell];
      for (let d = 0; d < 8; d++) {
        const ni = i + DX[d];
        const nj = j + DY[d];
        if (ni < 0 || nj < 0 || ni >= size || nj >= size) continue;
        const next = nj * size + ni;
        if (seen[next]) continue;
        seen[next] = 1;
        receiver[next] = cell;
        if (height[next] <= level) height[next] = level + 1e-4;
        heap.push(next, height[next]);
      }
    }
    // The flood finds a way out for every cell; where a steeper way exists, take that one.
    for (let n = 0; n < count; n++) {
      const cell = order[n];
      if (fixed[cell]) continue;
      const i = cell % size;
      const j = (cell - i) / size;
      let steepest = 0;
      for (let d = 0; d < 8; d++) {
        const ni = i + DX[d];
        const nj = j + DY[d];
        if (ni < 0 || nj < 0 || ni >= size || nj >= size) continue;
        const next = nj * size + ni;
        const slope = (height[cell] - height[next]) / (d & 1 ? DIAGONAL : 1);
        if (slope > steepest) {
          steepest = slope;
          receiver[cell] = next;
        }
      }
    }
    return count;
  }

  /** `scatter` shakes the ground a little, so that rivers do not all follow the grid. */
  step(lift: number, cutting: number, creep: number, scatter: number, random: Random): void {
    const { size, height, receiver, order, area, fixed, cellKm, spare } = this;
    for (let cell = 0; cell < height.length; cell++) {
      if (!fixed[cell]) height[cell] += lift * this.lift[cell] + scatter * (random() - 0.5);
    }
    const count = this.drain();
    area.fill(cellKm * cellKm);
    for (let n = count - 1; n >= 0; n--) {
      const cell = order[n];
      if (receiver[cell] !== cell) area[receiver[cell]] += area[cell];
    }
    // From the shore upwards: each receiver already has its new height.
    for (let n = 0; n < count; n++) {
      const cell = order[n];
      if (fixed[cell]) continue;
      const to = receiver[cell];
      const across = cell % size !== to % size && Math.floor(cell / size) !== Math.floor(to / size);
      const distance = cellKm * (across ? DIAGONAL : 1);
      const power = (cutting * Math.sqrt(area[cell])) / distance;
      height[cell] = (height[cell] + power * height[to]) / (1 + power);
    }
    // Slopes creep: loose ground evens out between the rivers.
    spare.set(height);
    for (let j = 1; j < size - 1; j++) {
      for (let i = 1; i < size - 1; i++) {
        const cell = j * size + i;
        if (fixed[cell]) continue;
        const around = spare[cell - 1] + spare[cell + 1] + spare[cell - size] + spare[cell + size];
        height[cell] = spare[cell] + creep * (around / 4 - spare[cell]);
      }
    }
  }
}

/** Catmull-Rom weights (Keys, 1981, a = -0.5): passes through the nodes, no steps in slope. */
function cubic(a: number, b: number, c: number, d: number, t: number): number {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

/** Height between nodes; `u` and `v` are in cells and may lie outside. */
export function sampleGrid(grid: ArrayLike<number>, size: number, u: number, v: number): number {
  const max = size - 1;
  const cu = u < 0 ? 0 : u > max ? max : u;
  const cv = v < 0 ? 0 : v > max ? max : v;
  const i = Math.min(Math.floor(cu), max - 1);
  const j = Math.min(Math.floor(cv), max - 1);
  const fu = cu - i;
  const fv = cv - j;
  const row = (jj: number) => {
    const r = (jj < 0 ? 0 : jj > max ? max : jj) * size;
    return cubic(grid[r + Math.max(0, i - 1)], grid[r + i], grid[r + i + 1], grid[r + Math.min(max, i + 2)], fu);
  };
  return cubic(row(j - 1), row(j), row(j + 1), row(j + 2), fv);
}

function resample(grid: ArrayLike<number>, from: number, to: number): Float64Array {
  const out = new Float64Array(to * to);
  const step = (from - 1) / (to - 1);
  for (let j = 0; j < to; j++) for (let i = 0; i < to; i++) out[j * to + i] = sampleGrid(grid, from, i * step, j * step);
  return out;
}

/** Height of the sand bar at a point, metres; far away it falls below everything. */
function barHeight(bar: Bar, x: number, y: number, ripple: number): number {
  const [ax, ay] = bar.from;
  const [bx, by] = bar.to;
  const dx = bx - ax;
  const dy = by - ay;
  const length = Math.hypot(dx, dy);
  const along = ((x - ax) * dx + (y - ay) * dy) / (length * length);
  const t = clamp01(along);
  const side = ((x - ax) * -dy + (y - ay) * dx) / length - bar.bend * Math.sin(Math.PI * t);
  const beyond = (along - t) * length;
  const distance = Math.hypot(side, beyond);
  // Wider at both ends, where the beaches meet the land.
  const half = bar.half * (1 + 1.1 * (2 * t - 1) ** 2) + 0.03 * ripple;
  const r = distance / half;
  return r < 1 ? bar.crest * (1 - r * r) : -26 * (r - 1) * bar.half * (1 + 0.6 * (r - 1));
}

export type Progress = (part: number) => void;

/** Builds the terrain in small steps, so that a worker can stop between them. */
export function* terrainSteps(coast: Coast): Generator<number, Terrain> {
  const rough = createNoise(coast.seed + 5);
  const ripple = createNoise(coast.seed + 6);
  const random = createRandom(coast.seed + 7);

  const coarseField = landField(coast, COARSE);
  yield 0.08;
  const coarseHeight = new Float64Array(COARSE * COARSE);
  const coarseFixed = new Uint8Array(COARSE * COARSE);
  const coarseStep = DOMAIN_KM / (COARSE - 1);
  for (let k = 0; k < coarseHeight.length; k++) {
    const x = (k % COARSE) * coarseStep;
    const y = Math.floor(k / COARSE) * coarseStep;
    coarseFixed[k] = coarseField.inside[k] <= 0 ? 1 : 0;
    if (!coarseFixed[k]) coarseHeight[k] = 40 + 70 * fractal(rough, x * 0.55, y * 0.55, 5);
  }
  const wide = new Erosion(coarseHeight, coarseFixed, coarseField.lift, COARSE);
  const WIDE_STEPS = 48;
  for (let n = 0; n < WIDE_STEPS; n++) {
    wide.step(24, 0.3, 0.12, n < WIDE_STEPS - 6 ? 14 : 0, random);
    if (n % 8 === 7) yield 0.08 + (0.3 * (n + 1)) / WIDE_STEPS;
  }

  const field = landField(coast, FINE);
  yield 0.48;
  const height = resample(wide.height, COARSE, FINE);
  const fixed = new Uint8Array(FINE * FINE);
  const step = DOMAIN_KM / (FINE - 1);
  for (let k = 0; k < height.length; k++) {
    fixed[k] = field.inside[k] <= 0 ? 1 : 0;
    const x = (k % FINE) * step;
    const y = Math.floor(k / FINE) * step;
    height[k] = fixed[k] ? 0 : Math.max(0.5, height[k] + 14 * fractal(rough, x * 1.9 + 7, y * 1.9, 3));
  }
  const close = new Erosion(height, fixed, field.lift, FINE);
  const CLOSE_STEPS = 9;
  for (let n = 0; n < CLOSE_STEPS; n++) {
    close.step(12, 0.15, 0.35, n < 6 ? 5 : 0, random);
    yield 0.48 + (0.4 * (n + 1)) / CLOSE_STEPS;
  }

  let top = 0;
  for (const h of height) if (h > top) top = h;
  const stretch = (coast.peak + coast.drowned) / top;
  const heights = new Float32Array(FINE * FINE);
  for (let j = 0; j < FINE; j++) {
    for (let i = 0; i < FINE; i++) {
      const k = j * FINE + i;
      const x = i * step;
      const y = j * step;
      const out = Math.max(0, -field.inside[k]);
      const wave = fractal(ripple, x * 0.75, y * 0.75, 3);
      const floor = coast.deep * (1 - Math.exp(-out / 1.15)) * (1 + 0.35 * wave);
      let h = height[k] * stretch - coast.drowned - floor;
      // Reefs rise only where the water is shallow already.
      const shallow = smoothstep(-40, -12, h) * smoothstep(4, -4, h);
      h += coast.reefs * shallow * 150 * Math.max(0, fractal(ripple, x * 3.1 + 50, y * 3.1, 2) - 0.14);
      if (coast.bar) h = softMax(h, barHeight(coast.bar, x, y, wave), 3);
      for (const hollow of coast.hollows ?? []) {
        const r = Math.hypot(x - hollow.x, y - hollow.y) / (hollow.r * (1 + 0.35 * wave));
        if (r < 1) h -= hollow.depth * (1 - r * r) ** 2;
      }
      heights[k] = h;
    }
  }
  yield 0.96;

  let highest = -Infinity;
  let lowest = Infinity;
  for (const h of heights) {
    if (h > highest) highest = h;
    if (h < lowest) lowest = h;
  }
  return { coastId: coast.id, size: FINE, km: DOMAIN_KM, heights, highest, lowest };
}

export function makeTerrain(coast: Coast, progress?: Progress): Terrain {
  const steps = terrainSteps(coast);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
    progress?.(next.value);
  }
}

/** Height at a place given in kilometres from the north-west corner. */
export function heightAt(terrain: Terrain, x: number, y: number): number {
  const cells = (terrain.size - 1) / terrain.km;
  return sampleGrid(terrain.heights, terrain.size, x * cells, y * cells);
}
