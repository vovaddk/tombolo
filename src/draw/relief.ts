/** The stack drawn flat, without WebGL: same outlines, moved up sheet by sheet. */
import { drawStack } from '../core/outline.ts';
import { lookOf } from '../core/palette.ts';
import type { Plan } from '../core/plan.ts';

export interface ReliefPlace {
  /** Sheet index and the point, in canvas units, at the right-hand corner of its upper face. */
  sheet: number;
  x: number;
  y: number;
}

export function drawRelief(
  context: CanvasRenderingContext2D,
  plan: Plan,
  width: number,
  height: number,
  options: { lift?: number; only?: number | null; turn?: number; tilt?: number } = {},
): ReliefPlace[] {
  const { lift = 0, only = null, turn = -28, tilt = 44 } = options;
  const gap = 0.4 + (lift * plan.side * 0.72) / plan.sheets.length;
  const stack = drawStack(plan.sheets, plan.side, plan.thickness, { turn, tilt, lift: gap }, 2);
  const scale = Math.min(width / (stack.width + 6), height / (stack.height + 6));
  context.save();
  context.translate((width - stack.width * scale) / 2, (height - stack.height * scale) / 2);
  context.scale(scale, scale);
  const shapes = stack.layers.map((layer) => new Path2D(layer.path));
  const places: ReliefPlace[] = [];
  stack.layers.forEach((layer, i) => {
    const look = lookOf(plan.sheets, i);
    const faded = only !== null && only !== i;
    context.globalAlpha = faded ? 0.34 : 1;
    context.fillStyle = look.burnt;
    const thick = layer.top - layer.bottom;
    const steps = Math.max(2, Math.ceil(thick * scale));
    for (let k = 0; k < steps; k++) {
      context.save();
      context.translate(0, -(layer.bottom + (thick * k) / steps));
      context.fill(shapes[i], 'evenodd');
      context.restore();
    }
    context.save();
    context.translate(0, -layer.top);
    context.fillStyle = look.face;
    context.fill(shapes[i], 'evenodd');
    context.strokeStyle = look.burnt;
    context.lineWidth = 0.7 / scale;
    context.stroke(shapes[i]);
    if (shapes[i + 1]) {
      context.clip(shapes[i], 'evenodd');
      const throwBy = 1 + gap * 0.5;
      context.translate(3 * throwBy, 2.2 * throwBy);
      context.globalAlpha *= 0.34 / Math.sqrt(throwBy);
      context.fillStyle = '#1a0d06';
      context.fill(shapes[i + 1], 'evenodd');
    }
    context.restore();
    const radians = (turn * Math.PI) / 180;
    // After the turn the south-east corner is the one furthest right.
    const x = ((plan.side / 2) * (Math.cos(radians) - Math.sin(radians)) + stack.width / 2) * scale;
    const y = ((plan.side / 2) * (Math.sin(radians) + Math.cos(radians)) + stack.width / 2) * Math.sin((tilt * Math.PI) / 180);
    const base = stack.height - stack.width * Math.sin((tilt * Math.PI) / 180);
    places.push({ sheet: i, x: x + (width - stack.width * scale) / 2, y: (y + base - layer.top) * scale + (height - stack.height * scale) / 2 });
  });
  context.restore();
  return places;
}
