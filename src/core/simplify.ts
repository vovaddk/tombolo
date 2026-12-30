/**
 * Takes points out of many rings at once without ever letting two lines cross.
 *
 * Points go one at a time, the least noticeable first. A point b between a and c may go only if
 *  - every original point between a and c stays within the tolerance of the new line a-c, and
 *  - no other point of any ring lies in the triangle a-b-c.
 * The second rule is what keeps the map sound. Before the change no lines cross. If some line
 * crossed a-c afterwards, it would have to end inside the triangle, or leave it through a-b or
 * b-c, which it does not cross. So with an empty triangle nothing can go wrong, neither within
 * a ring nor between the outlines of one sheet and the next.
 */
import type { Ring } from './contours.ts';

const EDGE = 1e-9;

export function simplifyRings(rings: Ring[], tolerance: number, side: number): Ring[] {
  let total = 0;
  for (const ring of rings) total += ring.points.length / 2;
  if (total === 0) return [];

  const x = new Float64Array(total);
  const y = new Float64Array(total);
  const prev = new Int32Array(total);
  const next = new Int32Array(total);
  const owner = new Int32Array(total);
  const first = new Int32Array(rings.length + 1);
  const alive = new Uint8Array(total).fill(1);
  const left = new Int32Array(rings.length);
  let at = 0;
  rings.forEach((ring, r) => {
    const n = ring.points.length / 2;
    first[r] = at;
    left[r] = n;
    for (let i = 0; i < n; i++) {
      x[at + i] = ring.points[2 * i];
      y[at + i] = ring.points[2 * i + 1];
      prev[at + i] = at + ((i + n - 1) % n);
      next[at + i] = at + ((i + 1) % n);
      owner[at + i] = r;
    }
    at += n;
  });
  first[rings.length] = at;

  // Buckets for finding the points near a triangle.
  const across = Math.max(1, Math.min(512, Math.ceil(Math.sqrt(total / 2))));
  const bucket = side / across;
  const head = new Int32Array(across * across).fill(-1);
  const after = new Int32Array(total).fill(-1);
  const before = new Int32Array(total).fill(-1);
  const column = (v: number) => Math.max(0, Math.min(across - 1, Math.floor(v / bucket)));
  for (let p = 0; p < total; p++) {
    const b = column(y[p]) * across + column(x[p]);
    after[p] = head[b];
    if (head[b] >= 0) before[head[b]] = p;
    head[b] = p;
  }
  const forget = (p: number) => {
    const b = column(y[p]) * across + column(x[p]);
    if (before[p] >= 0) after[before[p]] = after[p];
    else head[b] = after[p];
    if (after[p] >= 0) before[after[p]] = before[p];
  };

  /** 1 north, 2 east, 4 south, 8 west: which sides of the frame a point lies on. */
  const frame = (p: number) => (y[p] <= EDGE ? 1 : 0) | (x[p] >= side - EDGE ? 2 : 0) | (y[p] >= side - EDGE ? 4 : 0) | (x[p] <= EDGE ? 8 : 0);

  const alongFrame = (a: number, b: number, c: number) => (frame(a) & frame(b) & frame(c)) !== 0;

  /** Largest distance from the original points between a and c to the line a-c. */
  const error = (b: number): number => {
    const a = prev[b];
    const c = next[b];
    const sides = frame(b);
    if (sides) return alongFrame(a, b, c) ? 0 : Infinity;
    const r = owner[b];
    const start = first[r];
    const end = first[r + 1];
    const dx = x[c] - x[a];
    const dy = y[c] - y[a];
    const length2 = dx * dx + dy * dy;
    let worst = 0;
    for (let p = a + 1 === end ? start : a + 1; p !== c; p = p + 1 === end ? start : p + 1) {
      const px = x[p] - x[a];
      const py = y[p] - y[a];
      const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / length2));
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > worst) worst = d;
      if (worst > tolerance) return Infinity;
    }
    return worst;
  };

  const triangleIsEmpty = (a: number, b: number, c: number): boolean => {
    const turn = (x[b] - x[a]) * (y[c] - y[a]) - (y[b] - y[a]) * (x[c] - x[a]);
    const sign = turn < 0 ? -1 : 1;
    const slack = -1e-10;
    const west = Math.min(x[a], x[b], x[c]) - EDGE;
    const east = Math.max(x[a], x[b], x[c]) + EDGE;
    const north = Math.min(y[a], y[b], y[c]) - EDGE;
    const south = Math.max(y[a], y[b], y[c]) + EDGE;
    const x0 = column(west);
    const x1 = column(east);
    const y0 = column(north);
    const y1 = column(south);
    for (let by = y0; by <= y1; by++) {
      for (let bx = x0; bx <= x1; bx++) {
        for (let p = head[by * across + bx]; p >= 0; p = after[p]) {
          if (p === a || p === b || p === c) continue;
          // A flat triangle has no inside: without this box, every point on the same line would count.
          if (x[p] < west || x[p] > east || y[p] < north || y[p] > south) continue;
          const s1 = sign * ((x[b] - x[a]) * (y[p] - y[a]) - (y[b] - y[a]) * (x[p] - x[a]));
          if (s1 < slack) continue;
          const s2 = sign * ((x[c] - x[b]) * (y[p] - y[b]) - (y[c] - y[b]) * (x[p] - x[b]));
          if (s2 < slack) continue;
          const s3 = sign * ((x[a] - x[c]) * (y[p] - y[c]) - (y[a] - y[c]) * (x[p] - x[c]));
          if (s3 < slack) continue;
          return false;
        }
      }
    }
    return true;
  };

  // A heap with stale entries: an entry counts only while its stamp is the newest for the point.
  const stamp = new Int32Array(total);
  const heapPoint: number[] = [];
  const heapKey: number[] = [];
  const heapStamp: number[] = [];
  const swap = (i: number, j: number) => {
    [heapPoint[i], heapPoint[j]] = [heapPoint[j], heapPoint[i]];
    [heapKey[i], heapKey[j]] = [heapKey[j], heapKey[i]];
    [heapStamp[i], heapStamp[j]] = [heapStamp[j], heapStamp[i]];
  };
  const push = (p: number) => {
    stamp[p]++;
    const key = error(p);
    if (key > tolerance) return;
    let i = heapPoint.length;
    heapPoint.push(p);
    heapKey.push(key);
    heapStamp.push(stamp[p]);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heapKey[parent] <= heapKey[i]) break;
      swap(parent, i);
      i = parent;
    }
  };
  const pop = (): number => {
    const p = heapPoint[0];
    const fresh = heapStamp[0] === stamp[p];
    const last = heapPoint.length - 1;
    swap(0, last);
    heapPoint.pop();
    heapKey.pop();
    heapStamp.pop();
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= last) break;
      if (child + 1 < last && heapKey[child + 1] < heapKey[child]) child++;
      if (heapKey[i] <= heapKey[child]) break;
      swap(i, child);
      i = child;
    }
    return fresh ? p : -1;
  };

  for (let p = 0; p < total; p++) push(p);
  while (heapPoint.length > 0) {
    const b = pop();
    if (b < 0) continue;
    const r = owner[b];
    if (left[r] <= 4) continue;
    const a = prev[b];
    const c = next[b];
    if (!alongFrame(a, b, c) && !triangleIsEmpty(a, b, c)) continue;
    alive[b] = 0;
    left[r]--;
    forget(b);
    next[a] = c;
    prev[c] = a;
    push(a);
    push(c);
  }

  return rings.map((_, r) => {
    const points = new Float64Array(left[r] * 2);
    let write = 0;
    for (let p = first[r]; p < first[r + 1]; p++) {
      if (!alive[p]) continue;
      points[write++] = x[p];
      points[write++] = y[p];
    }
    return { points };
  });
}
