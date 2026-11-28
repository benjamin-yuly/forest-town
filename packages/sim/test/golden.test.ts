// Golden scenario: a scripted lumber opening, locked to exact numbers.
//
// If a rule or tuning change moves these numbers, this test fails on purpose. Check the
// new numbers by hand, then update them here in the same commit as the change.

import { describe, expect, it } from 'vitest';
import { adjacencyBp, tick, type Command, type GameEvent, type GameState } from '../src/index.ts';
import { fixture } from './fixtures.ts';

//  0 F   1 F   2 F   3 .   4 .
//  5 F   6 F   7 F   8 .   9 .
// 10 .  11 .  12 .  13 .  14 .
// 15 =  16 =  17 =  18 =  19 C
const MAP = `
  F F F . .
  F F F . .
  . . . . .
  = = = = C
`;

// Company 1: claim three forest tiles, put a lumber camp on 5 with a private road on 10
// linking it to the public road, and a sawmill on 11 next to the camp. Company 2 idles.
const OPENING: Command[] = [
  { type: 'claimTile', company: 1, tile: 5 },
  { type: 'claimTile', company: 1, tile: 0 },
  { type: 'claimTile', company: 1, tile: 6 },
  { type: 'leaseLot', company: 1, tile: 10 },
  { type: 'buildRoad', company: 1, tile: 10 },
  { type: 'leaseLot', company: 1, tile: 11 },
  { type: 'build', company: 1, building: 'lumberCamp', tile: 5 },
  { type: 'build', company: 1, building: 'sawmill', tile: 11 },
];

function run(ticks: number): { states: GameState[]; events: GameEvent[] } {
  let s = fixture(MAP, { companies: 2 });
  const states: GameState[] = [];
  const events: GameEvent[] = [];
  for (let t = 0; t < ticks; t++) {
    const r = tick(s, t === 0 ? OPENING : []);
    s = r.state;
    states.push(s);
    events.push(...r.events);
  }
  return { states, events };
}

describe('golden scenario: lumber opening', () => {
  const { states, events } = run(10);
  const at = (t: number) => {
    const s = states[t];
    if (!s) throw new Error(`no state after tick ${t}`);
    return s;
  };

  it('accepts every opening command', () => {
    expect(events.filter((e) => e.type === 'commandRejected')).toEqual([]);
  });

  it('finishes the camp at tick 2 and the sawmill at tick 4', () => {
    const done = events.filter((e) => e.type === 'buildingCompleted');
    expect(done.map((e) => [e.tick, e.type === 'buildingCompleted' && e.building])).toEqual([
      [2, 3],
      [4, 4],
    ]);
  });

  it('matches the hand-checked per-tick numbers', () => {
    // [tick, cash cents, logs, lumber, camp M, mill M]
    const expected: [number, number, number, number, number, number][] = [
      // t0: 3 claims ($60) and payroll for a 3-person crew plus 2 lots ($10).
      [0, 23_000, 0, 9_000, 10_500, 10_500],
      [1, 21_400, 0, 9_000, 10_500, 10_500],
      // t2: camp done, 4 workers cut 4 × 1.05 = 4.2 logs. Sawmill site counts for nothing yet.
      [2, 19_600, 4_200, 9_000, 10_500, 13_000],
      [3, 17_800, 8_400, 9_000, 10_500, 13_000],
      // t4: sawmill done. Camp now 1.25x (5.0 logs); sawmill 1.30x (2.6 lumber from 5.2 logs).
      [4, 16_000, 8_200, 11_600, 12_500, 13_000],
      [5, 14_200, 8_000, 14_200, 12_500, 13_000],
      [6, 12_400, 7_800, 16_800, 12_500, 13_000],
      [7, 10_600, 7_600, 19_400, 12_500, 13_000],
      [8, 8_800, 7_400, 22_000, 12_500, 13_000],
      [9, 7_000, 7_200, 24_600, 12_500, 13_000],
    ];
    for (const [t, cash, logs, lumber, campM, millM] of expected) {
      const s = at(t);
      const c = s.companies[0];
      const camp = s.buildings[3];
      const mill = s.buildings[4];
      if (!c || !camp || !mill) throw new Error('missing company or buildings');
      expect([t, c.cash, c.stock.logs, c.stock.lumber, adjacencyBp(s, camp), adjacencyBp(s, mill)]).toEqual([
        t,
        cash,
        logs,
        lumber,
        campM,
        millM,
      ]);
    }
  });

  it('ends tick 9 with the expected map, staff and pool', () => {
    const s = at(9);
    expect([0, 5, 6].map((i) => s.map.tiles[i]?.amount)).toEqual([15_800, 15_800, 20_000]);
    expect(s.buildings[3]).toMatchObject({ status: 'active', workers: 4, crew: 0 });
    expect(s.buildings[4]).toMatchObject({ status: 'active', workers: 3, crew: 0 });
    expect(s.pool).toEqual({ unemployed: 23, arrived: 30 });
    expect(s.companies[0]?.stock.iron).toBe(4_000);
    // Company 2 did nothing and paid nothing.
    expect(s.companies[1]?.cash).toBe(30_000);
  });
});
