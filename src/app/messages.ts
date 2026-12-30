import type { Chart } from '../core/chart.ts';
import type { Config } from '../core/config.ts';
import type { Plan } from '../core/plan.ts';

export interface Order {
  id: number;
  config: Config;
}

export type Answer =
  { id: number; kind: 'progress'; part: number } | { id: number; kind: 'done'; plan: Plan; chart: Chart } | { id: number; kind: 'failed'; reason: string };
