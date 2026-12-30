import type { Plan } from '../core/plan.ts';
import type { Stand } from '../core/travel.ts';
import type { Room } from './view.ts';

export interface Label {
  sheet: number;
  x: number;
  y: number;
  /** 0 hidden, 1 fully visible. */
  strength: number;
}

/** Where the wood stops short of the ground, in pixels of the canvas. */
export interface Mark {
  metres: number;
  summit: number;
  clear: number;
  low: number;
  high: number;
}

export interface StageHost {
  canvas: HTMLCanvasElement;
  /** For each place of the page: the part of the screen left free for the picture. */
  rooms: () => Room[];
  /** After every frame, with the heights and the measure on the cut that are to be shown. */
  onFrame: (labels: Label[], mark: Mark | null) => void;
  onPick: (sheet: number | null) => void;
  onBusy: (busy: boolean) => void;
}

export interface Stage {
  readonly kind: 'webgl' | 'canvas';
  setPlan(plan: Plan): void;
  travel(stand: Stand): void;
  /** Where the map is sawn open, millimetres from its north edge. */
  setSlice(slice: number): void;
  setSheet(sheet: number | null): void;
  turnBy(radians: number): void;
  arrange(): void;
  dispose(): void;
}

export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
export const smooth = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
