/** The stack from straight above, without WebGL: each sheet throws a thin shadow on the ones below. */
import { piecePath } from '../core/outline.ts';
import { lookOf } from '../core/palette.ts';
import type { Plan } from '../core/plan.ts';

export function drawTop(context: CanvasRenderingContext2D, plan: Plan, x: number, y: number, side: number): void {
  const scale = side / plan.side;
  const thrown = plan.thickness * 0.6;
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);
  context.beginPath();
  context.rect(0, 0, plan.side, plan.side);
  context.clip();
  context.lineJoin = 'round';
  plan.sheets.forEach((sheet, i) => {
    const look = lookOf(plan.sheets, i);
    const shape = new Path2D(sheet.pieces.map((piece) => piecePath(piece, 2)).join(''));
    context.save();
    context.translate(thrown, thrown);
    context.fillStyle = 'rgb(10 6 4 / 0.5)';
    context.fill(shape, 'evenodd');
    context.restore();
    context.fillStyle = look.face;
    context.fill(shape, 'evenodd');
    context.strokeStyle = look.burnt;
    context.lineWidth = 0.35;
    context.stroke(shape);
  });
  context.restore();
}
