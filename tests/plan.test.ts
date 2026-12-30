import { describe, expect, it } from 'vitest';
import { NAMED_COASTS, coastFromNumber } from '../src/core/coasts.ts';
import { DEFAULT_CONFIG, MOST_SHEETS, STOCKS, configFor, settle, type Config } from '../src/core/config.ts';
import { ringArea } from '../src/core/contours.ts';
import { BETWEEN, cutFile } from '../src/core/cutfile.ts';
import { pieceOf, toStock } from '../src/core/place.ts';
import { TOLERANCE, chooseLevels, exaggeration, figures, makePlan, type Plan } from '../src/core/plan.ts';
import { pointInRing } from '../src/core/polygons.ts';
import { cuttingSpeed } from '../src/core/rates.ts';
import { makeTerrain } from '../src/core/terrain.ts';
import { crossings } from './helpers.ts';

const plans: [string, Plan, Config][] = [];
for (const coast of [...NAMED_COASTS, coastFromNumber(12)]) {
  const terrain = makeTerrain(coast);
  const base = configFor(coast);
  for (const over of [{}, { step: 10, scale: 25000, w: 12, sea: 3, least: 20, grain: true }, { scale: 50000, w: 6, woods: 'cherry', sea: 0 }]) {
    const config = settle({ ...base, ...over });
    plans.push([`${coast.name} ${JSON.stringify(over)}`, makePlan(terrain, config), config]);
  }
}

describe.each(plans)('plan for %s', (_, plan) => {
  const rings = plan.sheets.map((sheet) => sheet.pieces.flatMap((piece) => [piece.outline, ...piece.holes]));

  it('keeps every line of every sheet apart from all others', () => {
    expect(crossings(rings.slice(1).flat(), plan.side)).toBe(0);
  });

  it('stands every sheet on the one below', () => {
    for (let s = 1; s < plan.sheets.length; s++) {
      expect(plan.sheets[s].area).toBeLessThanOrEqual(plan.sheets[s - 1].area + 1e-6);
      for (const piece of plan.sheets[s].pieces) {
        for (let i = 0; i < piece.outline.length; i += 2) {
          const x = piece.outline[i];
          const y = piece.outline[i + 1];
          const edge = 1e-3;
          if (x < edge || y < edge || x > plan.side - edge || y > plan.side - edge) continue;
          const stands = plan.sheets[s - 1].pieces.some((b) => pointInRing(x, y, b.outline) && !b.holes.some((hole) => pointInRing(x, y, hole)));
          expect(stands).toBe(true);
        }
      }
    }
  });

  it('turns outlines one way and holes the other', () => {
    for (const sheet of plan.sheets) {
      for (const piece of sheet.pieces) {
        expect(ringArea(piece.outline)).toBeGreaterThan(0);
        for (const hole of piece.holes) expect(ringArea(hole)).toBeLessThan(0);
      }
    }
  });

  it('puts every piece on the stock once, inside the margin and clear of the others', () => {
    const { w, h } = plan.stockSize;
    const pieces = plan.sheets.reduce((sum, sheet) => sum + sheet.pieces.length, 0);
    expect(plan.placed).toHaveLength(pieces);
    expect(new Set(plan.placed.map((p) => `${p.sheet}/${p.piece}`)).size).toBe(pieces);
    plan.placed.forEach((a, i) => {
      expect(a.x).toBeGreaterThanOrEqual(10 - 1e-6);
      expect(a.y).toBeGreaterThanOrEqual(10 - 1e-6);
      expect(a.x + a.w).toBeLessThanOrEqual(w - 10 + 1e-6);
      expect(a.y + a.h).toBeLessThanOrEqual(h - 10 + 1e-6);
      expect(plan.stocks[a.stock].wood).toBe(plan.sheets[a.sheet].wood);
      for (const b of plan.placed.slice(i + 1)) {
        if (a.stock !== b.stock) continue;
        const apart = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h));
        expect(apart).toBeGreaterThanOrEqual(4 - 1e-6);
      }
    });
    for (const stock of plan.stocks) expect(stock.used).toBeLessThan(1);
  });

  it('moves each outline to its place without changing it', () => {
    for (const place of plan.placed) {
      const piece = pieceOf(plan, place);
      const move = toStock(piece, place);
      const moved: number[] = [];
      for (let i = 0; i < piece.outline.length; i += 2) moved.push(...move(piece.outline[i], piece.outline[i + 1]));
      expect(ringArea(moved)).toBeCloseTo(ringArea(piece.outline), 4);
      for (let i = 0; i < moved.length; i += 2) {
        expect(moved[i]).toBeGreaterThanOrEqual(place.x - 1e-6);
        expect(moved[i]).toBeLessThanOrEqual(place.x + place.w + 1e-6);
        expect(moved[i + 1]).toBeGreaterThanOrEqual(place.y - 1e-6);
        expect(moved[i + 1]).toBeLessThanOrEqual(place.y + place.h + 1e-6);
      }
    }
  });

  it('writes a file of the right size', () => {
    const svg = cutFile(plan, 'Test <map> & "more"');
    const { w, h } = plan.stockSize;
    const height = plan.stocks.length * h + (plan.stocks.length - 1) * BETWEEN;
    expect(svg).toContain(`width="${w}mm" height="${height}mm" viewBox="0 0 ${w} ${height}"`);
    expect(svg).toContain('<title>Test &lt;map&gt; &amp; &quot;more&quot;</title>');
    expect(svg.match(/id="stock-\d+-cut"/g)).toHaveLength(plan.stocks.length);
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    const open: string[] = [];
    for (const [, close, name, self] of svg.matchAll(/<(\/?)([a-z]+)[^>]*?(\/?)>/g)) {
      if (close) expect(open.pop()).toBe(name);
      else if (!self) open.push(name);
    }
    expect(open).toEqual([]);
    // As many closed lines as there are rings.
    const cuts = [...svg.matchAll(/id="stock-\d+-cut"[^>]*><path d="([^"]*)"/g)].map((m) => m[1]).join('');
    expect(cuts.match(/Z/g)).toHaveLength(rings.flat().length);
  });

  it('stays within the number of sheets that can be glued', () => {
    expect(plan.sheets.length).toBeLessThanOrEqual(MOST_SHEETS);
    expect(plan.step).toBeGreaterThanOrEqual(plan.askedStep);
  });
});

describe('figures', () => {
  it('works out the exaggeration as sheet thickness times scale over contour step', () => {
    // 3 mm at 1:25 000 stands for 75 m of ground.
    expect(exaggeration(3, 25000, 75)).toBe(1);
    expect(exaggeration(3, 25000, 25)).toBeCloseTo(3, 12);
    expect(exaggeration(4, 25000, 40)).toBeCloseTo(2.5, 12);
  });

  it('follows the maker table for cutting speed', () => {
    expect(cuttingSpeed(1.5875)).toBe(16);
    expect(cuttingSpeed(3.175)).toBe(12);
    expect(cuttingSpeed(6.35)).toBeCloseTo(6, 12);
    expect(cuttingSpeed(4)).toBeGreaterThan(6);
    expect(cuttingSpeed(4)).toBeLessThan(12);
  });

  it('loses about half a step on average', () => {
    const [, plan] = plans[0];
    const f = figures(plan);
    expect(f.lostMean).toBeGreaterThan(plan.step * 0.3);
    expect(f.lostMean).toBeLessThan(plan.step * 0.7);
    expect(f.height).toBe(plan.sheets.length * plan.thickness);
    expect(f.price.total).toBe(f.price.wood + f.price.machine + f.price.hand + f.price.drawing);
    expect(f.used).toBeGreaterThan(0.05);
    expect(f.used).toBeLessThan(1);
  });

  it('uses fewer or equal stock sheets when pieces may be turned', () => {
    const terrain = makeTerrain(NAMED_COASTS[2]);
    const free = makePlan(terrain, { ...configFor(NAMED_COASTS[2]), grain: false });
    const straight = makePlan(terrain, { ...configFor(NAMED_COASTS[2]), grain: true });
    expect(free.stocks.length).toBeLessThanOrEqual(straight.stocks.length);
    expect(straight.placed.every((place) => !place.turned)).toBe(true);
  });

  it('takes a larger stock sheet when the map does not fit', () => {
    const terrain = makeTerrain(NAMED_COASTS[0]);
    const plan = makePlan(terrain, settle({ ...DEFAULT_CONFIG, w: 12, stock: 's' }));
    expect(plan.askedStock).toBe('s');
    expect(plan.stockSize.id).not.toBe('s');
    expect(STOCKS.map((stock) => stock.id)).toContain(plan.stockSize.id);
  });

  it('chooses levels that change something', () => {
    expect(chooseLevels(-70, 95, 40, 3)).toEqual([-40, 0, 40, 80]);
    expect(chooseLevels(12, 95, 40, 3)).toEqual([40, 80]);
    expect(chooseLevels(-200, 95, 40, 0)).toEqual([0, 40, 80]);
  });

  it('cuts no further from the exact contour than half the kerf', () => {
    expect(TOLERANCE).toBe(0.1);
  });
});
