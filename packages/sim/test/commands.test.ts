import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  applyCommands,
  claimFee,
  orderCommands,
  submit,
  validateCommand,
  type Command,
  type GameEvent,
  type GameState,
} from '../src/index.ts';
import { fixture } from './fixtures.ts';

// 5 wide x 3 tall. Tile indexes:
//   0 F    1 G    2 I    3 .    4 =
//   5 F1   6 .1   7 .    8 .    9 C
//  10 F2  11 .2  12 L1  13 .   14 =
const MAP = `
  F  G  I  .  =
  F1 .1 .  .  C
  F2 .2 L1 .  =
`;

function setup(): { s: GameState; events: GameEvent[]; run: (cmd: Command) => boolean } {
  const s = fixture(MAP);
  const events: GameEvent[] = [];
  return { s, events, run: (cmd) => applyCommand(s, cmd, events) };
}

/** Applies the command and returns the rejection reason, or null if it was accepted. */
function reject(s: GameState, cmd: Command): string | null {
  const events: GameEvent[] = [];
  applyCommand(s, cmd, events);
  const e = events[0];
  return e?.type === 'commandRejected' ? e.reason : null;
}

const co = (s: GameState, id: number) => {
  const c = s.companies.find((x) => x.id === id);
  if (!c) throw new Error(`no company ${id}`);
  return c;
};

describe('claimTile', () => {
  it('claims a resource tile and charges the fee', () => {
    const { s, events, run } = setup();
    expect(run({ type: 'claimTile', company: 1, tile: 0 })).toBe(true);
    expect(s.map.tiles[0]).toMatchObject({ owner: 1, tenure: 'claim' });
    expect(co(s, 1).cash).toBe(30000 - 2000);
    expect(events).toEqual([{ type: 'tileClaimed', tick: 0, company: 1, tile: 0, cost: 2000 }]);
  });

  it('prices gold by richness', () => {
    const { s } = setup();
    // Fixture gold is 40 units: 4000 base + 100 per unit.
    expect(claimFee(s, 1)).toBe(8000);
    expect(claimFee(s, 2)).toBe(3000);
    expect(() => claimFee(s, 3)).toThrow(RangeError);
  });

  it('rejects with the right reason', () => {
    const { s } = setup();
    expect(reject(s, { type: 'claimTile', company: 1, tile: 3 })).toBe('not_claimable');
    expect(reject(s, { type: 'claimTile', company: 1, tile: 9 })).toBe('not_claimable');
    expect(reject(s, { type: 'claimTile', company: 1, tile: 5 })).toBe('already_yours');
    expect(reject(s, { type: 'claimTile', company: 1, tile: 10 })).toBe('tile_owned');
    expect(reject(s, { type: 'claimTile', company: 1, tile: 99 })).toBe('tile_out_of_bounds');
    expect(reject(s, { type: 'claimTile', company: 1, tile: 1.5 })).toBe('tile_out_of_bounds');
    co(s, 1).cash = 7999;
    expect(reject(s, { type: 'claimTile', company: 1, tile: 1 })).toBe('insufficient_cash');
  });
});

describe('leaseLot', () => {
  it('leases a free town lot at no upfront cost', () => {
    const { s, events, run } = setup();
    expect(run({ type: 'leaseLot', company: 2, tile: 7 })).toBe(true);
    expect(s.map.tiles[7]).toMatchObject({ owner: 2, tenure: 'lease' });
    expect(co(s, 2).cash).toBe(30000);
    expect(events[0]).toEqual({ type: 'lotLeased', tick: 0, company: 2, tile: 7 });
  });

  it('rejects with the right reason', () => {
    const { s } = setup();
    expect(reject(s, { type: 'leaseLot', company: 1, tile: 0 })).toBe('not_leasable');
    expect(reject(s, { type: 'leaseLot', company: 1, tile: 9 })).toBe('not_leasable');
    expect(reject(s, { type: 'leaseLot', company: 1, tile: 4 })).toBe('tile_has_road');
    expect(reject(s, { type: 'leaseLot', company: 1, tile: 6 })).toBe('already_yours');
    expect(reject(s, { type: 'leaseLot', company: 1, tile: 11 })).toBe('tile_owned');
  });
});

describe('build', () => {
  it('starts construction, pays materials and queues the building for workers', () => {
    const { s, events, run } = setup();
    expect(run({ type: 'build', company: 1, building: 'sawmill', tile: 6 })).toBe(true);
    const b = s.buildings[4];
    expect(b).toMatchObject({ id: 4, type: 'sawmill', owner: 1, tier: 1, footprint: [6], status: 'constructing' });
    expect(s.map.tiles[6]?.building).toBe(4);
    expect(co(s, 1).stock.lumber).toBe(20000 - 6000);
    expect(co(s, 1).stock.iron).toBe(6000 - 2000);
    expect(co(s, 1).priority).toEqual([3, 4]);
    expect(s.nextId).toBe(5);
    expect(events[0]).toEqual({
      type: 'buildingStarted',
      tick: 0,
      building: 4,
      company: 1,
      buildingType: 'sawmill',
      tile: 6,
    });
  });

  it('rejects with the right reason', () => {
    const { s } = setup();
    expect(reject(s, { type: 'build', company: 1, building: 'sawmill', tile: 7 })).toBe('tile_not_owned');
    expect(reject(s, { type: 'build', company: 1, building: 'sawmill', tile: 5 })).toBe('wrong_terrain');
    expect(reject(s, { type: 'build', company: 1, building: 'lumberCamp', tile: 6 })).toBe('wrong_terrain');
    expect(reject(s, { type: 'build', company: 1, building: 'lumberCamp', tile: 12 })).toBe('tile_occupied');
    expect(reject(s, { type: 'build', company: 1, building: 'sawmill', tile: -1 })).toBe('tile_out_of_bounds');
    expect(
      reject(s, { type: 'build', company: 1, building: 'saloon' as unknown as 'sawmill', tile: 6 }),
    ).toBe('unknown_building_type');

    co(s, 1).stock.iron = 1999;
    expect(reject(s, { type: 'build', company: 1, building: 'sawmill', tile: 6 })).toBe('insufficient_iron');
    co(s, 1).stock.lumber = 5999;
    expect(reject(s, { type: 'build', company: 1, building: 'sawmill', tile: 6 })).toBe('insufficient_lumber');
  });

  it('cannot build on your own private road', () => {
    const { s, run } = setup();
    run({ type: 'buildRoad', company: 1, tile: 6 });
    expect(reject(s, { type: 'build', company: 1, building: 'sawmill', tile: 6 })).toBe('tile_has_road');
  });
});

describe('buildRoad', () => {
  it('builds a private road on a leased lot or a claim', () => {
    const { s, events, run } = setup();
    expect(run({ type: 'buildRoad', company: 1, tile: 6 })).toBe(true);
    expect(run({ type: 'buildRoad', company: 1, tile: 5 })).toBe(true);
    expect(s.map.tiles[6]?.road).toBe(1);
    expect(s.map.tiles[5]?.road).toBe(1);
    expect(co(s, 1).stock.lumber).toBe(20000 - 2000);
    expect(events.map((e) => e.type)).toEqual(['roadBuilt', 'roadBuilt']);
  });

  it('rejects with the right reason', () => {
    const { s, run } = setup();
    expect(reject(s, { type: 'buildRoad', company: 1, tile: 7 })).toBe('tile_not_owned');
    expect(reject(s, { type: 'buildRoad', company: 1, tile: 4 })).toBe('tile_not_owned');
    expect(reject(s, { type: 'buildRoad', company: 1, tile: 12 })).toBe('tile_occupied');
    run({ type: 'buildRoad', company: 1, tile: 6 });
    expect(reject(s, { type: 'buildRoad', company: 1, tile: 6 })).toBe('tile_has_road');
    co(s, 1).stock.lumber = 999;
    expect(reject(s, { type: 'buildRoad', company: 1, tile: 5 })).toBe('insufficient_lumber');
  });
});

describe('setWage', () => {
  it('sets the posted wage', () => {
    const { s, events, run } = setup();
    expect(run({ type: 'setWage', company: 2, cents: 350 })).toBe(true);
    expect(co(s, 2).wage).toBe(350);
    expect(events[0]).toEqual({ type: 'wageChanged', tick: 0, company: 2, cents: 350 });
    expect(run({ type: 'setWage', company: 2, cents: 0 })).toBe(true);
  });

  it('rejects negative, fractional or non-numeric wages', () => {
    const { s } = setup();
    expect(reject(s, { type: 'setWage', company: 1, cents: -1 })).toBe('invalid_wage');
    expect(reject(s, { type: 'setWage', company: 1, cents: 1.5 })).toBe('invalid_wage');
    expect(reject(s, { type: 'setWage', company: 1, cents: Number.NaN })).toBe('invalid_wage');
    expect(reject(s, { type: 'setWage', company: 1, cents: '200' as unknown as number })).toBe('invalid_wage');
  });
});

describe('setPriority', () => {
  function withThreeBuildings() {
    const ctx = setup();
    const { run } = ctx;
    // Company 1 already owns lumber camp 3 (from the fixture). Add sawmills 4 and 5.
    run({ type: 'build', company: 1, building: 'sawmill', tile: 6 });
    run({ type: 'leaseLot', company: 1, tile: 7 });
    run({ type: 'build', company: 1, building: 'sawmill', tile: 7 });
    return ctx;
  }

  it('reorders, keeping unlisted buildings after in their old order', () => {
    const { s, run } = withThreeBuildings();
    expect(co(s, 1).priority).toEqual([3, 4, 5]);
    expect(run({ type: 'setPriority', company: 1, buildings: [5] })).toBe(true);
    expect(co(s, 1).priority).toEqual([5, 3, 4]);
    expect(run({ type: 'setPriority', company: 1, buildings: [4, 5, 3] })).toBe(true);
    expect(co(s, 1).priority).toEqual([4, 5, 3]);
  });

  it('rejects with the right reason', () => {
    const { s } = withThreeBuildings();
    expect(reject(s, { type: 'setPriority', company: 2, buildings: [3] })).toBe('not_your_building');
    expect(reject(s, { type: 'setPriority', company: 1, buildings: [999] })).toBe('not_your_building');
    expect(reject(s, { type: 'setPriority', company: 1, buildings: [3, 3] })).toBe('duplicate_building');
    expect(reject(s, { type: 'setPriority', company: 1, buildings: 3 as unknown as number[] })).toBe(
      'invalid_priority',
    );
  });
});

describe('general validation', () => {
  it('rejects unknown and eliminated companies, finished games and unknown commands', () => {
    const { s } = setup();
    expect(reject(s, { type: 'setWage', company: 7, cents: 1 })).toBe('unknown_company');
    expect(reject(s, { type: 'setWage', company: '1' as unknown as number, cents: 1 })).toBe('unknown_company');
    expect(reject(s, { type: 'dance', company: 1 } as unknown as Command)).toBe('unknown_command');
    expect(reject(s, null as unknown as Command)).toBe('unknown_command');

    co(s, 2).eliminated = true;
    expect(reject(s, { type: 'setWage', company: 2, cents: 1 })).toBe('company_eliminated');

    s.winner = 1;
    expect(reject(s, { type: 'setWage', company: 1, cents: 1 })).toBe('game_over');
  });

  it('marks later-milestone commands as not implemented', () => {
    const { s } = setup();
    const pending: Command[] = [
      { type: 'releaseTile', company: 1, tile: 5 },
      { type: 'upgrade', company: 1, building: 3, tile: 0 },
      { type: 'buyTools', company: 1, building: 3 },
      { type: 'demolish', company: 1, building: 3 },
    ];
    for (const cmd of pending) expect(reject(s, cmd)).toBe('not_implemented');
  });

  it('validateCommand and submit never mutate state', () => {
    const { s } = setup();
    const before = JSON.stringify(s);
    const cmds: Command[] = [
      { type: 'claimTile', company: 1, tile: 0 },
      { type: 'leaseLot', company: 1, tile: 7 },
      { type: 'build', company: 1, building: 'sawmill', tile: 6 },
      { type: 'buildRoad', company: 1, tile: 6 },
      { type: 'setWage', company: 1, cents: 300 },
      { type: 'setPriority', company: 1, buildings: [] },
    ];
    for (const cmd of cmds) {
      expect(validateCommand(s, cmd)).toBeNull();
      expect(submit(s, cmd)).toEqual({ ok: true });
    }
    expect(submit(s, { type: 'leaseLot', company: 1, tile: 0 })).toEqual({ ok: false, reason: 'not_leasable' });
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('ordering', () => {
  const claim = (company: number, tile: number): Command => ({ type: 'claimTile', company, tile });

  it('interleaves companies and rotates who goes first each tick', () => {
    const s = fixture(MAP);
    const cmds = [claim(1, 0), claim(1, 1), claim(2, 2), claim(2, 0), claim(9, 0)];
    expect(orderCommands(s, cmds)).toEqual([claim(1, 0), claim(2, 2), claim(1, 1), claim(2, 0), claim(9, 0)]);
    s.tick = 1;
    expect(orderCommands(s, cmds)).toEqual([claim(2, 2), claim(1, 0), claim(2, 0), claim(1, 1), claim(9, 0)]);
  });

  it('settles a race for the same tile by the rotating order', () => {
    for (const [tick, winner] of [
      [0, 1],
      [1, 2],
      [2, 1],
    ] as const) {
      const s = fixture(MAP);
      s.tick = tick;
      const events: GameEvent[] = [];
      applyCommands(s, [claim(1, 0), claim(2, 0)], events);
      expect(s.map.tiles[0]?.owner).toBe(winner);
      expect(events.find((e) => e.type === 'commandRejected')).toMatchObject({ reason: 'tile_owned' });
    }
  });

  it('applies commands in sequence, so claim then build works in one tick', () => {
    const s = fixture(MAP);
    const events: GameEvent[] = [];
    applyCommands(
      s,
      [claim(1, 0), { type: 'build', company: 1, building: 'lumberCamp', tile: 0 }],
      events,
    );
    expect(events.map((e) => e.type)).toEqual(['tileClaimed', 'buildingStarted']);
    expect(s.map.tiles[0]?.building).toBe(4);
  });
});
