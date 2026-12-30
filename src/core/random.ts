/** Seeded randomness. The same text always gives the same numbers, on every machine. */

/** FNV-1a, 32 bit: turns a seed text into a number. http://www.isthe.com/chongo/tech/comp/fnv/ */
export function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export type Random = () => number;

/** Mulberry32 by Tommy Ettinger (public domain): 32 bits of state, numbers in [0, 1). */
export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Noise2D = (x: number, y: number) => number;

/** Gradient noise after Perlin (2002) with a seeded permutation; about -1 to 1. */
export function createNoise(seed: number): Noise2D {
  const random = createRandom(seed);
  const order = new Uint8Array(512);
  for (let i = 0; i < 256; i++) order[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const swap = order[i];
    order[i] = order[j];
    order[j] = swap;
  }
  order.copyWithin(256, 0, 256);
  const gradientX = new Float64Array(256);
  const gradientY = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    const angle = (i / 256) * Math.PI * 2;
    gradientX[i] = Math.cos(angle);
    gradientY[i] = Math.sin(angle);
  }
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

  return (x, y) => {
    const cellX = Math.floor(x);
    const cellY = Math.floor(y);
    const fx = x - cellX;
    const fy = y - cellY;
    const left = cellX & 255;
    const top = cellY & 255;
    const corner = (dx: number, dy: number) => {
      const g = order[order[left + dx] + top + dy];
      return gradientX[g] * (fx - dx) + gradientY[g] * (fy - dy);
    };
    const u = fade(fx);
    const v = fade(fy);
    const a = corner(0, 0);
    const b = corner(1, 0);
    const c = corner(0, 1);
    const d = corner(1, 1);
    const upper = a + (b - a) * u;
    const lower = c + (d - c) * u;
    return (upper + (lower - upper) * v) * Math.SQRT2;
  };
}

/** Several octaves of noise, each twice as fine and half as strong. */
export function fractal(noise: Noise2D, x: number, y: number, octaves: number): number {
  let sum = 0;
  let strength = 0.5;
  let scale = 1;
  for (let i = 0; i < octaves; i++) {
    sum += strength * noise(x * scale + i * 17.3, y * scale - i * 9.1);
    strength *= 0.5;
    scale *= 2.03;
  }
  return sum;
}
