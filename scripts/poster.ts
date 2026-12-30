/**
 * Draws the first map as SVG files: from above, for the first screen before any script runs, and
 * lifted apart, for browsers without JavaScript. Run: npm run poster
 */
import { writeFileSync } from 'node:fs';
import { DEFAULT_CONFIG } from '../src/core/config.ts';
import { findCoast } from '../src/core/coasts.ts';
import { drawStack, piecePath } from '../src/core/outline.ts';
import { lookOf } from '../src/core/palette.ts';
import { makePlan, type Plan } from '../src/core/plan.ts';
import { makeTerrain } from '../src/core/terrain.ts';

/** Distance of the eye over the width of the map: the camera of the 3D scene on a screen of 16 to 10. */
const EYE = 2.16;
const f = (n: number) => Number(n.toFixed(2));

export function fromAbove(plan: Plan): string {
  const { side, thickness } = plan;
  const body = plan.sheets.map((sheet, i) => {
    const look = lookOf(plan.sheets, i);
    // Higher sheets are nearer to the eye, so they look a little larger.
    const near = EYE / (EYE - ((i + 1) * thickness) / side);
    const place = (x: number, y: number): [number, number] => [side / 2 + (x - side / 2) * near, side / 2 + (y - side / 2) * near];
    const d = sheet.pieces.map((piece) => piecePath(piece, 1, place)).join('');
    const shadow = i === 0 ? '' : `<path d="${d}" fill="#0b0705" fill-opacity=".5" transform="translate(${f(thickness * 0.46)} ${f(thickness * 0.4)})"/>`;
    return `${shadow}<path d="${d}" fill="${look.face}" stroke="#2a1608" stroke-width=".3"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(side)} ${f(side)}" fill-rule="evenodd">${body.join('')}</svg>\n`;
}

export function lifted(plan: Plan): string {
  const { layers, width, height } = drawStack(plan.sheets, plan.side, plan.thickness, { turn: -28, tilt: 24, lift: 26 });
  const body = layers.map((layer, i) => {
    const look = lookOf(plan.sheets, i);
    const edge = [0, 0.33, 0.66].map((k) => `<use href="#s${i}" y="${f(-layer.bottom - (layer.top - layer.bottom) * k)}" fill="${look.burnt}"/>`);
    return `${edge.join('')}<use href="#s${i}" y="${f(-layer.top)}" fill="${look.face}"/>`;
  });
  const shapes = layers.map((layer, i) => `<path id="s${i}" d="${layer.path}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(width)} ${f(height)}" fill-rule="evenodd"><defs>${shapes.join('')}</defs>${body.join('')}</svg>\n`;
}

const plan = makePlan(makeTerrain(findCoast(DEFAULT_CONFIG.coast)!), DEFAULT_CONFIG);
for (const [name, svg] of [
  ['above', fromAbove(plan)],
  ['lifted', lifted(plan)],
]) {
  writeFileSync(new URL(`../public/${name}.svg`, import.meta.url), svg);
  console.log(`${name}.svg ${(svg.length / 1024).toFixed(0)} kB`);
}
