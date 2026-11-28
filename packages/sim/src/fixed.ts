// Fixed-point helpers. All rule math is integer so results are exact and identical
// on every machine (sim-plan.md §3.4).

/** Goods in thousandths of a unit: 1 log = 1000. */
export type Milli = number;
/** Money in integer cents. */
export type Cents = number;
/** Multipliers in basis points: 10_000 = 1.0x. */
export type Bp = number;

export const MILLI = 1000;
export const BP_ONE = 10_000;

export function assertSafe(n: number, what = 'value'): number {
  if (!Number.isSafeInteger(n)) throw new RangeError(`${what} is not a safe integer: ${n}`);
  return n;
}

/** Whole (or milli-exact fractional) units to milli-units: units(4) = 4000, units(0.5) = 500. */
export function units(n: number): Milli {
  return assertSafe(Math.round(n * MILLI * 1e6) / 1e6, `milli amount for ${n} units`);
}

/**
 * Exact floor(a * b / c) for safe integers with c > 0. The float quotient can be off by
 * one near integer boundaries for large products, so it is corrected with integer checks.
 */
export function mulDiv(a: number, b: number, c: number): number {
  assertSafe(a, 'mulDiv a');
  assertSafe(b, 'mulDiv b');
  assertSafe(c, 'mulDiv c');
  if (c <= 0) throw new RangeError(`mulDiv divisor must be positive: ${c}`);
  const p = assertSafe(a * b, 'mulDiv product');
  let q = Math.floor(p / c);
  while (q * c > p) q--;
  while ((q + 1) * c <= p) q++;
  return q;
}

/** Exact ceil(a * b / c) for non-negative safe integers with c > 0. */
export function mulDivCeil(a: number, b: number, c: number): number {
  const q = mulDiv(a, b, c);
  return q * c === a * b ? q : q + 1;
}

/** value × bp / 10_000, floored. */
export function applyBp(value: number, bp: Bp): number {
  return mulDiv(value, bp, BP_ONE);
}

export function clamp(n: number, lo: number, hi: number): number {
  if (lo > hi) throw new RangeError(`clamp bounds inverted: ${lo} > ${hi}`);
  return n < lo ? lo : n > hi ? hi : n;
}
