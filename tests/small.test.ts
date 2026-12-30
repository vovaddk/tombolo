import { describe, expect, it } from 'vitest';
import { NAMED_COASTS } from '../src/core/coasts.ts';
import { DEFAULT_CONFIG, SCALES, configFor, fromQuery, settle, toQuery, widthLimits } from '../src/core/config.ts';
import { innerPoint } from '../src/core/cutfile.ts';
import { fits, pack, type PackOptions, type Parcel } from '../src/core/pack.ts';
import { createNoise, createRandom, hashText } from '../src/core/random.ts';

describe('random numbers', () => {
  it('hashes text as FNV-1a does', () => {
    // Test values published with the algorithm.
    expect(hashText('')).toBe(0x811c9dc5);
    expect(hashText('a')).toBe(0xe40c292c);
    expect(hashText('foobar')).toBe(0xbf9cf968);
  });

  it('repeats itself for the same seed and is spread evenly', () => {
    const a = createRandom(9);
    const b = createRandom(9);
    let sum = 0;
    for (let i = 0; i < 5000; i++) {
      const value = a();
      expect(value).toBe(b());
      sum += value;
    }
    expect(sum / 5000).toBeCloseTo(0.5, 1);
  });

  it('makes noise without jumps, zero on the grid', () => {
    const noise = createNoise(4);
    expect(noise(3, 7)).toBeCloseTo(0, 12);
    for (let i = 0; i < 200; i++) {
      const x = i * 0.173;
      expect(Math.abs(noise(x, 1.4) - noise(x + 1e-4, 1.4))).toBeLessThan(1e-3);
      expect(Math.abs(noise(x, x * 0.7))).toBeLessThanOrEqual(1);
    }
  });
});

describe('packing', () => {
  const options: PackOptions = { width: 600, height: 400, margin: 10, gap: 4, turn: true };

  it('fills a sheet that can be filled exactly', () => {
    const four = [0, 1, 2, 3].map((id) => ({ id, w: 288, h: 188 }));
    expect(pack(four, options).sheets).toBe(1);
    expect(pack([...four, { id: 4, w: 20, h: 20 }], options).sheets).toBe(2);
  });

  it('turns a piece when that is the only way', () => {
    const tall: Parcel[] = [{ id: 0, w: 100, h: 500 }];
    expect(fits(100, 500, options)).toBe(true);
    expect(fits(100, 500, { ...options, turn: false })).toBe(false);
    expect(pack(tall, options).placements[0]).toMatchObject({ turned: true, w: 500, h: 100 });
    expect(() => pack(tall, { ...options, turn: false })).toThrow();
  });

  it('never overlaps, whatever it is given', () => {
    const random = createRandom(21);
    for (let round = 0; round < 25; round++) {
      const parcels = Array.from({ length: 40 }, (_, id) => ({ id, w: 5 + random() * 200, h: 5 + random() * 200 }));
      const { placements, sheets } = pack(parcels, options);
      expect(placements).toHaveLength(40);
      const area = parcels.reduce((sum, p) => sum + p.w * p.h, 0);
      expect(sheets).toBeGreaterThanOrEqual(Math.ceil(area / (600 * 400)));
      placements.forEach((a, i) => {
        expect(a.x + a.w).toBeLessThanOrEqual(590 + 1e-6);
        expect(a.y + a.h).toBeLessThanOrEqual(390 + 1e-6);
        for (const b of placements.slice(i + 1)) {
          if (a.sheet !== b.sheet) continue;
          expect(Math.max(b.x - a.x - a.w, a.x - b.x - b.w, b.y - a.y - a.h, a.y - b.y - b.h)).toBeGreaterThanOrEqual(4 - 1e-6);
        }
      });
    }
  });
});

describe('address bar', () => {
  it('comes back as it was written', () => {
    for (const coast of NAMED_COASTS) {
      const config = settle({ ...configFor(coast), scale: 40000, step: 20, sea: 3, woods: 'walnut', stock: 'l', grain: true, least: 200, thickness: 1.5 });
      expect(fromQuery(toQuery(config))).toEqual(config);
    }
  });

  it('repairs nonsense and keeps the rest', () => {
    expect(fromQuery('')).toEqual(DEFAULT_CONFIG);
    expect(fromQuery('?coast=atlantis&at=x,y&km=9e9&scale=1&step=-4&mm=NaN&sea=99&wood=<script>&stock=xl')).toEqual(DEFAULT_CONFIG);
    const kept = fromQuery('?coast=vennick&step=20&scale=banana');
    expect(kept).toMatchObject({ coast: 'vennick', step: 20, scale: DEFAULT_CONFIG.scale });
  });

  it('keeps the window on the map and the map on the bench', () => {
    for (const scale of SCALES) {
      const { min, max } = widthLimits(scale);
      expect(min).toBeLessThan(max);
      for (const w of [0, 3, 99]) {
        const config = settle({ ...DEFAULT_CONFIG, scale, w, x: 99, y: -5 });
        const side = (config.w * 1e6) / scale;
        expect(side).toBeGreaterThanOrEqual(100);
        expect(side).toBeLessThanOrEqual(560);
        expect(config.x + config.w / 2).toBeLessThanOrEqual(16 + 1e-9);
        expect(config.y - config.w / 2).toBeGreaterThanOrEqual(-1e-9);
      }
    }
  });
});

describe('a point inside a ring', () => {
  it('is found beside the longest side', () => {
    const [x, y] = innerPoint([0, 0, 10, 0, 10, 4, 0, 4]);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(10);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(4);
  });
});
