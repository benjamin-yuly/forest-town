// Tick steps 4–6: harvest, processing and delivery (game.md §4.4, §4.5, §6).
//
// Output of a building this tick (milli-units, each step floored):
//   full     = tier-1 output × tier
//   staffed  = full × workers / tier slots
//   adjusted = staffed × adjacency multiplier
//   output   = adjusted × (1 + tools bonus) if the building has tools
//
// Harvest buildings take that much from their harvest set, richest tile first.
// Processors convert stock the company already had at the start of the step (so each
// link in a supply chain lags one tick), and only if they are road-connected.
// Output goes into the building's buffer. Delivery moves buffers of connected buildings
// into the company stockpile. An unconnected harvester keeps producing until its buffer
// holds bufferTicks × full output, then stalls.

import { adjacencyBp } from '../adjacency.ts';
import { applyBp, BP_ONE, mulDiv, mulDivCeil, type Milli } from '../fixed.ts';
import { footprintNeighbors } from '../grid.ts';
import { roadNetwork, type RoadNetwork } from '../roads.ts';
import { companyBuildings, sortedBuildings, tierSlots } from '../rules.ts';
import { GOODS, type Building, type GameEvent, type GameState, type TileIndex } from '../types.ts';

/** True if the building can produce this tick (has workers and is not first being built). */
export function isProducing(state: GameState, b: Building): boolean {
  if (b.workers <= 0) return false;
  if (b.status === 'active') return true;
  return b.status === 'upgrading' && state.config.flags.runWhileUpgrading;
}

/** Output at full staff and no modifiers: the tier-1 rate × tier. */
export function fullOutput(state: GameState, b: Building): Milli {
  const p = state.config.buildings[b.type].produces;
  return (p.kind === 'harvest' ? p.perTick : p.outputPerTick) * b.tier;
}

/** Output this tick before resource or input limits. */
export function plannedOutput(state: GameState, b: Building): Milli {
  if (!isProducing(state, b)) return 0;
  const staffed = mulDiv(fullOutput(state, b), b.workers, tierSlots(state.config, b));
  const adjusted = applyBp(staffed, adjacencyBp(state, b));
  return b.tools ? applyBp(adjusted, BP_ONE + state.config.tools.bonusBp) : adjusted;
}

/**
 * Tiles a harvest building draws from, richest first (ties by index): its own footprint,
 * plus surrounding tiles of the same terrain allowed by the harvestNeighbors flag.
 * A tile with a road on it has been paved over and can't be harvested.
 */
export function harvestTiles(state: GameState, b: Building): TileIndex[] {
  const { tiles } = state.map;
  const terrain = state.config.buildings[b.type].placedOn;
  const mode = state.config.flags.harvestNeighbors;
  const around =
    mode === 'none'
      ? []
      : footprintNeighbors(state.map, b.footprint, 8).filter((t) => {
          const tile = tiles[t];
          return tile?.terrain === terrain && (mode === 'any' || tile.owner === b.owner);
        });
  return [...b.footprint, ...around]
    .filter((t) => tiles[t]?.road === null)
    .sort((x, y) => (tiles[y]?.amount ?? 0) - (tiles[x]?.amount ?? 0) || x - y);
}

export function runHarvest(state: GameState, events: GameEvent[], net: RoadNetwork = roadNetwork(state)): void {
  const { tiles } = state.map;
  for (const b of sortedBuildings(state)) {
    const p = state.config.buildings[b.type].produces;
    if (p.kind !== 'harvest') continue;
    let want = plannedOutput(state, b);
    if (want === 0) continue;
    if (!net.isConnected(b)) {
      const cap = state.config.delivery.bufferTicks * fullOutput(state, b);
      want = Math.min(want, Math.max(0, cap - b.buffer[p.good]));
    }
    let got = 0;
    for (const t of harvestTiles(state, b)) {
      if (want === 0) break;
      const tile = tiles[t];
      if (!tile || tile.amount === 0) continue;
      const take = Math.min(want, tile.amount);
      tile.amount -= take;
      want -= take;
      got += take;
      if (tile.amount === 0) events.push({ type: 'tileDepleted', tick: state.tick, tile: t });
    }
    b.buffer[p.good] += got;
  }
}

export function runProcessing(state: GameState, _events: GameEvent[], net: RoadNetwork = roadNetwork(state)): void {
  for (const c of state.companies) {
    if (c.eliminated) continue;
    // Processors compete for the company's stock in its priority order.
    for (const b of companyBuildings(state, c)) {
      const p = state.config.buildings[b.type].produces;
      if (p.kind !== 'process' || !net.isConnected(b)) continue;
      const planned = plannedOutput(state, b);
      if (planned === 0) continue;
      const out = Math.min(planned, mulDiv(c.stock[p.input], p.outputPerTick, p.inputPerTick));
      if (out === 0) continue;
      c.stock[p.input] -= mulDivCeil(out, p.inputPerTick, p.outputPerTick);
      b.buffer[p.output] += out;
    }
  }
}

export function runDelivery(state: GameState, _events: GameEvent[], net: RoadNetwork = roadNetwork(state)): void {
  for (const b of sortedBuildings(state)) {
    if (!net.isConnected(b)) continue;
    const owner = state.companies.find((c) => c.id === b.owner);
    if (!owner || owner.eliminated) continue;
    for (const good of GOODS) {
      if (b.buffer[good] === 0) continue;
      owner.stock[good] += b.buffer[good];
      b.buffer[good] = 0;
    }
  }
}
