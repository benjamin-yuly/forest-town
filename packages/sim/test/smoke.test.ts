import { describe, expect, it } from 'vitest';
import { SIM_VERSION } from '../src/index.ts';

describe('sim package', () => {
  it('loads', () => {
    expect(SIM_VERSION).toBe('0.0.0');
  });
});
