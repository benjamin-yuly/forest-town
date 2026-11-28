// Small constructors shared by map generation, createGame and test fixtures.

import type { Config } from './config.ts';
import type { Milli } from './fixed.ts';
import { GOODS, type Company, type GoodAmounts, type Id, type Terrain, type Tile } from './types.ts';

export function emptyGoods(): GoodAmounts {
  const g = {} as GoodAmounts;
  for (const good of GOODS) g[good] = 0;
  return g;
}

export function makeTile(terrain: Terrain, amount: Milli = 0): Tile {
  return {
    terrain,
    amount,
    owner: null,
    tenure: null,
    building: null,
    // The town center is the hub of the public road network.
    road: terrain === 'center' ? 'public' : null,
  };
}

export function newCompany(id: Id, name: string, config: Config): Company {
  return {
    id,
    name,
    cash: config.start.cashCents,
    wage: config.workers.defaultWageCents,
    stock: { ...emptyGoods(), ...config.start.stock },
    priority: [],
    arrears: 0,
    eliminated: false,
  };
}
