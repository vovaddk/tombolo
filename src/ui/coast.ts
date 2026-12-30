/** Choosing: the coasts, the chart with its frame, and the settings of the map. */
import type { Store } from '../app/store.ts';
import { DOMAIN_KM, MAX_COAST_NUMBER, NAMED_COASTS, findCoast } from '../core/coasts.ts';
import { LEAST_AREAS, MOST_SHEETS, SCALES, SEA_LAYERS, STEPS, THICKNESSES, WOOD_SETS, configFor, widthLimits, type Config } from '../core/config.ts';
import { advice, plain, steepness, thousands } from '../core/spec.ts';
import { paintWhenSeen, prepare } from '../draw/canvas.ts';
import { drawChart } from '../draw/chart.ts';
import { SIGN_IDS, drawSign } from '../draw/signs.ts';
import { $, choices, make } from './dom.ts';

function setUpCoasts(store: Store): void {
  const box = $('coasts');
  const inputs = NAMED_COASTS.map((coast) => {
    const label = make('label');
    const input = make('input', 'quiet');
    input.type = 'radio';
    input.name = 'coast';
    input.value = coast.id;
    label.append(input, make('span', '', coast.name));
    box.append(label);
    return input;
  });
  const another = make('button', 'another', 'Another coast');
  another.type = 'button';
  box.append(another);

  box.addEventListener('change', (event) => {
    const coast = findCoast((event.target as HTMLInputElement).value);
    if (coast) store.replace(configFor(coast, store.state.config));
  });
  another.addEventListener('click', () => {
    const coast = findCoast(`n${1 + Math.floor(Math.random() * MAX_COAST_NUMBER)}`);
    if (coast) store.replace(configFor(coast, store.state.config));
  });
  const about = $('about');
  store.on('config', ({ config }) => {
    for (const input of inputs) input.checked = input.value === config.coast;
    const coast = findCoast(config.coast);
    const made = coast && !NAMED_COASTS.includes(coast);
    about.textContent = !coast ? '' : made ? `${coast.name}. ${coast.about}` : coast.about;
    another.classList.toggle('on', Boolean(made));
  });
}

function setUpChart(store: Store): void {
  const box = $('chart');
  const canvas = box.querySelector('canvas')!;
  const frame = $<HTMLButtonElement>('window');
  const corner = $('corner');
  const ground = $<HTMLInputElement>('ground');
  const out = $<HTMLOutputElement>('ground-out');

  const repaint = paintWhenSeen(canvas, () => {
    const { chart } = store.state;
    const context = prepare(canvas);
    if (context && chart) drawChart(context, chart, canvas.clientWidth);
  });
  let shown = '';
  store.on('plan', ({ chart }) => {
    if (!chart || chart.coastId === shown) return;
    shown = chart.coastId;
    repaint();
  });

  store.on('config', ({ config }) => {
    const { x, y, w, scale } = config;
    const part = (km: number) => `${(km / DOMAIN_KM) * 100}%`;
    frame.style.left = part(x - w / 2);
    frame.style.top = part(y - w / 2);
    frame.style.width = part(w);
    frame.style.height = part(w);
    frame.setAttribute('aria-label', `Map frame, ${plain(w)} km wide, centre ${plain(x)} km east and ${plain(y)} km south`);
    const { min, max } = widthLimits(scale);
    ground.min = String(min);
    ground.max = String(max);
    ground.value = String(w);
    out.textContent = `${plain(w)} km across`;
    ground.setAttribute('aria-valuetext', out.textContent);
  });
  ground.addEventListener('input', () => store.change({ w: Number(ground.value) }));

  /** Position in kilometres on the chart. */
  const spot = (event: PointerEvent): [number, number] => {
    const area = canvas.getBoundingClientRect();
    return [((event.clientX - area.left) / area.width) * DOMAIN_KM, ((event.clientY - area.top) / area.height) * DOMAIN_KM];
  };
  let drag: { kind: 'move' | 'size'; dx: number; dy: number; start: Config } | null = null;
  let waiting: Partial<Config> | null = null;
  const later = (part: Partial<Config>) => {
    if (!waiting) {
      requestAnimationFrame(() => {
        const next = waiting;
        waiting = null;
        if (next) store.change(next);
      });
    }
    waiting = part;
  };
  frame.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const [x, y] = spot(event);
    const { config } = store.state;
    const kind = event.target === corner ? 'size' : 'move';
    drag = { kind, dx: config.x - x, dy: config.y - y, start: config };
    frame.setPointerCapture(event.pointerId);
  });
  frame.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const [x, y] = spot(event);
    if (drag.kind === 'move') {
      later({ x: x + drag.dx, y: y + drag.dy });
      return;
    }
    // The north-west corner stays where it is.
    const { start } = drag;
    const west = start.x - start.w / 2;
    const north = start.y - start.w / 2;
    const { min, max } = widthLimits(start.scale);
    const w = Math.min(max, DOMAIN_KM - west, DOMAIN_KM - north, Math.max(min, x - west, y - north));
    later({ w, x: west + w / 2, y: north + w / 2 });
  });
  const release = () => (drag = null);
  frame.addEventListener('pointerup', release);
  frame.addEventListener('pointercancel', release);
  canvas.addEventListener('click', (event) => {
    const [x, y] = spot(event as PointerEvent);
    store.change({ x, y });
  });
  frame.addEventListener('keydown', (event) => {
    const { config } = store.state;
    const by = event.shiftKey ? 1 : 0.2;
    const part = {
      ArrowLeft: { x: config.x - by },
      ArrowRight: { x: config.x + by },
      ArrowUp: { y: config.y - by },
      ArrowDown: { y: config.y + by },
      '+': { w: config.w + 0.4 },
      '=': { w: config.w + 0.4 },
      '-': { w: config.w - 0.4 },
    }[event.key];
    if (!part) return;
    event.preventDefault();
    store.change(part);
  });
}

function setUpSettings(store: Store): void {
  const signs = SIGN_IDS.map((id) => ({ id, svg: document.querySelector(`[data-sign="${id}"]`)! }));
  store.on('config', ({ config }) => {
    for (const { id, svg } of signs) drawSign(svg, id, config);
  });
  $('settings').addEventListener('submit', (event) => event.preventDefault());
  const add = (
    id: string,
    values: readonly (string | number)[],
    label: (value: never) => string,
    pick: (value: string) => Partial<Config>,
    read: (config: Config) => string | number,
  ) => {
    const set = choices(
      id,
      values.map((value) => ({ value: String(value), label: label(value as never) })),
      (value) => store.change(pick(value)),
    );
    store.on('config', ({ config }) => set(String(read(config))));
  };
  add(
    'scale',
    SCALES,
    (n: number) => `1:${thousands(n)}`,
    (v) => ({ scale: Number(v) }),
    (c) => c.scale,
  );
  add(
    'step',
    STEPS,
    (n: number) => `${n} m`,
    (v) => ({ step: Number(v) }),
    (c) => c.step,
  );
  add(
    'thickness',
    THICKNESSES,
    (n: number) => `${n} mm`,
    (v) => ({ thickness: Number(v) }),
    (c) => c.thickness,
  );
  add(
    'sea',
    SEA_LAYERS,
    (n: number) => (n === 0 ? 'None' : n === 1 ? '1 sheet' : `${n} sheets`),
    (v) => ({ sea: Number(v) }),
    (c) => c.sea,
  );
  add(
    'least',
    LEAST_AREAS,
    (n: number) => `${n} mm²`,
    (v) => ({ least: Number(v) }),
    (c) => c.least,
  );
  add(
    'woods',
    WOOD_SETS.map((set) => set.id),
    (id: string) => WOOD_SETS.find((set) => set.id === id)!.name,
    (v) => ({ woods: v }),
    (c) => c.woods,
  );
}

function setUpResult(store: Store): void {
  const note = $('step-note');
  store.on('plan', ({ plan, figures }) => {
    if (!plan || !figures) return;
    const words = steepness(figures.exaggeration);
    $('steepness').textContent = words;
    $('advice').textContent = advice(figures.exaggeration);
    const notes: string[] = [];
    if (plan.step !== plan.askedStep) notes.push(`A step of ${plan.askedStep} m would need more than ${MOST_SHEETS} sheets here, so we used ${plan.step} m.`);
    if (plan.highest < 0) notes.push('There is no land in this frame. Move it, or enjoy the sea floor.');
    note.textContent = notes.join(' ');
    note.hidden = notes.length === 0;
  });
}

export function setUpCoast(store: Store): void {
  setUpCoasts(store);
  setUpChart(store);
  setUpSettings(store);
  setUpResult(store);
}
