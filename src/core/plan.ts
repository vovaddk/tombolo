/**
 * From a terrain and the visitor's choices to the finished cutting plan.
 * The model on screen, the names on it, the file and the price all read this one result.
 */
import { contourRings, type Ring } from './contours.ts';
import { LARGEST_SIDE, MOST_SHEETS, STEPS, STOCKS, WOOD_SETS, type Config, type StockId } from './config.ts';
import { fits, pack, type PackOptions, type Parcel } from './pack.ts';
import { assemble, dropScraps, type Piece } from './polygons.ts';
import { HANDWORK, MACHINE, MONEY, WOODS, cuttingSpeed, type WoodId } from './rates.ts';
import { simplifyRings } from './simplify.ts';
import { sampleGrid, type Terrain } from './terrain.ts';

/** Nodes along one side of the window. */
export const WINDOW_NODES = 193;
/** Largest distance between a cut line and the exact contour, mm. Half the kerf. */
export const TOLERANCE = 0.1;
export const STOCK_MARGIN = 10;
export const PIECE_GAP = 4;

export interface Sheet {
  /** Height in metres of everything this sheet covers or exceeds; null for the base board. */
  level: number | null;
  wood: WoodId;
  /** Share of the way from the lowest to the highest sheet of its kind, 0 to 1. */
  tone: number;
  sea: boolean;
  pieces: Piece[];
  area: number;
  length: number;
}

export interface PlacedPiece {
  sheet: number;
  piece: number;
  stock: number;
  x: number;
  y: number;
  w: number;
  h: number;
  turned: boolean;
}

export interface Stock {
  wood: WoodId;
  /** Real wood of the pieces, as a share of the sheet. */
  used: number;
}

export interface Plan {
  coastId: string;
  /** Finished side, mm. */
  side: number;
  scale: number;
  step: number;
  /** The step the visitor asked for; larger steps are used when there would be too many sheets. */
  askedStep: number;
  thickness: number;
  sheets: Sheet[];
  placed: PlacedPiece[];
  stocks: Stock[];
  stockSize: { id: StockId; w: number; h: number };
  askedStock: StockId;
  /** Ground of the window, WINDOW_NODES squared, metres. */
  ground: Float32Array;
  highest: number;
  lowest: number;
  scraps: { rocks: number; tops: number; pools: number };
  points: { before: number; after: number };
}

/** The heights of the window, taken from the terrain with cubic interpolation. */
export function windowGround(terrain: Terrain, x: number, y: number, w: number, nodes = WINDOW_NODES): Float32Array {
  const cells = (terrain.size - 1) / terrain.km;
  const ground = new Float32Array(nodes * nodes);
  for (let j = 0; j < nodes; j++) {
    const v = (y - w / 2 + (w * j) / (nodes - 1)) * cells;
    for (let i = 0; i < nodes; i++) {
      const u = (x - w / 2 + (w * i) / (nodes - 1)) * cells;
      ground[j * nodes + i] = sampleGrid(terrain.heights, terrain.size, u, v);
    }
  }
  return ground;
}

/** Levels to cut, lowest first. A level that covers the whole window would only repeat the base. */
export function chooseLevels(lowest: number, highest: number, step: number, sea: number): number[] {
  const levels: number[] = [];
  for (let k = -sea; k * step <= highest; k++) if (k * step > lowest) levels.push(k * step || 0);
  return levels;
}

const frameRing = (side: number): Float64Array => Float64Array.of(0, 0, side, 0, side, side, 0, side);

/** Contours of one ground as pieces per level, simplified together. */
export function cutLevels(
  ground: ArrayLike<number>,
  nodes: number,
  levels: number[],
  side: number,
  tolerance: number,
  least: number,
): { pieces: Piece[]; dropped: number; filled: number }[] & { before: number; after: number } {
  const all: Ring[] = [];
  const counts: number[] = [];
  let before = 0;
  for (const level of levels) {
    const rings = contourRings(ground, nodes, level, side);
    counts.push(rings.length);
    for (const ring of rings) {
      before += ring.points.length / 2;
      all.push(ring);
    }
  }
  const simple = simplifyRings(all, tolerance, side);
  let after = 0;
  for (const ring of simple) after += ring.points.length / 2;
  let at = 0;
  const result = counts.map((count) => {
    const pieces = assemble(simple.slice(at, at + count));
    at += count;
    return dropScraps(pieces, least);
  });
  return Object.assign(result, { before, after });
}

export function makePlan(terrain: Terrain, config: Config): Plan {
  const side = (config.w * 1e6) / config.scale;
  const ground = windowGround(terrain, config.x, config.y, config.w);
  let highest = -Infinity;
  let lowest = Infinity;
  for (const h of ground) {
    if (h > highest) highest = h;
    if (h < lowest) lowest = h;
  }

  const larger = STEPS.filter((step) => step >= config.step);
  const step = larger.find((s) => chooseLevels(lowest, highest, s, config.sea).length < MOST_SHEETS) ?? larger[larger.length - 1];
  const levels = chooseLevels(lowest, highest, step, config.sea);
  const cut = cutLevels(ground, WINDOW_NODES, levels, side, TOLERANCE, config.least);

  const set = WOOD_SETS.find((s) => s.id === config.woods) ?? WOOD_SETS[0];
  const landLevels = levels.filter((level, i) => level >= 0 && cut[i].pieces.length > 0);
  const seaLevels = levels.filter((level) => level < 0);
  const outline = frameRing(side);
  // With no sea in the window the base is land too.
  const baseIsSea = lowest < 0;
  const sheets: Sheet[] = [
    {
      level: null,
      wood: baseIsSea ? set.sea : set.land[0],
      tone: 0,
      sea: baseIsSea,
      pieces: [{ outline, holes: [], box: { x0: 0, y0: 0, x1: side, y1: side }, area: side * side, length: 4 * side }],
      area: side * side,
      length: 4 * side,
    },
  ];
  const scraps = { rocks: 0, tops: 0, pools: 0 };
  levels.forEach((level, i) => {
    const { pieces, dropped, filled } = cut[i];
    if (level === 0) scraps.rocks = dropped;
    else if (level > 0) scraps.tops += dropped;
    scraps.pools += filled;
    if (pieces.length === 0) return;
    const sea = level < 0;
    const order = sea ? seaLevels.indexOf(level) + 1 : landLevels.indexOf(level);
    const count = sea ? seaLevels.length : Math.max(1, landLevels.length - 1);
    const tone = Math.min(1, order / count);
    const wood = sea ? set.sea : set.land[Math.min(set.land.length - 1, Math.floor((order / Math.max(1, landLevels.length)) * set.land.length))];
    sheets.push({
      level,
      wood,
      tone,
      sea,
      pieces,
      area: pieces.reduce((sum, piece) => sum + piece.area, 0),
      length: pieces.reduce((sum, piece) => sum + piece.length, 0),
    });
  });

  const layout = layOut(sheets, side, config);
  return {
    coastId: config.coast,
    side,
    scale: config.scale,
    step,
    askedStep: config.step,
    thickness: config.thickness,
    sheets,
    ...layout,
    askedStock: config.stock,
    ground,
    highest,
    lowest,
    scraps,
    points: { before: cut.before, after: cut.after },
  };
}

function layOut(sheets: Sheet[], side: number, config: Config): Pick<Plan, 'placed' | 'stocks' | 'stockSize'> {
  const options = (stock: (typeof STOCKS)[number]): PackOptions => ({
    width: stock.w,
    height: stock.h,
    margin: STOCK_MARGIN,
    gap: PIECE_GAP,
    turn: !config.grain,
  });
  const asked = STOCKS.findIndex((stock) => stock.id === config.stock);
  // The base board is the largest piece; when it does not fit, take the next larger stock.
  const stockSize = STOCKS.slice(Math.max(0, asked)).find((stock) => fits(side, side, options(stock))) ?? STOCKS[1];
  if (side > LARGEST_SIDE + 1e-6) throw new Error('The map is larger than any stock sheet');

  const placed: PlacedPiece[] = [];
  const stocks: Stock[] = [];
  const woods = [...new Set(sheets.map((sheet) => sheet.wood))];
  for (const wood of woods) {
    const parcels: Parcel[] = [];
    const source: { sheet: number; piece: number; area: number }[] = [];
    sheets.forEach((sheet, s) => {
      if (sheet.wood !== wood) return;
      sheet.pieces.forEach((piece, p) => {
        parcels.push({ id: source.length, w: piece.box.x1 - piece.box.x0, h: piece.box.y1 - piece.box.y0 });
        source.push({ sheet: s, piece: p, area: piece.area });
      });
    });
    const result = pack(parcels, options(stockSize));
    const offset = stocks.length;
    const areas = new Array<number>(result.sheets).fill(0);
    for (const place of result.placements) {
      const from = source[place.id];
      areas[place.sheet] += from.area;
      placed.push({
        sheet: from.sheet,
        piece: from.piece,
        stock: offset + place.sheet,
        x: place.x,
        y: place.y,
        w: place.w,
        h: place.h,
        turned: place.turned,
      });
    }
    for (const area of areas) stocks.push({ wood, used: area / (stockSize.w * stockSize.h) });
  }
  return { placed, stocks, stockSize };
}

/** Vertical exaggeration: how many times steeper the model is than the ground. */
export function exaggeration(thickness: number, scale: number, step: number): number {
  return ((thickness / 1000) * scale) / step;
}

export interface Figures {
  exaggeration: number;
  /** Height of the finished stack, mm. */
  height: number;
  pieces: number;
  /** Metres of cut line and of marked line. */
  cut: number;
  marked: number;
  /** Machine minutes: cutting, marking, moving and changing sheets. */
  machine: number;
  hand: number;
  /** Share of all stock that ends up in the map. */
  used: number;
  /** Kilograms. */
  weight: number;
  /** How much lower the stepped model is than the ground, metres, on average over land. */
  lostMean: number;
  price: { wood: number; machine: number; hand: number; drawing: number; total: number };
}

export function figures(plan: Plan): Figures {
  const { sheets, thickness, stockSize, stocks } = plan;
  let cutMm = 0;
  let markedMm = 0;
  let pieces = 0;
  let lines = 0;
  let weight = 0;
  sheets.forEach((sheet, i) => {
    cutMm += sheet.length;
    pieces += sheet.pieces.length;
    for (const piece of sheet.pieces) lines += 1 + piece.holes.length;
    weight += (sheet.area / 1e6) * (thickness / 1000) * WOODS[sheet.wood].density;
    // The outline of the next sheet is marked on this one, to show where it is glued.
    const above = sheets[i + 1];
    if (above) markedMm += markedLength(above, plan.side);
  });

  const stockArea = (stockSize.w * stockSize.h) / 1e6;
  // One hop per line, taken as half the shorter side of the stock: an estimate, not a tool path.
  const travel = (lines * 2 * (stockSize.h / 2)) / MACHINE.travel;
  const seconds = cutMm / cuttingSpeed(thickness) + markedMm / MACHINE.engraving + lines * MACHINE.pierce + travel;
  const machine = seconds / 60 + stocks.length * MACHINE.perSheet;
  const hand = sheets.length * HANDWORK.perLayer + pieces * HANDWORK.perPiece + HANDWORK.finish;

  const topLevel = sheets.reduce((top, sheet) => Math.max(top, sheet.level ?? -Infinity), -Infinity);
  let lost = 0;
  let land = 0;
  for (const h of plan.ground) {
    if (h < 0) continue;
    land++;
    lost += h - Math.min(Math.floor(h / plan.step) * plan.step, topLevel);
  }

  const wood = stocks.reduce((sum, stock) => sum + stockArea * WOODS[stock.wood].price * (thickness / 3), 0);
  const price = {
    wood: Math.round(wood),
    machine: Math.round((machine / 60) * MONEY.machineHour),
    hand: Math.round((hand / 60) * MONEY.handHour),
    drawing: MONEY.drawing,
    total: 0,
  };
  price.total = price.wood + price.machine + price.hand + price.drawing;

  return {
    exaggeration: exaggeration(thickness, plan.scale, plan.step),
    height: sheets.length * thickness,
    pieces,
    cut: cutMm / 1000,
    marked: markedMm / 1000,
    machine,
    hand,
    used: sheets.reduce((sum, sheet) => sum + sheet.area, 0) / 1e6 / (stockArea * stocks.length),
    weight,
    lostMean: land ? lost / land : 0,
    price,
  };
}

/** Is this stretch of an outline the edge of the map? There is nothing to mark there. */
export function onFrame(ax: number, ay: number, bx: number, by: number, side: number): boolean {
  const e = 1e-6;
  return (ax < e && bx < e) || (ay < e && by < e) || (ax > side - e && bx > side - e) || (ay > side - e && by > side - e);
}

function markedLength(sheet: Sheet, side: number): number {
  let sum = 0;
  for (const piece of sheet.pieces) {
    for (const ring of [piece.outline, ...piece.holes]) {
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        if (!onFrame(ring[j], ring[j + 1], ring[i], ring[i + 1], side)) sum += Math.hypot(ring[i] - ring[j], ring[i + 1] - ring[j + 1]);
      }
    }
  }
  return sum;
}
