/** A section through the stack from west to east. */
import { WINDOW_NODES, type Plan } from './plan.ts';

export interface Span {
  from: number;
  to: number;
}

/** Where each sheet is wood along the line at `y` millimetres from the north edge. */
export function sliceSheets(plan: Plan, y: number): Span[][] {
  return plan.sheets.map(({ pieces }) => {
    const crossings: number[] = [];
    for (const piece of pieces) {
      for (const ring of [piece.outline, ...piece.holes]) {
        for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
          const y0 = ring[j + 1];
          const y1 = ring[i + 1];
          if (y0 > y !== y1 > y) crossings.push(ring[j] + ((y - y0) / (y1 - y0)) * (ring[i] - ring[j]));
        }
      }
    }
    crossings.sort((a, b) => a - b);
    const spans: Span[] = [];
    for (let i = 0; i + 1 < crossings.length; i += 2) spans.push({ from: crossings[i], to: crossings[i + 1] });
    return spans;
  });
}

/** Heights of the ground along the same line, one for each grid column. */
export function sliceGround(plan: Plan, y: number): Float64Array {
  const n = WINDOW_NODES;
  const v = Math.max(0, Math.min(n - 1.001, (y / plan.side) * (n - 1)));
  const row = Math.floor(v);
  const part = v - row;
  return Float64Array.from({ length: n }, (_, i) => plan.ground[row * n + i] * (1 - part) + plan.ground[(row + 1) * n + i] * part);
}

/** Millimetres above the table for a height in metres. The top of a sheet stands for the level it was cut at. */
export function riseOf(plan: Plan, metres: number): number {
  const first = plan.sheets.find((sheet) => sheet.level !== null)?.level ?? 0;
  const top = (plan.sheets[0].level === null ? 2 : 1) * plan.thickness;
  return top + ((metres - first) / plan.step) * plan.thickness;
}

export interface Missing {
  /** Metres from the top of the wood to the ground, at the highest point of the cut. */
  metres: number;
  /** Millimetres from the west edge: the summit, and the nearest place where the ground is down at the height of the wood again. */
  summit: number;
  clear: number;
  /** Millimetres above the table: the top of the wood and the ground. */
  low: number;
  high: number;
}

/** What the sheets leave out at the highest point of a cut. Null when the wood reaches it. */
export function missingAt(plan: Plan, y: number): Missing | null {
  const ground = sliceGround(plan, y);
  const last = ground.length - 1;
  const at = ground.reduce((best, metres, i) => (metres > ground[best] ? i : best), 0);
  const summit = (at / last) * plan.side;
  const sheet = sliceSheets(plan, y).findLastIndex((spans) => spans.some(({ from, to }) => from <= summit && to >= summit));
  if (sheet < 0) return null;
  const low = (sheet + 1) * plan.thickness;
  const high = riseOf(plan, ground[at]);
  const metres = ((high - low) / plan.thickness) * plan.step;
  if (metres < 0.5) return null;
  const down = (i: number) => riseOf(plan, ground[i]) < low;
  let east = at;
  while (east < last && !down(east)) east++;
  let west = at;
  while (west > 0 && !down(west)) west--;
  const clear = down(east) || !down(west) ? east : west;
  return { metres, summit, clear: (clear / last) * plan.side, low, high };
}
