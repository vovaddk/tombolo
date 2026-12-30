/** Path text for SVG and Path2D from rings. */
import type { Piece } from './polygons.ts';

export type Transform = (x: number, y: number) => [number, number];

export function ringPath(points: ArrayLike<number>, digits: number, transform?: Transform): string {
  let path = '';
  let last = '';
  for (let i = 0; i < points.length; i += 2) {
    const [x, y] = transform ? transform(points[i], points[i + 1]) : [points[i], points[i + 1]];
    const pair = `${Number(x.toFixed(digits))} ${Number(y.toFixed(digits))}`;
    if (pair === last) continue;
    path += (i === 0 ? 'M' : 'L') + pair;
    last = pair;
  }
  return path + 'Z';
}

export function piecePath(piece: Piece, digits: number, transform?: Transform): string {
  return [piece.outline, ...piece.holes].map((ring) => ringPath(ring, digits, transform)).join('');
}

export interface View {
  /** Turn of the map on the table, degrees. */
  turn: number;
  /** Height of the eye above the table, degrees; 90 looks straight down. */
  tilt: number;
  /** Free space between two sheets, in millimetres of the model. */
  lift: number;
}

export interface FlatLayer {
  sheet: number;
  /** Outline of the sheet as drawn, before it is moved up. */
  path: string;
  /** How far up the lower and the upper face are drawn. */
  bottom: number;
  top: number;
}

/**
 * The stack drawn without perspective: every sheet keeps its outline and only moves up.
 * Used for the drawing that is in the page before any script runs, and when there is no WebGL.
 */
export function drawStack(
  sheets: readonly { pieces: Piece[] }[],
  side: number,
  thickness: number,
  view: View,
  digits = 1,
): { layers: FlatLayer[]; width: number; height: number } {
  const turn = (view.turn * Math.PI) / 180;
  const tilt = (view.tilt * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const squash = Math.sin(tilt);
  const rise = Math.cos(tilt);
  const reach = (Math.abs(cos) + Math.abs(sin)) * side;
  const pitch = thickness + view.lift;
  const stack = ((sheets.length - 1) * pitch + thickness) * rise;
  const place: Transform = (x, y) => {
    const dx = x - side / 2;
    const dy = y - side / 2;
    return [dx * cos - dy * sin + reach / 2, (dx * sin + dy * cos + reach / 2) * squash + stack];
  };
  return {
    layers: sheets.map((sheet, i) => ({
      sheet: i,
      path: sheet.pieces.map((piece) => piecePath(piece, digits, place)).join(''),
      bottom: i * pitch * rise,
      top: (i * pitch + thickness) * rise,
    })),
    width: reach,
    height: reach * squash + stack,
  };
}
