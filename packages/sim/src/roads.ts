// Road connectivity (game.md §6).
//
// Each company can travel on public roads (including the town center) and on its own
// private roads. A building is connected if any tile orthogonally next to its footprint
// is a road tile that company can reach from the town center. Distance doesn't matter
// yet (flag roadDistanceMatters).

import { footprintNeighbors, neighbors4 } from './grid.ts';
import type { Building, GameState, Id, TileIndex } from './types.ts';

export interface RoadNetwork {
  /** Road tiles each company can reach from the center. */
  reach: Map<Id, Set<TileIndex>>;
  isConnected(b: Building): boolean;
}

/** Road tiles a company can reach from the town center over roads it may use. */
export function reachableRoads(state: GameState, company: Id): Set<TileIndex> {
  const { tiles } = state.map;
  const usable = (i: TileIndex): boolean => {
    const road = tiles[i]?.road;
    return road === 'public' || road === company;
  };
  const seen = new Set<TileIndex>();
  const queue: TileIndex[] = [];
  tiles.forEach((t, i) => {
    if (t.terrain === 'center' && usable(i)) {
      seen.add(i);
      queue.push(i);
    }
  });
  for (let q = queue.shift(); q !== undefined; q = queue.shift()) {
    for (const n of neighbors4(state.map, q)) {
      if (!seen.has(n) && usable(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return seen;
}

/** Connectivity for every company, computed once per tick (roads only change during commands). */
export function roadNetwork(state: GameState): RoadNetwork {
  const reach = new Map<Id, Set<TileIndex>>();
  for (const c of state.companies) reach.set(c.id, reachableRoads(state, c.id));
  return {
    reach,
    isConnected(b: Building): boolean {
      const r = reach.get(b.owner);
      if (!r) return false;
      return footprintNeighbors(state.map, b.footprint, 4).some((t) => r.has(t));
    },
  };
}
