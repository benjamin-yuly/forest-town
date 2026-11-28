import { describe, expect, it } from 'vitest';
import { fixture, render } from './fixtures.ts';

const normalize = (s: string): string =>
  s
    .split('\n')
    .map((l) => l.trim().split(/\s+/).join(' '))
    .filter((l) => l.length > 0)
    .join('\n');

describe('ASCII fixtures', () => {
  const map = `
    F  F1 L1 =
    G  M2a M2a =
    .  .1 S1 C
    I  r1 =  =
  `;

  it('parses terrain, ownership and roads', () => {
    const s = fixture(map);
    expect(s.map.w).toBe(4);
    expect(s.map.h).toBe(4);
    const t = (x: number, y: number) => s.map.tiles[y * s.map.w + x];
    expect(t(0, 0)).toMatchObject({ terrain: 'forest', owner: null, amount: 30000 });
    expect(t(1, 0)).toMatchObject({ terrain: 'forest', owner: 1, tenure: 'claim' });
    expect(t(3, 0)).toMatchObject({ terrain: 'lot', road: 'public', owner: null });
    expect(t(1, 2)).toMatchObject({ terrain: 'lot', owner: 1, tenure: 'lease' });
    expect(t(3, 2)).toMatchObject({ terrain: 'center', road: 'public' });
    expect(t(1, 3)).toMatchObject({ terrain: 'lot', road: 1, owner: 1, tenure: 'lease' });
    expect(t(0, 3)).toMatchObject({ terrain: 'iron', amount: 150000 });
  });

  it('creates companies and buildings with linked tiles', () => {
    const s = fixture(map);
    expect(s.companies.map((c) => c.id)).toEqual([1, 2]);
    const all = Object.values(s.buildings);
    expect(all.map((b) => [b.id, b.type, b.owner, b.tier])).toEqual([
      [3, 'lumberCamp', 1, 1],
      [4, 'goldMine', 2, 2],
      [5, 'sawmill', 1, 1],
    ]);
    const mine = s.buildings[4];
    expect(mine?.footprint).toEqual([5, 6]);
    expect(s.map.tiles[5]).toMatchObject({ terrain: 'gold', owner: 2, building: 4, tenure: 'claim' });
    expect(s.map.tiles[2]).toMatchObject({ terrain: 'forest', building: 3 });
    expect(s.nextId).toBe(6);
    expect(s.companies.map((c) => c.priority)).toEqual([[3, 5], [4]]);
  });

  it('renders back to the same map', () => {
    expect(render(fixture(map))).toBe(normalize(map));
  });

  it('produces plain JSON data', () => {
    const s = fixture(map);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('untagged neighbors are separate buildings', () => {
    const s = fixture('L1 L1');
    expect(Object.values(s.buildings).map((b) => b.tier)).toEqual([1, 1]);
  });

  it('honors amount and company overrides', () => {
    const s = fixture('G F', { amounts: { gold: 5000, forest: 1000 }, companies: 3 });
    expect(s.map.tiles.map((t) => t.amount)).toEqual([5000, 1000]);
    expect(s.companies).toHaveLength(3);
  });

  it('rejects malformed maps', () => {
    expect(() => fixture('')).toThrow(/empty/);
    expect(() => fixture('F F\nF')).toThrow(/row 1/);
    expect(() => fixture('X')).toThrow(/not valid/);
    expect(() => fixture('L')).toThrow(/owner digit/);
    expect(() => fixture('r')).toThrow(/owner digit/);
    expect(() => fixture('=1')).toThrow(/no owner/);
    expect(() => fixture('Fa')).toThrow(/only buildings/);
    expect(() => fixture('M1a .\n. M1a')).toThrow(/not orthogonally connected/);
    expect(() => fixture('M1a M1a M1a M1a M1a')).toThrow(/max tier/);
    expect(() => fixture('F2', { companies: 1 })).toThrow(/company 2/);
  });
});
