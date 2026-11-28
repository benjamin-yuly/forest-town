import { describe, expect, it } from 'vitest';
import { BUILDING_TYPES, defaultConfig, newCompany, validateConfig } from '../src/index.ts';

describe('config', () => {
  it('default config is valid', () => {
    expect(validateConfig(defaultConfig())).toEqual([]);
  });

  it('defaultConfig returns a fresh object each time', () => {
    const a = defaultConfig();
    a.buildings.sawmill.slots = 99;
    expect(defaultConfig().buildings.sawmill.slots).toBe(3);
  });

  it('every building type has an adjacency row', () => {
    const c = defaultConfig();
    for (const t of BUILDING_TYPES) expect(c.adjacency.table[t]).toBeDefined();
  });

  it('gold buildings need the most iron (game.md decision)', () => {
    const b = defaultConfig().buildings;
    const goldIron = Math.min(b.goldMine.cost.iron, b.stampMill.cost.iron);
    for (const t of ['lumberCamp', 'sawmill', 'ironMine'] as const) {
      expect(b[t].cost.iron).toBeLessThan(goldIron);
    }
  });

  it('catches bad values', () => {
    const c = defaultConfig();
    c.map.width = 0;
    c.buildings.lumberCamp.produces = { kind: 'harvest', good: 'ore', perTick: 1000 };
    c.terrain.gold.min = c.terrain.gold.max + 1;
    c.adjacency.minBp = 12_000;
    (c.adjacency.table.sawmill as Record<string, number>)['saloon'] = 100;
    const errors = validateConfig(c);
    expect(errors.some((e) => e.startsWith('map.width'))).toBe(true);
    expect(errors.some((e) => e.includes('lumberCamp harvests ore'))).toBe(true);
    expect(errors.some((e) => e.includes('terrain.gold.min exceeds max'))).toBe(true);
    expect(errors.some((e) => e.includes('adjacency bounds'))).toBe(true);
    expect(errors.some((e) => e.includes('adjacency.table.sawmill.saloon'))).toBe(true);
  });

  it('new companies start with the configured stock', () => {
    const co = newCompany(1, 'A', defaultConfig());
    expect(co).toMatchObject({ cash: 30000, wage: 200, arrears: 0, eliminated: false });
    expect(co.stock).toEqual({ logs: 0, lumber: 20000, ore: 0, iron: 6000, gold: 0 });
  });
});
