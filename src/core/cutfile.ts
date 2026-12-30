/**
 * The cutting file: SVG in real millimetres, one group to cut and one to mark.
 * Red hairlines are cut through, blue lines only mark the surface.
 */
import type { Transform } from './outline.ts';
import { ringPath } from './outline.ts';
import { pieceOf, toStock } from './place.ts';
import { onFrame, type Plan } from './plan.ts';
import { pointInRing } from './polygons.ts';

/** Space between stock sheets when several are drawn in one file, mm. */
export const BETWEEN = 20;

const number = (value: number) => String(Number(value.toFixed(3)));

/** Lines of the next sheet that lie on this piece, without the stretches along the map edge. */
function marks(plan: Plan, sheet: number, piece: number, place: Transform): string {
  const above = plan.sheets[sheet + 1];
  if (!above) return '';
  const ground = plan.sheets[sheet].pieces[piece];
  const several = plan.sheets[sheet].pieces.length > 1;
  let path = '';
  for (const top of above.pieces) {
    // Higher ground lies inside lower ground, so one point tells which piece it stands on.
    if (several) {
      const [x, y] = innerPoint(top.outline);
      if (!pointInRing(x, y, ground.outline)) continue;
    }
    for (const ring of [top.outline, ...top.holes]) {
      let open = false;
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        if (onFrame(ring[j], ring[j + 1], ring[i], ring[i + 1], plan.side)) {
          open = false;
          continue;
        }
        const [ax, ay] = place(ring[j], ring[j + 1]);
        const [bx, by] = place(ring[i], ring[i + 1]);
        path += open ? `L${number(bx)} ${number(by)}` : `M${number(ax)} ${number(ay)}L${number(bx)} ${number(by)}`;
        open = true;
      }
    }
  }
  return path;
}

/** A point just inside the ring, beside the middle of its longest side. */
export function innerPoint(ring: ArrayLike<number>): [number, number] {
  let best = 0;
  let at = 0;
  const n = ring.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    const length = Math.hypot(ring[j] - ring[i], ring[j + 1] - ring[i + 1]);
    if (length > best) {
      best = length;
      at = i;
    }
  }
  const j = (at + 2) % n;
  const dx = (ring[j] - ring[at]) / best;
  const dy = (ring[j + 1] - ring[at + 1]) / best;
  const mx = (ring[at] + ring[j]) / 2;
  const my = (ring[at + 1] + ring[j + 1]) / 2;
  for (let step = best / 4; step > 1e-6; step /= 2) {
    // Outlines run clockwise with y pointing down: the wood is on the right.
    const x = mx - dy * step;
    const y = my + dx * step;
    if (pointInRing(x, y, ring)) return [x, y];
  }
  return [mx, my];
}

export function cutFile(plan: Plan, title: string, only?: number): string {
  const { w, h } = plan.stockSize;
  const chosen = plan.stocks.map((_, i) => i).filter((i) => only === undefined || i === only);
  const height = chosen.length * h + (chosen.length - 1) * BETWEEN;
  const groups = chosen.map((stock, row) => {
    const top = row * (h + BETWEEN);
    let cut = '';
    let mark = '';
    for (const place of plan.placed) {
      if (place.stock !== stock) continue;
      const piece = pieceOf(plan, place);
      const move = toStock(piece, place);
      for (const ring of [piece.outline, ...piece.holes]) cut += ringPath(ring, 3, move);
      mark += marks(plan, place.sheet, place.piece, move);
    }
    const wood = plan.stocks[stock].wood;
    return (
      `<g id="stock-${stock + 1}" transform="translate(0 ${top})">` +
      `<rect id="stock-${stock + 1}-edge" width="${w}" height="${h}" fill="none" stroke="#999" stroke-width="0.1"/>` +
      `<g id="stock-${stock + 1}-mark" data-wood="${wood}" fill="none" stroke="#0000ff" stroke-width="0.1"><path d="${mark || 'M0 0'}"/></g>` +
      `<g id="stock-${stock + 1}-cut" data-wood="${wood}" fill="none" stroke="#ff0000" stroke-width="0.1"><path d="${cut}"/></g>` +
      `</g>`
    );
  });
  const note =
    `${plan.sheets.length} sheets of ${plan.thickness} mm, map ${number(plan.side)} mm square, scale 1:${plan.scale}, ` +
    `contour step ${plan.step} m. Red: cut through. Blue: mark only. Lines are the exact outlines, without kerf.`;
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${height}mm" viewBox="0 0 ${w} ${height}">` +
    `<title>${escapeXml(title)}</title><desc>${escapeXml(note)}</desc>${groups.join('')}</svg>\n`
  );
}

export const escapeXml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
