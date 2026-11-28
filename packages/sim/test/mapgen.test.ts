import { describe, expect, it } from 'vitest';
import {
  centerBox,
  createGame,
  defaultConfig,
  generateMap,
  MILLI,
  nearBox,
  neighbors4,
  seedRng,
  type Config,
  type GameMap,
  type ResourceTerrain,
  type TileIndex,
} from '../src/index.ts';

const SEEDS = Array.from({ length: 50 }, (_, i) => i * 7919 + 1);
const RESOURCES: readonly ResourceTerrain[] = ['gold', 'iron', 'forest'];
const gen = (seed: number, config: Config = defaultConfig()): GameMap => generateMap(config, seedRng(seed));

describe('generateMap', () => {
  it('is deterministic: same seed, same map', () => {
    expect(gen(1)).toEqual(gen(1));
    expect(gen(1)).not.toEqual(gen(2));
  });

  it('places the town center as a public-road square in the middle', () => {
    const c = defaultConfig();
    const m = gen(3, c);
    const box = centerBox(c);
    expect(box).toEqual({ x0: 11, y0: 11, x1: 12, y1: 12 });
    const centers = m.tiles.flatMap((t, i) => (t.terrain === 'center' ? [i] : []));
    expect(centers).toEqual([11 * 24 + 11, 11 * 24 + 12, 12 * 24 + 11, 12 * 24 + 12]);
    for (const i of centers) expect(m.tiles[i]?.road).toBe('public');
  });

  it('has four road arms, all connected to the center', () => {
    const c = defaultConfig();
    const m = gen(3, c);
    const roads = m.tiles.flatMap((t, i) => (t.road === 'public' ? [i] : []));
    // 4 center tiles + 4 arms of 8 (all fit on a 24x24 map).
    expect(roads).toHaveLength(4 + 4 * c.mapgen.roadArmLength);

    const start = roads[0] as TileIndex;
    const seen = new Set([start]);
    const queue = [start];
    for (let q = queue.shift(); q !== undefined; q = queue.shift()) {
      for (const n of neighbors4(m, q)) {
        if (m.tiles[n]?.road === 'public' && !seen.has(n)) {
          seen.add(n);
          queue.push(n);
        }
      }
    }
    expect(seen.size).toBe(roads.length);
  });

  it('clips road arms at the map edge', () => {
    const c = defaultConfig();
    c.map = { width: 10, height: 10 };
    c.mapgen.roadArmLength = 20;
    c.mapgen.clearRadius = 1;
    const m = gen(1, c);
    // Center 2x2 at (4..5, 4..5): arms reach 4 north, 4 south, 4 west, 4 east.
    expect(m.tiles.filter((t) => t.road === 'public')).toHaveLength(4 + 16);
  });

  it('respects terrain counts, amounts, the clear zone and roads across many seeds', () => {
    const c = defaultConfig();
    const box = centerBox(c);
    for (const seed of SEEDS) {
      const m = gen(seed, c);
      for (const terrain of RESOURCES) {
        const spec = c.mapgen[terrain];
        const n = m.tiles.filter((t) => t.terrain === terrain).length;
        expect(n, `${terrain} tiles, seed ${seed}`).toBeGreaterThanOrEqual(spec.clusters.min);
        expect(n, `${terrain} tiles, seed ${seed}`).toBeLessThanOrEqual(spec.clusters.max * spec.size.max);
      }
      m.tiles.forEach((t, i) => {
        const x = i % m.w;
        const y = Math.floor(i / m.w);
        if (t.terrain === 'lot' || t.terrain === 'center') {
          expect(t.amount).toBe(0);
        } else {
          expect(t.road, `resource on road at ${i}`).toBeNull();
          expect(nearBox(box, c.mapgen.clearRadius, x, y), `resource in clear zone at ${i}`).toBe(false);
        }
        if (t.terrain === 'forest') expect(t.amount).toBe(c.terrain.forest.start);
        if (t.terrain === 'gold' || t.terrain === 'iron') {
          const r = c.terrain[t.terrain];
          expect(t.amount % MILLI).toBe(0);
          expect(t.amount).toBeGreaterThanOrEqual(r.min);
          expect(t.amount).toBeLessThanOrEqual(r.max);
        }
        expect(t).toMatchObject({ owner: null, tenure: null, building: null });
      });
    }
  });

  it('varies between seeds', () => {
    const goldCounts = new Set(SEEDS.map((s) => gen(s).tiles.filter((t) => t.terrain === 'gold').length));
    expect(goldCounts.size).toBeGreaterThan(3);
  });

  it('fails loudly when there is no room for resources', () => {
    const c = defaultConfig();
    c.map = { width: 8, height: 8 };
    c.mapgen.clearRadius = 10;
    expect(() => gen(1, c)).toThrow(/no room/);
  });
});

describe('createGame', () => {
  const setup = [{ name: 'Acme' }, { name: 'Bonanza' }];

  it('creates companies 1..n with starting resources and an empty town', () => {
    const s = createGame(defaultConfig(), 42, setup);
    expect(s.companies.map((c) => [c.id, c.name, c.cash])).toEqual([
      [1, 'Acme', 30000],
      [2, 'Bonanza', 30000],
    ]);
    expect(s.nextId).toBe(3);
    expect(s.tick).toBe(0);
    expect(s.buildings).toEqual({});
    expect(s.winner).toBeNull();
  });

  it('is deterministic and plain JSON', () => {
    const a = createGame(defaultConfig(), 42, setup);
    expect(createGame(defaultConfig(), 42, setup)).toEqual(a);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
  });

  it('copies the config so later edits do not leak into the game', () => {
    const c = defaultConfig();
    const s = createGame(c, 1, setup);
    c.land.lotTaxCents = 9999;
    expect(s.config.land.lotTaxCents).toBe(200);
  });

  it('enforces 2-5 companies', () => {
    const c = defaultConfig();
    expect(() => createGame(c, 1, [{ name: 'Solo' }])).toThrow(/2-5 companies/);
    expect(() => createGame(c, 1, Array.from({ length: 6 }, (_, i) => ({ name: `C${i}` })))).toThrow(/2-5/);
    expect(() => createGame(c, 1, Array.from({ length: 5 }, (_, i) => ({ name: `C${i}` })))).not.toThrow();
  });

  it('rejects an invalid config', () => {
    const c = defaultConfig();
    c.mapgen.centerSize = 0;
    expect(() => createGame(c, 1, setup)).toThrow(/invalid config/);
  });
});
