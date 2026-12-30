/** Makes terrain and plans off the main thread. Only the newest order matters: older ones are dropped. */
import { makeChart, type Chart } from '../core/chart.ts';
import { findCoast } from '../core/coasts.ts';
import type { Config } from '../core/config.ts';
import { makePlan } from '../core/plan.ts';
import { terrainSteps, type Terrain } from '../core/terrain.ts';
import type { Answer, Order } from './messages.ts';

const KEEP = 5;
const made = new Map<string, { terrain: Terrain; chart: Chart }>();
let newest = 0;

const send = (answer: Answer) => postMessage(answer);

/** Lets waiting messages in, so that a stale job notices that it is stale. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve));

async function land(id: number, config: Config) {
  const known = made.get(config.coast);
  if (known) return known;
  const coast = findCoast(config.coast);
  if (!coast) throw new Error(`No coast called ${config.coast}`);
  const steps = terrainSteps(coast);
  for (;;) {
    const next = steps.next();
    if (next.done) {
      const fresh = { terrain: next.value, chart: makeChart(next.value) };
      made.set(coast.id, fresh);
      if (made.size > KEEP) made.delete(made.keys().next().value!);
      return fresh;
    }
    send({ id, kind: 'progress', part: next.value });
    await breathe();
    if (id !== newest) return null;
  }
}

addEventListener('message', async (event: MessageEvent<Order>) => {
  const { id, config } = event.data;
  newest = id;
  await breathe();
  if (id !== newest) return;
  try {
    const ground = await land(id, config);
    if (!ground) return;
    send({ id, kind: 'done', plan: makePlan(ground.terrain, config), chart: ground.chart });
  } catch (error) {
    send({ id, kind: 'failed', reason: error instanceof Error ? error.message : String(error) });
  }
});
