// Creating a new match.

import { validateConfig, type Config } from './config.ts';
import { generateMap } from './mapgen.ts';
import { seedRng } from './rng.ts';
import { newCompany } from './state.ts';
import type { GameState } from './types.ts';

export interface CompanySetup {
  name: string;
}

/**
 * A fresh match: a generated map, companies with ids 1..n, nothing owned or built.
 * The config is copied into the state so the state alone is enough to replay the match.
 */
export function createGame(config: Config, seed: number, companies: readonly CompanySetup[]): GameState {
  const errors = validateConfig(config);
  if (errors.length > 0) throw new Error(`invalid config:\n  ${errors.join('\n  ')}`);
  const { minCompanies, maxCompanies } = config.match;
  if (companies.length < minCompanies || companies.length > maxCompanies) {
    throw new RangeError(`a match needs ${minCompanies}-${maxCompanies} companies, got ${companies.length}`);
  }

  const cfg = JSON.parse(JSON.stringify(config)) as Config;
  const rng = seedRng(seed);
  const map = generateMap(cfg, rng);

  return {
    config: cfg,
    tick: 0,
    rng,
    map,
    companies: companies.map((c, i) => newCompany(i + 1, c.name, cfg)),
    buildings: {},
    pool: { unemployed: 0, arrived: 0 },
    nextId: companies.length + 1,
    winner: null,
  };
}
