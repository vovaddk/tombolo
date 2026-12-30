import { readFileSync } from 'node:fs';
import { describe, expect, it, beforeAll } from 'vitest';
import { makeChart, type Chart } from '../src/core/chart.ts';
import { findCoast } from '../src/core/coasts.ts';
import { DEFAULT_CONFIG, SCALES, STEPS } from '../src/core/config.ts';
import { exaggeration, figures, makePlan, type Figures, type Plan } from '../src/core/plan.ts';
import { missingAt, riseOf, sliceGround, sliceSheets } from '../src/core/slice.ts';
import { advice, minutes, plain, specification, steepness, thousands } from '../src/core/spec.ts';
import { makeTerrain, type Terrain } from '../src/core/terrain.ts';
import { SIGN_IDS, kilometre, sheetsInHill } from '../src/draw/signs.ts';
import { dayText } from '../src/ui/ask.ts';
import { valuesOf } from '../src/ui/values.ts';

let terrain: Terrain;
let plan: Plan;
let numbers: Figures;
let chart: Chart;
beforeAll(() => {
  terrain = makeTerrain(findCoast(DEFAULT_CONFIG.coast)!);
  plan = makePlan(terrain, DEFAULT_CONFIG);
  numbers = figures(plan);
  chart = makeChart(terrain);
});

describe('the page without scripts', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

  it('shows the same numbers as the first map', () => {
    const values = valuesOf(DEFAULT_CONFIG, plan, numbers);
    const found = [...html.matchAll(/data-v="(\w+)"[^>]*>([^<]*)</g)];
    expect(found.length).toBeGreaterThan(25);
    for (const [, key, text] of found) expect(`${key}: ${clean(text)}`).toBe(`${key}: ${clean(values[key])}`);
  });

  it('describes the steepness of the first map', () => {
    expect(clean(html)).toContain(steepness(numbers.exaggeration));
    expect(clean(html)).toContain(advice(numbers.exaggeration));
  });

  it('loads nothing from other sites', () => {
    for (const [, address] of html.matchAll(/(?:src|href)="(https?:[^"]+)"/g)) {
      expect(['https://vovaddk.github.io/tombolo/', 'https://github.com/vovaddk/tombolo']).toContain(address);
    }
  });
});

describe('a section through the stack', () => {
  it('has the wood where the ground is at or above the level of the sheet', () => {
    let checked = 0;
    for (const share of [0.13, 0.34, 0.58, 0.81]) {
      const y = share * plan.side;
      const ground = sliceGround(plan, y);
      const spans = sliceSheets(plan, y);
      const step = plan.side / (ground.length - 1);
      plan.sheets.forEach((sheet, k) => {
        if (sheet.level === null) return;
        for (const { from, to } of spans[k]) {
          // Well inside the wood, past the tolerance of the outline and any pool that was filled.
          const middle = Math.round((from + to) / 2 / step);
          if (to - from < 12) continue;
          checked++;
          expect(ground[middle]).toBeGreaterThan(sheet.level! - 0.35 * plan.step);
        }
      });
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('stands every sheet on the one below along the slice', () => {
    const spans = sliceSheets(plan, plan.side * 0.3);
    for (let k = 1; k < spans.length; k++) {
      for (const { from, to } of spans[k]) {
        expect(spans[k - 1].some((below) => below.from <= from + 1e-6 && below.to >= to - 1e-6)).toBe(true);
      }
    }
  });

  it('puts the top of a sheet at the height it was cut for', () => {
    plan.sheets.forEach((sheet, k) => {
      if (sheet.level !== null) expect(riseOf(plan, sheet.level)).toBeCloseTo((k + 1) * plan.thickness, 9);
    });
  });
});

describe('the chart', () => {
  it('draws the shore and lines every fifty metres, inside its frame', () => {
    const levels = chart.lines.map((line) => line.level);
    expect(levels).toContain(0);
    expect(levels.every((level) => level % 50 === 0)).toBe(true);
    for (const { rings } of chart.lines) for (const ring of rings) for (const v of ring) expect(v >= 0 && v <= chart.km).toBe(true);
  });
});

describe('words for numbers', () => {
  it('writes them the way the page does', () => {
    expect(thousands(1234567)).toBe('1\u00a0234\u00a0567');
    expect(plain(2.04)).toBe('2');
    expect(minutes(0.2)).toBe('1 minute');
    expect(minutes(89)).toBe('89 minutes');
    expect(minutes(190)).toBe('3.25 hours');
  });

  it('calls equal scales equal', () => {
    // 40 m at 1:10 000 is 4 mm.
    expect(steepness(exaggeration(4, 10_000, 40))).toBe('As steep as the ground');
    expect(steepness(0.6)).toBe('Only 0.6 times as steep as the ground');
    expect(new Set([0.5, 1, 2.5, 5, 9].map(advice)).size).toBe(5);
  });

  it('puts the whole order in plain text', () => {
    const text = specification(DEFAULT_CONFIG, plan, numbers, 'https://example.com/tombolo/');
    for (const part of ['Orrin Isle', '1:25', 'Contour step: 40 m', `${plan.sheets.length} of 4 mm`, `\u00a3${numbers.price.total}`])
      expect(text).toContain(part);
    expect(text).not.toMatch(/undefined|NaN|\[object/);
  });

  it('writes a local calendar day', () => {
    expect(dayText(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('the measure on the cut', () => {
  it('is the height from the last sheet to the summit', () => {
    const n = Math.round(Math.sqrt(plan.ground.length));
    const found = missingAt(plan, (Math.floor(plan.ground.indexOf(plan.highest) / n) / (n - 1)) * plan.side)!;
    const top = Math.max(...plan.sheets.map((sheet) => sheet.level ?? -Infinity));
    expect(found.metres).toBeCloseTo(plan.highest - top, 1);
    expect(found.low).toBeCloseTo(plan.sheets.length * plan.thickness, 9);
    expect(found.high).toBeCloseTo(riseOf(plan, plan.highest), 1);
    expect(found.clear).not.toBe(found.summit);
  });

  it('agrees with the ground and the wood wherever the saw stands', () => {
    let seen = 0;
    for (let share = 0; share <= 1; share += 0.05) {
      const y = Math.min(plan.side - 1e-3, Math.max(1e-3, share * plan.side));
      const found = missingAt(plan, y);
      if (!found) continue;
      seen++;
      expect(found.high).toBeCloseTo(riseOf(plan, Math.max(...sliceGround(plan, y))), 9);
      expect(found.metres).toBeCloseTo(((found.high - found.low) / plan.thickness) * plan.step, 9);
      const wood = sliceSheets(plan, y)[Math.round(found.low / plan.thickness) - 1];
      expect(wood.some(({ from, to }) => from <= found.summit && found.summit <= to)).toBe(true);
    }
    expect(seen).toBeGreaterThan(10);
  });
});

describe('the legend of the settings', () => {
  it('has a symbol, a name and a control for every setting', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    for (const id of SIGN_IDS) {
      expect(html).toContain(`data-sign="${id}"`);
      expect(html).toContain(`<label for="${id}">`);
      expect(html).toContain(`<select id="${id}">`);
    }
  });

  it('draws a kilometre in proportion to the scale, and more sheets for smaller steps', () => {
    for (const scale of SCALES) expect(kilometre(scale) * scale).toBeCloseTo(kilometre(10_000) * 10_000, 6);
    const sheets = STEPS.map(sheetsInHill);
    expect([...sheets].sort((a, b) => b - a)).toEqual(sheets);
    expect(new Set(sheets).size).toBe(STEPS.length);
  });
});
