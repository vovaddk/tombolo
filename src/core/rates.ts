/**
 * Everything the price and the times are made of, in one place.
 * The money is invented for a portfolio project. The physical figures have a source.
 */

export type WoodId = 'birch' | 'oak' | 'cherry' | 'walnut' | 'dyed';

export interface Wood {
  name: string;
  /** Kilograms per cubic metre. */
  density: number;
  /** Pounds per square metre at 3 mm. Invented. */
  price: number;
}

export const WOODS: Record<WoodId, Wood> = {
  // 680 kg/m3 at 65 % humidity: Metsa Wood, "Metsa Wood laser plywood" data sheet.
  birch: { name: 'birch plywood', density: 680, price: 24 },
  // 755 kg/m3: wood-database.com/white-oak
  oak: { name: 'oak', density: 755, price: 56 },
  // 560 kg/m3: wood-database.com/black-cherry
  cherry: { name: 'cherry', density: 560, price: 68 },
  // 610 kg/m3: wood-database.com/black-walnut
  walnut: { name: 'walnut', density: 610, price: 84 },
  // Dyed veneer pressed on a birch core, so counted as birch.
  dyed: { name: 'dyed veneer on birch', density: 680, price: 46 },
};

/**
 * Cutting speed in birch plywood for a 60 W machine: 16 mm/s at 1/16 in, 12 mm/s at 1/8 in,
 * 6 mm/s at 1/4 in. Source: Monport, "Recommended Cutting Settings for Baltic Birch Plywood
 * of Various Thicknesses". Solid wood is assumed to cut at the same speed.
 */
const SPEED: [mm: number, speed: number][] = [
  [1.5875, 16],
  [3.175, 12],
  [6.35, 6],
];

export function cuttingSpeed(thickness: number): number {
  if (thickness <= SPEED[0][0]) return SPEED[0][1];
  for (let i = 1; i < SPEED.length; i++) {
    const [t1, s1] = SPEED[i];
    const [t0, s0] = SPEED[i - 1];
    if (thickness <= t1) return s0 + ((s1 - s0) * (thickness - t0)) / (t1 - t0);
  }
  return SPEED[SPEED.length - 1][1];
}

export const MACHINE = {
  /** Marking a line on the surface, mm/s. Our assumption. */
  engraving: 100,
  /** Moving without the beam, mm/s. Our assumption. */
  travel: 300,
  /** Burning through at the start of each line, seconds. Our assumption. */
  pierce: 0.5,
  /** Changing the stock sheet and focusing, minutes. Our assumption. */
  perSheet: 4,
  /** Width of wood the beam burns away, mm: ponoko.com/materials/birch-plywood */
  kerf: 0.2,
};

export const HANDWORK = {
  /** Minutes to clean, align and glue one sheet. */
  perLayer: 9,
  /** Extra minutes for each separate piece. */
  perPiece: 1.5,
  /** Minutes for sanding the sides, oiling and the hanging rail. */
  finish: 70,
};

/** Pounds. Invented. */
export const MONEY = {
  machineHour: 38,
  handHour: 32,
  drawing: 45,
};
