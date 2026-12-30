/** The menu: place names set on the map, and a few soundings between them. */
import type { State, Store } from '../app/store.ts';
import { INKS, alongShore, inkOn, placeNames, soundings, type Rect, type Wish } from '../core/names.ts';
import { lookOf } from '../core/palette.ts';
import type { Plan } from '../core/plan.ts';
import { $ } from './dom.ts';

/** The map is a little larger than the window, so that no edge shows. The same number is in styles.css. */
export const OVER = 1.03;
const SVG = 'http://www.w3.org/2000/svg';
/** Where each name would like to be: share of the climb, and place in the window. */
const WISHES: { at: Wish['at']; pull?: Wish['pull'] }[] = [
  { at: 1 },
  { at: 'sea', pull: { x: 0.3, y: 0.35 } },
  { at: 0.55 },
  { at: 0.2 },
  { at: 0 },
  { at: 'sea', pull: { x: 0.85, y: 0.85 } },
];
/** The name that follows the shore, when the shore allows it. */
const BENT = 1;
/** Names are looked for in this order: the summit has the least room. */
const ORDER = [0, 2, 3, 4, 5, 1];

export interface Lettering {
  /** How far the picture has left the first screen, 0 to 1, and pixels scrolled. */
  travel(gone: number, scrolled: number): void;
}

export function setUpNames(store: Store): Lettering {
  const section = $('top');
  const nav = $('names');
  const say = $('say-box');
  const depth = document.getElementById('soundings') as unknown as SVGSVGElement;
  const links = [...nav.querySelectorAll('a')];
  const words = links.map((link) => link.textContent ?? '');
  let drawn = '';

  const place = ({ plan }: State): void => {
    const width = section.clientWidth;
    const height = section.clientHeight;
    if (!plan || width === 0) return;
    const now = `${width} ${height} ${plan.coastId} ${plan.side} ${plan.step} ${store.address()}`;
    if (now === drawn) return;
    drawn = now;
    const across = Math.max(width, canvasHeight()) * OVER;
    const scale = across / plan.side;
    const dx = (width - across) / 2;
    const dy = (canvasHeight() - across) / 2;
    const view: Rect = { x: -dx / scale, y: -dy / scale, w: width / scale, h: height / scale };
    const place = (element: HTMLElement, spot: Rect) => {
      element.style.translate = `${spot.x * scale + dx}px ${spot.y * scale + dy}px`;
    };
    const stood = section.classList.contains('set') ? [] : links.map(corner);

    for (const [i, link] of links.entries()) {
      link.className = '';
      link.removeAttribute('aria-label');
      link.replaceChildren(words[i]);
    }
    say.classList.remove('plated');
    // Everything is measured first and moved afterwards.
    const size = (element: HTMLElement) => ({ w: element.offsetWidth / scale, h: element.offsetHeight / scale });
    const sizes = links.map(size);
    const tall = parseFloat(getComputedStyle(links[0]).fontSize) / scale;
    const [said] = placeNames(plan, view, [], [{ id: 'say', ...size(say), at: 'sea', pull: { x: 0.12, y: 0.9 } }]);
    if (said) {
      if (!plan.sheets[said.sheet].sea || said.dry > 0) {
        // Over land it stands on a plate, which needs a little more room.
        say.classList.add('plated');
        Object.assign(said, size(say));
        const edge = 12 / scale;
        said.x = Math.max(view.x + edge, Math.min(said.x, view.x + view.w - said.w - edge));
        said.y = Math.max(view.y + edge, Math.min(said.y, view.y + view.h - said.h - edge));
      }
      place(say, said);
    }
    const taken: Rect[] = said ? [said] : [];
    const bend = alongShore(plan, view, sizes[BENT].w * 1.02, tall, taken);
    if (bend) taken.push(bend.box);
    const wishes = ORDER.filter((i) => !(bend && i === BENT)).map((i): Wish => ({ id: String(i), ...sizes[i], ...WISHES[i] }));
    const spots = placeNames(plan, view, taken, wishes);
    const paint = (element: HTMLElement, sheet: number) => {
      const { face } = lookOf(plan.sheets, sheet);
      element.style.color = INKS[inkOn(face)];
      element.style.setProperty('--halo', face);
    };
    const lost = new Set(links.keys());
    for (const spot of spots) {
      const i = Number(spot.id);
      lost.delete(i);
      place(links[i], spot);
      paint(links[i], spot.sheet);
      taken.push(spot);
    }
    if (bend) {
      lost.delete(BENT);
      const link = links[BENT];
      const { box, points } = bend;
      place(link, box);
      paint(link, bend.sheet);
      link.classList.add('bent');
      link.setAttribute('aria-label', words[BENT]);
      link.replaceChildren(bentText(words[BENT], points, box, scale));
    }
    // A name without a place still has to be reachable: it stands above the sentence, clear of the others.
    const foot = said ?? { x: view.x + 16 / scale, y: view.y + view.h * 0.7, w: 0, h: 0 };
    for (const i of lost) {
      const spot = { ...sizes[i], x: foot.x, y: foot.y - sizes[i].h };
      for (let guard = 0; guard < 20; guard++) {
        const other = taken.find((r) => spot.x < r.x + r.w && r.x < spot.x + spot.w && spot.y < r.y + r.h - 0.01 && r.y + 0.01 < spot.y + spot.h);
        if (!other || other.y - spot.h < view.y) break;
        spot.y = other.y - spot.h;
      }
      links[i].className = 'spare';
      place(links[i], spot);
      taken.push(spot);
      links[i].style.color = '';
    }
    drawDepths(depth, plan, view, taken, scale, dx, dy);
    section.classList.add('set');
    // On a window of another shape the names have to move once. They fade in at the new place.
    if (stood.some((at, i) => i !== BENT && distance(at, corner(links[i])) > 6)) section.classList.add('moved');
  };

  const corner = (element: HTMLElement) => element.getBoundingClientRect();
  const distance = (a: DOMRect, b: DOMRect) => Math.hypot(a.x - b.x, a.y - b.y);
  const canvasHeight = () => $('model').clientHeight || section.clientHeight;
  // Reached with the keyboard between two places: go back to where the names can be seen.
  nav.addEventListener('focusin', () => {
    if (scrollY > 0) scrollTo({ top: 0, behavior: 'instant' });
  });
  store.on('plan', place);
  new ResizeObserver(() => place(store.state)).observe(section);
  void document.fonts.ready.then(() => {
    drawn = '';
    place(store.state);
  });

  return {
    travel(gone, scrolled) {
      // The lettering stays on the map while it starts to move, and fades. Once the next place is
      // reached it is back at home, above the window.
      const under = gone > 0 && gone < 1;
      const shown = String(Math.max(0, 1 - gone * 3.4));
      for (const element of [nav, say, depth]) {
        element.style.transform = under ? `translateY(${scrolled}px)` : '';
        element.style.opacity = under ? shown : '';
      }
      nav.style.pointerEvents = under && gone > 0.2 ? 'none' : '';
    },
  };
}

function bentText(text: string, points: number[], box: Rect, scale: number): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  const pad = 16;
  const w = box.w * scale;
  const h = box.h * scale;
  svg.setAttribute('width', String(w + pad * 2));
  svg.setAttribute('height', String(h + pad * 2));
  svg.setAttribute('viewBox', `${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`);
  let d = '';
  for (let i = 0; i < points.length; i += 2) d += `${i ? 'L' : 'M'}${((points[i] - box.x) * scale).toFixed(1)} ${((points[i + 1] - box.y) * scale).toFixed(1)}`;
  const touch = document.createElementNS(SVG, 'path');
  touch.setAttribute('d', d);
  touch.setAttribute('class', 'touch');
  const line = document.createElementNS(SVG, 'path');
  line.setAttribute('d', d);
  line.setAttribute('id', 'shore-line');
  line.setAttribute('fill', 'none');
  const letters = document.createElementNS(SVG, 'text');
  const along = document.createElementNS(SVG, 'textPath');
  along.setAttribute('href', '#shore-line');
  along.textContent = text;
  letters.append(along);
  svg.append(touch, line, letters);
  return svg;
}

function drawDepths(svg: SVGSVGElement, plan: Plan, view: Rect, taken: Rect[], scale: number, dx: number, dy: number): void {
  svg.replaceChildren(
    ...soundings(plan, view, taken, 118 / scale, 34 / scale).map(({ x, y, metres, sheet }) => {
      const text = document.createElementNS(SVG, 'text');
      text.setAttribute('x', (x * scale + dx).toFixed(1));
      text.setAttribute('y', (y * scale + dy).toFixed(1));
      text.setAttribute('fill', INKS[inkOn(lookOf(plan.sheets, sheet).face)]);
      text.textContent = String(Math.abs(metres));
      return text;
    }),
  );
}
