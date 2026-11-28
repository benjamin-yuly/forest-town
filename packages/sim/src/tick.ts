// The tick pipeline (game.md §2, sim-plan.md §5). Steps not built yet are marked.

import { applyCommands } from './commands.ts';
import { roadNetwork } from './roads.ts';
import { runConstruction } from './systems/construction.ts';
import { runHiring } from './systems/hiring.ts';
import { runLedger } from './systems/ledger.ts';
import { runDelivery, runHarvest, runProcessing } from './systems/production.ts';
import type { Command, GameEvent, GameState } from './types.ts';

export interface TickResult {
  state: GameState;
  events: GameEvent[];
}

/** Deep copy. State is plain JSON data, so a JSON round trip is exact. */
export function cloneState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

/**
 * Advances the game by one tick. Pure from the outside: the input state is not touched.
 * Once the game has a winner, commands are rejected and the tick does not advance.
 */
export function tick(input: GameState, commands: readonly Command[]): TickResult {
  const state = cloneState(input);
  const events: GameEvent[] = [];

  applyCommands(state, commands, events); // 1. commands
  if (state.winner !== null) return { state, events };

  runConstruction(state, events); //          2. construction progress
  runHiring(state, events); //                 3. arrivals and hiring
  const net = roadNetwork(state); //           roads only change during commands
  runHarvest(state, events, net); //           4. harvest
  runProcessing(state, events, net); //        5. processing (uses stock from last tick)
  runDelivery(state, events, net); //          6. delivery
  //                                           7. sales        (milestone 6)
  runLedger(state, events); //                 8. wages and land tax
  //                                           9. regrowth     (milestone 6)
  //                                          10. elimination  (milestone 6)

  state.tick += 1;
  return { state, events };
}
