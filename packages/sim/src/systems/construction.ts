// Tick step 2: construction and upgrades progress by the share of their crew on site.
//
// progress += crew / tier-1 slots (in basis points) each tick. A site finishes when
// progress reaches buildTicks × 10_000, so a fully crewed site takes exactly buildTicks
// ticks and a half-crewed one takes twice as long. Crew hired this tick start work next
// tick. When a site finishes, its crew go back to the town pool (and can be rehired as
// production workers in the same tick's hiring step).

import { BP_ONE, mulDiv } from '../fixed.ts';
import { sortedBuildings } from '../rules.ts';
import type { GameEvent, GameState, Tile } from '../types.ts';

export function runConstruction(state: GameState, events: GameEvent[]): void {
  const tick = state.tick;
  for (const b of sortedBuildings(state)) {
    if (b.status === 'active') continue;
    const spec = state.config.buildings[b.type];
    b.progressBp += mulDiv(b.crew, BP_ONE, spec.slots);
    if (b.progressBp < spec.buildTicks * BP_ONE) continue;

    state.pool.unemployed += b.crew;
    b.crew = 0;
    b.progressBp = 0;
    if (b.status === 'upgrading' && b.pendingTile !== null) {
      b.footprint = [...b.footprint, b.pendingTile].sort((x, y) => x - y);
      (state.map.tiles[b.pendingTile] as Tile).building = b.id;
      b.pendingTile = null;
      b.tier += 1;
      b.status = 'active';
      events.push({ type: 'buildingUpgraded', tick, building: b.id, company: b.owner, tier: b.tier });
    } else {
      b.status = 'active';
      events.push({ type: 'buildingCompleted', tick, building: b.id, company: b.owner });
    }
  }
}
