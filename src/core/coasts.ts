/**
 * The coasts. Every one is invented: a few soft shapes say roughly where land is,
 * and the generator in terrain.ts does the rest from the seed.
 */
import { createRandom, hashText } from './random.ts';

/** Width and height of the generated square, kilometres. */
export const DOMAIN_KM = 16;

export interface Land {
  /** Centre, kilometres from the north-west corner. */
  x: number;
  y: number;
  /** Half lengths of the ellipse, kilometres. */
  rx: number;
  ry: number;
  /** Clockwise turn in degrees. */
  turn: number;
  /** How strongly this part is lifted, 1 is normal. */
  uplift: number;
}

export interface Bar {
  from: [number, number];
  to: [number, number];
  /** How far the bar bends sideways, kilometres. */
  bend: number;
  /** Half width where the sand meets the water, kilometres. */
  half: number;
  /** Height of the crest above the sea, metres. */
  crest: number;
}

export interface Coast {
  id: string;
  name: string;
  /** One plain sentence for the picker and for screen readers. */
  about: string;
  seed: number;
  lands: Land[];
  /** Highest ground, metres above the sea. */
  peak: number;
  /** How far the sea has risen into the valleys, metres. */
  drowned: number;
  /** Sea depth far from land, metres. */
  deep: number;
  bar?: Bar;
  /** Hollows dug below their surroundings: a loch or a corrie. */
  hollows?: { x: number; y: number; r: number; depth: number }[];
  /** Strength of small reefs in shallow water, 0 to 1. */
  reefs: number;
  /** The window shown first: centre and width in kilometres. */
  view: { x: number; y: number; w: number };
}

export const NAMED_COASTS: Coast[] = [
  {
    id: 'orrin',
    name: 'Orrin Isle',
    about: 'An island tied to the shore by a bar of sand. That bar is a tombolo.',
    seed: 7219,
    lands: [
      { x: 9.8, y: 5.6, rx: 2.9, ry: 2.2, turn: -24, uplift: 1.15 },
      { x: 3.1, y: 13.0, rx: 4.6, ry: 3.1, turn: -30, uplift: 1 },
      { x: 0.6, y: 9.4, rx: 2.2, ry: 3.6, turn: 10, uplift: 0.8 },
    ],
    peak: 318,
    drowned: 26,
    deep: 95,
    bar: { from: [8.3, 7.4], to: [5.7, 10.9], bend: 0.42, half: 0.13, crest: 7 },
    reefs: 0.55,
    view: { x: 8.2, y: 7.6, w: 7.8 },
  },
  {
    id: 'vennick',
    name: 'Vennick Head',
    about: 'A long headland with steep sides and a dark loch near the top.',
    seed: 4408,
    lands: [
      { x: 2.4, y: 7.6, rx: 4.4, ry: 4.6, turn: 0, uplift: 0.9 },
      { x: 8.2, y: 7.4, rx: 4.6, ry: 1.75, turn: -14, uplift: 1.25 },
    ],
    peak: 412,
    drowned: 14,
    deep: 120,
    hollows: [{ x: 8.3, y: 7.3, r: 0.7, depth: 150 }],
    reefs: 0.4,
    view: { x: 9.2, y: 7.2, w: 7 },
  },
  {
    id: 'morrow',
    name: 'Morrow Sound',
    about: 'A drowned valley. The sea runs inland along every old river bed.',
    seed: 1932,
    lands: [
      { x: 4.2, y: 4.4, rx: 5.2, ry: 4.4, turn: 20, uplift: 1 },
      { x: 11.8, y: 10.6, rx: 4.9, ry: 4.8, turn: -30, uplift: 1.1 },
    ],
    peak: 365,
    drowned: 74,
    deep: 90,
    reefs: 0.3,
    view: { x: 7.9, y: 7.6, w: 8 },
  },
  {
    id: 'ketter',
    name: 'Ketter Skerries',
    about: 'A scatter of low islands, with many rocks too small to cut.',
    seed: 8126,
    lands: [
      { x: 5.4, y: 5.6, rx: 2.5, ry: 1.7, turn: 30, uplift: 1 },
      { x: 10.4, y: 6.4, rx: 2.3, ry: 1.9, turn: -20, uplift: 1.1 },
      { x: 7.6, y: 10.6, rx: 2.9, ry: 1.7, turn: 8, uplift: 1.05 },
      { x: 12.6, y: 11.4, rx: 1.5, ry: 1.2, turn: 0, uplift: 0.8 },
    ],
    peak: 168,
    drowned: 48,
    deep: 70,
    reefs: 1,
    view: { x: 8.4, y: 8.0, w: 8 },
  },
];

const FIRST = ['Hask', 'Tarrow', 'Brenn', 'Ulver', 'Corrin', 'Selk', 'Marrow', 'Fenna', 'Stour', 'Garrick', 'Wend', 'Olla'];
const LAST = ['Ness', 'Bay', 'Holm', 'Point', 'Haven', 'Reach', 'Sound', 'Isle'];

/** A coast made up from a number alone. */
export function coastFromNumber(number: number): Coast {
  const random = createRandom(hashText(`coast ${number}`));
  const between = (a: number, b: number) => a + (b - a) * random();
  const count = 2 + Math.floor(random() * 3);
  const lands: Land[] = [];
  for (let i = 0; i < count; i++) {
    const main = i === 0;
    const angle = random() * Math.PI * 2;
    const reach = main ? between(0, 1.4) : between(2.6, 5.4);
    lands.push({
      x: 8 + Math.cos(angle) * reach,
      y: 8 + Math.sin(angle) * reach,
      rx: main ? between(2.4, 4) : between(1.1, 3),
      ry: main ? between(1.7, 3) : between(0.9, 2.2),
      turn: between(-90, 90),
      uplift: between(0.8, 1.2),
    });
  }
  const name = `${FIRST[Math.floor(random() * FIRST.length)]} ${LAST[Math.floor(random() * LAST.length)]}`;
  return {
    id: `n${number}`,
    name,
    about: `Coast number ${number}, made up from that number alone.`,
    seed: hashText(`terrain ${number}`),
    lands,
    peak: Math.round(between(170, 420)),
    drowned: Math.round(between(12, 60)),
    deep: Math.round(between(70, 120)),
    reefs: between(0.2, 0.8),
    view: { x: lands[0].x, y: lands[0].y, w: 7 },
  };
}

export const MAX_COAST_NUMBER = 99999;

/** Reads a coast from the address bar. Anything unknown gives null. */
export function findCoast(id: string): Coast | null {
  const named = NAMED_COASTS.find((coast) => coast.id === id);
  if (named) return named;
  const match = /^n([1-9]\d{0,4})$/.exec(id);
  return match ? coastFromNumber(Number(match[1])) : null;
}
