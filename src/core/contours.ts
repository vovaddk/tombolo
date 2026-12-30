/**
 * Contour lines as closed rings.
 *
 * Marching squares over a square grid of heights. A ring always runs clockwise as seen on the
 * map (y points south), with the ground at or above the level on its right hand side.
 * Where the ground runs off the map, the ring follows the frame, so every ring is closed
 * and can be cut. Outlines therefore have a positive area and holes a negative one.
 */

export interface Ring {
  /** x0, y0, x1, y1, ... without repeating the first point. */
  points: Float64Array;
}

/** Signed area by the shoelace formula, in square units of the points. */
export function ringArea(points: ArrayLike<number>): number {
  let sum = 0;
  const n = points.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) sum += points[j] * points[i + 1] - points[i] * points[j + 1];
  return sum / 2;
}

export function ringLength(points: ArrayLike<number>): number {
  let sum = 0;
  const n = points.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) sum += Math.hypot(points[i] - points[j], points[i + 1] - points[j + 1]);
  return sum;
}

/** Keeps a crossing off the grid nodes, so that no two points of a ring fall together. */
const OFF_NODE = 1e-4;

/**
 * All rings where the ground is at or above `level`.
 * `heights` has `n` by `n` nodes; the result is scaled so that the grid is `side` wide.
 */
export function contourRings(heights: ArrayLike<number>, n: number, level: number, side: number): Ring[] {
  const nodes = n * n;
  const cell = side / (n - 1);
  // Point ids: nodes first, then the crossings on the edges going east, then those going south.
  const east = nodes;
  const south = 2 * nodes;
  const next = new Int32Array(3 * nodes).fill(-1);
  let found = false;

  const inside = (k: number) => heights[k] >= level;

  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const nw = j * n + i;
      const ne = nw + 1;
      const sw = nw + n;
      const se = sw + 1;
      const code = (inside(nw) ? 1 : 0) | (inside(ne) ? 2 : 0) | (inside(se) ? 4 : 0) | (inside(sw) ? 8 : 0);
      if (code === 0 || code === 15) continue;
      found = true;
      const top = east + nw;
      const bottom = east + sw;
      const left = south + nw;
      const right = south + ne;
      // Each line leaves where a clockwise walk round the cell goes from inside to outside.
      switch (code) {
        case 1:
          next[top] = left;
          break;
        case 2:
          next[right] = top;
          break;
        case 3:
          next[right] = left;
          break;
        case 4:
          next[bottom] = right;
          break;
        case 6:
          next[bottom] = top;
          break;
        case 7:
          next[bottom] = left;
          break;
        case 8:
          next[left] = bottom;
          break;
        case 9:
          next[top] = bottom;
          break;
        case 11:
          next[right] = bottom;
          break;
        case 12:
          next[left] = right;
          break;
        case 13:
          next[top] = right;
          break;
        case 14:
          next[left] = top;
          break;
        default: {
          // A saddle. The height where the bilinear surface has its saddle point tells
          // whether the two high corners join (Nielson and Hamann, "The asymptotic decider", 1991).
          const a = heights[nw];
          const b = heights[ne];
          const c = heights[se];
          const d = heights[sw];
          const joined = (a * c - b * d) / (a + c - b - d) >= level;
          if (code === 5) {
            next[top] = joined ? right : left;
            next[bottom] = joined ? left : right;
          } else {
            next[right] = joined ? bottom : top;
            next[left] = joined ? top : bottom;
          }
        }
      }
    }
  }

  // The frame, clockwise: north side eastwards, east side southwards, and back.
  const follow = (from: number, to: number, crossing: number) => {
    const a = inside(from);
    const b = inside(to);
    if (a && b) next[from] = to;
    else if (a) next[from] = crossing;
    else if (b) next[crossing] = to;
    if (a || b) found = true;
  };
  for (let i = 0; i < n - 1; i++) {
    follow(i, i + 1, east + i);
    follow(i * n + n - 1, (i + 1) * n + n - 1, south + i * n + n - 1);
    follow((n - 1) * n + i + 1, (n - 1) * n + i, east + (n - 1) * n + i);
    follow((i + 1) * n, i * n, south + i * n);
  }
  if (!found) return [];

  const place = (id: number, out: number[]) => {
    if (id < nodes) {
      out.push((id % n) * cell, Math.floor(id / n) * cell);
      return;
    }
    const goesEast = id < south;
    const k = id - (goesEast ? east : south);
    const i = k % n;
    const j = (k - i) / n;
    const a = heights[k];
    const b = heights[goesEast ? k + 1 : k + n];
    const t = Math.min(1 - OFF_NODE, Math.max(OFF_NODE, (level - a) / (b - a)));
    out.push((goesEast ? i + t : i) * cell, (goesEast ? j : j + t) * cell);
  };

  const rings: Ring[] = [];
  for (let start = 0; start < next.length; start++) {
    if (next[start] < 0) continue;
    const points: number[] = [];
    let id = start;
    while (next[id] >= 0) {
      place(id, points);
      const to = next[id];
      next[id] = -1;
      id = to;
    }
    if (id !== start) throw new Error('A contour did not close');
    rings.push({ points: Float64Array.from(points) });
  }
  return rings;
}
