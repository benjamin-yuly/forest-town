// Adjacency multiplier (game.md §5).
//
// M = clamp(1 + Σ table[type][neighbor type] + road bonus, min, max), in basis points.
// - Neighbors are the 8 tiles around every tile of the footprint, minus the footprint.
// - Each neighboring building counts once, however many tiles touch.
// - Owners don't matter: rivals' buildings help and hurt you too.
// - A building still under first construction doesn't count yet. Upgrading ones do.
//   Only tiles already in a neighbor's footprint count (not its pending upgrade tile).
// - Road tiles (public, center or anyone's private road) add the 'road' entry, counted
//   at most maxRoadsCounted times.

import { BP_ONE, clamp, type Bp } from './fixed.ts';
import { footprintNeighbors } from './grid.ts';
import type { Building, GameState, Id } from './types.ts';

export function adjacencyBp(state: GameState, b: Building): Bp {
  const { adjacency } = state.config;
  const row = adjacency.table[b.type];
  const seen = new Set<Id>();
  let sum = 0;
  let roads = 0;

  for (const t of footprintNeighbors(state.map, b.footprint, 8)) {
    const tile = state.map.tiles[t];
    if (!tile) continue;
    if (tile.road !== null) roads++;
    const id = tile.building;
    if (id === null || id === b.id || seen.has(id)) continue;
    const n = state.buildings[id];
    if (!n || n.status === 'constructing' || !n.footprint.includes(t)) continue;
    seen.add(id);
    sum += row[n.type] ?? 0;
  }

  sum += (row.road ?? 0) * Math.min(roads, adjacency.maxRoadsCounted);
  return clamp(BP_ONE + sum, adjacency.minBp, adjacency.maxBp);
}
