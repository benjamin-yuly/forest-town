import { describe, expect, it } from 'vitest';
import {
  footprintNeighbors,
  isContiguous4,
  manhattan,
  neighbors4,
  neighbors8,
  toIndex,
  toXY,
} from '../src/index.ts';

// 5 wide x 4 tall:
//  0  1  2  3  4
//  5  6  7  8  9
// 10 11 12 13 14
// 15 16 17 18 19
const d = { w: 5, h: 4 };

describe('grid', () => {
  it('converts between index and coordinates', () => {
    expect(toIndex(d, 3, 2)).toBe(13);
    expect(toXY(d, 13)).toEqual({ x: 3, y: 2 });
    expect(() => toIndex(d, 5, 0)).toThrow(RangeError);
    expect(() => toXY(d, 20)).toThrow(RangeError);
    expect(() => toXY(d, -1)).toThrow(RangeError);
  });

  it('neighbors4 is N, E, S, W and clipped at edges', () => {
    expect(neighbors4(d, 7)).toEqual([2, 8, 12, 6]);
    expect(neighbors4(d, 0)).toEqual([1, 5]);
    expect(neighbors4(d, 19)).toEqual([14, 18]);
    expect(neighbors4(d, 2)).toHaveLength(3);
  });

  it('neighbors8 is row-major and clipped at edges', () => {
    expect(neighbors8(d, 7)).toEqual([1, 2, 3, 6, 8, 11, 12, 13]);
    expect(neighbors8(d, 0)).toEqual([1, 5, 6]);
    expect(neighbors8(d, 2)).toHaveLength(5);
    expect(neighbors8(d, 19)).toEqual([13, 14, 18]);
  });

  it('footprintNeighbors unions neighbors and excludes the footprint', () => {
    expect(footprintNeighbors(d, [6, 7], 8)).toEqual([0, 1, 2, 3, 5, 8, 10, 11, 12, 13]);
    expect(footprintNeighbors(d, [6, 7], 4)).toEqual([1, 2, 5, 8, 11, 12]);
    expect(footprintNeighbors(d, [7], 8)).toEqual(neighbors8(d, 7));
  });

  it('isContiguous4 accepts connected footprints only', () => {
    expect(isContiguous4(d, [7])).toBe(true);
    expect(isContiguous4(d, [6, 7, 12, 17])).toBe(true);
    expect(isContiguous4(d, [6, 12])).toBe(false); // diagonal only
    expect(isContiguous4(d, [4, 5])).toBe(false); // wraps across rows, not adjacent
    expect(isContiguous4(d, [6, 6])).toBe(false); // duplicate
    expect(isContiguous4(d, [])).toBe(false);
    expect(isContiguous4(d, [6, 99])).toBe(false);
  });

  it('manhattan distance', () => {
    expect(manhattan(d, 0, 19)).toBe(7);
    expect(manhattan(d, 7, 7)).toBe(0);
  });
});
