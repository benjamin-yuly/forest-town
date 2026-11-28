// Seeded map generation (sim-plan.md milestone 2).
//
// 1. A square town center in the middle, which is also the hub of the public roads.
// 2. Four straight public road arms leaving the center (N, S, W, E).
// 3. A clear zone around the center that stays town lots.
// 4. Resource clusters grown outward from random seed tiles: gold first (scarcest),
//    then iron, then forest. Resources never go on roads or in the clear zone.
//
// All randomness comes from the passed RNG, consumed in a fixed order, so the same
// config and seed always give the same map.

import type { ClusterSpec, Config } from './config.ts';
import { MILLI, type Milli } from './fixed.ts';
import { inBounds, neighbors4, type Dims } from './grid.ts';
import { nextInt, type RngState } from './rng.ts';
import { makeTile } from './state.ts';
import type { GameMap, ResourceTerrain, Tile, TileIndex } from './types.ts';

/** Inclusive bounds of the town center square. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function centerBox(config: Config): Box {
  const { width: w, height: h } = config.map;
  const n = config.mapgen.centerSize;
  const x0 = Math.floor((w - n) / 2);
  const y0 = Math.floor((h - n) / 2);
  return { x0, y0, x1: x0 + n - 1, y1: y0 + n - 1 };
}

/** True if (x, y) lies within `radius` steps (Chebyshev) of the box. */
export function nearBox(box: Box, radius: number, x: number, y: number): boolean {
  return x >= box.x0 - radius && x <= box.x1 + radius && y >= box.y0 - radius && y <= box.y1 + radius;
}

const PLACEMENT_ORDER: readonly ResourceTerrain[] = ['gold', 'iron', 'forest'];

export function generateMap(config: Config, rng: RngState): GameMap {
  const { width: w, height: h } = config.map;
  const d: Dims = { w, h };
  const g = config.mapgen;
  const tiles: Tile[] = Array.from({ length: w * h }, () => makeTile('lot'));
  const box = centerBox(config);

  for (let y = box.y0; y <= box.y1; y++) {
    for (let x = box.x0; x <= box.x1; x++) tiles[y * w + x] = makeTile('center');
  }

  const arms: readonly [number, number, number, number][] = [
    [box.x0, box.y0, 0, -1], // north
    [box.x0, box.y1, 0, 1], // south
    [box.x0, box.y0, -1, 0], // west
    [box.x1, box.y0, 1, 0], // east
  ];
  for (const [sx, sy, dx, dy] of arms) {
    for (let k = 1; k <= g.roadArmLength; k++) {
      const x = sx + dx * k;
      const y = sy + dy * k;
      if (!inBounds(d, x, y)) break;
      const tile = tiles[y * w + x];
      if (tile) tile.road = 'public';
    }
  }

  const eligible = (i: TileIndex): boolean => {
    const tile = tiles[i];
    if (!tile || tile.terrain !== 'lot' || tile.road !== null) return false;
    return !nearBox(box, g.clearRadius, i % w, Math.floor(i / w));
  };

  const amountFor = (terrain: ResourceTerrain): Milli => {
    if (terrain === 'forest') return config.terrain.forest.start;
    const range = config.terrain[terrain];
    return nextInt(rng, Math.ceil(range.min / MILLI), Math.floor(range.max / MILLI)) * MILLI;
  };

  for (const terrain of PLACEMENT_ORDER) {
    const spec: ClusterSpec = g[terrain];
    const count = nextInt(rng, spec.clusters.min, spec.clusters.max);
    for (let c = 0; c < count; c++) {
      const size = nextInt(rng, spec.size.min, spec.size.max);
      growCluster(d, tiles, rng, terrain, size, eligible, amountFor);
    }
  }

  return { w, h, tiles };
}

function growCluster(
  d: Dims,
  tiles: Tile[],
  rng: RngState,
  terrain: ResourceTerrain,
  size: number,
  eligible: (i: TileIndex) => boolean,
  amountFor: (t: ResourceTerrain) => Milli,
): void {
  const candidates: TileIndex[] = [];
  for (let i = 0; i < tiles.length; i++) if (eligible(i)) candidates.push(i);
  if (candidates.length === 0) throw new Error(`mapgen: no room left to place ${terrain}`);

  const place = (i: TileIndex): void => {
    tiles[i] = makeTile(terrain, amountFor(terrain));
  };

  const start = candidates[nextInt(rng, 0, candidates.length - 1)] as TileIndex;
  place(start);
  // Frontier in insertion order, deduplicated, so picks are deterministic.
  const frontier: TileIndex[] = [];
  const inFrontier = new Set<TileIndex>();
  const addNeighbors = (i: TileIndex): void => {
    for (const n of neighbors4(d, i)) {
      if (!inFrontier.has(n) && eligible(n)) {
        inFrontier.add(n);
        frontier.push(n);
      }
    }
  };
  addNeighbors(start);

  for (let placed = 1; placed < size && frontier.length > 0; ) {
    const k = nextInt(rng, 0, frontier.length - 1);
    const next = frontier[k] as TileIndex;
    frontier.splice(k, 1);
    if (!eligible(next)) continue;
    place(next);
    placed++;
    addNeighbors(next);
  }
}
