import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  defaultConfig,
  openSlots,
  runHiring,
  runLedger,
  tick,
  type Building,
  type Command,
  type Config,
  type GameEvent,
  type GameState,
} from '../src/index.ts';
import { fixture } from './fixtures.ts';

// ---------- helpers ----------

function configWith(edit: (c: Config) => void): Config {
  const c = defaultConfig();
  edit(c);
  return c;
}

/** Runs one tick per entry, collecting all events. */
function play(start: GameState, perTick: Command[][]): { state: GameState; events: GameEvent[] } {
  let state = start;
  const events: GameEvent[] = [];
  for (const cmds of perTick) {
    const r = tick(state, cmds);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}

const idle = (n: number): Command[][] => Array.from({ length: n }, () => []);

function building(s: GameState, id: number): Building {
  const b = s.buildings[id];
  if (!b) throw new Error(`no building ${id}`);
  return b;
}

const company = (s: GameState, id: number) => {
  const c = s.companies.find((x) => x.id === id);
  if (!c) throw new Error(`no company ${id}`);
  return c;
};

function rejection(s: GameState, cmd: Command): string | null {
  const events: GameEvent[] = [];
  applyCommand(s, cmd, events);
  const e = events[0];
  return e?.type === 'commandRejected' ? e.reason : null;
}

/** Everyone who ever arrived is either unemployed or on some building. */
function expectWorkersConserved(s: GameState): void {
  const onSite = Object.values(s.buildings).reduce((n, b) => n + b.workers + b.crew, 0);
  expect(s.pool.unemployed + onSite).toBe(s.pool.arrived);
}

// ---------- construction ----------

describe('construction', () => {
  const plenty = configWith((c) => {
    c.workers.arrivalsPerTick = 10;
  });

  it.each([
    ['lumberCamp', 0, 1],
    ['sawmill', 1, 2],
    ['stampMill', 1, 3],
  ] as const)('a fully crewed %s finishes after its build ticks', (type, tile, buildTicks) => {
    const s0 = fixture('F1 .1 =\n.  .  C', { config: plenty, companies: 2 });
    const cmd: Command = { type: 'build', company: 1, building: type, tile };
    const { state, events } = play(s0, [[cmd], ...idle(buildTicks)]);
    const done = events.find((e) => e.type === 'buildingCompleted');
    expect(done).toMatchObject({ tick: buildTicks, building: 3, company: 1 });
    const b = building(state, 3);
    expect(b.status).toBe('active');
    expect(b.crew).toBe(0);
    // The crew went back to the pool and were rehired as production workers.
    expect(b.workers).toBe(plenty.buildings[type].slots);
    expectWorkersConserved(state);
  });

  it('a partial crew builds proportionally slower', () => {
    // Sawmill: 3 slots, 2 build ticks. 2 arrivals per tick.
    // t0 hire 2 | t1 +2/3 -> 6666, hire 1 | t2 +3/3 -> 16666 | t3 -> 26666 >= 20000 done.
    const config = configWith((c) => {
      c.workers.arrivalsPerTick = 2;
    });
    const s0 = fixture('.1 =\n.  C', { config, companies: 2 });
    const { state, events } = play(s0, [[{ type: 'build', company: 1, building: 'sawmill', tile: 0 }], ...idle(3)]);
    expect(events.find((e) => e.type === 'buildingCompleted')).toMatchObject({ tick: 3 });
    expect(building(state, 3).status).toBe('active');
    expectWorkersConserved(state);
  });

  it('a company that cannot pay loses its crew and its build stalls', () => {
    const config = configWith((c) => {
      c.start.cashCents = 0;
    });
    const s0 = fixture('.1 =\n.  C', { config, companies: 2 });
    const { state, events } = play(s0, [[{ type: 'build', company: 1, building: 'sawmill', tile: 0 }], ...idle(4)]);
    expect(building(state, 3)).toMatchObject({ status: 'constructing', crew: 0, progressBp: 0 });
    expect(company(state, 1).arrears).toBe(5);
    expect(events.filter((e) => e.type === 'workersQuit')).toHaveLength(1);
    expect(events.some((e) => e.type === 'buildingCompleted')).toBe(false);
    expectWorkersConserved(state);
  });
});

// ---------- hiring ----------

describe('hiring', () => {
  /** Two companies, each with an active sawmill (3 slots): building 3 for company 1, 4 for company 2. */
  function twoSawmills(arrivals: number, wages: [number, number]): GameState {
    const config = configWith((c) => {
      c.workers.arrivalsPerTick = arrivals;
    });
    const s = fixture('S1 S2', { config });
    company(s, 1).wage = wages[0];
    company(s, 2).wage = wages[1];
    return s;
  }

  it('fills the highest wage first', () => {
    const s = twoSawmills(4, [300, 200]);
    const events: GameEvent[] = [];
    runHiring(s, events);
    expect([building(s, 3).workers, building(s, 4).workers]).toEqual([3, 1]);
    expect(s.pool).toEqual({ unemployed: 0, arrived: 4 });
    expect(events).toEqual([
      { type: 'workersHired', tick: 0, company: 1, count: 3 },
      { type: 'workersHired', tick: 0, company: 2, count: 1 },
    ]);
  });

  it('splits ties evenly, rotating who gets the odd worker', () => {
    const s = twoSawmills(3, [200, 200]);
    runHiring(s, []);
    expect([building(s, 3).workers, building(s, 4).workers]).toEqual([2, 1]);

    const t = twoSawmills(3, [200, 200]);
    t.tick = 1;
    runHiring(t, []);
    expect([building(t, 3).workers, building(t, 4).workers]).toEqual([1, 2]);
  });

  it('skips companies below the reservation wage or in arrears', () => {
    const s = twoSawmills(6, [99, 500]);
    company(s, 2).arrears = 1;
    runHiring(s, []);
    expect([building(s, 3).workers, building(s, 4).workers]).toEqual([0, 0]);
    expect(s.pool.unemployed).toBe(6);
  });

  it('fills buildings in priority order, crew before production', () => {
    const config = configWith((c) => {
      c.workers.arrivalsPerTick = 4;
    });
    const s = fixture('S1 S1 .1', { config, companies: 2 });
    company(s, 1).priority = [4, 3];
    runHiring(s, []);
    expect([building(s, 3).workers, building(s, 4).workers]).toEqual([1, 3]);

    // An upgrading building wants its crew filled before its production slots.
    const u = fixture('S1 .1', { config, companies: 2 });
    const b = building(u, 3);
    b.status = 'upgrading';
    b.pendingTile = 1;
    expect(openSlots(u, company(u, 1))).toBe(3 + 3);
    runHiring(u, []);
    expect([b.crew, b.workers]).toEqual([3, 1]);
  });

  it('a building under first construction wants crew only', () => {
    const s = fixture('S1', { companies: 2 });
    building(s, 3).status = 'constructing';
    expect(openSlots(s, company(s, 1))).toBe(3);
  });
});

// ---------- ledger ----------

describe('ledger', () => {
  function paying(cash: number): GameState {
    const s = fixture('S1 .1 .1', { companies: 2 });
    building(s, 3).workers = 3;
    s.pool.arrived = 3;
    company(s, 1).cash = cash;
    return s;
  }

  it('pays wages for workers and crew plus land tax on leased lots', () => {
    const s = paying(30000);
    building(s, 3).crew = 1;
    s.pool.arrived = 4;
    const events: GameEvent[] = [];
    runLedger(s, events);
    // 4 people × 200 + 3 leased lots × 200.
    expect(company(s, 1).cash).toBe(30000 - 800 - 600);
    expect(events[0]).toEqual({ type: 'payroll', tick: 0, company: 1, wages: 800, tax: 600, shortfall: 0 });
    // Company 2 owes nothing but still gets a payroll line.
    expect(events[1]).toEqual({ type: 'payroll', tick: 0, company: 2, wages: 0, tax: 0, shortfall: 0 });
  });

  it('a company that cannot pay goes into arrears and its workers quit', () => {
    const s = paying(500);
    const events: GameEvent[] = [];
    runLedger(s, events);
    expect(company(s, 1)).toMatchObject({ cash: 0, arrears: 1 });
    expect(building(s, 3).workers).toBe(0);
    expect(s.pool.unemployed).toBe(3);
    expect(events.slice(0, 2)).toEqual([
      { type: 'payroll', tick: 0, company: 1, wages: 600, tax: 600, shortfall: 700 },
      { type: 'workersQuit', tick: 0, company: 1, count: 3 },
    ]);
    expectWorkersConserved(s);
  });

  it('arrears count consecutive misses and reset once paid in full', () => {
    const s = paying(0);
    runLedger(s, []);
    runLedger(s, []);
    expect(company(s, 1).arrears).toBe(2);
    company(s, 1).cash = 1000;
    runLedger(s, []);
    expect(company(s, 1)).toMatchObject({ arrears: 0, cash: 1000 - 600 });
  });

  it('skips eliminated companies', () => {
    const s = paying(0);
    company(s, 1).eliminated = true;
    const events: GameEvent[] = [];
    runLedger(s, events);
    expect(events.map((e) => e.type === 'payroll' && e.company)).toEqual([2]);
  });
});

// ---------- upgrade ----------

describe('upgrade', () => {
  // 0 M1   1 G1   2 G
  // 3 .1   4 .    5 G1
  const MAP = 'M1 G1 G\n.1 .  G1';
  const rich = configWith((c) => {
    c.workers.arrivalsPerTick = 10;
    c.start.stock = { lumber: 100_000, iron: 100_000 };
  });
  const up = (tile: number): Command => ({ type: 'upgrade', company: 1, building: 3, tile });

  it('pays (tier + 1) × the base cost, reserves the tile and keeps producing', () => {
    const s = fixture(MAP, { config: rich, companies: 2 });
    building(s, 3).workers = 5;
    const events: GameEvent[] = [];
    expect(applyCommand(s, up(1), events)).toBe(true);
    // Gold mine base cost is 8 lumber, 4 iron; tier 1 -> 2 costs double.
    expect(company(s, 1).stock).toMatchObject({ lumber: 100_000 - 16_000, iron: 100_000 - 8_000 });
    expect(building(s, 3)).toMatchObject({ status: 'upgrading', pendingTile: 1, tier: 1, footprint: [0], workers: 5 });
    expect(s.map.tiles[1]?.building).toBe(3);
    expect(events[0]).toEqual({ type: 'upgradeStarted', tick: 0, building: 3, company: 1, tile: 1, toTier: 2 });
  });

  it('completes after the build ticks, growing footprint, tier and slots', () => {
    const s0 = fixture(MAP, { config: rich, companies: 2 });
    // Gold mine: 3 build ticks, 5 slots. Tick 0 starts the upgrade and hires the crew.
    const { state, events } = play(s0, [[up(1)], ...idle(3)]);
    expect(events.find((e) => e.type === 'buildingUpgraded')).toEqual({
      type: 'buildingUpgraded',
      tick: 3,
      building: 3,
      company: 1,
      tier: 2,
    });
    expect(building(state, 3)).toMatchObject({ status: 'active', tier: 2, footprint: [0, 1], pendingTile: null, crew: 0 });
    expect(building(state, 3).workers).toBe(10);
    expectWorkersConserved(state);
  });

  it('rejects with the right reason', () => {
    const s = fixture(MAP, { config: rich, companies: 2 });
    expect(rejection(s, up(2))).toBe('tile_not_owned');
    expect(rejection(s, up(3))).toBe('wrong_terrain');
    expect(rejection(s, up(5))).toBe('not_adjacent');
    expect(rejection(s, up(42))).toBe('tile_out_of_bounds');
    expect(rejection(s, { type: 'upgrade', company: 2, building: 3, tile: 1 })).toBe('not_your_building');
    expect(rejection(s, { type: 'upgrade', company: 1, building: 77, tile: 1 })).toBe('not_your_building');

    applyCommand(s, { type: 'buildRoad', company: 1, tile: 1 }, []);
    expect(rejection(s, up(1))).toBe('tile_has_road');

    const busy = fixture(MAP, { config: rich, companies: 2 });
    applyCommand(busy, up(1), []);
    expect(rejection(busy, up(1))).toBe('building_busy');

    const maxed = fixture(MAP, { config: rich, companies: 2 });
    building(maxed, 3).tier = 4;
    expect(rejection(maxed, up(1))).toBe('max_tier');

    const poor = fixture(MAP, { companies: 2 });
    expect(rejection(poor, up(1))).toBe('insufficient_iron');
    company(poor, 1).stock.lumber = 0;
    expect(rejection(poor, up(1))).toBe('insufficient_lumber');

    const crowded = fixture('M1 M1', { config: rich, companies: 2 });
    expect(rejection(crowded, up(1))).toBe('tile_occupied');
  });
});

// ---------- tools, demolish, release ----------

describe('buyTools', () => {
  it('costs iron per production slot and can only be bought once', () => {
    const s = fixture('S1 S1', { companies: 2 });
    const events: GameEvent[] = [];
    expect(applyCommand(s, { type: 'buyTools', company: 1, building: 3 }, events)).toBe(true);
    expect(building(s, 3).tools).toBe(true);
    expect(company(s, 1).stock.iron).toBe(6000 - 3000);
    expect(events[0]).toEqual({ type: 'toolsBought', tick: 0, building: 3, company: 1, iron: 3000 });
    expect(rejection(s, { type: 'buyTools', company: 1, building: 3 })).toBe('already_has_tools');
    company(s, 1).stock.iron = 2999;
    expect(rejection(s, { type: 'buyTools', company: 1, building: 4 })).toBe('insufficient_iron');
    expect(rejection(s, { type: 'buyTools', company: 2, building: 4 })).toBe('not_your_building');
  });

  it('scales with tier', () => {
    const s = fixture('S1a S1a', { companies: 2 });
    applyCommand(s, { type: 'buyTools', company: 1, building: 3 }, []);
    expect(company(s, 1).stock.iron).toBe(0);
  });
});

describe('demolish', () => {
  it('frees the tiles, including a pending upgrade tile, and returns everyone to the pool', () => {
    const config = configWith((c) => {
      c.start.stock = { lumber: 100_000, iron: 100_000 };
    });
    const s = fixture('M1 G1', { config, companies: 2 });
    const b = building(s, 3);
    applyCommand(s, { type: 'upgrade', company: 1, building: 3, tile: 1 }, []);
    b.workers = 5;
    b.crew = 2;
    const events: GameEvent[] = [];
    expect(applyCommand(s, { type: 'demolish', company: 1, building: 3 }, events)).toBe(true);
    expect(s.buildings[3]).toBeUndefined();
    expect(s.map.tiles.map((t) => t.building)).toEqual([null, null]);
    expect(s.map.tiles.map((t) => t.owner)).toEqual([1, 1]);
    expect(company(s, 1).priority).toEqual([]);
    expect(s.pool.unemployed).toBe(7);
    expect(events[0]).toEqual({ type: 'buildingDemolished', tick: 0, building: 3, company: 1 });
    expect(rejection(s, { type: 'demolish', company: 1, building: 3 })).toBe('not_your_building');
  });
});

describe('releaseTile', () => {
  it('gives the tile back and removes your private road on it', () => {
    const s = fixture('r1 F1 L1', { companies: 2 });
    const events: GameEvent[] = [];
    expect(applyCommand(s, { type: 'releaseTile', company: 1, tile: 0 }, events)).toBe(true);
    expect(s.map.tiles[0]).toMatchObject({ owner: null, tenure: null, road: null });
    expect(applyCommand(s, { type: 'releaseTile', company: 1, tile: 1 }, events)).toBe(true);
    expect(s.map.tiles[1]).toMatchObject({ owner: null, tenure: null, terrain: 'forest' });
    expect(events.map((e) => e.type)).toEqual(['tileReleased', 'tileReleased']);
  });

  it('rejects with the right reason', () => {
    const s = fixture('F2 L1', { companies: 2 });
    expect(rejection(s, { type: 'releaseTile', company: 1, tile: 0 })).toBe('tile_not_owned');
    expect(rejection(s, { type: 'releaseTile', company: 1, tile: 1 })).toBe('tile_occupied');
    expect(rejection(s, { type: 'releaseTile', company: 1, tile: 5 })).toBe('tile_out_of_bounds');
  });
});

// ---------- tick ----------

describe('tick', () => {
  const cmds: Command[] = [{ type: 'build', company: 1, building: 'sawmill', tile: 1 }];

  it('does not touch its input and advances the tick', () => {
    const s0 = fixture('F1 .1 =\n.  .  C', { companies: 2 });
    const before = JSON.stringify(s0);
    const { state } = tick(s0, cmds);
    expect(JSON.stringify(s0)).toBe(before);
    expect(state.tick).toBe(1);
    expect(state).not.toBe(s0);
  });

  it('is deterministic', () => {
    const s0 = fixture('F1 .1 =\n.  .  C', { companies: 2 });
    const a = play(s0, [cmds, ...idle(5)]);
    const b = play(s0, [cmds, ...idle(5)]);
    expect(a).toEqual(b);
  });

  it('stops once there is a winner', () => {
    const s0 = fixture('F1 .1 =\n.  .  C', { companies: 2 });
    s0.winner = 2;
    const { state, events } = tick(s0, cmds);
    expect(state.tick).toBe(0);
    expect(events).toEqual([{ type: 'commandRejected', tick: 0, command: cmds[0], reason: 'game_over' }]);
  });
});
