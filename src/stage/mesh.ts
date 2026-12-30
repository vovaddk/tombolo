/**
 * The whole stack as one list of triangles. Where a sheet or a piece goes is worked out in the
 * vertex shader, so lifting, sliding and laying flat never touch these arrays again.
 */
import earcut from 'earcut';
import { toStock } from '../core/place.ts';
import type { Plan } from '../core/plan.ts';

/** Numbers per vertex: position 3, normal 3, sheet, turned, delay, centre in the stack 2, centre on the stock 2. */
export const STRIDE = 13;

export interface StackMesh {
  data: Float32Array;
  index: Uint32Array;
  /** Pairs of vertices for the thin line round every upper face. */
  lines: Uint32Array;
  triangles: number;
}

/** Where stock sheet `i` lies on the table, in millimetres from the middle of the whole block. */
export function stockGrid(count: number, w: number, h: number, target: number): { x: number; y: number; width: number; height: number }[] {
  const gap = 46;
  let columns = 1;
  let best = Infinity;
  for (let c = 1; c <= count; c++) {
    const rows = Math.ceil(count / c);
    const shape = (c * (w + gap)) / (rows * (h + gap));
    const empty = c * rows - count;
    const cost = Math.abs(Math.log(shape / target)) + empty * 0.08;
    if (cost < best) {
      best = cost;
      columns = c;
    }
  }
  const rows = Math.ceil(count / columns);
  const width = columns * w + (columns - 1) * gap;
  const height = rows * h + (rows - 1) * gap;
  return Array.from({ length: count }, (_, i) => ({
    x: (i % columns) * (w + gap) - width / 2,
    y: Math.floor(i / columns) * (h + gap) - height / 2,
    width,
    height,
  }));
}

export function buildMesh(plan: Plan, shape: number): StackMesh {
  const { side, thickness, sheets, placed, stockSize } = plan;
  const grid = stockGrid(plan.stocks.length, stockSize.w, stockSize.h, shape);
  let vertices = 0;
  let corners = 0;
  let edges = 0;
  const tops: Uint32Array[] = [];
  for (const place of placed) {
    const piece = sheets[place.sheet].pieces[place.piece];
    const rings = [piece.outline, ...piece.holes];
    const flat: number[] = [];
    const starts: number[] = [];
    for (const ring of rings) {
      if (flat.length) starts.push(flat.length / 2);
      for (const value of ring) flat.push(value);
    }
    const top = Uint32Array.from(earcut(flat, starts));
    tops.push(top);
    const points = flat.length / 2;
    vertices += points * 5;
    corners += top.length + points * 6;
    edges += points * 2;
  }

  const data = new Float32Array(vertices * STRIDE);
  const index = new Uint32Array(corners);
  const lines = new Uint32Array(edges);
  let v = 0;
  let c = 0;
  let e = 0;
  const count = Math.max(1, placed.length - 1);
  // The top of the stack leaves first, and pieces of one sheet follow each other.
  const order = [...placed.keys()].sort((a, b) => placed[b].sheet - placed[a].sheet || placed[a].piece - placed[b].piece);
  const delay = new Float32Array(placed.length);
  order.forEach((p, rank) => (delay[p] = rank / count));

  placed.forEach((place, p) => {
    const piece = sheets[place.sheet].pieces[place.piece];
    const { x0, y0, x1, y1 } = piece.box;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const [tx, ty] = toStock(piece, place)(cx, cy);
    const home = grid[place.stock];
    const put = (x: number, h: number, y: number, nx: number, ny: number, nz: number) => {
      data.set(
        [x - side / 2, h, y - side / 2, nx, ny, nz, place.sheet, place.turned ? 1 : 0, delay[p], cx - side / 2, cy - side / 2, home.x + tx, home.y + ty],
        v * STRIDE,
      );
      return v++;
    };
    const first = v;
    const rings = [piece.outline, ...piece.holes];
    for (const ring of rings) {
      const start = v;
      for (let i = 0; i < ring.length; i += 2) put(ring[i], thickness, ring[i + 1], 0, 1, 0);
      const n = ring.length / 2;
      for (let i = 0; i < n; i++) {
        lines[e++] = start + i;
        lines[e++] = start + ((i + 1) % n);
      }
    }
    const top = tops[p];
    for (let i = 0; i < top.length; i += 3) {
      const [a, b, d] = [top[i], top[i + 1], top[i + 2]];
      const at = (k: number, axis: number) => data[(first + k) * STRIDE + axis];
      // Seen from above, with y pointing towards the viewer, a front face runs anticlockwise.
      const turn = (at(b, 0) - at(a, 0)) * (at(d, 2) - at(a, 2)) - (at(b, 2) - at(a, 2)) * (at(d, 0) - at(a, 0));
      index[c++] = first + a;
      index[c++] = first + (turn > 0 ? d : b);
      index[c++] = first + (turn > 0 ? b : d);
    }
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i += 2) {
        const j = (i + 2) % ring.length;
        const dx = ring[j] - ring[i];
        const dy = ring[j + 1] - ring[i + 1];
        const length = Math.hypot(dx, dy) || 1;
        // Outlines run clockwise with the wood on their right, so the outside is on the left.
        const nx = dy / length;
        const nz = -dx / length;
        const a = put(ring[i], thickness, ring[i + 1], nx, 0, nz);
        const b = put(ring[j], thickness, ring[j + 1], nx, 0, nz);
        const d = put(ring[i], 0, ring[i + 1], nx, 0, nz);
        const f = put(ring[j], 0, ring[j + 1], nx, 0, nz);
        index.set([a, b, d, b, f, d], c);
        c += 6;
      }
    }
  });
  return { data, index, lines, triangles: c / 3 };
}
