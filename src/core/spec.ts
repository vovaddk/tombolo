/** The order as plain text, and the advice that goes with the numbers. */
import { findCoast } from './coasts.ts';
import { WOOD_SETS, type Config } from './config.ts';
import type { Figures, Plan } from './plan.ts';

export const thousands = (value: number): string => String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
export const plain = (value: number, digits = 1): string => String(Number(value.toFixed(digits)));
export const minutes = (value: number): string => {
  const whole = Math.max(1, Math.round(value));
  if (whole < 90) return `${whole} ${whole === 1 ? 'minute' : 'minutes'}`;
  const quarters = Math.round(value / 15) / 4;
  return `${plain(quarters, 2)} hours`;
};

/**
 * What an exaggeration looks like. The limits are our own rule of thumb. The reason that some
 * exaggeration looks right: people judge hills much steeper than they are; a 5 degree hill is
 * called about 20 degrees (Proffitt et al., "Perceiving geographical slant", 1995).
 */
export function advice(exaggeration: number): string {
  if (exaggeration < 0.95) return 'Flatter than the ground. Hills will look like ripples; try thicker sheets or a smaller step.';
  if (exaggeration <= 1.4) return 'Close to the true shape. It is honest, and it looks flatter than you remember the place.';
  if (exaggeration <= 3.5) return 'A good range. People remember hills as steeper than they are, so this tends to look right.';
  if (exaggeration <= 6) return 'Dramatic. Gentle hills turn into mountains; a larger contour step calms them down.';
  return 'Spiky. The coast will be hard to recognise; choose a larger step, thinner sheets or a closer scale.';
}

/** Plain words for the same thing: 2.5 times steeper, true to the ground, 0.6 times as steep. */
export function steepness(exaggeration: number): string {
  if (Math.abs(exaggeration - 1) < 0.05) return 'As steep as the ground';
  if (exaggeration < 1) return `Only ${plain(exaggeration, 2)} times as steep as the ground`;
  return `${plain(exaggeration)} times as steep as the ground`;
}

export function specification(config: Config, plan: Plan, figures: Figures, address: string): string {
  const coast = findCoast(config.coast);
  const woods = WOOD_SETS.find((set) => set.id === config.woods);
  const land = plan.sheets.filter((sheet) => !sheet.sea).length;
  return [
    `Tombolo map: ${coast?.name ?? config.coast} (an invented coast)`,
    `Ground: ${plain(config.w)} km square, centre ${plain(config.x, 2)} km east and ${plain(config.y, 2)} km south of the north-west corner`,
    `Scale: 1:${thousands(plan.scale)}`,
    `Size: ${plain(plan.side, 0)} x ${plain(plan.side, 0)} mm, ${plain(figures.height)} mm high`,
    `Contour step: ${plan.step} m`,
    `Sheets: ${plan.sheets.length} of ${plan.thickness} mm (${land} land, ${plan.sheets.length - land} sea), ${figures.pieces} pieces`,
    `Wood: ${woods?.name ?? config.woods}`,
    `Vertical exaggeration: ${plain(figures.exaggeration)}`,
    `Boards: ${plan.stocks.length} of ${plan.stockSize.w} x ${plan.stockSize.h} mm`,
    `Cutting: ${plain(figures.cut)} m of line, about ${minutes(figures.machine)} on the machine`,
    `Price guide: \u00a3${figures.price.total} (invented rates)`,
    `Address: ${address}`,
  ].join('\n');
}
