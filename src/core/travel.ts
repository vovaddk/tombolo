/** Which part of the map is on screen for a scroll position. The page scrolls as any page does; the picture follows. */
export interface Part {
  top: number;
  height: number;
}

export interface Stand {
  /** Place left behind, and how far it is to the next one, 0 to 1. */
  index: number;
  part: number;
  /** Pixels scrolled inside the place left behind, so that its picture moves along with its text. */
  pan: number;
}

const ease = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

export function standAt(parts: readonly Part[], screen: number, y: number): Stand {
  for (let index = 0; index < parts.length; index++) {
    const { top, height } = parts[index];
    const end = top + Math.max(0, height - screen);
    if (y <= end || index === parts.length - 1) return { index, part: 0, pan: Math.max(0, Math.min(y, end) - top) };
    const next = parts[index + 1].top;
    if (y < next) return { index, part: ease((y - end) / (next - end)), pan: end - top };
  }
  return { index: 0, part: 0, pan: 0 };
}

/** For visitors who asked for less motion: always at a place, never between two. */
export const settled = (stand: Stand): Stand => (stand.part < 0.5 ? { ...stand, part: 0 } : { index: stand.index + 1, part: 0, pan: 0 });
