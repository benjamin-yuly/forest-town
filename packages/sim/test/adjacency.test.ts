import { describe, expect, it } from 'vitest';
import { adjacencyBp, type Building, type GameState } from '../src/index.ts';
import { fixture } from './fixtures.ts';

function b(s: GameState, id: number): Building {
  const found = s.buildings[id];
  if (!found) throw new Error(`no building ${id}`);
  return found;
}

describe('adjacency multiplier', () => {
  it('applies table entries to both sides, across companies', () => {
    const s = fixture('S1 L2');
    expect(adjacencyBp(s, b(s, 3))).toBe(12_500); // sawmill gets +0.25 from a lumber camp
    expect(adjacencyBp(s, b(s, 4))).toBe(12_000); // lumber camp gets +0.20 from a sawmill
  });

  it('is 1.0x with no neighbors', () => {
    const s = fixture('S1 .', { companies: 1 });
    expect(adjacencyBp(s, b(s, 2))).toBe(10_000);
  });

  it('sums several neighbors', () => {
    const s = fixture('N1 M1 L1', { companies: 1 });
    expect(adjacencyBp(s, b(s, 3))).toBe(12_000); // gold mine: +0.10 iron mine, +0.10 lumber camp
  });

  it('applies penalties: a stamp mill hurts a sawmill', () => {
    const s = fixture('P1 S2');
    expect(adjacencyBp(s, b(s, 4))).toBe(8_000);
    expect(adjacencyBp(s, b(s, 3))).toBe(10_000); // the stamp mill doesn't care
  });

  it('counts a multi-tile neighbor once', () => {
    // Lumber camp (3) covers tiles 0 and 2; both touch the sawmill (4).
    const s = fixture('L2a S1\nL2a .');
    expect(adjacencyBp(s, b(s, 4))).toBe(12_500);
    expect(adjacencyBp(s, b(s, 3))).toBe(12_000);
  });

  it('ignores neighbors still under first construction', () => {
    const s = fixture('S1 L2');
    b(s, 4).status = 'constructing';
    expect(adjacencyBp(s, b(s, 3))).toBe(10_000);
    b(s, 4).status = 'upgrading';
    expect(adjacencyBp(s, b(s, 3))).toBe(12_500);
  });

  it('ignores pending upgrade tiles, its own and its neighbors', () => {
    const s = fixture('S1 .1 L2');
    const mill = b(s, 3);
    mill.status = 'upgrading';
    mill.pendingTile = 1;
    const tile = s.map.tiles[1];
    if (tile) tile.building = 3;
    expect(adjacencyBp(s, mill)).toBe(10_000);
    expect(adjacencyBp(s, b(s, 4))).toBe(10_000);
  });

  it('counts roads, including the center and private roads, up to the cap', () => {
    expect(adjacencyBp(fixture('= S1 ='), b(fixture('= S1 ='), 2))).toBe(10_500);
    const c = fixture('C S1');
    expect(adjacencyBp(c, b(c, 2))).toBe(10_500);
    const r = fixture('r2 S1');
    expect(adjacencyBp(r, b(r, 3))).toBe(10_500);
  });

  it('clamps to the configured bounds', () => {
    const low = fixture('S1 S1 S1\nS1 S1 S1\nS1 S1 S1');
    const center = Object.values(low.buildings).find((x) => x.footprint[0] === 4);
    if (!center) throw new Error('missing center sawmill');
    expect(adjacencyBp(low, center)).toBe(5_000); // 1 - 8 × 0.20, clamped

    const high = fixture('P1 P1 P1\nP1 M1 P1\nP1 P1 P1');
    const mine = Object.values(high.buildings).find((x) => x.type === 'goldMine');
    if (!mine) throw new Error('missing gold mine');
    expect(adjacencyBp(high, mine)).toBe(20_000); // 1 + 8 × 0.25, clamped
  });
});
