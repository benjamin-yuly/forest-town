import { describe, expect, it } from 'vitest';
import {
  defaultConfig,
  harvestTiles,
  plannedOutput,
  runDelivery,
  runHarvest,
  runProcessing,
  type Building,
  type Config,
  type GameEvent,
  type GameState,
} from '../src/index.ts';
import { fixture, type FixtureOptions } from './fixtures.ts';

function b(s: GameState, id: number): Building {
  const found = s.buildings[id];
  if (!found) throw new Error(`no building ${id}`);
  return found;
}

const co = (s: GameState, id = 1) => {
  const c = s.companies.find((x) => x.id === id);
  if (!c) throw new Error(`no company ${id}`);
  return c;
};

/** Harvest, process and deliver once, like steps 4–6 of a tick. */
function produce(s: GameState): GameEvent[] {
  const events: GameEvent[] = [];
  runHarvest(s, events);
  runProcessing(s, events);
  runDelivery(s, events);
  return events;
}

function withFlags(edit: (c: Config) => void): FixtureOptions {
  const config = defaultConfig();
  edit(config);
  return { config, companies: 2 };
}

describe('harvest', () => {
  // 0 F1 (claimed by 1)   1 L1 (lumber camp, building 3)   2 C (center, a road)
  const camp = (opts: FixtureOptions = { companies: 2 }) => {
    const s = fixture('F1 L1 C', opts);
    b(s, 3).workers = 4;
    return s;
  };

  it('output = base × tier × staffing × adjacency × tools', () => {
    const s = camp();
    expect(plannedOutput(s, b(s, 3))).toBe(4200); // 4 logs × 1.05 (road next door)
    b(s, 3).workers = 2;
    expect(plannedOutput(s, b(s, 3))).toBe(2100);
    b(s, 3).tools = true;
    expect(plannedOutput(s, b(s, 3))).toBe(2625);
    b(s, 3).workers = 0;
    expect(plannedOutput(s, b(s, 3))).toBe(0);
  });

  it('takes from the richest tile first and delivers to the stockpile', () => {
    const s = camp();
    produce(s);
    // Both tiles start at 30 logs; ties go to the lower index (tile 0).
    expect(s.map.tiles.map((t) => t.amount)).toEqual([25_800, 30_000, 0]);
    expect(co(s).stock.logs).toBe(4200);
    produce(s);
    expect(s.map.tiles.map((t) => t.amount)).toEqual([25_800, 25_800, 0]);
    expect(co(s).stock.logs).toBe(8400);
  });

  it('spans tiles when one runs out, and reports depletion once', () => {
    const s = camp();
    const [t0, t1] = s.map.tiles;
    if (!t0 || !t1) throw new Error('missing tiles');
    t0.amount = 1000;
    t1.amount = 2000;
    const events = produce(s);
    expect(co(s).stock.logs).toBe(3000);
    expect(events.filter((e) => e.type === 'tileDepleted').map((e) => e.type === 'tileDepleted' && e.tile)).toEqual([
      1, 0,
    ]);
    expect(produce(s)).toEqual([]);
    expect(co(s).stock.logs).toBe(3000);
  });

  it('only harvests neighboring tiles the flag allows', () => {
    const unowned = { companies: 2 };
    const own = fixture('F L1 C', unowned);
    expect(harvestTiles(own, b(own, 3))).toEqual([1]);

    const anyOwner = fixture('F L1 C', withFlags((c) => (c.flags.harvestNeighbors = 'any')));
    expect(harvestTiles(anyOwner, b(anyOwner, 3))).toEqual([0, 1]);

    const none = fixture('F1 L1 C', withFlags((c) => (c.flags.harvestNeighbors = 'none')));
    expect(harvestTiles(none, b(none, 3))).toEqual([1]);

    const rival = fixture('F2 L1 C', withFlags((c) => (c.flags.harvestNeighbors = 'own')));
    expect(harvestTiles(rival, b(rival, 3))).toEqual([1]);
  });

  it('does not harvest a tile paved with a road', () => {
    const s = camp();
    const t0 = s.map.tiles[0];
    if (t0) t0.road = 1;
    expect(harvestTiles(s, b(s, 3))).toEqual([1]);
  });

  it('an unconnected harvester buffers up to its cap, then stalls; a road flushes it', () => {
    // 0 F1   1 L1   2 . (not a road yet)   3 C
    const s = fixture('F1 L1 . C', { companies: 2 });
    b(s, 3).workers = 4;
    for (let i = 0; i < 4; i++) produce(s);
    // Cap is 3 ticks × 4 logs. No road bonus, so 4 logs per tick: 4, 8, 12, 12.
    expect(b(s, 3).buffer.logs).toBe(12_000);
    expect(co(s).stock.logs).toBe(0);
    expect((s.map.tiles[0]?.amount ?? 0) + (s.map.tiles[1]?.amount ?? 0)).toBe(60_000 - 12_000);

    const lot = s.map.tiles[2];
    if (lot) lot.road = 'public';
    produce(s);
    // The buffer flushes and this tick's 4.2 logs (now with a road bonus) arrive too.
    expect(b(s, 3).buffer.logs).toBe(0);
    expect(co(s).stock.logs).toBe(16_200);
  });

  it('produces while upgrading only if the flag allows, never while first being built', () => {
    const on = camp();
    b(on, 3).status = 'upgrading';
    expect(plannedOutput(on, b(on, 3))).toBe(4200);

    const off = camp(withFlags((c) => (c.flags.runWhileUpgrading = false)));
    b(off, 3).status = 'upgrading';
    expect(plannedOutput(off, b(off, 3))).toBe(0);

    const building = camp();
    b(building, 3).status = 'constructing';
    expect(plannedOutput(building, b(building, 3))).toBe(0);
  });

  it('scales with tier', () => {
    const s = fixture('L1a L1a C', { companies: 2 });
    b(s, 3).workers = 8;
    expect(plannedOutput(s, b(s, 3))).toBe(8400);
  });
});

describe('processing', () => {
  const mill = (logs: number) => {
    const s = fixture('C S1', { companies: 2 });
    b(s, 3).workers = 3;
    co(s).stock.logs = logs;
    return s;
  };

  it('converts stock at the recipe ratio (sawmill: 2 logs per lumber)', () => {
    const s = mill(10_000);
    produce(s);
    // 2 lumber × 1.05 (center road) = 2.1 lumber, from 4.2 logs.
    expect(co(s).stock.logs).toBe(5_800);
    expect(co(s).stock.lumber).toBe(20_000 + 2_100);
  });

  it('is limited by input, rounding consumption up', () => {
    const short = mill(1_000);
    produce(short);
    expect(co(short).stock).toMatchObject({ logs: 0, lumber: 20_500 });

    const odd = mill(1_001);
    produce(odd);
    expect(co(odd).stock).toMatchObject({ logs: 1, lumber: 20_500 });
  });

  it('gets no input without a road connection', () => {
    const s = fixture('S1 . C', { companies: 2 });
    b(s, 3).workers = 3;
    co(s).stock.logs = 10_000;
    produce(s);
    expect(co(s).stock.logs).toBe(10_000);
  });

  it("feeds processors in the company's priority order", () => {
    const s = fixture('S1 C S1', { companies: 2 });
    b(s, 3).workers = 3;
    b(s, 4).workers = 3;
    co(s).priority = [4, 3];
    co(s).stock.logs = 4_200;
    runProcessing(s, []);
    expect([b(s, 3).buffer.lumber, b(s, 4).buffer.lumber]).toEqual([0, 2_100]);
  });

  it('stamp mills crush ore into gold', () => {
    const s = fixture('C P1', { companies: 2 });
    b(s, 3).workers = 4;
    co(s).stock.ore = 10_000;
    produce(s);
    // 1 gold × 1.05 = 1.05 gold, from 2.1 ore.
    expect(co(s).stock).toMatchObject({ ore: 7_900, gold: 1_050 });
  });
});
