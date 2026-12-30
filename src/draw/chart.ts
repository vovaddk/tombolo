/** The chart of a whole coast in line, on the colours of the page: birch for the land, cream lines in the sea. */
import type { Chart } from '../core/chart.ts';

export function drawChart(context: CanvasRenderingContext2D, chart: Chart, size: number): void {
  const scale = size / chart.km;
  const trace = (level: number): Path2D | null => {
    const line = chart.lines.find((l) => l.level === level);
    if (!line) return null;
    const path = new Path2D();
    for (const ring of line.rings) {
      for (let i = 0; i < ring.length; i += 2) {
        if (i) path.lineTo(ring[i] * scale, ring[i + 1] * scale);
        else path.moveTo(ring[i] * scale, ring[i + 1] * scale);
      }
      path.closePath();
    }
    return path;
  };
  context.fillStyle = '#1d4c6d';
  context.fillRect(0, 0, size, size);
  context.lineJoin = 'round';
  for (const { level } of chart.lines) {
    const path = trace(level)!;
    if (level < 0) {
      context.fillStyle = 'rgb(120 190 225 / 0.16)';
      context.fill(path, 'evenodd');
      context.strokeStyle = 'rgb(190 222 240 / 0.6)';
      context.lineWidth = 0.7;
    } else if (level === 0) {
      context.fillStyle = '#e6c893';
      context.fill(path, 'evenodd');
      context.strokeStyle = '#0c1c2a';
      context.lineWidth = 1.5;
    } else {
      context.strokeStyle = '#8a5626';
      context.lineWidth = level % 100 === 0 ? 1.1 : 0.55;
    }
    context.stroke(path);
  }
  // A scale along the frame, one stroke for each kilometre.
  context.strokeStyle = '#0c1c2a';
  context.lineWidth = 1;
  context.beginPath();
  for (let km = 1; km < chart.km; km++) {
    const at = Math.round(km * scale) + 0.5;
    const length = km % 4 === 0 ? 10 : 5;
    context.moveTo(at, size);
    context.lineTo(at, size - length);
    context.moveTo(0, at);
    context.lineTo(length, at);
  }
  context.stroke();
  context.strokeRect(0.5, 0.5, size - 1, size - 1);
}
