export const NUMERAL = "'Rozha One', 'Bodoni 72', Didot, serif";

/** Sizes a canvas for its box and the screen, and clears it. Returns null when it has no size yet. */
export function prepare(canvas: HTMLCanvasElement, width = canvas.clientWidth, height = canvas.clientHeight): CanvasRenderingContext2D | null {
  if (width < 2 || height < 2) return null;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(width * ratio);
  const h = Math.round(height * ratio);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.setTransform(w / width, 0, 0, h / height, 0, 0);
  context.clearRect(0, 0, width, height);
  return context;
}

/** Calls back when the canvas is near the screen, and again whenever `again` runs or its size changes. */
export function paintWhenSeen(element: Element, paint: () => void): () => void {
  let near = false;
  let stale = true;
  const run = () => {
    if (!near || !stale) return;
    stale = false;
    paint();
  };
  new IntersectionObserver(
    (entries) => {
      near = entries[entries.length - 1].isIntersecting;
      run();
    },
    { rootMargin: '500px' },
  ).observe(element);
  const again = () => {
    stale = true;
    run();
  };
  let size = '';
  new ResizeObserver(([entry]) => {
    const now = `${Math.round(entry.contentRect.width)} ${Math.round(entry.contentRect.height)}`;
    if (now === size) return;
    size = now;
    again();
  }).observe(element);
  return again;
}
