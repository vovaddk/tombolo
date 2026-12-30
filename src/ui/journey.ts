/** The picture behind the page: which part of the map is on screen follows from how far the page is scrolled. */
import { setBusy } from '../app/busy.ts';
import type { Store } from '../app/store.ts';
import { settled, standAt, type Part, type Stand } from '../core/travel.ts';
import { reducedMotion, type Label, type Mark, type Stage, type StageHost } from '../stage/types.ts';
import type { Room } from '../stage/view.ts';
import { $ } from './dom.ts';
import type { Lettering } from './names.ts';

const PICTURES = [
  'The wooden map from straight above',
  'The wooden map from the side and above',
  'The wooden map sawn open from west to east',
  'The sheets of the map lifted apart',
  'The pieces of the map laid flat on the boards they are cut from',
  'The wooden map from straight above',
];

export class Journey {
  private readonly canvas = $<HTMLCanvasElement>('model');
  private readonly places = [...document.querySelectorAll<HTMLElement>('.place')];
  private readonly poster = document.querySelector<HTMLElement>('.poster')!;
  private readonly store: Store;
  private readonly lettering: Lettering;
  private stage: Stage | null = null;
  private parts: Part[] = [];
  private stand: Stand = { index: 0, part: 0, pan: 0 };
  private saw = 0;
  private asked = 0;
  onLabels: (labels: Label[], mark: Mark | null) => void = () => {};

  constructor(store: Store, lettering: Lettering) {
    this.store = store;
    this.lettering = lettering;
    setBusy('stage', true);
    this.measure();
    addEventListener('scroll', () => this.follow(), { passive: true });
    const again = new ResizeObserver(() => {
      this.measure();
      this.stage?.arrange();
      this.move();
    });
    for (const place of this.places) again.observe(place);
    addEventListener('resize', () => this.follow());
    store.on('plan', ({ plan }) => {
      if (!plan) return;
      this.stage?.setPlan(plan);
      this.stage?.setSlice(this.saw);
    });
    store.on('sheet', ({ sheet }) => this.stage?.setSheet(sheet));
    this.move();
  }

  /** The heavy code comes after the first screen is on the page. */
  async open(): Promise<void> {
    const host: StageHost = {
      canvas: this.canvas,
      rooms: () => this.rooms(),
      onFrame: (labels, mark) => {
        if (this.canvas.dataset.on !== 'yes') {
          this.canvas.dataset.on = 'yes';
          this.poster.classList.add('gone');
        }
        this.onLabels(labels, mark);
      },
      onPick: (sheet) => this.store.pin(sheet ?? this.store.pinnedSheet),
      onBusy: (busy) => setBusy('picture', busy),
    };
    this.canvas.hidden = false;
    try {
      const { WebglStage } = await import('../stage/scene.ts');
      this.stage = new WebglStage(host);
      this.canvas.addEventListener('webglcontextlost', () => this.still(host), { once: true });
    } catch {
      await this.still(host);
    }
    this.show();
    setBusy('stage', false);
  }

  /** Without WebGL, or when it breaks down: drawings of the same places on a fresh canvas. */
  private async still(host: StageHost): Promise<void> {
    const { CanvasStage } = await import('../stage/flat.ts');
    try {
      this.stage?.dispose();
    } catch {
      // A lost context has nothing left to give back.
    }
    const fresh = host.canvas.cloneNode() as HTMLCanvasElement;
    host.canvas.replaceWith(fresh);
    host.canvas = fresh;
    this.stage = new CanvasStage(host);
    this.show();
  }

  private show(): void {
    const { plan, sheet } = this.store.state;
    if (!this.stage) return;
    this.stage.travel(this.stand);
    if (plan) this.stage.setPlan(plan);
    this.stage.setSlice(this.saw);
    this.stage.setSheet(sheet);
  }

  setSaw(millimetres: number): void {
    this.saw = millimetres;
    this.stage?.setSlice(millimetres);
  }

  turnBy(radians: number): void {
    this.stage?.turnBy(radians);
  }

  private measure(): void {
    this.parts = this.places.map((place) => ({ top: place.offsetTop, height: place.offsetHeight }));
  }

  private rooms(): Room[] {
    return this.places.map((place) => {
      const outer = place.getBoundingClientRect();
      const box = place.querySelector('.view')?.getBoundingClientRect() ?? outer;
      return { x: box.left, y: box.top - outer.top, w: box.width, h: box.height };
    });
  }

  private follow(): void {
    if (this.asked) return;
    this.asked = requestAnimationFrame(() => {
      this.asked = 0;
      this.move();
    });
  }

  private move(): void {
    const exact = standAt(this.parts, innerHeight, scrollY);
    const stand = reducedMotion() ? settled(exact) : exact;
    this.stand = stand;
    this.stage?.travel(stand);
    this.canvas.setAttribute('aria-label', PICTURES[stand.index + Math.round(stand.part)]);
    this.lettering.travel(stand.index > 0 ? 1 : stand.part, scrollY);
    // Words fade while the map moves under them.
    this.places.forEach((place, i) => {
      const away = i === stand.index ? stand.part : i === stand.index + 1 ? 1 - stand.part : 0;
      const seen = Math.min(1, Math.max(0, (0.3 - away) / 0.24));
      place.style.setProperty('--seen', seen.toFixed(3));
    });
  }
}
