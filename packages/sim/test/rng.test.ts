import { describe, expect, it } from 'vitest';
import { chanceBp, nextInt, nextU32, pick, seedRng, shuffle, type RngState } from '../src/index.ts';

/** Reference sfc32 in its usual closure form, to check the in-place version against. */
function referenceSfc32(a: number, b: number, c: number, d: number): () => number {
  return () => {
    a |= 0;
    b |= 0;
    c |= 0;
    d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  };
}

const draws = (s: RngState, n: number): number[] => Array.from({ length: n }, () => nextU32(s));

describe('rng', () => {
  it('matches the reference sfc32 from the same state', () => {
    const s = seedRng(7);
    const ref = referenceSfc32(...s);
    for (let i = 0; i < 1000; i++) expect(nextU32(s)).toBe(ref());
  });

  it('is locked to known outputs (changing these breaks replays)', () => {
    expect(draws(seedRng(0), 5)).toEqual([548183886, 1097162541, 2219297441, 1664216021, 3479288465]);
    expect(draws(seedRng(1), 5)).toEqual([1130556604, 2591592147, 3014952990, 960850752, 2734082507]);
    expect(draws(seedRng(42), 5)).toEqual([3825871779, 1851418855, 1383259262, 890322987, 2796912455]);
  });

  it('gives the same stream for the same seed and different streams for nearby seeds', () => {
    expect(draws(seedRng(123), 50)).toEqual(draws(seedRng(123), 50));
    expect(draws(seedRng(123), 50)).not.toEqual(draws(seedRng(124), 50));
  });

  it('survives a JSON round trip mid-stream', () => {
    const s = seedRng(99);
    draws(s, 10);
    const restored = JSON.parse(JSON.stringify(s)) as RngState;
    expect(draws(restored, 20)).toEqual(draws(s, 20));
  });

  it('keeps state as unsigned 32-bit integers', () => {
    const s = seedRng(5);
    for (let i = 0; i < 100; i++) {
      nextU32(s);
      for (const word of s) expect(Number.isInteger(word) && word >= 0 && word < 2 ** 32).toBe(true);
    }
  });

  it('rejects bad seeds', () => {
    expect(() => seedRng(-1)).toThrow(RangeError);
    expect(() => seedRng(1.5)).toThrow(RangeError);
    expect(() => seedRng(2 ** 32)).toThrow(RangeError);
  });

  describe('nextInt', () => {
    it('stays within inclusive bounds', () => {
      const s = seedRng(3);
      for (let i = 0; i < 5000; i++) {
        const v = nextInt(s, -3, 4);
        expect(v).toBeGreaterThanOrEqual(-3);
        expect(v).toBeLessThanOrEqual(4);
      }
    });

    it('returns lo when lo equals hi', () => {
      expect(nextInt(seedRng(3), 9, 9)).toBe(9);
    });

    it('is roughly uniform', () => {
      const s = seedRng(11);
      const counts = new Array<number>(10).fill(0);
      for (let i = 0; i < 100_000; i++) {
        const v = nextInt(s, 0, 9);
        counts[v] = (counts[v] ?? 0) + 1;
      }
      for (const c of counts) expect(Math.abs(c - 10_000)).toBeLessThan(500);
    });

    it('rejects bad bounds', () => {
      const s = seedRng(1);
      expect(() => nextInt(s, 5, 4)).toThrow(RangeError);
      expect(() => nextInt(s, 0, 0.5)).toThrow(RangeError);
      expect(() => nextInt(s, 0, 2 ** 32)).toThrow(RangeError);
    });
  });

  it('chanceBp handles the edges and always consumes one draw', () => {
    const a = seedRng(8);
    const b = seedRng(8);
    for (let i = 0; i < 200; i++) {
      expect(chanceBp(a, 0)).toBe(false);
      expect(chanceBp(b, 10_000)).toBe(true);
    }
    expect(a).toEqual(b);
  });

  it('shuffle is a deterministic permutation', () => {
    const items = Array.from({ length: 20 }, (_, i) => i);
    const one = shuffle(seedRng(4), [...items]);
    const two = shuffle(seedRng(4), [...items]);
    expect(one).toEqual(two);
    expect([...one].sort((x, y) => x - y)).toEqual(items);
    expect(one).not.toEqual(items);
  });

  it('pick returns an element and rejects empty arrays', () => {
    const s = seedRng(2);
    for (let i = 0; i < 50; i++) expect(['a', 'b', 'c']).toContain(pick(s, ['a', 'b', 'c']));
    expect(() => pick(s, [])).toThrow(RangeError);
  });
});
