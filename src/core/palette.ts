/** Colours of the materials: four woods for the land, one blue dye in three strengths for the sea. */
import type { Sheet } from './plan.ts';
import type { WoodId } from './rates.ts';

export interface WoodLook {
  /** Face, darker grain line and the side burnt by the laser. */
  face: string;
  grain: string;
  burnt: string;
}

export const WOOD_LOOKS: Record<WoodId, WoodLook> = {
  birch: { face: '#e6c893', grain: '#c89f63', burnt: '#5a3416' },
  oak: { face: '#cb9f62', grain: '#a87a40', burnt: '#4a2a12' },
  cherry: { face: '#9f5c31', grain: '#7b4322', burnt: '#3a1a0c' },
  walnut: { face: '#704a30', grain: '#4a2d1b', burnt: '#1f110a' },
  dyed: { face: '#2a6386', grain: '#1c4c6c', burnt: '#0c1c2a' },
};

/** The sea far from the map, and the colour of the page itself. */
export const WATER = '#17405e';

const channel = (hex: string, at: number) => parseInt(hex.slice(1 + at * 2, 3 + at * 2), 16);
export const shade = (hex: string, by: number): string =>
  `#${[0, 1, 2]
    .map((i) =>
      Math.round(Math.max(0, Math.min(255, channel(hex, i) * by)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

const mix = (a: string, b: string, t: number): string =>
  `#${[0, 1, 2]
    .map((i) =>
      Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** Within one wood the sheets darken with every climb, towards the colour of the grain; the dye is paler near the shore. */
export function lookOf(sheets: readonly Sheet[], index: number): WoodLook {
  const sheet = sheets[index];
  const { face, grain, burnt } = WOOD_LOOKS[sheet.wood];
  if (sheet.sea) {
    const by = 0.74 + 0.44 * sheet.tone;
    return { face: shade(face, by), grain: shade(grain, by), burnt };
  }
  const same = sheets.flatMap((s, i) => (s.wood === sheet.wood && !s.sea ? [i] : []));
  const climb = same.length < 2 ? 0 : same.indexOf(index) / (same.length - 1);
  return { face: mix(face, grain, climb * 0.55), grain: shade(grain, 1 - climb * 0.12), burnt };
}

/** Relative luminance and contrast as WCAG 2.2 defines them. */
export function luminance(hex: string): number {
  const [r, g, b] = [0, 1, 2].map((i) => {
    const v = channel(hex, i) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}
