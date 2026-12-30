/** Where the points of a piece end up on its stock sheet. */
import type { Transform } from './outline.ts';
import type { PlacedPiece, Plan } from './plan.ts';
import type { Piece } from './polygons.ts';

/** From the map (mm) to the stock sheet (mm). A turned piece is turned by a quarter, clockwise. */
export function toStock(piece: Piece, place: PlacedPiece): Transform {
  const { x0, y0, y1 } = piece.box;
  return place.turned ? (x, y) => [place.x + (y1 - y), place.y + (x - x0)] : (x, y) => [place.x + (x - x0), place.y + (y - y0)];
}

export function pieceOf(plan: Plan, place: PlacedPiece): Piece {
  return plan.sheets[place.sheet].pieces[place.piece];
}

export const levelName = (level: number | null): string => (level === null ? 'Base' : String(level).replace('-', '\u2212'));
