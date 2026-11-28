// Game state, commands and events. Everything here is plain JSON data: no classes,
// Maps, Sets or functions, so state can be cloned, hashed, sent and replayed.

import type { Config } from './config.ts';
import type { Cents, Milli } from './fixed.ts';
import type { RngState } from './rng.ts';

export type Id = number;
/** Row-major tile index: y * width + x. */
export type TileIndex = number;

export const TERRAINS = ['lot', 'forest', 'gold', 'iron', 'center'] as const;
export type Terrain = (typeof TERRAINS)[number];

export const RESOURCE_TERRAINS = ['forest', 'gold', 'iron'] as const;
export type ResourceTerrain = (typeof RESOURCE_TERRAINS)[number];

export const GOODS = ['logs', 'lumber', 'ore', 'iron', 'gold'] as const;
export type Good = (typeof GOODS)[number];
export type GoodAmounts = Record<Good, Milli>;

export const BUILDING_TYPES = ['lumberCamp', 'sawmill', 'ironMine', 'goldMine', 'stampMill'] as const;
export type BuildingType = (typeof BUILDING_TYPES)[number];

/** 'public' roads are usable by everyone; a company Id marks a private road. */
export type RoadOwner = 'public' | Id;
/** Town lots are leased (land tax every tick); resource tiles are claimed. */
export type Tenure = 'lease' | 'claim';

export interface Tile {
  terrain: Terrain;
  /** Timber or ore remaining, in milli-units. 0 for lots and the center. */
  amount: Milli;
  owner: Id | null;
  tenure: Tenure | null;
  building: Id | null;
  road: RoadOwner | null;
}

export interface GameMap {
  w: number;
  h: number;
  tiles: Tile[];
}

export type BuildingStatus = 'constructing' | 'active' | 'upgrading';

export interface Building {
  id: Id;
  type: BuildingType;
  owner: Id;
  tier: number;
  /** Tiles this building covers, ascending. Length equals tier. */
  footprint: TileIndex[];
  status: BuildingStatus;
  /** Construction progress in basis-point-ticks; done at buildTicks × 10_000. */
  progressBp: number;
  /** Tile being added by an in-progress upgrade. */
  pendingTile: TileIndex | null;
  /** Filled production slots. 0 while first being constructed. */
  workers: number;
  /** Construction crew on site while constructing or upgrading (up to the tier-1 slots). */
  crew: number;
  tools: boolean;
  /** Output waiting for a road connection. */
  buffer: GoodAmounts;
  /** Fractional output not yet delivered as whole units. */
  carry: GoodAmounts;
}

export interface Company {
  id: Id;
  name: string;
  cash: Cents;
  /** Posted wage per worker per tick. */
  wage: Cents;
  stock: GoodAmounts;
  /** Building ids in the order they should receive workers. */
  priority: Id[];
  /** Consecutive ticks the company could not pay what it owed. */
  arrears: number;
  eliminated: boolean;
}

export interface WorkerPool {
  unemployed: number;
  /** Total workers that have ever arrived; unemployed + all workers + all crew must equal this. */
  arrived: number;
}

export interface GameState {
  config: Config;
  tick: number;
  rng: RngState;
  map: GameMap;
  /** Ordered by id. */
  companies: Company[];
  buildings: Record<Id, Building>;
  pool: WorkerPool;
  nextId: number;
  winner: Id | null;
}

export type Command =
  | { type: 'claimTile'; company: Id; tile: TileIndex }
  | { type: 'leaseLot'; company: Id; tile: TileIndex }
  | { type: 'releaseTile'; company: Id; tile: TileIndex }
  | { type: 'build'; company: Id; building: BuildingType; tile: TileIndex }
  | { type: 'upgrade'; company: Id; building: Id; tile: TileIndex }
  | { type: 'buyTools'; company: Id; building: Id }
  | { type: 'buildRoad'; company: Id; tile: TileIndex }
  | { type: 'demolish'; company: Id; building: Id }
  | { type: 'setWage'; company: Id; cents: Cents }
  | { type: 'setPriority'; company: Id; buildings: Id[] };

export type CommandType = Command['type'];

/** Why a command was refused. Checked in roughly this order: game, company, tile, command. */
export type RejectReason =
  | 'game_over'
  | 'unknown_command'
  | 'unknown_company'
  | 'company_eliminated'
  | 'tile_out_of_bounds'
  | 'not_claimable'
  | 'not_leasable'
  | 'already_yours'
  | 'tile_owned'
  | 'tile_not_owned'
  | 'tile_has_road'
  | 'tile_occupied'
  | 'wrong_terrain'
  | 'unknown_building_type'
  | 'insufficient_cash'
  | 'insufficient_lumber'
  | 'insufficient_iron'
  | 'invalid_wage'
  | 'invalid_priority'
  | 'not_your_building'
  | 'duplicate_building'
  | 'building_busy'
  | 'max_tier'
  | 'not_adjacent'
  | 'already_has_tools';

export type GameEvent =
  | { type: 'commandRejected'; tick: number; command: Command; reason: RejectReason }
  | { type: 'tileClaimed'; tick: number; company: Id; tile: TileIndex; cost: Cents }
  | { type: 'lotLeased'; tick: number; company: Id; tile: TileIndex }
  | { type: 'roadBuilt'; tick: number; company: Id; tile: TileIndex }
  | { type: 'wageChanged'; tick: number; company: Id; cents: Cents }
  | { type: 'priorityChanged'; tick: number; company: Id; buildings: Id[] }
  | { type: 'buildingStarted'; tick: number; building: Id; company: Id; buildingType: BuildingType; tile: TileIndex }
  | { type: 'buildingCompleted'; tick: number; building: Id; company: Id }
  | { type: 'upgradeStarted'; tick: number; building: Id; company: Id; tile: TileIndex; toTier: number }
  | { type: 'buildingUpgraded'; tick: number; building: Id; company: Id; tier: number }
  | { type: 'toolsBought'; tick: number; building: Id; company: Id; iron: Milli }
  | { type: 'buildingDemolished'; tick: number; building: Id; company: Id }
  | { type: 'tileReleased'; tick: number; company: Id; tile: TileIndex }
  | { type: 'workersHired'; tick: number; company: Id; count: number }
  | { type: 'workersQuit'; tick: number; company: Id; count: number }
  | { type: 'payroll'; tick: number; company: Id; wages: Cents; tax: Cents; shortfall: Cents }
  | { type: 'tileDepleted'; tick: number; tile: TileIndex }
  | { type: 'companyBankrupt'; tick: number; company: Id }
  | { type: 'gameWon'; tick: number; company: Id };
