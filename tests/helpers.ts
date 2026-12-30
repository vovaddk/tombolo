import { ringArea, type Ring } from '../src/core/contours.ts';

export function gridOf(n: number, height: (x: number, y: number) => number, side = 100): Float64Array {
  const grid = new Float64Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) grid[j * n + i] = height((i / (n - 1)) * side, (j / (n - 1)) * side);
  return grid;
}

export const totalArea = (rings: Ring[]) => rings.reduce((sum, ring) => sum + ringArea(ring.points), 0);

/** Counts pairs of segments that truly cross; segments that share an end do not count. */
export function crossings(rings: ArrayLike<number>[], side: number): number {
  const segments: [number, number, number, number][] = [];
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) segments.push([ring[j], ring[j + 1], ring[i], ring[i + 1]]);
  }
  const across = 64;
  const buckets = new Map<number, number[]>();
  const column = (v: number) => Math.min(across - 1, Math.max(0, Math.floor((v / side) * across)));
  segments.forEach(([ax, ay, bx, by], s) => {
    for (let y = column(Math.min(ay, by)); y <= column(Math.max(ay, by)); y++) {
      for (let x = column(Math.min(ax, bx)); x <= column(Math.max(ax, bx)); x++) {
        const key = y * across + x;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key)!.push(s);
      }
    }
  });
  const turn = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const found = new Set<string>();
  for (const list of buckets.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a, b, c, d] = segments[list[i]];
        const [e, f, g, h] = segments[list[j]];
        const s1 = turn(a, b, c, d, e, f);
        const s2 = turn(a, b, c, d, g, h);
        const s3 = turn(e, f, g, h, a, b);
        const s4 = turn(e, f, g, h, c, d);
        const tiny = 1e-9;
        if (((s1 > tiny && s2 < -tiny) || (s1 < -tiny && s2 > tiny)) && ((s3 > tiny && s4 < -tiny) || (s3 < -tiny && s4 > tiny))) {
          found.add(`${Math.min(list[i], list[j])}-${Math.max(list[i], list[j])}`);
        }
      }
    }
  }
  return found.size;
}

export function distanceToRing(px: number, py: number, ring: ArrayLike<number>): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const dx = ring[i] - ring[j];
    const dy = ring[i + 1] - ring[j + 1];
    const l2 = dx * dx + dy * dy;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ring[j]) * dx + (py - ring[j + 1]) * dy) / l2));
    best = Math.min(best, Math.hypot(px - ring[j] - t * dx, py - ring[j + 1] - t * dy));
  }
  return best;
}
