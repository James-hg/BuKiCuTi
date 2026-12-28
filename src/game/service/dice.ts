/** Chance that comes out the same every time for a given seed (mulberry32). */
export function dice(seed: number) {
  let state = seed;
  const chance = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    /** From 0 up to, never quite, 1. */
    chance,
    /** A whole number from `least` to `most`, both included. */
    between: (least: number, most: number) => least + Math.floor(chance() * (most - least + 1)),
    pick: <T>(from: readonly T[]): T => from[Math.floor(chance() * from.length)],
  };
}
