// Small derived rules shared by commands and systems.

import type { BuildCost, Config } from './config.ts';
import type { Milli } from './fixed.ts';
import type { Building, BuildingType, Company, GameState, Id } from './types.ts';

/** Production slots at the building's current tier. */
export function tierSlots(config: Config, b: Building): number {
  return config.buildings[b.type].slots * b.tier;
}

/** Production workers the building wants. None until first construction finishes. */
export function workersNeeded(config: Config, b: Building): number {
  return b.status === 'constructing' ? 0 : tierSlots(config, b);
}

/** Construction crew the building wants: the tier-1 slot count while building or upgrading. */
export function crewNeeded(config: Config, b: Building): number {
  return b.status === 'active' ? 0 : config.buildings[b.type].slots;
}

/** Cost to upgrade from `fromTier` to `fromTier + 1`: (fromTier + 1) × the tier-1 build cost. */
export function upgradeCost(config: Config, type: BuildingType, fromTier: number): BuildCost {
  const base = config.buildings[type].cost;
  return { lumber: base.lumber * (fromTier + 1), iron: base.iron * (fromTier + 1) };
}

/** Iron to equip a building with tools: per production slot at its current tier. */
export function toolsCost(config: Config, b: Building): Milli {
  return config.tools.ironPerSlot * tierSlots(config, b);
}

/** All buildings in ascending id order. */
export function sortedBuildings(state: GameState): Building[] {
  return Object.values(state.buildings).sort((a, b) => a.id - b.id);
}

/** A company's buildings in its worker priority order. */
export function companyBuildings(state: GameState, company: Company): Building[] {
  const out: Building[] = [];
  for (const id of company.priority) {
    const b = state.buildings[id];
    if (b) out.push(b);
  }
  return out;
}

/** Company ids in turn order for this tick: ascending, starting at tick % n. */
export function rotationOrder(state: GameState): Id[] {
  const ids = state.companies.map((c) => c.id);
  const start = ids.length === 0 ? 0 : state.tick % ids.length;
  return [...ids.slice(start), ...ids.slice(0, start)];
}
