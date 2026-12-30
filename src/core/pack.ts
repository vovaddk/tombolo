/**
 * Lays rectangles on stock sheets with the skyline method: each sheet keeps the outline of what
 * is already filled, and a new rectangle goes where its lower edge ends up nearest the top of
 * the sheet, then furthest left. See J. Jylanki, "A Thousand Ways to Pack the Bin" (2010).
 * Several orders are tried and the one that needs the fewest sheets wins.
 */

export interface Parcel {
  /** Index of the piece this rectangle stands for. */
  id: number;
  w: number;
  h: number;
}

export interface Placement {
  id: number;
  /** Which stock sheet. */
  sheet: number;
  /** Corner of the rectangle on the sheet, without the gap. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Turned by a quarter, clockwise. */
  turned: boolean;
}

export interface PackOptions {
  width: number;
  height: number;
  /** Free strip along every side of the stock. */
  margin: number;
  /** Least distance between two rectangles. */
  gap: number;
  /** Quarter turns allowed. */
  turn: boolean;
}

interface Step {
  x: number;
  y: number;
  w: number;
}

const TINY = 1e-6;

class Skyline {
  private steps: Step[];
  private readonly width: number;
  private readonly height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.steps = [{ x: 0, y: 0, w: width }];
  }

  /** The lowest place for a rectangle, or null. */
  find(w: number, h: number): { x: number; y: number; waste: number } | null {
    let best: { x: number; y: number; waste: number } | null = null;
    for (let i = 0; i < this.steps.length; i++) {
      const x = this.steps[i].x;
      if (x + w > this.width + TINY) break;
      let y = 0;
      let covered = 0;
      let under = 0;
      for (let k = i; covered < w - TINY; k++) {
        const part = Math.min(this.steps[k].w, w - covered);
        if (this.steps[k].y > y) {
          under += (this.steps[k].y - y) * covered;
          y = this.steps[k].y;
        }
        under += (y - this.steps[k].y) * part;
        covered += part;
      }
      if (y + h > this.height + TINY) continue;
      if (!best || y < best.y - TINY || (y < best.y + TINY && under < best.waste - TINY)) best = { x, y, waste: under };
    }
    return best;
  }

  put(x: number, y: number, w: number, h: number): void {
    const out: Step[] = [];
    for (const step of this.steps) {
      const end = step.x + step.w;
      if (end <= x + TINY || step.x >= x + w - TINY) {
        out.push(step);
        continue;
      }
      if (step.x < x - TINY) out.push({ x: step.x, y: step.y, w: x - step.x });
      if (end > x + w + TINY) out.push({ x: x + w, y: step.y, w: end - (x + w) });
    }
    out.push({ x, y: y + h, w });
    out.sort((a, b) => a.x - b.x);
    this.steps = out.reduce<Step[]>((merged, step) => {
      const last = merged[merged.length - 1];
      if (last && Math.abs(last.y - step.y) < TINY) last.w += step.w;
      else merged.push({ ...step });
      return merged;
    }, []);
  }
}

const ORDERS: ((a: Parcel, b: Parcel) => number)[] = [
  (a, b) => b.w * b.h - a.w * a.h,
  (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h,
  (a, b) => b.h - a.h || b.w - a.w,
  (a, b) => Math.min(b.w, b.h) - Math.min(a.w, a.h) || b.w * b.h - a.w * a.h,
];

export function fits(w: number, h: number, options: PackOptions): boolean {
  const roomW = options.width - 2 * options.margin + TINY;
  const roomH = options.height - 2 * options.margin + TINY;
  return (w <= roomW && h <= roomH) || (options.turn && h <= roomW && w <= roomH);
}

/** Every rectangle must fit on an empty sheet; check with `fits` first. */
export function pack(parcels: Parcel[], options: PackOptions): { sheets: number; placements: Placement[] } {
  if (parcels.length === 0) return { sheets: 0, placements: [] };
  const { margin, gap } = options;
  // Adding one gap to the room and to every rectangle leaves gaps only between rectangles.
  const roomW = options.width - 2 * margin + gap;
  const roomH = options.height - 2 * margin + gap;
  let best: { sheets: number; placements: Placement[]; last: number } | null = null;

  for (const order of ORDERS) {
    const sheets: Skyline[] = [];
    const filled: number[] = [];
    const placements: Placement[] = [];
    for (const parcel of [...parcels].sort((a, b) => order(a, b) || a.id - b.id)) {
      const w = parcel.w + gap;
      const h = parcel.h + gap;
      const tryOn = (sheet: number) => {
        const upright = sheets[sheet].find(w, h);
        const turned = options.turn && Math.abs(w - h) > TINY ? sheets[sheet].find(h, w) : null;
        if (upright && turned) return turned.y + w < upright.y + h - TINY ? { spot: turned, turned: true } : { spot: upright, turned: false };
        if (upright) return { spot: upright, turned: false };
        return turned ? { spot: turned, turned: true } : null;
      };
      let sheet = 0;
      let found = null;
      for (; sheet < sheets.length && !found; sheet++) found = tryOn(sheet);
      if (found) sheet--;
      else {
        sheets.push(new Skyline(roomW, roomH));
        filled.push(0);
        sheet = sheets.length - 1;
        found = tryOn(sheet);
        if (!found) throw new Error('A piece is larger than the stock sheet');
      }
      const pw = found.turned ? parcel.h : parcel.w;
      const ph = found.turned ? parcel.w : parcel.h;
      sheets[sheet].put(found.spot.x, found.spot.y, pw + gap, ph + gap);
      filled[sheet] += pw * ph;
      placements.push({
        id: parcel.id,
        sheet,
        x: margin + found.spot.x,
        y: margin + found.spot.y,
        w: pw,
        h: ph,
        turned: found.turned,
      });
    }
    // With equal counts, the emptiest last sheet leaves the largest offcut.
    const last = Math.min(...filled);
    if (!best || sheets.length < best.sheets || (sheets.length === best.sheets && last < best.last)) {
      best = { sheets: sheets.length, placements, last };
    }
  }
  return { sheets: best!.sheets, placements: best!.placements };
}
