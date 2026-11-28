// Every tunable number and table from game.md, as data. Tuning never touches system code.
// Values are placeholders from game.md §3–§8; open questions are flags (sim-plan.md §3.6).

import { BP_ONE, units, type Bp, type Cents, type Milli } from './fixed.ts';
import {
  BUILDING_TYPES,
  GOODS,
  RESOURCE_TERRAINS,
  TERRAINS,
  type BuildingType,
  type Good,
  type GoodAmounts,
  type ResourceTerrain,
  type Terrain,
} from './types.ts';

export interface HarvestSpec {
  kind: 'harvest';
  good: Good;
  /** Tier-1 output with all slots filled. */
  perTick: Milli;
}

export interface ProcessSpec {
  kind: 'process';
  input: Good;
  inputPerTick: Milli;
  output: Good;
  outputPerTick: Milli;
}

export interface BuildCost {
  lumber: Milli;
  iron: Milli;
}

export interface BuildingSpec {
  placedOn: Terrain;
  /** Tier-1 worker slots; tier t has slots × t. */
  slots: number;
  cost: BuildCost;
  buildTicks: number;
  produces: HarvestSpec | ProcessSpec;
}

export type AdjacencyNeighbor = BuildingType | 'road';

export interface Flags {
  /** Which neighboring resource tiles a building may harvest (game.md §10 Q1). */
  harvestNeighbors: 'own' | 'any' | 'none';
  /** Building keeps producing while an upgrade is under construction (Q2). */
  runWhileUpgrading: boolean;
  /** Tools wear out over time (Q3). One tools level for now. */
  toolsWear: boolean;
  /** Iron ore must be smelted before use (Q4). */
  ironNeedsSmelter: boolean;
  /** Gold vein amounts visible from the start (Q5). */
  goldVisible: boolean;
  /** Surplus lumber and iron can be sold at fixed prices (Q7). */
  sellSurplus: boolean;
  /** Road path length affects delivery (Q8). */
  roadDistanceMatters: boolean;
  /** [PROPOSAL] A stamp mill halves regrowth on adjacent forest tiles. */
  stampMillHurtsForest: boolean;
}

export interface Config {
  map: { width: number; height: number };
  terrain: {
    forest: { start: Milli; max: Milli; regrowPerTick: Milli };
    gold: { min: Milli; max: Milli };
    iron: { min: Milli; max: Milli };
  };
  /** What a harvest building collects from each resource terrain. */
  resourceGood: Record<ResourceTerrain, Good>;
  land: {
    lotTaxCents: Cents;
    claimFeeCents: Record<ResourceTerrain, Cents>;
    /** Added to the gold claim fee per whole unit of ore in the vein. */
    goldClaimFeePerUnitCents: Cents;
  };
  buildings: Record<BuildingType, BuildingSpec>;
  road: { cost: BuildCost };
  upgrade: { maxTier: number };
  tools: { ironPerSlot: Milli; bonusBp: Bp };
  adjacency: {
    /** Row building gets this change when the column building (or a road) is adjacent. */
    table: Record<BuildingType, Partial<Record<AdjacencyNeighbor, Bp>>>;
    minBp: Bp;
    maxBp: Bp;
    maxRoadsCounted: number;
  };
  workers: { arrivalsPerTick: number; defaultWageCents: Cents };
  prices: {
    goldCentsPerUnit: Cents;
    surplusCentsPerUnit: { lumber: Cents; iron: Cents };
  };
  start: { cashCents: Cents; stock: Partial<GoodAmounts> };
  bankruptcy: { arrearsTicks: number };
  /** Unconnected buildings buffer this many ticks of tier output, then stall. */
  delivery: { bufferTicks: number };
  flags: Flags;
}

export function defaultConfig(): Config {
  return {
    map: { width: 24, height: 24 },
    terrain: {
      forest: { start: units(30), max: units(30), regrowPerTick: units(1) },
      gold: { min: units(20), max: units(60) },
      iron: { min: units(100), max: units(200) },
    },
    resourceGood: { forest: 'logs', gold: 'ore', iron: 'iron' },
    land: {
      lotTaxCents: 200,
      claimFeeCents: { forest: 2000, iron: 3000, gold: 4000 },
      goldClaimFeePerUnitCents: 100,
    },
    buildings: {
      lumberCamp: {
        placedOn: 'forest',
        slots: 4,
        cost: { lumber: units(4), iron: 0 },
        buildTicks: 1,
        produces: { kind: 'harvest', good: 'logs', perTick: units(4) },
      },
      sawmill: {
        placedOn: 'lot',
        slots: 3,
        cost: { lumber: units(6), iron: units(2) },
        buildTicks: 2,
        produces: { kind: 'process', input: 'logs', inputPerTick: units(4), output: 'lumber', outputPerTick: units(2) },
      },
      ironMine: {
        placedOn: 'iron',
        slots: 4,
        cost: { lumber: units(6), iron: units(1) },
        buildTicks: 2,
        produces: { kind: 'harvest', good: 'iron', perTick: units(2) },
      },
      goldMine: {
        placedOn: 'gold',
        slots: 5,
        cost: { lumber: units(8), iron: units(4) },
        buildTicks: 3,
        produces: { kind: 'harvest', good: 'ore', perTick: units(3) },
      },
      stampMill: {
        placedOn: 'lot',
        slots: 4,
        cost: { lumber: units(8), iron: units(6) },
        buildTicks: 3,
        produces: { kind: 'process', input: 'ore', inputPerTick: units(2), output: 'gold', outputPerTick: units(1) },
      },
    },
    road: { cost: { lumber: units(1), iron: 0 } },
    upgrade: { maxTier: 4 },
    tools: { ironPerSlot: units(1), bonusBp: 2500 },
    adjacency: {
      table: {
        lumberCamp: { lumberCamp: -1500, sawmill: 2000, road: 500 },
        sawmill: { lumberCamp: 2500, sawmill: -2000, stampMill: -2000, road: 500 },
        ironMine: { ironMine: -1500, road: 500 },
        goldMine: { lumberCamp: 1000, ironMine: 1000, goldMine: -1500, stampMill: 2500, road: 500 },
        stampMill: { ironMine: 1000, goldMine: 2500, stampMill: -2000, road: 500 },
      },
      minBp: 5000,
      maxBp: 20000,
      maxRoadsCounted: 1,
    },
    workers: { arrivalsPerTick: 3, defaultWageCents: 200 },
    prices: { goldCentsPerUnit: 2000, surplusCentsPerUnit: { lumber: 300, iron: 500 } },
    start: { cashCents: 30000, stock: { lumber: units(20), iron: units(6) } },
    bankruptcy: { arrearsTicks: 3 },
    delivery: { bufferTicks: 3 },
    flags: {
      harvestNeighbors: 'own',
      runWhileUpgrading: true,
      toolsWear: false,
      ironNeedsSmelter: false,
      goldVisible: true,
      sellSurplus: false,
      roadDistanceMatters: false,
      stampMillHurtsForest: false,
    },
  };
}

/** Returns a list of problems; empty means the config is usable. */
export function validateConfig(c: Config): string[] {
  const errors: string[] = [];
  const int = (path: string, v: number, min = 0): void => {
    if (!Number.isSafeInteger(v) || v < min) errors.push(`${path} must be an integer >= ${min} (got ${v})`);
  };
  const isGood = (g: string): boolean => (GOODS as readonly string[]).includes(g);

  int('map.width', c.map.width, 1);
  int('map.height', c.map.height, 1);

  const f = c.terrain.forest;
  int('terrain.forest.start', f.start);
  int('terrain.forest.max', f.max);
  int('terrain.forest.regrowPerTick', f.regrowPerTick);
  if (f.start > f.max) errors.push('terrain.forest.start exceeds max');
  for (const t of ['gold', 'iron'] as const) {
    const r = c.terrain[t];
    int(`terrain.${t}.min`, r.min);
    int(`terrain.${t}.max`, r.max);
    if (r.min > r.max) errors.push(`terrain.${t}.min exceeds max`);
  }

  for (const t of RESOURCE_TERRAINS) {
    if (!isGood(c.resourceGood[t])) errors.push(`resourceGood.${t} is not a good`);
    int(`land.claimFeeCents.${t}`, c.land.claimFeeCents[t]);
  }
  int('land.lotTaxCents', c.land.lotTaxCents);
  int('land.goldClaimFeePerUnitCents', c.land.goldClaimFeePerUnitCents);

  for (const type of BUILDING_TYPES) {
    const spec = c.buildings[type] as BuildingSpec | undefined;
    if (!spec) {
      errors.push(`buildings.${type} is missing`);
      continue;
    }
    const p = `buildings.${type}`;
    if (!(TERRAINS as readonly string[]).includes(spec.placedOn) || spec.placedOn === 'center') {
      errors.push(`${p}.placedOn must be a buildable terrain`);
    }
    int(`${p}.slots`, spec.slots, 1);
    int(`${p}.buildTicks`, spec.buildTicks);
    int(`${p}.cost.lumber`, spec.cost.lumber);
    int(`${p}.cost.iron`, spec.cost.iron);
    const prod = spec.produces;
    if (prod.kind === 'harvest') {
      int(`${p}.produces.perTick`, prod.perTick, 1);
      const terrain = spec.placedOn as ResourceTerrain;
      if (!(RESOURCE_TERRAINS as readonly string[]).includes(spec.placedOn)) {
        errors.push(`${p} harvests but is not placed on a resource terrain`);
      } else if (c.resourceGood[terrain] !== prod.good) {
        errors.push(`${p} harvests ${prod.good} but ${terrain} yields ${c.resourceGood[terrain]}`);
      }
    } else {
      if (!isGood(prod.input)) errors.push(`${p}.produces.input is not a good`);
      if (!isGood(prod.output)) errors.push(`${p}.produces.output is not a good`);
      int(`${p}.produces.inputPerTick`, prod.inputPerTick, 1);
      int(`${p}.produces.outputPerTick`, prod.outputPerTick, 1);
    }
  }

  int('road.cost.lumber', c.road.cost.lumber);
  int('road.cost.iron', c.road.cost.iron);
  int('upgrade.maxTier', c.upgrade.maxTier, 1);
  int('tools.ironPerSlot', c.tools.ironPerSlot);
  int('tools.bonusBp', c.tools.bonusBp);

  const adj = c.adjacency;
  const neighbors: readonly string[] = [...BUILDING_TYPES, 'road'];
  for (const [row, cols] of Object.entries(adj.table)) {
    if (!(BUILDING_TYPES as readonly string[]).includes(row)) errors.push(`adjacency.table.${row} is not a building type`);
    for (const [col, bp] of Object.entries(cols)) {
      if (!neighbors.includes(col)) errors.push(`adjacency.table.${row}.${col} is not a neighbor type`);
      if (!Number.isSafeInteger(bp)) errors.push(`adjacency.table.${row}.${col} must be an integer`);
    }
  }
  int('adjacency.minBp', adj.minBp);
  int('adjacency.maxBp', adj.maxBp);
  if (!(adj.minBp <= BP_ONE && BP_ONE <= adj.maxBp)) errors.push('adjacency bounds must contain 1.0x');
  int('adjacency.maxRoadsCounted', adj.maxRoadsCounted);

  int('workers.arrivalsPerTick', c.workers.arrivalsPerTick);
  int('workers.defaultWageCents', c.workers.defaultWageCents);
  int('prices.goldCentsPerUnit', c.prices.goldCentsPerUnit);
  int('prices.surplusCentsPerUnit.lumber', c.prices.surplusCentsPerUnit.lumber);
  int('prices.surplusCentsPerUnit.iron', c.prices.surplusCentsPerUnit.iron);
  int('start.cashCents', c.start.cashCents);
  for (const [g, v] of Object.entries(c.start.stock)) {
    if (!isGood(g)) errors.push(`start.stock.${g} is not a good`);
    int(`start.stock.${g}`, v);
  }
  int('bankruptcy.arrearsTicks', c.bankruptcy.arrearsTicks, 1);
  int('delivery.bufferTicks', c.delivery.bufferTicks);

  return errors;
}
