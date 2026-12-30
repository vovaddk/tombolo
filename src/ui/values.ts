/** Numbers in the text. Each element with data-v shows one of these. */
import type { State } from '../app/store.ts';
import { findCoast } from '../core/coasts.ts';
import { WOOD_SETS, type Config } from '../core/config.ts';
import { WINDOW_NODES, type Figures, type Plan } from '../core/plan.ts';
import { minutes, plain, thousands } from '../core/spec.ts';

export function valuesOf(config: Config, plan: Plan, figures: Figures): Record<string, string> {
  const { price } = figures;
  return {
    name: findCoast(config.coast)?.name ?? '',
    scale: thousands(plan.scale),
    side: plain(plan.side, 0),
    sheets: String(plan.sheets.length),
    height: plain(figures.height),
    weight: plain(figures.weight, figures.weight < 0.095 ? 2 : 1),
    step: String(plan.step),
    cut: plain(figures.cut, 0),
    pieces: String(figures.pieces),
    machine: minutes(figures.machine),
    hand: minutes(figures.hand),
    used: plain(figures.used * 100, 0),
    lostMean: plain(figures.lostMean, 0),
    scraps: String(plan.scraps.rocks + plan.scraps.tops),
    spacing: plain((config.w * 1000) / (WINDOW_NODES - 1), 0),
    points: thousands(plan.points.after),
    woodLine: `${plan.stocks.length} ${plan.stocks.length === 1 ? 'board' : 'boards'} ${plan.thickness} mm thick`,
    woods: (WOOD_SETS.find((set) => set.id === config.woods)?.name ?? '').toLowerCase(),
    least: String(config.least),
    total: thousands(price.total),
    wood: thousands(price.wood),
    laser: thousands(price.machine),
    handPrice: thousands(price.hand),
    drawing: thousands(price.drawing),
  };
}

export function showValues({ plan, figures, config }: State): void {
  if (!plan || !figures) return;
  const values = valuesOf(config, plan, figures);
  for (const element of document.querySelectorAll<HTMLElement>('[data-v]')) {
    const text = values[element.dataset.v!];
    if (text !== undefined && element.textContent !== text) element.textContent = text;
  }
}
