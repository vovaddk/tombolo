/** The same places as still drawings, for browsers without WebGL. */
import { WATER, lookOf } from '../core/palette.ts';
import type { Plan } from '../core/plan.ts';
import { missingAt, riseOf, sliceGround, sliceSheets } from '../core/slice.ts';
import { settled, type Stand } from '../core/travel.ts';
import { drawBoard } from '../draw/board.ts';
import { prepare } from '../draw/canvas.ts';
import { drawRelief } from '../draw/relief.ts';
import { drawTop } from '../draw/top.ts';
import { stockGrid } from './mesh.ts';
import type { Label, Mark, Stage, StageHost } from './types.ts';
import type { Room } from './view.ts';

export class CanvasStage implements Stage {
  readonly kind = 'canvas';
  private readonly host: StageHost;
  private plan: Plan | null = null;
  private stand: Stand = { index: 0, part: 0, pan: 0 };
  private slice = 0;
  private sheet: number | null = null;
  private turned = -28;
  private asked = 0;
  private readonly measure: ResizeObserver;

  constructor(host: StageHost) {
    this.host = host;
    this.measure = new ResizeObserver(() => this.draw());
    this.measure.observe(host.canvas);
  }

  setPlan(plan: Plan): void {
    this.plan = plan;
    this.sheet = null;
    this.draw();
  }

  travel(stand: Stand): void {
    this.stand = settled(stand);
    this.draw();
  }

  setSlice(slice: number): void {
    this.slice = slice;
    this.draw();
  }

  setSheet(sheet: number | null): void {
    this.sheet = sheet;
    this.draw();
  }

  turnBy(radians: number): void {
    this.turned += (radians * 180) / Math.PI;
    this.draw();
  }

  arrange(): void {
    this.draw();
  }

  private draw(): void {
    if (this.asked || !this.plan) return;
    this.host.onBusy(true);
    this.asked = requestAnimationFrame(() => {
      this.asked = 0;
      this.paint();
      this.host.onBusy(false);
    });
  }

  private square(): { x: number; y: number; side: number } {
    const { clientWidth: w, clientHeight: h } = this.host.canvas;
    const side = Math.max(w, h) * 1.03;
    return { x: (w - side) / 2, y: (h - side) / 2, side };
  }

  private paint(): void {
    const { plan, stand } = this;
    const { canvas } = this.host;
    const context = prepare(canvas);
    if (!context || !plan) return;
    context.fillStyle = WATER;
    context.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    context.translate(0, -stand.pan);
    const room = this.host.rooms()[stand.index];
    let labels: Label[] = [];
    let mark: Mark | null = null;
    if (stand.index === 0) {
      const { x, y, side } = this.square();
      drawTop(context, plan, x, y, side);
    } else if (stand.index === 2) mark = this.section(context, plan, room);
    else if (stand.index === 4) this.boards(context, plan, room);
    else if (stand.index === 5) {
      const side = Math.max(room.w, room.h);
      drawTop(context, plan, room.x + (room.w - side) / 2, room.y + (room.h - side) / 2, side);
    } else {
      const lifted = stand.index === 3;
      context.translate(room.x, room.y);
      const ends = drawRelief(context, plan, room.w, room.h, { lift: lifted ? 1 : 0, only: lifted ? this.sheet : null, turn: this.turned, tilt: 40 });
      if (lifted) labels = ends.map((end) => ({ sheet: end.sheet, x: end.x + room.x, y: end.y + room.y - stand.pan, strength: 1 }));
    }
    this.host.onFrame(labels, mark);
  }

  private section(context: CanvasRenderingContext2D, plan: Plan, room: Room): Mark | null {
    const scale = Math.min(room.w / plan.side, room.h / (plan.sheets.length * plan.thickness * 1.2));
    const y = Math.min(plan.side - 1e-3, this.slice);
    const left = room.x + (room.w - plan.side * scale) / 2;
    const table = room.y + room.h;
    context.translate(left, table);
    context.scale(scale, -scale);
    const line = new Path2D();
    sliceGround(plan, y).forEach((metres, i, all) => {
      const x = (i / (all.length - 1)) * plan.side;
      const rise = Math.max(0.2, riseOf(plan, metres));
      if (i) line.lineTo(x, rise);
      else line.moveTo(x, rise);
    });
    const hill = new Path2D(line);
    hill.lineTo(plan.side, 0);
    hill.lineTo(0, 0);
    context.fillStyle = 'rgb(255 255 255 / 0.42)';
    context.fill(hill);
    sliceSheets(plan, y).forEach((spans, i) => {
      const look = lookOf(plan.sheets, i);
      context.fillStyle = look.face;
      context.strokeStyle = look.burnt;
      context.lineWidth = 0.3;
      for (const { from, to } of spans) {
        context.fillRect(from, i * plan.thickness, to - from, plan.thickness);
        context.strokeRect(from, i * plan.thickness, to - from, plan.thickness);
      }
    });
    context.strokeStyle = '#fff';
    context.lineWidth = plan.side / 560;
    context.stroke(line);
    const missing = missingAt(plan, y);
    if (!missing) return null;
    const across = (x: number) => left + x * scale;
    const up = (rise: number) => table - rise * scale - this.stand.pan;
    return { metres: missing.metres, summit: across(missing.summit), clear: across(missing.clear), low: up(missing.low), high: up(missing.high) };
  }

  private boards(context: CanvasRenderingContext2D, plan: Plan, room: Room): void {
    const { w, h } = plan.stockSize;
    const grid = stockGrid(plan.stocks.length, w, h, room.w / room.h);
    const scale = Math.min(room.w / grid[0].width, room.h / grid[0].height);
    grid.forEach(({ x, y }, i) => {
      context.save();
      context.translate(room.x + room.w / 2 + x * scale, room.y + room.h / 2 + y * scale);
      drawBoard(context, plan, i, { scale, only: this.sheet, pieces: true, least: 15 / scale });
      context.restore();
    });
  }

  dispose(): void {
    cancelAnimationFrame(this.asked);
    this.measure.disconnect();
  }
}
