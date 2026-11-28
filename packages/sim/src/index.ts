// Public API of the simulation core. See sim-plan.md §2.

export const SIM_VERSION = '0.0.0';

export * from './adjacency.ts';
export * from './commands.ts';
export * from './config.ts';
export * from './fixed.ts';
export * from './game.ts';
export * from './grid.ts';
export * from './mapgen.ts';
export * from './rng.ts';
export * from './roads.ts';
export * from './rules.ts';
export * from './state.ts';
export * from './systems/construction.ts';
export * from './systems/hiring.ts';
export * from './systems/ledger.ts';
export * from './systems/production.ts';
export * from './tick.ts';
export * from './types.ts';
