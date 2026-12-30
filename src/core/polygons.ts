/** Turns loose rings into pieces: one outline with its holes. */
import { ringArea, ringLength, type Ring } from './contours.ts';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Piece {
  outline: Float64Array;
  holes: Float64Array[];
  box: Box;
  /** Wood in the piece: outline less holes. */
  area: number;
  /** Outline and holes together. */
  length: number;
}

export function boxOf(points: ArrayLike<number>): Box {
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (let i = 0; i < points.length; i += 2) {
    if (points[i] < box.x0) box.x0 = points[i];
    if (points[i] > box.x1) box.x1 = points[i];
    if (points[i + 1] < box.y0) box.y0 = points[i + 1];
    if (points[i + 1] > box.y1) box.y1 = points[i + 1];
  }
  return box;
}

/** Even-odd rule: does a ray going east cross the ring an odd number of times? */
export function pointInRing(px: number, py: number, ring: ArrayLike<number>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const yi = ring[i + 1];
    const yj = ring[j + 1];
    if (yi > py !== yj > py && px < ((ring[j] - ring[i]) * (py - yi)) / (yj - yi) + ring[i]) inside = !inside;
  }
  return inside;
}

/** Gives each hole to the smallest outline around it. */
export function assemble(rings: Ring[]): Piece[] {
  const outlines: { points: Float64Array; area: number; box: Box; holes: Float64Array[] }[] = [];
  const holes: Float64Array[] = [];
  for (const { points } of rings) {
    const area = ringArea(points);
    if (area > 0) outlines.push({ points, area, box: boxOf(points), holes: [] });
    else if (area < 0) holes.push(points);
  }
  outlines.sort((a, b) => a.area - b.area);
  for (const hole of holes) {
    const x = hole[0];
    const y = hole[1];
    const home = outlines.find(({ box, points }) => x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1 && pointInRing(x, y, points));
    if (!home) throw new Error('A hole lies outside every outline');
    home.holes.push(hole);
  }
  return outlines.reverse().map(({ points, area, box, holes: own }) => ({
    outline: points,
    holes: own,
    box,
    area: own.reduce((sum, hole) => sum + ringArea(hole), area),
    length: own.reduce((sum, hole) => sum + ringLength(hole), ringLength(points)),
  }));
}

/**
 * Leaves out what is too small to handle: pieces under `least` go, holes under `least` are filled.
 * Higher ground always lies within lower ground, so whatever stood on a piece goes with it.
 */
export function dropScraps(pieces: Piece[], least: number): { pieces: Piece[]; dropped: number; filled: number } {
  let filled = 0;
  let dropped = 0;
  const kept: Piece[] = [];
  for (const piece of pieces) {
    const holes = piece.holes.filter((hole) => -ringArea(hole) >= least);
    filled += piece.holes.length - holes.length;
    const whole =
      holes.length === piece.holes.length
        ? piece
        : {
            ...piece,
            holes,
            area: holes.reduce((sum, hole) => sum + ringArea(hole), ringArea(piece.outline)),
            length: holes.reduce((sum, hole) => sum + ringLength(hole), ringLength(piece.outline)),
          };
    if (whole.area < least) {
      dropped++;
      filled -= piece.holes.length - holes.length;
    } else kept.push(whole);
  }
  return { pieces: kept, dropped, filled };
}
