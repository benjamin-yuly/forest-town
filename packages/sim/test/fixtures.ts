// Build small GameStates from ASCII maps so tests read like the board.
//
// One token per tile, separated by spaces. Token = symbol [owner digit] [tag letter].
//
//   .   town lot             F  forest        G  gold vein      I  iron deposit
//   C   town center (public road)             =  public road on a lot
//   r1  private road of company 1 (on a lot leased by 1)
//   L   lumber camp    S  sawmill    N  iron mine    M  gold mine    P  stamp mill
//
// An owner digit on plain terrain marks ownership: ".1" is a lot leased by company 1,
// "F2" is forest claimed by company 2. Buildings always need an owner: "L1".
// A tag letter groups tiles into one multi-tile building: "M1a M1a" is a tier-2 gold mine.
// Untagged building tokens are separate tier-1 buildings.
//
// Companies get ids 1..n (n = highest owner digit, or opts.companies). Buildings get the
// following ids in order of first appearance, reading row by row.

import {
  defaultConfig,
  emptyGoods,
  isContiguous4,
  makeTile,
  newCompany,
  seedRng,
  type Building,
  type BuildingType,
  type Config,
  type GameState,
  type Id,
  type Milli,
  type Terrain,
  type Tile,
  type TileIndex,
} from '../src/index.ts';

export interface FixtureOptions {
  config?: Config;
  seed?: number;
  /** Number of companies; defaults to the highest owner digit on the map. */
  companies?: number;
  /** Starting amounts per resource terrain; defaults come from the config. */
  amounts?: Partial<Record<'forest' | 'gold' | 'iron', Milli>>;
}

const TERRAIN_SYMBOLS: Record<string, Terrain> = { '.': 'lot', F: 'forest', G: 'gold', I: 'iron' };

const BUILDING_SYMBOLS: Record<string, BuildingType> = {
  L: 'lumberCamp',
  S: 'sawmill',
  N: 'ironMine',
  M: 'goldMine',
  P: 'stampMill',
};

const SYMBOL_OF_BUILDING = Object.fromEntries(
  Object.entries(BUILDING_SYMBOLS).map(([sym, type]) => [type, sym]),
) as Record<BuildingType, string>;

const SYMBOL_OF_TERRAIN: Record<Terrain, string> = { lot: '.', forest: 'F', gold: 'G', iron: 'I', center: 'C' };

const TOKEN = /^([.FGIC=rLSNMP])([1-9])?([a-z])?$/;

interface Group {
  type: BuildingType;
  owner: Id;
  tiles: TileIndex[];
}

export function fixture(ascii: string, opts: FixtureOptions = {}): GameState {
  const config = opts.config ?? defaultConfig();
  const rows = ascii
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => line.split(/\s+/));
  const firstRow = rows[0];
  if (!firstRow) throw new Error('fixture: empty map');
  const w = firstRow.length;
  const h = rows.length;
  rows.forEach((row, y) => {
    if (row.length !== w) throw new Error(`fixture: row ${y} has ${row.length} tiles, expected ${w}`);
  });

  const amountFor = (t: Terrain): Milli => {
    switch (t) {
      case 'forest':
        return opts.amounts?.forest ?? config.terrain.forest.start;
      case 'gold':
        return opts.amounts?.gold ?? Math.floor((config.terrain.gold.min + config.terrain.gold.max) / 2);
      case 'iron':
        return opts.amounts?.iron ?? Math.floor((config.terrain.iron.min + config.terrain.iron.max) / 2);
      default:
        return 0;
    }
  };

  const tiles: Tile[] = [];
  const groups = new Map<string, Group>();
  let maxOwner = 0;

  rows.forEach((row, y) => {
    row.forEach((token, x) => {
      const where = `fixture: token "${token}" at (${x}, ${y})`;
      const m = TOKEN.exec(token);
      if (!m) throw new Error(`${where} is not valid`);
      const sym = m[1] ?? '';
      const owner = m[2] === undefined ? null : Number(m[2]);
      const tag = m[3] ?? null;
      if (owner !== null) maxOwner = Math.max(maxOwner, owner);
      const index = y * w + x;

      const buildingType = BUILDING_SYMBOLS[sym];
      if (buildingType) {
        if (owner === null) throw new Error(`${where}: buildings need an owner digit`);
        const terrain = config.buildings[buildingType].placedOn;
        const tile = makeTile(terrain, amountFor(terrain));
        tile.owner = owner;
        tile.tenure = terrain === 'lot' ? 'lease' : 'claim';
        tiles.push(tile);
        const key = tag === null ? `#${index}` : `${buildingType}:${owner}:${tag}`;
        const group = groups.get(key) ?? { type: buildingType, owner, tiles: [] };
        group.tiles.push(index);
        groups.set(key, group);
        return;
      }

      if (tag !== null) throw new Error(`${where}: only buildings take a tag`);

      if (sym === 'C' || sym === '=') {
        if (owner !== null) throw new Error(`${where}: public tiles have no owner`);
        const tile = makeTile(sym === 'C' ? 'center' : 'lot');
        tile.road = 'public';
        tiles.push(tile);
        return;
      }

      if (sym === 'r') {
        if (owner === null) throw new Error(`${where}: private roads need an owner digit`);
        const tile = makeTile('lot');
        tile.owner = owner;
        tile.tenure = 'lease';
        tile.road = owner;
        tiles.push(tile);
        return;
      }

      const terrain = TERRAIN_SYMBOLS[sym];
      if (!terrain) throw new Error(`${where}: unknown symbol`);
      const tile = makeTile(terrain, amountFor(terrain));
      if (owner !== null) {
        tile.owner = owner;
        tile.tenure = terrain === 'lot' ? 'lease' : 'claim';
      }
      tiles.push(tile);
    });
  });

  const companyCount = opts.companies ?? maxOwner;
  if (maxOwner > companyCount) {
    throw new Error(`fixture: map uses company ${maxOwner} but only ${companyCount} companies exist`);
  }
  const companies = Array.from({ length: companyCount }, (_, i) => newCompany(i + 1, `Company ${i + 1}`, config));

  let nextId = companyCount + 1;
  const buildings: Record<Id, Building> = {};
  const dims = { w, h };
  for (const group of groups.values()) {
    const footprint = [...group.tiles].sort((a, b) => a - b);
    if (footprint.length > config.upgrade.maxTier) {
      throw new Error(`fixture: building with ${footprint.length} tiles exceeds max tier ${config.upgrade.maxTier}`);
    }
    if (!isContiguous4(dims, footprint)) {
      throw new Error(`fixture: tagged ${group.type} tiles ${footprint.join(',')} are not orthogonally connected`);
    }
    const id = nextId++;
    buildings[id] = {
      id,
      type: group.type,
      owner: group.owner,
      tier: footprint.length,
      footprint,
      status: 'active',
      progressBp: 0,
      pendingTile: null,
      workers: 0,
      crew: 0,
      tools: false,
      buffer: emptyGoods(),
      carry: emptyGoods(),
    };
    for (const t of footprint) {
      const tile = tiles[t];
      if (tile) tile.building = id;
    }
    companies.find((c) => c.id === group.owner)?.priority.push(id);
  }

  return {
    config,
    tick: 0,
    rng: seedRng(opts.seed ?? 1),
    map: { w, h, tiles },
    companies,
    buildings,
    pool: { unemployed: 0, arrived: 0 },
    nextId,
    winner: null,
  };
}

/** Inverse of fixture(): draws the map in the same notation. Multi-tile buildings get tags a, b, c... */
export function render(state: GameState): string {
  const { w, h, tiles } = state.map;
  const tags = new Map<Id, string>();
  let nextTag = 0;
  for (const b of Object.values(state.buildings).sort((a, z) => a.id - z.id)) {
    if (b.footprint.length > 1) tags.set(b.id, String.fromCharCode(97 + nextTag++));
  }
  const lines: string[] = [];
  for (let y = 0; y < h; y++) {
    const tokens: string[] = [];
    for (let x = 0; x < w; x++) {
      const tile = tiles[y * w + x];
      if (!tile) throw new Error(`render: missing tile at (${x}, ${y})`);
      tokens.push(renderTile(state, tile, tags));
    }
    lines.push(tokens.join(' '));
  }
  return lines.join('\n');
}

function renderTile(state: GameState, tile: Tile, tags: Map<Id, string>): string {
  if (tile.building !== null) {
    const b = state.buildings[tile.building];
    if (!b) throw new Error(`render: tile points at missing building ${tile.building}`);
    return `${SYMBOL_OF_BUILDING[b.type]}${b.owner}${tags.get(b.id) ?? ''}`;
  }
  if (tile.road === 'public') return tile.terrain === 'center' ? 'C' : '=';
  if (tile.road !== null) {
    if (tile.terrain !== 'lot') throw new Error('render: private roads off town lots have no symbol yet');
    return `r${tile.road}`;
  }
  return `${SYMBOL_OF_TERRAIN[tile.terrain]}${tile.owner ?? ''}`;
}
