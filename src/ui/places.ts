/** The words and controls beside the picture: the saw, the loose sheets, the boards and the title block. */
import type { Store } from '../app/store.ts';
import { findCoast } from '../core/coasts.ts';
import { STOCKS, type StockId } from '../core/config.ts';
import { cutFile } from '../core/cutfile.ts';
import { INKS, inkOn } from '../core/names.ts';
import { lookOf } from '../core/palette.ts';
import { levelName } from '../core/place.ts';
import type { Plan } from '../core/plan.ts';
import { WOODS } from '../core/rates.ts';
import { plain, thousands } from '../core/spec.ts';
import type { Label, Mark } from '../stage/types.ts';
import { $, choices, make } from './dom.ts';

/** The saw starts where the hill is highest. Returns what puts the measure of the missing top on the picture. */
export function setUpSaw(store: Store, saw: (millimetres: number) => void): (mark: Mark | null) => void {
  const slider = $<HTMLInputElement>('slice');
  const out = $<HTMLOutputElement>('slice-out');
  const section = $('lost');
  const box = $('mark');
  const value = $('mark-value');
  const text = box.querySelector('p')!;
  const lines = box.querySelectorAll('path');
  let map = '';
  /** The row of the summit itself, which may lie between two stops of the slider. */
  let summit: number | null = null;
  let missing = '';
  const tell = () => slider.setAttribute('aria-valuetext', `${out.textContent}${missing && `, ${missing} missing at the highest point`}`);
  const show = () => {
    const { plan, config } = store.state;
    if (!plan) return;
    const part = summit ?? Number(slider.value) / 100;
    out.textContent = `${plain(part * config.w)} km from the north edge`;
    tell();
    saw(part * plan.side);
  };
  slider.addEventListener('input', () => {
    summit = null;
    show();
  });
  store.on('plan', ({ plan }) => {
    if (!plan) return;
    const now = `${plan.coastId} ${plan.side} ${store.state.config.x} ${store.state.config.y}`;
    if (now !== map) {
      map = now;
      const n = Math.round(Math.sqrt(plan.ground.length));
      summit = Math.floor(plan.ground.indexOf(plan.highest) / n) / (n - 1);
      slider.value = String(Math.round(summit * 100));
    }
    show();
    const rocks = plan.scraps.rocks + plan.scraps.tops;
    $('rocks').hidden = rocks === 0;
  });

  return (mark) => {
    box.hidden = !mark;
    const words = mark ? `${plain(mark.metres, 0)} m` : '';
    if (words !== missing) {
      missing = words;
      if (mark) value.textContent = words;
      tell();
    }
    if (!mark) return;
    const top = section.getBoundingClientRect().top;
    const { summit: from, clear } = mark;
    const [high, low] = [mark.high - top, mark.low - top];
    // The measure stands beside the hill: a line from the summit, a line from the wood, and the distance between them.
    const side = clear < from ? -1 : 1;
    const at = clear + side * 14;
    const path = `M${from + side * 3} ${high}H${at + side * 5}M${clear} ${low}H${at + side * 5}M${at} ${low}V${high - 12}`;
    for (const line of lines) line.setAttribute('d', path);
    const { offsetWidth, offsetHeight } = text;
    const x = Math.max(8, Math.min(side > 0 ? at - 6 : at + 6 - offsetWidth, section.clientWidth - offsetWidth - 8));
    text.style.translate = `${x.toFixed(1)}px ${(high - 12 - offsetHeight).toFixed(1)}px`;
  };
}

export interface Heights {
  move(labels: Label[]): void;
}

const NOTE = 'The number beside a sheet is the height in metres where its edge runs.';

export function setUpLift(store: Store, turnBy: (radians: number) => void): Heights {
  const box = $('heights');
  const section = $('lift');
  const note = $('sheet-note');
  let buttons: HTMLButtonElement[] = [];
  let levels = '';

  box.addEventListener('click', (event) => {
    const button = (event.target as Element).closest('button');
    if (button) store.pin(Number(button.dataset.sheet));
  });
  store.on('plan', ({ plan }) => {
    if (!plan) return;
    const now = plan.sheets.map((sheet) => sheet.level).join();
    if (now === levels) return;
    levels = now;
    buttons = plan.sheets.map((sheet, i) => {
      const button = make('button', '', sheet.level === null ? 'Base' : levelName(sheet.level));
      button.type = 'button';
      button.dataset.sheet = String(i);
      button.setAttribute('aria-pressed', 'false');
      return button;
    });
    // From the highest down, as they stand in the picture.
    box.replaceChildren(...[...buttons].reverse());
  });
  const tell = () => {
    const { plan, sheet } = store.state;
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === store.pinnedSheet)));
    note.textContent = plan && sheet !== null ? sheetWords(plan, sheet) : NOTE;
  };
  store.on('sheet', tell);
  store.on('plan', tell);
  $('turn-left').addEventListener('click', () => turnBy(-Math.PI / 8));
  $('turn-right').addEventListener('click', () => turnBy(Math.PI / 8));

  return {
    move(labels) {
      box.classList.toggle('on', labels.length > 0);
      if (labels.length === 0) return;
      const top = section.getBoundingClientRect().top;
      const right = section.clientWidth;
      // Numbers that would lie on each other move apart, from the lowest up.
      let floor = Infinity;
      for (const { sheet, x, y: wanted, strength } of labels) {
        const y = Math.min(wanted, floor - 27);
        floor = y;
        const button = buttons[sheet];
        if (!button) continue;
        button.style.transform = `translate(${Math.min(x + 10, right - 64).toFixed(1)}px, ${(y - top).toFixed(1)}px) translateY(-50%)`;
        button.style.opacity = String(strength);
      }
    },
  };
}

export function sheetWords(plan: Plan, index: number): string {
  const { level, wood, pieces, length } = plan.sheets[index];
  const what = level === null ? 'The base board' : level < 0 ? `${levelName(level)} m, under the sea` : level === 0 ? 'The shore, 0 m' : `${level} m`;
  const count = pieces.length === 1 ? 'one piece' : `${pieces.length} pieces`;
  return `${what}: ${WOODS[wood].name}, ${count}, ${plain(length / 1000)} m of cutting.`;
}

export function setUpCut(store: Store): void {
  const set = choices(
    'stock',
    STOCKS.map(({ id, w, h }) => ({ value: id, label: `${w} × ${h} mm` })),
    (value) => store.change({ stock: value as StockId }),
  );
  const grain = $<HTMLInputElement>('grain');
  grain.addEventListener('change', () => store.change({ grain: grain.checked }));
  store.on('config', ({ config }) => (grain.checked = config.grain));
  // The base board may need a larger board than the one asked for.
  store.on('plan', ({ plan, config }) => {
    if (!plan) return;
    set(STOCKS.find((stock) => stock.w === plan.stockSize.w && stock.h === plan.stockSize.h)?.id ?? config.stock);
  });
  $('download').addEventListener('click', () => {
    const { plan, config } = store.state;
    if (!plan) return;
    const address = URL.createObjectURL(
      new Blob([cutFile(plan, `Tombolo: ${findCoast(config.coast)?.name ?? ''}, 1:${plan.scale}`)], { type: 'image/svg+xml' }),
    );
    const link = make('a');
    link.href = address;
    link.download = `tombolo-${config.coast}-1-${plan.scale}.svg`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(address), 10_000);
  });
}

const SVG = 'http://www.w3.org/2000/svg';

/** Scale bar with round kilometres, as wide as it is on the map itself when the block is that wide. */
function drawBar(svg: Element, scale: number): void {
  const span = [1, 2, 4, 5, 10].filter((km) => (km * 1e6) / scale <= 150).pop() ?? 1;
  const width = 300;
  const cells = 4;
  const parts: Element[] = [];
  const add = (tag: string, attributes: Record<string, string | number>, text = '') => {
    const element = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
    element.textContent = text;
    parts.push(element);
  };
  for (let i = 0; i < cells; i++) add('rect', { x: 1 + (i * width) / cells, y: 1, width: width / cells, height: 7, class: i % 2 ? 'open' : 'full' });
  add('text', { x: 0, y: 28 }, '0');
  add('text', { x: 1 + width / 2, y: 28, 'text-anchor': 'middle' }, String(span / 2));
  add('text', { x: width + 14, y: 28, 'text-anchor': 'end' }, `${span} km`);
  svg.replaceChildren(...parts);
  svg.setAttribute('aria-label', `Scale bar: ${span} km on the ground is ${thousands((span * 1e6) / scale)} mm on the map`);
}

export function setUpBlock(store: Store): void {
  const key = $('key');
  const bar = document.querySelector('#bar')!;
  store.on('plan', ({ plan }) => {
    if (!plan) return;
    drawBar(bar, plan.scale);
    key.replaceChildren(
      ...plan.sheets.map((sheet, i) => {
        const { face } = lookOf(plan.sheets, i);
        const item = make('li', '', sheet.level === null ? 'Base' : levelName(sheet.level));
        item.style.background = face;
        item.style.color = INKS[inkOn(face)];
        return item;
      }),
    );
  });
}
