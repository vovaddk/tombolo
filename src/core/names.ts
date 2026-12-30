/**
 * Lettering of the map, as a chart maker would do it: a name lies on one sheet if it can, away from
 * the other names, and long names follow the shore. Everything is in millimetres of the map.
 */
import { contrast, lookOf } from './palette.ts';
import { WINDOW_NODES, type Plan } from './plan.ts';
import { createRandom, hashText } from './random.ts';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const INKS = { dark: '#140a03', light: '#fff8ea' };

/** Index of the uppermost sheet at every node of the ground. */
export function sheetGrid(plan: Plan): Uint8Array {
  const grid = new Uint8Array(plan.ground.length);
  const levels = plan.sheets.map((sheet) => sheet.level ?? -Infinity);
  plan.ground.forEach((height, node) => {
    let top = 0;
    for (let i = 1; i < levels.length; i++) if (height >= levels[i]) top = i;
    grid[node] = top;
  });
  return grid;
}

export interface Wish {
  id: string;
  w: number;
  h: number;
  /** Where it wants to be: in the sea, or on land at a share of the way from the shore to the summit. */
  at: 'sea' | number;
  /** Preferred place in the window, as shares of its width and height. */
  pull?: { x: number; y: number };
}

export interface Spot {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Sheet that carries most of the name, and the ink that reads best on it. */
  sheet: number;
  ink: keyof typeof INKS;
  /** Share of the name that lies on other sheets, and share that lies on land. */
  crossed: number;
  dry: number;
}

export const inkOn = (face: string): keyof typeof INKS => (contrast(INKS.dark, face) >= contrast(INKS.light, face) ? 'dark' : 'light');

const touches = (a: Rect, b: Rect, gap: number) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** Finds a place for each wish in turn. `taken` is kept free. A wish without any free place is left out. */
export function placeNames(plan: Plan, view: Rect, taken: readonly Rect[], wishes: readonly Wish[]): Spot[] {
  const grid = sheetGrid(plan);
  const n = WINDOW_NODES;
  const perNode = plan.side / (n - 1);
  // Every third node is enough to know what lies under a word.
  const stride = perNode * 3;
  const faces = plan.sheets.map((_, i) => lookOf(plan.sheets, i).face);
  const best = faces.map((face) => Math.max(contrast(INKS.dark, face), contrast(INKS.light, face)));
  const shore = plan.sheets.findIndex((sheet) => !sheet.sea);
  const land = shore < 0 ? 0 : plan.sheets.length - 1 - shore;
  const busy: Rect[] = [...taken];
  const spots: Spot[] = [];
  const pace = Math.max(view.w, view.h) / 72;
  const edge = Math.min(view.w, view.h) * 0.045;
  const gap = Math.min(view.w, view.h) * 0.07;
  const count = new Uint16Array(plan.sheets.length);

  const find = (wish: Wish, gap: number): Spot | null => {
    let found: Spot | null = null;
    let least = Infinity;
    for (let y = view.y + edge; y + wish.h <= view.y + view.h - edge; y += pace) {
      for (let x = view.x + edge; x + wish.w <= view.x + view.w - edge; x += pace) {
        const box = { x, y, w: wish.w, h: wish.h };
        if (busy.some((other) => touches(box, other, gap))) continue;
        count.fill(0);
        let total = 0;
        for (let v = y; v <= y + wish.h; v += stride) {
          const row = Math.min(n - 1, Math.max(0, Math.round(v / perNode))) * n;
          for (let u = x; u <= x + wish.w; u += stride) {
            count[grid[row + Math.min(n - 1, Math.max(0, Math.round(u / perNode)))]]++;
            total++;
          }
        }
        let sheet = 0;
        for (let i = 1; i < count.length; i++) if (count[i] > count[sheet]) sheet = i;
        const crossed = 1 - count[sheet] / total;
        const onLand = !plan.sheets[sheet].sea;
        let dry = 0;
        for (let i = 0; i < count.length; i++) if (!plan.sheets[i].sea) dry += count[i] / total;
        let cost = crossed * 5 + Math.max(0, 5.2 - best[sheet]) * 3;
        if (wish.at === 'sea') cost += dry * 14;
        else cost += onLand ? Math.abs((sheet - shore) / Math.max(1, land) - wish.at) * 1.6 : 3;
        const pull = wish.pull ?? { x: 0.5, y: 0.5 };
        const strength = wish.pull ? 1.5 : 0.3;
        cost += strength * Math.hypot((x + wish.w / 2 - view.x) / view.w - pull.x, (y + wish.h / 2 - view.y) / view.h - pull.y);
        if (cost < least) {
          least = cost;
          found = { id: wish.id, ...box, sheet, ink: inkOn(faces[sheet]), crossed, dry };
        }
      }
    }
    return found;
  };
  for (const wish of wishes) {
    // On a small window the names may stand closer together.
    const found = find(wish, gap) ?? find(wish, gap * 0.35) ?? find(wish, 0);
    if (!found) continue;
    spots.push(found);
    busy.push(found);
  }
  return spots;
}

export interface Bend {
  /** Points of the base line, x and y in turn, read from left to right. */
  points: number[];
  sheet: number;
  box: Rect;
}

/** A gentle line in the water along the shore, long enough for a name, or null when the shore is too rough. */
export function alongShore(plan: Plan, view: Rect, length: number, tall: number, taken: readonly Rect[]): Bend | null {
  const shore = plan.sheets.find((sheet) => sheet.level === 0);
  if (!shore) return null;
  const grid = sheetGrid(plan);
  const n = WINDOW_NODES;
  const { side } = plan;
  const under = (x: number, y: number) => {
    const i = Math.round((x / side) * (n - 1));
    const j = Math.round((y / side) * (n - 1));
    return i < 0 || j < 0 || i >= n || j >= n ? -1 : grid[j * n + i];
  };
  const step = 2;
  const reach = Math.round((length * 0.3) / step);
  const count = Math.ceil(length / step) + 1;
  let best: Bend | null = null;
  let least = 2.6;
  for (const { outline } of shore.pieces) {
    const even: number[] = [];
    let spare = 0;
    for (let i = 0; i < outline.length; i += 2) {
      const j = (i + 2) % outline.length;
      const dx = outline[j] - outline[i];
      const dy = outline[j + 1] - outline[i + 1];
      const run = Math.hypot(dx, dy);
      for (; spare < run; spare += step) even.push(outline[i] + (dx * spare) / run, outline[i + 1] + (dy * spare) / run);
      spare -= run;
    }
    const m = even.length / 2;
    if (m < count + 2 * reach) continue;
    const calm: number[] = [];
    for (let i = 0; i < m; i++) {
      let sx = 0;
      let sy = 0;
      for (let k = -reach; k <= reach; k++) {
        const at = ((i + k + m) % m) * 2;
        sx += even[at];
        sy += even[at + 1];
      }
      calm.push(sx / (2 * reach + 1), sy / (2 * reach + 1));
    }
    // Moved off the shore, to the side where the water is.
    for (const away of [1.5, 2.3, 3.2, 4.4, 6]) {
      for (const hand of [1, -1]) {
        const line: number[] = [];
        for (let i = 0; i < m; i++) {
          const a = ((i - 2 + m) % m) * 2;
          const b = ((i + 2) % m) * 2;
          const tx = calm[b] - calm[a];
          const ty = calm[b + 1] - calm[a + 1];
          const run = Math.hypot(tx, ty) || 1;
          line.push(calm[i * 2] + (hand * ty * away * tall) / run, calm[i * 2 + 1] - (hand * tx * away * tall) / run);
        }
        for (let start = 0; start < m; start += 3) {
          const points: number[] = [];
          let run = 0;
          for (let k = 0; run < length && k < count * 2; k++) {
            const at = ((start + k) % m) * 2;
            if (k > 0) run += Math.hypot(line[at] - points[points.length - 2], line[at + 1] - points[points.length - 1]);
            points.push(line[at], line[at + 1]);
          }
          if (run < length) continue;
          if (points[points.length - 2] < points[0]) {
            const turned: number[] = [];
            for (let i = points.length - 2; i >= 0; i -= 2) turned.push(points[i], points[i + 1]);
            points.splice(0, points.length, ...turned);
          }
          const last = points.length - 2;
          const across = points[last] - points[0];
          const chord = Math.hypot(across, points[last + 1] - points[1]);
          if (chord < length * 0.86 || across < length * 0.45) continue;
          let turning = 0;
          let before = NaN;
          let bad = false;
          let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
          const seen = new Map<number, number>();
          for (let i = 0; i < points.length && !bad; i += 2) {
            const [x, y] = [points[i], points[i + 1]];
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y - tall);
            y1 = Math.max(y1, y + tall * 0.3);
            for (const lift of [0.35, -0.2, -1]) {
              const sheet = under(x, y + lift * tall);
              if (sheet < 0 || !plan.sheets[sheet].sea) bad = true;
              seen.set(sheet, (seen.get(sheet) ?? 0) + 1);
            }
            if (i >= 6) {
              const angle = Math.atan2(y - points[i - 5], x - points[i - 6]);
              if (!Number.isNaN(before)) turning += Math.abs(Math.atan2(Math.sin(angle - before), Math.cos(angle - before)));
              before = angle;
            }
          }
          if (bad) continue;
          const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
          const edge = tall * 1.4;
          if (x0 < view.x + edge || y0 < view.y + edge || x1 > view.x + view.w - edge || y1 > view.y + view.h - edge) continue;
          if (taken.some((other) => touches(box, other, tall))) continue;
          const [sheet, most] = [...seen].reduce((a, b) => (b[1] > a[1] ? b : a));
          const crossed = 1 - most / ((points.length / 2) * 3);
          // Some bend is wanted, wriggling is not.
          const cost = Math.abs(turning - 0.6) + crossed * 3 + away * 0.06 + (1 - across / length) * 0.8;
          if (cost < least) {
            least = cost;
            best = { points, sheet, box };
          }
        }
      }
    }
  }
  return best;
}

export interface Sounding {
  x: number;
  y: number;
  metres: number;
  sheet: number;
}

/** Depths written in the sea at uneven distances, clear of the names, of the shore and of the edges of sheets. */
export function soundings(plan: Plan, view: Rect, taken: readonly Rect[], pace: number, room: number): Sounding[] {
  const n = WINDOW_NODES;
  const grid = sheetGrid(plan);
  const random = createRandom(hashText(`soundings ${plan.coastId}`));
  const node = (mm: number) => Math.round((mm / plan.side) * (n - 1));
  const found: Sounding[] = [];
  for (let row = view.y + pace / 2; row < view.y + view.h; row += pace) {
    for (let column = view.x + pace / 2; column < view.x + view.w; column += pace) {
      const x = column + (random() - 0.5) * pace * 0.7;
      const y = row + (random() - 0.5) * pace * 0.7;
      const box = { x: x - room / 2, y: y - room / 2, w: room, h: room };
      if (box.x < view.x || box.y < view.y || box.x + room > view.x + view.w || box.y + room > view.y + view.h) continue;
      if (taken.some((other) => touches(box, other, room * 0.3))) continue;
      const [i0, i1, j0, j1] = [node(box.x), node(box.x + room), node(box.y), node(box.y + room)];
      if (i0 < 0 || j0 < 0 || i1 >= n || j1 >= n) continue;
      const sheet = grid[node(y) * n + node(x)];
      const calm = [j0, node(y), j1].every((j) => [i0, node(x), i1].every((i) => grid[j * n + i] === sheet));
      const metres = Math.round(plan.ground[node(y) * n + node(x)]);
      if (calm && plan.sheets[sheet].sea && metres < 0) found.push({ x, y, metres, sheet });
    }
  }
  return found;
}
