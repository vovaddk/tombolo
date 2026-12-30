import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Order } from '../src/app/messages.ts';
import { Store } from '../src/app/store.ts';
import { findCoast } from '../src/core/coasts.ts';
import { DEFAULT_CONFIG } from '../src/core/config.ts';
import { makePlan } from '../src/core/plan.ts';
import { makeTerrain } from '../src/core/terrain.ts';

const orders: Order[] = [];
let answer: (data: unknown) => void;

class FakeWorker {
  addEventListener(kind: string, listener: (event: { data: unknown }) => void): void {
    if (kind === 'message') answer = (data) => listener({ data });
  }
  postMessage(order: Order): void {
    orders.push(order);
  }
}

const plan = makePlan(makeTerrain(findCoast(DEFAULT_CONFIG.coast)!), DEFAULT_CONFIG);
const done = (id: number) => answer({ id, kind: 'done', plan, chart: { coastId: 'orrin', km: 16, lines: [] } });

describe('the store', () => {
  beforeEach(() => {
    orders.length = 0;
    vi.stubGlobal('Worker', FakeWorker);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows plans during a drag, one order at a time, and ends on the last position', () => {
    const store = new Store('');
    let plans = 0;
    store.on('plan', () => plans++);
    store.start();
    for (const x of [7.8, 7.9, 8]) store.change({ x });
    expect(orders).toHaveLength(1);
    done(1);
    expect(plans).toBe(1);
    expect(orders).toHaveLength(2);
    expect(orders[1].config.x).toBe(8);
    expect(store.waiting).toBe(true);
    done(2);
    expect(store.waiting).toBe(false);
    expect(orders).toHaveLength(2);
  });

  it('does not wait for a coast that nobody wants any more', () => {
    const store = new Store('');
    store.start();
    store.change({ coast: 'ketter' });
    expect(orders.map((order) => order.config.coast)).toEqual(['orrin', 'ketter']);
    done(1);
    expect(store.state.plan).toBeNull();
    done(2);
    expect(store.state.plan).not.toBeNull();
  });

  it('gives the first map the plain address and every other map its own', () => {
    const store = new Store('');
    expect(store.address()).toBe('');
    store.start();
    store.change({ step: 20 });
    const again = new Store(store.address());
    expect(again.state.config).toEqual(store.state.config);
  });

  it('recovers when a plan could not be made', () => {
    const store = new Store('');
    let failed = 0;
    store.on('failed', () => failed++);
    store.start();
    answer({ id: 1, kind: 'failed', reason: 'test' });
    expect(failed).toBe(1);
    store.change({ step: 20 });
    done(2);
    expect(store.waiting).toBe(false);
  });
});
