// Grid coordinates and neighborhoods. Tiles are row-major: index = y * w + x.
// Every function returns tiles in a fixed order so results are deterministic.

import type { TileIndex } from './types.ts';

export interface Dims {
  readonly w: number;
  readonly h: number;
}

export function inBounds(d: Dims, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < d.w && y < d.h;
}

export function isTileIndex(d: Dims, i: number): boolean {
  return Number.isInteger(i) && i >= 0 && i < d.w * d.h;
}

export function assertTileIndex(d: Dims, i: number): void {
  if (!isTileIndex(d, i)) throw new RangeError(`tile index out of bounds: ${i}`);
}

export function toIndex(d: Dims, x: number, y: number): TileIndex {
  if (!Number.isInteger(x) || !Number.isInteger(y) || !inBounds(d, x, y)) {
    throw new RangeError(`coordinates out of bounds: (${x}, ${y})`);
  }
  return y * d.w + x;
}

export function toXY(d: Dims, i: TileIndex): { x: number; y: number } {
  assertTileIndex(d, i);
  return { x: i % d.w, y: Math.floor(i / d.w) };
}

type Offsets = readonly (readonly [number, number])[];

/** N, E, S, W. */
const OFFSETS_4: Offsets = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

/** Row-major around the tile: NW, N, NE, W, E, SW, S, SE. */
const OFFSETS_8: Offsets = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];

function around(d: Dims, i: TileIndex, offsets: Offsets): TileIndex[] {
  const { x, y } = toXY(d, i);
  const out: TileIndex[] = [];
  for (const [dx, dy] of offsets) {
    const nx = x + dx;
    const ny = y + dy;
    if (inBounds(d, nx, ny)) out.push(ny * d.w + nx);
  }
  return out;
}

/** Orthogonal neighbors (used for roads and upgrade expansion). */
export function neighbors4(d: Dims, i: TileIndex): TileIndex[] {
  return around(d, i, OFFSETS_4);
}

/** All 8 surrounding tiles (used for adjacency and harvest sets). */
export function neighbors8(d: Dims, i: TileIndex): TileIndex[] {
  return around(d, i, OFFSETS_8);
}

/** Tiles touching any tile of the footprint, excluding the footprint itself. Ascending. */
export function footprintNeighbors(d: Dims, footprint: readonly TileIndex[], connectivity: 4 | 8): TileIndex[] {
  const own = new Set(footprint);
  const out = new Set<TileIndex>();
  const fn = connectivity === 4 ? neighbors4 : neighbors8;
  for (const t of footprint) {
    for (const n of fn(d, t)) if (!own.has(n)) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

/** True if the footprint is non-empty, has no duplicates, and is one orthogonally connected piece. */
export function isContiguous4(d: Dims, footprint: readonly TileIndex[]): boolean {
  const want = new Set(footprint);
  const first = footprint[0];
  if (first === undefined || want.size !== footprint.length) return false;
  for (const t of footprint) if (!isTileIndex(d, t)) return false;
  const seen = new Set<TileIndex>([first]);
  const queue: TileIndex[] = [first];
  for (let q = queue.shift(); q !== undefined; q = queue.shift()) {
    for (const n of neighbors4(d, q)) {
      if (want.has(n) && !seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return seen.size === want.size;
}

export function manhattan(d: Dims, a: TileIndex, b: TileIndex): number {
  const pa = toXY(d, a);
  const pb = toXY(d, b);
  return Math.abs(pa.x - pb.x) + Math.abs(pa.y - pb.y);
}
