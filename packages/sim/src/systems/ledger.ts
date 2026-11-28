// Tick step 8: wages and land tax.
//
// Each company owes its wage for every worker and crew member it employs, plus land tax
// for every leased lot. If it can pay, it does, and its arrears reset. If it cannot, it
// pays what cash it has (cash goes to 0), its arrears count goes up, and every worker and
// crew member quits back to the town pool. A company in arrears cannot hire (hiring.ts).
// Bankruptcy after too many ticks in arrears is the elimination step (milestone 6).

import { companyBuildings } from '../rules.ts';
import type { GameEvent, GameState } from '../types.ts';

export function runLedger(state: GameState, events: GameEvent[]): void {
  const tick = state.tick;
  const leased = new Map<number, number>();
  for (const t of state.map.tiles) {
    if (t.owner !== null && t.tenure === 'lease') leased.set(t.owner, (leased.get(t.owner) ?? 0) + 1);
  }

  for (const c of state.companies) {
    if (c.eliminated) continue;
    const buildings = companyBuildings(state, c);
    const headcount = buildings.reduce((n, b) => n + b.workers + b.crew, 0);
    const wages = headcount * c.wage;
    const tax = (leased.get(c.id) ?? 0) * state.config.land.lotTaxCents;
    const due = wages + tax;

    if (c.cash >= due) {
      c.cash -= due;
      c.arrears = 0;
      events.push({ type: 'payroll', tick, company: c.id, wages, tax, shortfall: 0 });
      continue;
    }

    const shortfall = due - c.cash;
    c.cash = 0;
    c.arrears += 1;
    events.push({ type: 'payroll', tick, company: c.id, wages, tax, shortfall });
    if (headcount > 0) {
      for (const b of buildings) {
        state.pool.unemployed += b.workers + b.crew;
        b.workers = 0;
        b.crew = 0;
      }
      events.push({ type: 'workersQuit', tick, company: c.id, count: headcount });
    }
  }
}
