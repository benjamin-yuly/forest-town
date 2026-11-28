// Tick step 3: arrivals and hiring. PLACEHOLDER until the settler model (game.md §8, §9).
//
// - New workers arrive in the shared town pool.
// - Companies hire from the pool, highest posted wage first. Companies with the same
//   wage take turns one worker at a time, starting with this tick's first company in
//   the rotation, so ties split evenly.
// - A company hires nobody if its wage is below the reservation wage, or if it is in
//   arrears (it just failed to pay).
// - Within a company, workers go to buildings in its priority order: each building's
//   construction crew first, then its production slots.
// - Employed workers stay put. There is no poaching or quitting yet, except when a
//   company misses payroll (see ledger.ts).

import { companyBuildings, crewNeeded, rotationOrder, workersNeeded } from '../rules.ts';
import type { Company, GameEvent, GameState, Id } from '../types.ts';

export function runHiring(state: GameState, events: GameEvent[]): void {
  const { config, pool } = state;
  pool.unemployed += config.workers.arrivalsPerTick;
  pool.arrived += config.workers.arrivalsPerTick;

  const eligible = state.companies.filter(
    (c) => !c.eliminated && c.arrears === 0 && c.wage >= config.workers.reservationWageCents,
  );
  const demand = new Map<Id, number>(eligible.map((c) => [c.id, openSlots(state, c)]));
  const hired = new Map<Id, number>();
  const rotation = rotationOrder(state);
  const wages = [...new Set(eligible.map((c) => c.wage))].sort((a, b) => b - a);

  for (const wage of wages) {
    const group = rotation.flatMap((id) => eligible.filter((c) => c.id === id && c.wage === wage));
    let progress = true;
    while (pool.unemployed > 0 && progress) {
      progress = false;
      for (const c of group) {
        const want = demand.get(c.id) ?? 0;
        if (want <= 0 || pool.unemployed <= 0) continue;
        demand.set(c.id, want - 1);
        hired.set(c.id, (hired.get(c.id) ?? 0) + 1);
        pool.unemployed -= 1;
        progress = true;
      }
    }
  }

  for (const c of state.companies) {
    const n = hired.get(c.id) ?? 0;
    if (n === 0) continue;
    assign(state, c, n);
    events.push({ type: 'workersHired', tick: state.tick, company: c.id, count: n });
  }
}

/** Unfilled crew and production slots across a company's buildings. */
export function openSlots(state: GameState, company: Company): number {
  let open = 0;
  for (const b of companyBuildings(state, company)) {
    open += crewNeeded(state.config, b) - b.crew + (workersNeeded(state.config, b) - b.workers);
  }
  return open;
}

function assign(state: GameState, company: Company, count: number): void {
  let left = count;
  for (const b of companyBuildings(state, company)) {
    if (left === 0) break;
    const crew = Math.min(left, crewNeeded(state.config, b) - b.crew);
    b.crew += crew;
    left -= crew;
    const workers = Math.min(left, workersNeeded(state.config, b) - b.workers);
    b.workers += workers;
    left -= workers;
  }
}
