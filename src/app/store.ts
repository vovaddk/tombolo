/** What is shown now. Parts of the page listen for the changes they care about. */
import type { Chart } from '../core/chart.ts';
import { DEFAULT_CONFIG, fromQuery, settle, toQuery, type Config } from '../core/config.ts';
import { figures, type Figures, type Plan } from '../core/plan.ts';
import type { Answer, Order } from './messages.ts';

export interface State {
  config: Config;
  plan: Plan | null;
  figures: Figures | null;
  chart: Chart | null;
  /** Index of the sheet lying on top, or null. */
  sheet: number | null;
}

type Listener = (state: State) => void;
type Topic = 'config' | 'plan' | 'sheet' | 'progress' | 'failed';

export class Store {
  readonly state: State;
  progress = 0;
  private readonly listeners = new Map<Topic, Listener[]>();
  private worker: Worker | null = null;
  private order = 0;
  private answered = 0;
  private sentCoast = '';
  /** The map changed again while the last order was being worked on. */
  private behind = false;
  /** A pinned sheet stays out; pointing at another one shows that one for the time being. */
  private pinned: number | null = null;
  private pointed: number | null = null;

  constructor(query: string) {
    this.state = { config: fromQuery(query), plan: null, figures: null, chart: null, sheet: null };
  }

  on(topic: Topic, listener: Listener): void {
    const list = this.listeners.get(topic) ?? [];
    list.push(listener);
    this.listeners.set(topic, list);
  }

  private tell(topic: Topic): void {
    for (const listener of this.listeners.get(topic) ?? []) listener(this.state);
  }

  get waiting(): boolean {
    return this.answered !== this.order;
  }

  start(): void {
    this.tell('config');
    this.send();
  }

  change(part: Partial<Config>): void {
    this.replace(settle({ ...this.state.config, ...part }));
  }

  replace(config: Config): void {
    if (toQuery(config) === toQuery(this.state.config)) {
      this.tell('config');
      return;
    }
    this.state.config = config;
    this.tell('config');
    this.send();
  }

  /**
   * One order at a time for the same coast. A frame that is dragged changes faster than plans can be
   * made; if each change replaced the order before it, no plan would arrive until the hand stops.
   */
  private send(): void {
    if (this.waiting && this.sentCoast === this.state.config.coast) {
      this.behind = true;
      return;
    }
    this.behind = false;
    this.sentCoast = this.state.config.coast;
    if (!this.worker) {
      this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      this.worker.addEventListener('message', (event: MessageEvent<Answer>) => this.receive(event.data));
      this.worker.addEventListener('error', () => this.fail());
    }
    this.progress = 0;
    const order: Order = { id: ++this.order, config: this.state.config };
    this.worker.postMessage(order);
    this.tell('progress');
  }

  private receive(answer: Answer): void {
    if (answer.id !== this.order) return;
    if (answer.kind === 'progress') {
      this.progress = answer.part;
      this.tell('progress');
      return;
    }
    if (answer.kind === 'failed') {
      this.fail();
      return;
    }
    this.answered = answer.id;
    this.progress = 1;
    const { state } = this;
    const levels = (plan: Plan | null) => plan?.sheets.map((sheet) => sheet.level).join();
    if (levels(answer.plan) !== levels(state.plan)) {
      this.pinned = null;
      this.pointed = null;
      state.sheet = null;
    }
    state.plan = answer.plan;
    state.figures = figures(answer.plan);
    state.chart = answer.chart;
    this.tell('plan');
    if (this.behind) this.send();
    else this.tell('progress');
  }

  private fail(): void {
    this.behind = false;
    this.answered = this.order;
    this.progress = 1;
    this.tell('failed');
    this.tell('progress');
  }

  point(sheet: number | null): void {
    this.pointed = sheet;
    this.show();
  }

  pin(sheet: number | null): void {
    this.pinned = this.pinned === sheet ? null : sheet;
    this.pointed = null;
    this.show();
  }

  get pinnedSheet(): number | null {
    return this.pinned;
  }

  private show(): void {
    this.state.sheet = this.pointed ?? this.pinned;
    this.tell('sheet');
  }

  /** Address of this map. The plain address stands for the first map. */
  address(): string {
    const query = toQuery(this.state.config);
    return query === toQuery(DEFAULT_CONFIG) ? '' : `?${query}`;
  }
}
