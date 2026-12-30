/** A stock board seen from above: what the laser leaves behind, and the pieces it takes out. */
import { WOOD_LOOKS, lookOf, shade } from '../core/palette.ts';
import { levelName, pieceOf, toStock } from '../core/place.ts';
import type { Plan } from '../core/plan.ts';
import { pointInRing } from '../core/polygons.ts';
import { NUMERAL } from './canvas.ts';

export interface BoardOptions {
  /** Pixels per millimetre. */
  scale: number;
  /** Sheet shown at full strength while the others fade, or null. */
  only: number | null;
  /** Draw the pieces, or leave their places dark for the wood to land on. */
  pieces: boolean;
  /** Smallest lettering that can still be read, millimetres of the board. */
  least: number;
}

const CREAM = '#fff8ea';

export function drawBoard(context: CanvasRenderingContext2D, plan: Plan, stock: number, options: BoardOptions): void {
  const { scale, only, pieces, least } = options;
  const { w, h } = plan.stockSize;
  const wood = WOOD_LOOKS[plan.stocks[stock].wood];
  context.save();
  context.scale(scale, scale);
  // The offcuts stand back, so that the pieces come forward.
  context.fillStyle = shade(wood.face, 0.54);
  context.fillRect(0, 0, w, h);
  context.strokeStyle = shade(wood.face, 0.63);
  context.lineWidth = 0.6;
  context.beginPath();
  for (let y = 5; y < h; y += 7.3) {
    context.moveTo(0, y);
    for (let x = 0; x <= w; x += 20) context.lineTo(x, y + Math.sin(x * 0.011 + y * 0.9) * 3);
  }
  context.stroke();

  const here = plan.placed.filter((place) => place.stock === stock);
  const lying = here.map((place) => {
    const piece = pieceOf(plan, place);
    const move = toStock(piece, place);
    const ring: number[] = [];
    for (let i = 0; i < piece.outline.length; i += 2) ring.push(...move(piece.outline[i], piece.outline[i + 1]));
    return { ...place, ring };
  });
  for (const place of here) {
    const piece = pieceOf(plan, place);
    const move = toStock(piece, place);
    const shape = new Path2D();
    for (const ring of [piece.outline, ...piece.holes]) {
      for (let i = 0; i < ring.length; i += 2) {
        const [x, y] = move(ring[i], ring[i + 1]);
        if (i) shape.lineTo(x, y);
        else shape.moveTo(x, y);
      }
      shape.closePath();
    }
    context.globalAlpha = only === null || only === place.sheet ? 1 : 0.35;
    if (pieces) {
      const look = lookOf(plan.sheets, place.sheet);
      context.fillStyle = look.face;
      context.fill(shape, 'evenodd');
    }
    context.strokeStyle = wood.burnt;
    context.lineWidth = 0.9;
    context.stroke(shape);

    // The height, in the corner of the piece's box that holds least wood.
    const short = Math.min(place.w, place.h);
    const size = Math.max(least, Math.min(26, short * 0.2));
    if (size < short * 0.6) {
      context.font = `${size}px ${NUMERAL}`;
      const label = levelName(plan.sheets[place.sheet].level);
      const wide = context.measureText(label).width + 2;
      const tall = size * 0.8;
      const corners = [
        [place.x + 1, place.y + place.h - 1.5],
        [place.x + place.w - wide - 1, place.y + place.h - 1.5],
        [place.x + 1, place.y + tall + 1.5],
        [place.x + place.w - wide - 1, place.y + tall + 1.5],
      ];
      const near = lying.filter(
        (other) => other.x < place.x + place.w && place.x < other.x + other.w && other.y < place.y + place.h && place.y < other.y + other.h,
      );
      const covered = ([cx, cy]: number[]) => {
        let hits = 0;
        for (let i = 0; i <= 12; i++)
          for (let j = 0; j <= 4; j++) if (near.some(({ ring }) => pointInRing(cx + (wide * i) / 12, cy - (tall * j) / 4, ring))) hits++;
        return hits;
      };
      const [cx, cy] = corners.reduce((best, corner) => (covered(corner) < covered(best) ? corner : best));
      if (wide < place.w && covered([cx, cy]) === 0) {
        context.fillStyle = CREAM;
        context.fillText(label, cx + 1, cy);
      }
    }
    context.globalAlpha = 1;
  }
  context.restore();
}

export const stockName = (plan: Plan, stock: number): string => `Board ${stock + 1} of ${plan.stocks.length}`;
