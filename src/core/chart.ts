/** The small line chart of a whole coast, on which the visitor moves the window. */
import { contourRings } from './contours.ts';
import type { Terrain } from './terrain.ts';

export interface ChartLine {
  level: number;
  /** Closed rings in kilometres from the north-west corner. */
  rings: Float32Array[];
}

export interface Chart {
  coastId: string;
  km: number;
  lines: ChartLine[];
}

export const CHART_STEP = 50;

export function makeChart(terrain: Terrain): Chart {
  const lines: ChartLine[] = [];
  for (let level = Math.ceil(terrain.lowest / CHART_STEP) * CHART_STEP; level < terrain.highest; level += CHART_STEP) {
    const rings = contourRings(terrain.heights, terrain.size, level, terrain.km)
      .filter((ring) => ring.points.length > 12)
      .map((ring) => Float32Array.from(ring.points));
    if (rings.length > 0) lines.push({ level: level || 0, rings });
  }
  return { coastId: terrain.coastId, km: terrain.km, lines };
}
