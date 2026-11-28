// Seeded PRNG: sfc32, seeded through splitmix32. The state is a plain 4-number tuple
// stored inside GameState, so a saved or serialized game resumes the exact same stream.
// Every function here advances the state in place.

export type RngState = [number, number, number, number];

const TWO_32 = 2 ** 32;

/** Seed must be an integer in [0, 2^32). */
export function seedRng(seed: number): RngState {
  if (!Number.isInteger(seed) || seed < 0 || seed >= TWO_32) {
    throw new RangeError(`seed must be an integer in [0, 2^32): ${seed}`);
  }
  let x = seed >>> 0;
  const words: number[] = [];
  for (let i = 0; i < 4; i++) {
    x = (x + 0x9e3779b9) >>> 0;
    let z = x;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    words.push((z ^ (z >>> 15)) >>> 0);
  }
  const state: RngState = [words[0] ?? 0, words[1] ?? 0, words[2] ?? 0, words[3] ?? 0];
  // Discard early output so similar seeds diverge fully.
  for (let i = 0; i < 12; i++) nextU32(state);
  return state;
}

/** Uniform integer in [0, 2^32). */
export function nextU32(s: RngState): number {
  const [a, b, c, d] = s;
  const t = (((a + b) | 0) + d) | 0;
  const c2 = (c << 21) | (c >>> 11);
  s[0] = (b ^ (b >>> 9)) >>> 0;
  s[1] = (c + (c << 3)) >>> 0;
  s[2] = (c2 + t) >>> 0;
  s[3] = (d + 1) >>> 0;
  return t >>> 0;
}

/** Uniform integer in [lo, hi], inclusive, without modulo bias. */
export function nextInt(s: RngState, lo: number, hi: number): number {
  if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi)) {
    throw new RangeError(`nextInt bounds must be safe integers: ${lo}, ${hi}`);
  }
  if (hi < lo) throw new RangeError(`nextInt hi < lo: ${hi} < ${lo}`);
  const range = hi - lo + 1;
  if (range > TWO_32) throw new RangeError(`nextInt range too large: ${range}`);
  const limit = TWO_32 - (TWO_32 % range);
  let x = nextU32(s);
  while (x >= limit) x = nextU32(s);
  return lo + (x % range);
}

/**
 * True with probability bp / 10_000. Always consumes exactly one draw, even at 0 or
 * 10_000, so the stream does not depend on the probability value.
 */
export function chanceBp(s: RngState, bp: number): boolean {
  return nextInt(s, 0, 9_999) < bp;
}

/** Fisher–Yates shuffle in place. Returns the same array. */
export function shuffle<T>(s: RngState, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = nextInt(s, 0, i);
    const tmp = items[i] as T;
    items[i] = items[j] as T;
    items[j] = tmp;
  }
  return items;
}

export function pick<T>(s: RngState, items: readonly T[]): T {
  if (items.length === 0) throw new RangeError('pick from empty array');
  return items[nextInt(s, 0, items.length - 1)] as T;
}
