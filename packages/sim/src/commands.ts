// Player commands: validation and application (sim-plan.md milestone 3).
//
// Commands arrive from clients and bots as JSON, so validation also checks shape, not
// just game rules. Validation never mutates state. Commands are applied one at a time,
// and each is validated against the state left by the ones before it, so a claim and a
// build on the same tile can go in the same tick.

import type { BuildCost } from './config.ts';
import { MILLI, type Cents } from './fixed.ts';
import { footprintNeighbors, isTileIndex } from './grid.ts';
import { rotationOrder, toolsCost, upgradeCost } from './rules.ts';
import { emptyGoods } from './state.ts';
import {
  BUILDING_TYPES,
  RESOURCE_TERRAINS,
  type Building,
  type Command,
  type Company,
  type GameEvent,
  type GameState,
  type Id,
  type RejectReason,
  type ResourceTerrain,
  type Tile,
  type TileIndex,
} from './types.ts';

export type SubmitResult = { ok: true } | { ok: false; reason: RejectReason };

/** Cost in cents to claim a resource tile. Gold veins cost more the richer they are. */
export function claimFee(state: GameState, tile: TileIndex): Cents {
  const t = state.map.tiles[tile];
  if (!t || !isResource(t)) throw new RangeError(`tile ${tile} is not a resource tile`);
  const land = state.config.land;
  const base = land.claimFeeCents[t.terrain];
  return t.terrain === 'gold' ? base + land.goldClaimFeePerUnitCents * Math.floor(t.amount / MILLI) : base;
}

/** Advisory check against the current state, e.g. to grey out a button. Does not mutate. */
export function submit(state: GameState, command: Command): SubmitResult {
  const reason = validateCommand(state, command);
  return reason === null ? { ok: true } : { ok: false, reason };
}

/** Returns why the command would be rejected right now, or null if it is valid. Does not mutate. */
export function validateCommand(state: GameState, cmd: Command): RejectReason | null {
  if (state.winner !== null) return 'game_over';
  if (typeof cmd !== 'object' || cmd === null || typeof cmd.type !== 'string') return 'unknown_command';
  const company = findCompany(state, cmd.company);
  if (!company) return 'unknown_company';
  if (company.eliminated) return 'company_eliminated';

  switch (cmd.type) {
    case 'claimTile': {
      const tile = tileAt(state, cmd.tile);
      if (!tile) return 'tile_out_of_bounds';
      if (!isResource(tile)) return 'not_claimable';
      const own = ownership(tile, company.id);
      if (own) return own;
      if (tile.road !== null) return 'tile_has_road';
      if (company.cash < claimFee(state, cmd.tile)) return 'insufficient_cash';
      return null;
    }

    case 'leaseLot': {
      const tile = tileAt(state, cmd.tile);
      if (!tile) return 'tile_out_of_bounds';
      if (tile.terrain !== 'lot') return 'not_leasable';
      const own = ownership(tile, company.id);
      if (own) return own;
      if (tile.road !== null) return 'tile_has_road';
      return null;
    }

    case 'build': {
      if (!(BUILDING_TYPES as readonly string[]).includes(cmd.building)) return 'unknown_building_type';
      const spec = state.config.buildings[cmd.building];
      const tile = tileAt(state, cmd.tile);
      if (!tile) return 'tile_out_of_bounds';
      if (tile.owner !== company.id) return 'tile_not_owned';
      if (tile.terrain !== spec.placedOn) return 'wrong_terrain';
      if (tile.building !== null) return 'tile_occupied';
      if (tile.road !== null) return 'tile_has_road';
      return affordable(company, spec.cost);
    }

    case 'buildRoad': {
      const tile = tileAt(state, cmd.tile);
      if (!tile) return 'tile_out_of_bounds';
      if (tile.owner !== company.id) return 'tile_not_owned';
      if (tile.building !== null) return 'tile_occupied';
      if (tile.road !== null) return 'tile_has_road';
      return affordable(company, state.config.road.cost);
    }

    case 'setWage':
      return Number.isSafeInteger(cmd.cents) && cmd.cents >= 0 ? null : 'invalid_wage';

    case 'setPriority': {
      if (!Array.isArray(cmd.buildings)) return 'invalid_priority';
      const seen = new Set<Id>();
      for (const id of cmd.buildings) {
        if (state.buildings[id]?.owner !== company.id) return 'not_your_building';
        if (seen.has(id)) return 'duplicate_building';
        seen.add(id);
      }
      return null;
    }

    case 'releaseTile': {
      const tile = tileAt(state, cmd.tile);
      if (!tile) return 'tile_out_of_bounds';
      if (tile.owner !== company.id) return 'tile_not_owned';
      if (tile.building !== null) return 'tile_occupied';
      return null;
    }

    case 'upgrade': {
      const b = ownBuilding(state, company, cmd.building);
      if (!b) return 'not_your_building';
      if (b.status !== 'active') return 'building_busy';
      if (b.tier >= state.config.upgrade.maxTier) return 'max_tier';
      const tile = tileAt(state, cmd.tile);
      if (!tile) return 'tile_out_of_bounds';
      if (tile.owner !== company.id) return 'tile_not_owned';
      if (tile.building !== null) return 'tile_occupied';
      if (tile.road !== null) return 'tile_has_road';
      if (tile.terrain !== state.config.buildings[b.type].placedOn) return 'wrong_terrain';
      if (!footprintNeighbors(state.map, b.footprint, 4).includes(cmd.tile)) return 'not_adjacent';
      return affordable(company, upgradeCost(state.config, b.type, b.tier));
    }

    case 'buyTools': {
      const b = ownBuilding(state, company, cmd.building);
      if (!b) return 'not_your_building';
      if (b.tools) return 'already_has_tools';
      if (company.stock.iron < toolsCost(state.config, b)) return 'insufficient_iron';
      return null;
    }

    case 'demolish':
      return ownBuilding(state, company, cmd.building) ? null : 'not_your_building';

    default:
      return 'unknown_command';
  }
}

/** Validates and applies one command. Emits either its effect events or a rejection. */
export function applyCommand(state: GameState, cmd: Command, events: GameEvent[]): boolean {
  const reason = validateCommand(state, cmd);
  const tick = state.tick;
  if (reason !== null) {
    events.push({ type: 'commandRejected', tick, command: cmd, reason });
    return false;
  }
  // Validation guarantees the company and tiles below exist.
  const company = findCompany(state, cmd.company) as Company;

  switch (cmd.type) {
    case 'claimTile': {
      const cost = claimFee(state, cmd.tile);
      const tile = state.map.tiles[cmd.tile] as Tile;
      company.cash -= cost;
      tile.owner = company.id;
      tile.tenure = 'claim';
      events.push({ type: 'tileClaimed', tick, company: company.id, tile: cmd.tile, cost });
      break;
    }

    case 'leaseLot': {
      const tile = state.map.tiles[cmd.tile] as Tile;
      tile.owner = company.id;
      tile.tenure = 'lease';
      events.push({ type: 'lotLeased', tick, company: company.id, tile: cmd.tile });
      break;
    }

    case 'build': {
      const spec = state.config.buildings[cmd.building];
      const tile = state.map.tiles[cmd.tile] as Tile;
      pay(company, spec.cost);
      const id = state.nextId++;
      state.buildings[id] = {
        id,
        type: cmd.building,
        owner: company.id,
        tier: 1,
        footprint: [cmd.tile],
        status: 'constructing',
        progressBp: 0,
        pendingTile: null,
        workers: 0,
        crew: 0,
        tools: false,
        buffer: emptyGoods(),
        carry: emptyGoods(),
      };
      tile.building = id;
      company.priority.push(id);
      events.push({ type: 'buildingStarted', tick, building: id, company: company.id, buildingType: cmd.building, tile: cmd.tile });
      break;
    }

    case 'buildRoad': {
      const tile = state.map.tiles[cmd.tile] as Tile;
      pay(company, state.config.road.cost);
      tile.road = company.id;
      events.push({ type: 'roadBuilt', tick, company: company.id, tile: cmd.tile });
      break;
    }

    case 'setWage':
      company.wage = cmd.cents;
      events.push({ type: 'wageChanged', tick, company: company.id, cents: cmd.cents });
      break;

    case 'setPriority': {
      // Listed buildings first, in the given order; any not listed keep their relative order after.
      const listed = new Set(cmd.buildings);
      company.priority = [...cmd.buildings, ...company.priority.filter((id) => !listed.has(id))];
      events.push({ type: 'priorityChanged', tick, company: company.id, buildings: [...company.priority] });
      break;
    }

    case 'releaseTile': {
      const tile = state.map.tiles[cmd.tile] as Tile;
      tile.owner = null;
      tile.tenure = null;
      // A private road cannot outlive the land under it.
      if (tile.road === company.id) tile.road = null;
      events.push({ type: 'tileReleased', tick, company: company.id, tile: cmd.tile });
      break;
    }

    case 'upgrade': {
      const b = state.buildings[cmd.building] as Building;
      pay(company, upgradeCost(state.config, b.type, b.tier));
      b.status = 'upgrading';
      b.progressBp = 0;
      b.pendingTile = cmd.tile;
      // Reserve the tile now so the site shows on the map while the crew works.
      (state.map.tiles[cmd.tile] as Tile).building = b.id;
      events.push({ type: 'upgradeStarted', tick, building: b.id, company: company.id, tile: cmd.tile, toTier: b.tier + 1 });
      break;
    }

    case 'buyTools': {
      const b = state.buildings[cmd.building] as Building;
      const iron = toolsCost(state.config, b);
      company.stock.iron -= iron;
      b.tools = true;
      events.push({ type: 'toolsBought', tick, building: b.id, company: company.id, iron });
      break;
    }

    case 'demolish': {
      const b = state.buildings[cmd.building] as Building;
      // Everyone on site goes back to the town pool. Materials and buffered goods are lost.
      state.pool.unemployed += b.workers + b.crew;
      const tiles = b.pendingTile === null ? b.footprint : [...b.footprint, b.pendingTile];
      for (const t of tiles) (state.map.tiles[t] as Tile).building = null;
      Reflect.deleteProperty(state.buildings, b.id);
      company.priority = company.priority.filter((id) => id !== b.id);
      events.push({ type: 'buildingDemolished', tick, building: b.id, company: company.id });
      break;
    }

    default:
      // Unreachable: validateCommand rejects everything else.
      break;
  }
  return true;
}

/**
 * Fair processing order. Each company's commands keep their submission order, and
 * companies take turns one command at a time. The company that goes first rotates every
 * tick (tick % companies), so no seat always wins a race for the same tile.
 * Commands naming an unknown company go last (they will be rejected).
 */
export function orderCommands(state: GameState, commands: readonly Command[]): Command[] {
  const rotation = rotationOrder(state);
  const queues = new Map<Id, Command[]>(rotation.map((id) => [id, []]));
  const strays: Command[] = [];
  for (const cmd of commands) {
    const queue = typeof cmd === 'object' && cmd !== null ? queues.get(cmd.company) : undefined;
    if (queue) queue.push(cmd);
    else strays.push(cmd);
  }
  const ordered: Command[] = [];
  for (let round = 0, added = true; added; round++) {
    added = false;
    for (const id of rotation) {
      const cmd = queues.get(id)?.[round];
      if (cmd) {
        ordered.push(cmd);
        added = true;
      }
    }
  }
  return [...ordered, ...strays];
}

/** Applies a tick's commands in fair order (tick pipeline step 1). */
export function applyCommands(state: GameState, commands: readonly Command[], events: GameEvent[]): void {
  for (const cmd of orderCommands(state, commands)) applyCommand(state, cmd, events);
}

function findCompany(state: GameState, id: unknown): Company | undefined {
  return typeof id === 'number' ? state.companies.find((c) => c.id === id) : undefined;
}

function ownBuilding(state: GameState, company: Company, id: unknown): Building | undefined {
  if (typeof id !== 'number') return undefined;
  const b = state.buildings[id];
  return b?.owner === company.id ? b : undefined;
}

function tileAt(state: GameState, index: unknown): Tile | undefined {
  return typeof index === 'number' && isTileIndex(state.map, index) ? state.map.tiles[index] : undefined;
}

function isResource(tile: Tile): tile is Tile & { terrain: ResourceTerrain } {
  return (RESOURCE_TERRAINS as readonly string[]).includes(tile.terrain);
}

function ownership(tile: Tile, company: Id): RejectReason | null {
  if (tile.owner === company) return 'already_yours';
  if (tile.owner !== null) return 'tile_owned';
  return null;
}

function affordable(company: Company, cost: BuildCost): RejectReason | null {
  if (company.stock.lumber < cost.lumber) return 'insufficient_lumber';
  if (company.stock.iron < cost.iron) return 'insufficient_iron';
  return null;
}

function pay(company: Company, cost: BuildCost): void {
  company.stock.lumber -= cost.lumber;
  company.stock.iron -= cost.iron;
}
