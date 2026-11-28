import { describe, expect, it } from 'vitest';
import { applyBp, assertSafe, BP_ONE, clamp, mulDiv, units } from '../src/index.ts';

describe('fixed-point helpers', () => {
  it('units converts to milli-units', () => {
    expect(units(4)).toBe(4000);
    expect(units(0.5)).toBe(500);
    expect(units(0.001)).toBe(1);
    expect(() => units(0.0001)).toThrow(RangeError);
  });

  it('mulDiv floors exactly', () => {
    expect(mulDiv(7, 3, 2)).toBe(10);
    expect(mulDiv(1, 1, 3)).toBe(0);
    expect(mulDiv(0, 5, 7)).toBe(0);
  });

  it('mulDiv stays exact near integer boundaries for large products', () => {
    // (k*c - 1) / c is just below k; a float quotient can round up to k.
    const c = 10_000;
    for (const k of [2 ** 35, 2 ** 38, 2 ** 39 + 12345]) {
      expect(mulDiv(k * c - 1, 1, c)).toBe(k - 1);
      expect(mulDiv(k * c, 1, c)).toBe(k);
    }
  });

  it('mulDiv rejects unsafe or invalid input', () => {
    expect(() => mulDiv(1, 1, 0)).toThrow(RangeError);
    expect(() => mulDiv(1.5, 1, 1)).toThrow(RangeError);
    expect(() => mulDiv(2 ** 30, 2 ** 30, 1)).toThrow(RangeError);
  });

  it('applyBp scales by basis points', () => {
    expect(applyBp(4000, BP_ONE)).toBe(4000);
    expect(applyBp(4000, 12_500)).toBe(5000);
    expect(applyBp(3, 5000)).toBe(1);
  });

  it('clamp and assertSafe', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
    expect(() => clamp(1, 3, 0)).toThrow(RangeError);
    expect(assertSafe(12)).toBe(12);
    expect(() => assertSafe(Number.NaN)).toThrow(RangeError);
  });
});
