import { beforeAll, describe, expect, it } from 'vitest';
import { NAMED_COASTS, coastFromNumber, type Coast } from '../src/core/coasts.ts';
import { WOOD_SETS, configFor } from '../src/core/config.ts';
import { INKS, alongShore, inkOn, placeNames, sheetGrid, soundings, type Rect, type Spot, type Wish } from '../src/core/names.ts';
import { contrast, lookOf, luminance } from '../src/core/palette.ts';
import { WINDOW_NODES, makePlan, type Plan } from '../src/core/plan.ts';
import { makeTerrain, type Terrain } from '../src/core/terrain.ts';
import { settled, standAt } from '../src/core/travel.ts';
import { cover, frame, type Pose } from '../src/stage/view.ts';

const coasts: Coast[] = [...NAMED_COASTS, coastFromNumber(41), coastFromNumber(2300)];
let terrains: Terrain[];
let plans: Plan[];
beforeAll(() => {
  terrains = coasts.map((coast) => makeTerrain(coast));
  plans = coasts.map((coast, i) => makePlan(terrains[i], configFor(coast)));
});

/** Six names of the usual size, on a wide and on a narrow window. */
const windows = [
  { width: 1440, height: 900, letter: 28 },
  { width: 390, height: 844, letter: 23 },
];
function letter(plan: Plan, { width, height, letter: size }: (typeof windows)[number]): { view: Rect; spots: Spot[] } {
  const across = Math.max(width, height) * 1.03;
  const mm = plan.side / across;
  const view = { x: ((across - width) / 2) * mm, y: ((across - height) / 2) * mm, w: width * mm, h: height * mm };
  const wishes = [14, 24, 15, 13, 13, 5].map((letters, i): Wish => ({
    id: String(i),
    w: letters * size * 0.55 * mm,
    h: size * 1.8 * mm,
    at: i % 3 === 1 ? 'sea' : i / 5,
  }));
  return { view, spots: placeNames(plan, view, [], wishes) };
}

describe('names on the map', () => {
  it('all find a place inside the window, clear of each other', () => {
    for (const plan of plans) {
      for (const window of windows) {
        const { view, spots } = letter(plan, window);
        expect(spots).toHaveLength(6);
        spots.forEach((a, i) => {
          expect(a.x).toBeGreaterThanOrEqual(view.x);
          expect(a.y).toBeGreaterThanOrEqual(view.y);
          expect(a.x + a.w).toBeLessThanOrEqual(view.x + view.w);
          expect(a.y + a.h).toBeLessThanOrEqual(view.y + view.h);
          for (const b of spots.slice(i + 1)) expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false);
        });
      }
    }
  });

  it('can be read on the sheet they lie on, in every wood', () => {
    for (const [i, coast] of coasts.entries()) {
      for (const set of WOOD_SETS) {
        const plan = set.id === 'four' ? plans[i] : makePlan(terrains[i], { ...configFor(coast), woods: set.id });
        for (const { sheet, ink } of letter(plan, windows[0]).spots) {
          expect(contrast(INKS[ink], lookOf(plan.sheets, sheet).face)).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('follow the shore in the water, from left to right', () => {
    const { side } = plans[0];
    const view = { x: 0, y: side * 0.19, w: side, h: side * 0.62 };
    const bend = alongShore(plans[0], view, side * 0.21, side * 0.02, [])!;
    expect(bend).not.toBeNull();
    const grid = sheetGrid(plans[0]);
    let run = 0;
    for (let i = 0; i < bend.points.length; i += 2) {
      const [x, y] = [bend.points[i], bend.points[i + 1]];
      const node = Math.round((y / side) * (WINDOW_NODES - 1)) * WINDOW_NODES + Math.round((x / side) * (WINDOW_NODES - 1));
      expect(plans[0].sheets[grid[node]].sea).toBe(true);
      if (i) run += Math.hypot(x - bend.points[i - 2], y - bend.points[i - 1]);
    }
    expect(run).toBeGreaterThanOrEqual(side * 0.21);
    expect(bend.points.at(-2)!).toBeGreaterThan(bend.points[0]);
  });

  it('leave room for the depths, which are those of the ground', () => {
    for (const plan of plans) {
      const { view, spots } = letter(plan, windows[0]);
      const found = soundings(plan, view, spots, plan.side / 12, plan.side / 42);
      expect(found.length).toBeGreaterThan(3);
      for (const { x, y, metres, sheet } of found) {
        expect(metres).toBeLessThan(0);
        expect(plan.sheets[sheet].sea).toBe(true);
        expect(spots.some((spot) => x > spot.x && x < spot.x + spot.w && y > spot.y && y < spot.y + spot.h)).toBe(false);
      }
    }
  });
});

describe('colours', () => {
  it('measures contrast as WCAG does', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 9);
    expect(contrast('#ffffff', '#767676')).toBeCloseTo(4.54, 2);
  });

  it('darkens the land with every climb and lightens the sea towards the shore', () => {
    for (const plan of plans) {
      const light = plan.sheets.map((_, i) => luminance(lookOf(plan.sheets, i).face));
      plan.sheets.forEach((sheet, i) => {
        if (i === 0 || sheet.sea !== plan.sheets[i - 1].sea) return;
        if (sheet.sea) expect(light[i]).toBeGreaterThan(light[i - 1]);
        else expect(light[i]).toBeLessThan(light[i - 1]);
      });
    }
  });

  it('has an ink for the title block on every sheet', () => {
    for (const plan of plans) {
      plan.sheets.forEach((_, i) => {
        const { face } = lookOf(plan.sheets, i);
        expect(contrast(INKS[inkOn(face)], face)).toBeGreaterThanOrEqual(4.5);
      });
    }
  });
});

describe('travelling over the map', () => {
  const parts = [
    { top: 0, height: 900 },
    { top: 900, height: 1300 },
    { top: 2200, height: 900 },
  ];

  it('stands still at the start of each part', () => {
    parts.forEach(({ top }, index) => expect(standAt(parts, 900, top)).toEqual({ index, part: 0, pan: 0 }));
  });

  it('moves a tall part along with its text before it leaves', () => {
    expect(standAt(parts, 900, 1100)).toEqual({ index: 1, part: 0, pan: 200 });
    expect(standAt(parts, 900, 1300)).toEqual({ index: 1, part: 0, pan: 400 });
    expect(standAt(parts, 900, 1750)).toMatchObject({ index: 1, part: 0.5, pan: 400 });
  });

  it('never jumps', () => {
    let before = 0;
    for (let y = -40; y <= 2400; y += 5) {
      const { index, part } = standAt(parts, 900, y);
      expect(index + part).toBeGreaterThanOrEqual(before - 1e-12);
      expect(index + part - before).toBeLessThan(0.02);
      before = index + part;
    }
    expect(before).toBe(2);
  });

  it('goes to the nearest place when motion is not wanted', () => {
    expect(settled({ index: 1, part: 0.4, pan: 60 })).toEqual({ index: 1, part: 0, pan: 60 });
    expect(settled({ index: 1, part: 0.6, pan: 60 })).toEqual({ index: 2, part: 0, pan: 0 });
  });
});

describe('the camera', () => {
  const FOV = 16;
  /** Where a point of the table lands on the screen. */
  const seen = (pose: Pose, [x, y, z]: number[], height: number): [number, number] => {
    const focal = height / 2 / Math.tan((FOV * Math.PI) / 360);
    const [st, ct, sl, cl] = [Math.sin(pose.turn), Math.cos(pose.turn), Math.sin(pose.tilt), Math.cos(pose.tilt)];
    const d = [x - pose.x, y - pose.y, z - pose.z];
    const depth = pose.distance - (d[0] * st * cl + d[1] * sl + d[2] * ct * cl);
    return [pose.cx + ((d[0] * ct - d[2] * st) * focal) / depth, pose.cy - ((-d[0] * st * sl + d[1] * cl - d[2] * ct * sl) * focal) / depth];
  };

  it('covers the whole window from above', () => {
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
    ]) {
      const pose = cover(300, { x: 0, y: 0, w: width, h: height }, height, FOV, 1.03);
      const [left, top] = seen(pose, [-150, 0, -150], height);
      const [right, low] = seen(pose, [150, 0, 150], height);
      expect(Math.max(left, top)).toBeLessThan(0);
      expect(right).toBeGreaterThan(width);
      expect(low).toBeGreaterThan(height);
    }
  });

  it('keeps the whole block inside its room and touches two of its sides', () => {
    const room = { x: 60, y: 40, w: 900, h: 420 };
    for (const [turn, tilt] of [
      [-0.35, 0.7],
      [0, 0.26],
      [1.9, 0.4],
    ]) {
      const pose = frame({ hx: 150, hz: 150, height: 90 }, turn, tilt, room, 900, FOV);
      const xs: number[] = [];
      const ys: number[] = [];
      for (const x of [-150, 150])
        for (const y of [0, 90])
          for (const z of [-150, 150]) {
            const [u, v] = seen(pose, [x, y, z], 900);
            xs.push(u);
            ys.push(v);
          }
      expect(Math.min(...xs)).toBeGreaterThan(room.x - 1);
      expect(Math.max(...xs)).toBeLessThan(room.x + room.w + 1);
      expect(Math.min(...ys)).toBeGreaterThan(room.y - 1);
      expect(Math.max(...ys)).toBeLessThan(room.y + room.h + 1);
      const full = Math.max((Math.max(...xs) - Math.min(...xs)) / room.w, (Math.max(...ys) - Math.min(...ys)) / room.h);
      expect(full).toBeGreaterThan(0.99);
    }
  });
});
