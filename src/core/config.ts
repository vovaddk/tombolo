/** What the visitor has chosen, how it is kept in the address bar and how bad values are repaired. */
import { DOMAIN_KM, NAMED_COASTS, findCoast, type Coast } from './coasts.ts';
import type { WoodId } from './rates.ts';

export const SCALES = [10000, 15000, 20000, 25000, 40000, 50000] as const;
export const STEPS = [10, 20, 30, 40, 50] as const;
export const THICKNESSES = [1.5, 2, 3, 4] as const;
export const SEA_LAYERS = [0, 1, 2, 3] as const;
export const LEAST_AREAS = [20, 50, 100, 200] as const;
export const STOCKS = [
  { id: 's', w: 600, h: 400 },
  { id: 'm', w: 900, h: 600 },
  { id: 'l', w: 1200, h: 600 },
] as const;
export type StockId = (typeof STOCKS)[number]['id'];

export interface WoodSet {
  id: string;
  name: string;
  about: string;
  /** Wood of the land, from the shore to the summit: the land is shared out evenly. */
  land: WoodId[];
  sea: WoodId;
}

export const WOOD_SETS: WoodSet[] = [
  { id: 'four', name: 'Birch to walnut', about: 'Pale shore, darker with every climb', land: ['birch', 'oak', 'cherry', 'walnut'], sea: 'dyed' },
  { id: 'two', name: 'Oak and walnut', about: 'Oak slopes under walnut tops', land: ['oak', 'walnut'], sea: 'dyed' },
  { id: 'birch', name: 'All birch', about: 'One pale wood, read by shadow alone', land: ['birch'], sea: 'dyed' },
  { id: 'walnut', name: 'All walnut', about: 'Dark land, quiet in a bright room', land: ['walnut'], sea: 'dyed' },
];

export interface Config {
  coast: string;
  /** Centre of the window, kilometres from the north-west corner. */
  x: number;
  y: number;
  /** Width of the window in kilometres. */
  w: number;
  scale: number;
  step: number;
  thickness: number;
  sea: number;
  woods: string;
  /** Smallest piece worth cutting, square millimetres. */
  least: number;
  stock: StockId;
  /** Keep the grain of every piece in one direction: no quarter turns on the stock. */
  grain: boolean;
}

/** Finished width that the workshop can make, millimetres. */
export const SMALLEST_SIDE = 120;
export const LARGEST_SIDE = 560;
export const MOST_SHEETS = 26;

export function widthLimits(scale: number): { min: number; max: number } {
  const round = (km: number, up: boolean) => (up ? Math.ceil(km * 10) : Math.floor(km * 10)) / 10;
  return {
    min: Math.max(1.5, round((SMALLEST_SIDE * scale) / 1e6, true)),
    max: Math.min(14, round((LARGEST_SIDE * scale) / 1e6, false)),
  };
}

const round = (value: number, digits: number) => Number(value.toFixed(digits));
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Brings a window back inside the map and within what the workshop can make. */
export function settle(config: Config): Config {
  const limits = widthLimits(config.scale);
  const w = round(clamp(config.w, limits.min, limits.max), 1);
  const half = w / 2;
  return {
    ...config,
    w,
    x: round(clamp(config.x, half, DOMAIN_KM - half), 2),
    y: round(clamp(config.y, half, DOMAIN_KM - half), 2),
  };
}

export function configFor(coast: Coast, base?: Config): Config {
  const start: Config = base ?? {
    coast: coast.id,
    x: 0,
    y: 0,
    w: 0,
    scale: 25000,
    step: 40,
    thickness: 4,
    sea: 2,
    woods: 'four',
    least: 50,
    stock: 's',
    grain: false,
  };
  return settle({ ...start, coast: coast.id, x: coast.view.x, y: coast.view.y, w: coast.view.w });
}

export const DEFAULT_CONFIG = configFor(NAMED_COASTS[0]);

export function toQuery(config: Config): string {
  const query = new URLSearchParams({
    coast: config.coast,
    at: `${config.x},${config.y}`,
    km: String(config.w),
    scale: String(config.scale),
    step: String(config.step),
    mm: String(config.thickness),
    sea: String(config.sea),
    wood: config.woods,
    least: String(config.least),
    stock: config.stock,
    grain: config.grain ? '1' : '0',
  });
  return query.toString().replaceAll('%2C', ',');
}

/** Reads the address bar. Each value that makes no sense is replaced, the others are kept. */
export function fromQuery(query: string): Config {
  const params = new URLSearchParams(query);
  const coast = findCoast(params.get('coast') ?? '') ?? NAMED_COASTS[0];
  const base = configFor(coast);
  const pick = <T>(name: string, allowed: readonly T[], fallback: T): T => allowed.find((value) => String(value) === params.get(name)) ?? fallback;
  const number = (text: string | null | undefined, fallback: number) => (text && /^\d{1,2}(\.\d{1,3})?$/.test(text) ? Number(text) : fallback);
  const [x, y] = (params.get('at') ?? '').split(',');
  return settle({
    coast: coast.id,
    x: number(x, base.x),
    y: number(y, base.y),
    w: number(params.get('km'), base.w),
    scale: pick('scale', SCALES, base.scale),
    step: pick('step', STEPS, base.step),
    thickness: pick('mm', THICKNESSES, base.thickness),
    sea: pick('sea', SEA_LAYERS, base.sea),
    woods: pick(
      'wood',
      WOOD_SETS.map((set) => set.id),
      base.woods,
    ),
    least: pick('least', LEAST_AREAS, base.least),
    stock: pick(
      'stock',
      STOCKS.map((stock) => stock.id),
      base.stock,
    ),
    grain: params.get('grain') === '1',
  });
}
