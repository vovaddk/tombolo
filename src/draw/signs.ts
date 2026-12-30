/** The small symbols beside the settings, drawn from the settings themselves like the legend of a chart. */
import type { Config } from '../core/config.ts';
import { WOOD_SETS } from '../core/config.ts';
import { WOOD_LOOKS, shade } from '../core/palette.ts';

const WIDE = 92;
const HIGH = 36;
const BIRCH = WOOD_LOOKS.birch;
const DYED = WOOD_LOOKS.dyed;

const box = (x: number, y: number, w: number, h: number, fill: string, line = ''): string =>
  `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}"${line && ` stroke="${line}"`}/>`;

/** One kilometre at this scale, longest at 1:10 000. */
export const kilometre = (scale: number): number => (WIDE - 2) * (10_000 / scale);

/** Sheets in a hill of 120 metres. */
export const sheetsInHill = (step: number): number => Math.round(120 / step);

function scale({ scale: n }: Config): string {
  const part = kilometre(n) / 4;
  const left = WIDE / 2 - 2 * part;
  const cells = [0, 1, 2, 3].map((i) => box(left + i * part, 23, part, 7, i % 2 ? 'none' : 'currentColor', 'currentColor'));
  return `<text x="${WIDE / 2}" y="15" text-anchor="middle">1 km</text>${cells.join('')}`;
}

/** The same hill in every drawing, cut into more or fewer sheets. */
function step({ step: metres }: Config): string {
  const count = sheetsInHill(metres);
  const tall = 30 / count;
  return Array.from({ length: count }, (_, i) => {
    const width = 86 * (1 - (0.85 * i) / count);
    return box((WIDE - width) / 2 - 8 * (i / count), 33 - (i + 1) * tall, width, tall, BIRCH.face, BIRCH.burnt);
  }).join('');
}

function thickness({ thickness: mm }: Config): string {
  const tall = mm * 4;
  const y = (HIGH - tall) / 2;
  const [low, high] = [y + tall, y];
  return `${box(1, y, 70, tall, BIRCH.face, BIRCH.burnt)}<path d="M76 ${high}h12M76 ${low}h12M82 ${high}V${low}" fill="none" stroke="currentColor" stroke-width="1.5"/>`;
}

function woods({ woods: id }: Config): string {
  const { land } = WOOD_SETS.find((set) => set.id === id)!;
  const part = (WIDE - 2) / land.length;
  return land.map((wood, i) => box(1 + i * part, 6, part, 24, WOOD_LOOKS[wood].face, WOOD_LOOKS[wood].burnt)).join('');
}

/** The shore lies on top; every sheet of sea floor reaches further out and is a deeper blue. */
function sea({ sea: count }: Config): string {
  const left = (WIDE - 53 - 12 * count) / 2;
  const sheets = Array.from({ length: count }, (_, i) =>
    box(left + 12 * (count - 1 - i), 11 + 8 * i, 53 + 12 * (i + 1), 8, shade(DYED.face, 1.3 - 0.2 * i), '#0c1c2a'),
  );
  return box(left + 12 * count, 3, 53, 8, BIRCH.face, BIRCH.burnt) + sheets.join('');
}

/** An islet of exactly this area, two pixels to the millimetre. */
function least({ least: area }: Config): string {
  const size = Math.sqrt(area / 0.744) * 2;
  return `<path transform="translate(${WIDE / 2} ${HIGH / 2}) scale(${size.toFixed(2)})" d="M-.5 .06C-.52-.2-.3-.42-.06-.4S.18-.5 .36-.36.52-.02 .46 .16.2 .3 .06 .42-.48 .3-.5 .06Z" fill="${BIRCH.face}" stroke="${BIRCH.burnt}" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
}

const SIGNS = { scale, step, thickness, woods, sea, least };
export type SignId = keyof typeof SIGNS;
export const SIGN_IDS = Object.keys(SIGNS) as SignId[];

export function drawSign(svg: Element, id: SignId, config: Config): void {
  svg.setAttribute('viewBox', `0 0 ${WIDE} ${HIGH}`);
  svg.innerHTML = SIGNS[id](config);
}
