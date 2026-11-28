import { describe, expect, it } from 'vitest';
import { reachableRoads, roadNetwork, type Building, type GameState } from '../src/index.ts';
import { fixture } from './fixtures.ts';

function b(s: GameState, id: number): Building {
  const found = s.buildings[id];
  if (!found) throw new Error(`no building ${id}`);
  return found;
}

const sorted = (set: Set<number>) => [...set].sort((x, y) => x - y);

describe('road network', () => {
  // 0 C   1 =   2 r1  3 S1
  // 4 .   5 .   6 S2  7 r2
  const MAP = 'C = r1 S1\n. . S2 r2';

  it('each company reaches public roads plus its own private roads', () => {
    const s = fixture(MAP);
    expect(sorted(reachableRoads(s, 1))).toEqual([0, 1, 2]);
    // Company 2's road at 7 touches no road it may use, so it is cut off.
    expect(sorted(reachableRoads(s, 2))).toEqual([0, 1]);
  });

  it("a rival's private road does not connect you", () => {
    const s = fixture(MAP);
    const net = roadNetwork(s);
    expect(net.isConnected(b(s, 3))).toBe(true); // S1 sits on its own road
    // S2 touches r1 (not usable) and r2 (cut off); the public road at 1 is only diagonal.
    expect(net.isConnected(b(s, 4))).toBe(false);
  });

  it('a building touching the center is connected', () => {
    const s = fixture('C S1');
    expect(roadNetwork(s).isConnected(b(s, 2))).toBe(true);
  });

  it('a private road not linked to the center does nothing', () => {
    const s = fixture('C . r1 S1');
    expect(roadNetwork(s).isConnected(b(s, 2))).toBe(false);
  });

  it('a multi-tile building connects through any of its tiles', () => {
    const s = fixture('M1a M1a\n.   =\nC   =');
    expect(roadNetwork(s).isConnected(b(s, 2))).toBe(true);
  });
});
