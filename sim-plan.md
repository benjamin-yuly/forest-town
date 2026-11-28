# Simulation Core — Implementation Plan

This plan covers the first build step: a pure, deterministic simulation of the loop
described in [game.md](game.md). The loop is building, resource collection, and
adjacency. There is no network and no graphics. Nothing here is built yet.

---

## 1. Stack

| Choice | Why |
|---|---|
| **TypeScript (strict)** | Typed commands and state catch rule bugs early. The same code runs in the browser and on a server later. |
| **Node 26 LTS** | Current LTS (installed 2026-11-28). Runs `.ts` files directly via native type stripping, so no build step is needed for the harness. |
| **npm workspaces** | One repo with separate packages (`sim` now, then `bots`, `harness`, `client`, `server`). No extra tooling. |
| **Vitest** | Fast, works with TypeScript out of the box. |
| **ESLint** | Bans `Math.random`, `Date`, and `performance` inside `packages/sim`. Determinism is enforced by lint, not by memory. |
| **No runtime dependencies in `sim`** | Keeps it portable and auditable. |

---

## 2. Layout

```
package.json              workspace root: scripts for test, lint, typecheck
tsconfig.base.json
eslint.config.js
packages/
  sim/
    src/
      index.ts            public API (below)
      types.ts            GameState, Tile, Building, Company, Command, GameEvent
      config.ts           every tunable number and table from game.md, as data
      rng.ts              seeded PRNG (sfc32); its state lives inside GameState
      fixed.ts            fixed-point helpers (see §3)
      grid.ts             coordinates, neighbors4/neighbors8, footprint helpers
      mapgen.ts           seeded map: terrain clusters, town center, public roads
      adjacency.ts        multiplier for a building, from the adjacency table
      roads.ts            per-company connectivity (BFS from the town center)
      commands.ts         validate + apply each command type
      systems/
        construction.ts
        hiring.ts
        harvest.ts
        processing.ts
        delivery.ts
        sales.ts
        ledger.ts         wages + land tax + arrears
        regrowth.ts
        elimination.ts
      tick.ts             runs the systems in order
      view.ts             what one company can see (full info for now)
    test/
      fixtures.ts         build small states from ASCII maps
      *.test.ts
  harness/                (step 2) run headless games, print per-tick tables
  bots/                   (step 2) bot strategies
```

### Public API

```ts
createGame(config: Config, seed: number, companies: CompanySetup[]): GameState
submit(state, command): { ok: true } | { ok: false, reason }   // validation only, no mutation
tick(state, commands: Command[]): { state: GameState, events: GameEvent[] }
getView(state, companyId): CompanyView
hashState(state): string    // for determinism tests and desync detection later
```

---

## 3. Core implementation rules

1. **State is plain JSON data.** No classes, maps, or functions inside it, so it can be serialized, hashed, sent over a WebSocket, and saved as a replay.
2. **`tick` is pure from the outside.** It clones the input once, mutates the clone through the systems, and returns it. A match is about 90 ticks on a 24×24 grid, so cloning is cheap.
3. **Seeded RNG only.** The RNG state is stored in `GameState`, so a saved state resumes identically. A replay is `(config, seed, command log)`.
4. **Integers everywhere in the rules.**
   - Money is integer cents.
   - Goods are integer **milli-units** (1 log = 1000). Fractional output then accumulates exactly, with no float drift.
   - Multipliers are integer **basis points** (10 000 = 1.0×).
   - Tests can assert exact numbers.
5. **Data-driven rules.** The building table, adjacency table, terrain amounts, and costs all live in `config.ts`. Tuning never touches system code.
6. **Open questions are config flags.** Each one starts at the default from game.md §10, so changing a decision is a one-line change:

| Open question | Flag | Default |
|---|---|---|
| Harvest neighbors | `harvestNeighbors` | `'own'` |
| Building runs while upgrading | `runWhileUpgrading` | `true` |
| Tools | `toolsLevels` = 1, `toolsWear` | `false` |
| Iron smelting | `ironNeedsSmelter` | `false` |
| Gold visibility | `goldVisible` | `true` |
| Sell surplus lumber and iron | `sellSurplus` | `false` |
| Road distance matters | `roadDistanceMatters` | `false` (connected only) |
| Unpaid lot tax | handled by arrears → bankruptcy | — |

7. **Deterministic conflicts.** If two companies claim the same tile in one tick, commands are processed round-robin by company. The starting company rotates each tick (`tick % n`), so no seat is always first.
8. **Rejected commands become events,** for example `CommandRejected { reason: 'tile_not_owned' }`. Bots and the UI both learn why an action failed.

---

## 4. State shape (sketch)

```ts
GameState {
  tick: number
  rng: RngState
  map: { w, h, tiles: Tile[] }   // row-major
  companies: Company[]
  buildings: Record<Id, Building>
  pool: { unemployed: number }   // milli not needed; whole workers
  nextId: number
  eliminated: Id[]
  winner?: Id
}

Tile {
  terrain: 'lot' | 'forest' | 'gold' | 'iron' | 'center'
  amount: number                 // milli-units of timber or ore remaining
  owner?: Id
  tenure?: 'lease' | 'claim'
  buildingId?: Id
  road?: 'public' | Id           // Id = owning company for private roads
}

Building {
  id, type, owner, tier
  footprint: TileIndex[]
  state: 'constructing' | 'active' | 'upgrading'
  progress                       // basis points of one build
  workers: number                // filled slots
  tools: boolean
  buffer: Record<Good, milli>    // undelivered output when not connected
  carry: Record<Good, milli>     // fractional accumulator
}

Company {
  id, name, cash /* cents */, wage /* cents per worker per tick */
  stock: Record<'logs' | 'lumber' | 'ore' | 'iron' | 'gold', milli>
  priority: Id[]                 // which buildings get workers first
  arrears: number                // consecutive ticks unable to pay
}
```

### Commands (v1)

- `claimTile(tile)`
- `leaseLot(tile)`
- `releaseTile(tile)`
- `build(type, tile)`
- `upgrade(building, tile)`
- `buyTools(building)`
- `buildRoad(tile)`
- `demolish(building)`
- `setWage(cents)`
- `setPriority(buildingIds)`

Gold is sold automatically when it is delivered.

---

## 5. Tick pipeline

This follows game.md §2. Each step is one pure function `(state, ctx) => void`, where
`ctx` holds the RNG and the event log.

| # | Step | Behavior |
|---|---|---|
| 1 | Commands | Validate and apply, round-robin. |
| 2 | Construction | Advance progress by the share of the crew that is filled; complete builds and upgrades. |
| 3 | Hiring | Placeholder rule: highest wage first, ties split evenly, buildings filled in priority order. |
| 4 | Harvest | Take output from the richest tile in the harvest set first. |
| 5 | Processing | Sawmill and stamp mill consume from the stockpile. |
| 6 | Delivery | Connected buildings flush output to the stockpile; unconnected ones fill their buffer, then stall. |
| 7 | Sales | Gold is sold at the fixed price. |
| 8 | Ledger | Pay wages, then land tax; if cash runs short, pay what's possible and increment arrears. In arrears, workers quit. |
| 9 | Regrowth | Forest tiles with timber above 0 regrow up to K. |
| 10 | Elimination | 3 consecutive ticks in arrears → bankrupt. Assets revert to the town (auctions are parked). The last company left wins. |

**Order question:** harvest (4) runs before delivery (6). Processing (5) therefore uses
the stockpile as of the end of the previous tick, which means a one-tick lag through
each supply chain. That's simple and predictable, but it's a real design choice.

---

## 6. Testing

- **ASCII fixtures.** Small hand-drawn maps keep tests readable:

  ```ts
  const s = fixture(`
    F F . =
    F L . =
    . . S =
  `)   // F forest, L lumber camp, S sawmill, = public road
  ```

- **Unit tests per system.** Examples:
  - adjacency multiplier for every pair in the table, plus clamping,
  - harvest takes from the richest tile first,
  - a clear-cut forest never regrows,
  - a private road blocks rivals,
  - the tier-3 footprint must stay contiguous.
- **Command validation tests.** Every rejection reason is covered.
- **Determinism test.** The same seed and the same random command log give the same `hashState` after 90 ticks, run twice.
- **Invariant tests over many random seeds**, using a random-command bot:
  - no stock or cash goes negative except arrears,
  - ore never increases,
  - timber never exceeds K,
  - one building per tile,
  - every footprint is contiguous,
  - workers employed + unemployed = workers arrived.
- **Golden scenario.** A scripted opening (lumber camp → sawmill → road) with exact expected stockpiles at tick 10. This catches unintended balance changes.

---

## 7. Milestones (one commit each)

| # | Milestone | Done when |
|---|---|---|
| 0 ✅ | Install Node 26 LTS; `git init`; workspace, strict tsconfig, Vitest, ESLint with banned globals | `npm test` and `npm run lint` pass on an empty sim |
| 1 ✅ | `types`, `config`, `rng`, `fixed`, `grid`, ASCII fixtures | Unit tests for the RNG, neighbors, and fixture parsing |
| 2 ✅ | `mapgen` | The same seed gives the same map; terrain counts fall within configured ranges; public roads reach the center |
| 3 ✅ | `commands` (claim, lease, build, road, wage, priority) | Every validation path is tested |
| 4 ✅ | Construction, hiring, ledger (plus upgrade, buyTools, demolish, releaseTile and a first `tick()`) | A build completes in the right number of ticks; an unpaid company goes into arrears |
| 5 ✅ | Harvest, processing, adjacency, roads, delivery | Golden scenario through tick 10 |
| 6 | Sales, regrowth, elimination, `tick` composition | Determinism and invariant tests pass |
| 7 | Minimal harness CLI | `npm run sim -- --seed 1` prints a per-tick table (cash, stock, workers, tiles left) for a scripted two-company game |

**First session target:** milestones 0–3. Milestones 4–7 come in the second session.

After milestone 7, the next step is real bots and a batch harness: build step 2 in
GAME_DESIGN.md.

---

## 8. Rules settled while coding

These are defaults chosen during implementation where game.md was silent. Each can be
changed freely; the test that pins it is named.

| Rule | Where | Test |
|---|---|---|
| Leasing a lot has no upfront cost; land tax is charged every tick. | `commands.ts` | commands › leaseLot |
| You can't build on a road tile, including your own private road. | `commands.ts` | commands › build |
| A road on a resource tile paves it: the tile can no longer be harvested. | `production.ts` | production › road |
| Releasing a tile removes your private road on it. | `commands.ts` | lifecycle › releaseTile |
| Crew hired this tick start work next tick (paid this tick). | `construction.ts` | lifecycle › construction |
| Hiring fills each building's crew before its production slots. | `hiring.ts` | lifecycle › hiring |
| Companies below a $1 reservation wage, or in arrears, hire nobody. | `hiring.ts` | lifecycle › hiring |
| Missing payroll: cash goes to 0 and every worker and crew member quits. | `ledger.ts` | lifecycle › ledger |
| A building still under first construction gives and gets no adjacency. Upgrading buildings do. | `adjacency.ts` | adjacency |
| Processors only get input when road-connected; each supply-chain link lags one tick. | `production.ts` | golden |
| Processors use input rounded up, so fractions never come free. | `production.ts` | production › processing |
| Two processors of one company split input in its priority order. | `production.ts` | production › processing |
