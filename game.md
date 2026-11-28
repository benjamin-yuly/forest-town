# Company Town — Game Design (core loop)

**Status:** living design. This version covers only the first loop to build:
**building, resource collection, and adjacency**. Every other system is parked (§9). The
earlier full sketch is kept in [game-full-sketch.md](game-full-sketch.md) for reference.

Every number is a placeholder to tune. Items marked **[PROPOSAL]** are suggestions not
yet agreed, and items marked **[OPEN]** need a decision.

---

## 1. The loop in one paragraph

You claim resource land and pay tax on town lots, then put buildings on them.
- Lumber camps cut logs, and sawmills turn logs into lumber.
- Iron mines dig iron.
- Gold mines dig ore, and stamp mills crush ore into gold.

Lumber and iron are what you build with. Gold is what you sell for cash, and cash pays
wages. Buildings help or hurt their neighbors (yours *and* your rivals'), so placement
matters. Goods move only over roads, and you can build private roads your rivals can't
use. Buildings can be upgraded to tier 4, and each tier grows the building by one tile.

---

## 2. Time

- **1 tick = 1 real minute.** A match is about 45–90 ticks.
- During a tick, players queue commands. At the end of the tick, the sim resolves all queued commands at once.
- **[PROPOSAL]** If every player marks "ready", the tick resolves early. This keeps the pace close to turn-based without waiting out the clock.

Order of resolution within a tick:

1. Commands
2. Construction progress
3. Hiring
4. Harvest
5. Processing
6. Delivery (roads)
7. Sales
8. Wages and land tax
9. Forest regrowth
10. Elimination check

At about 60 ticks per match, per-tick numbers have to be chunky. A building should
take 1–3 ticks to build and a gold tile should last roughly 10–20 ticks.

---

## 3. Map

- **Grid:** 24×24 by default; scale with player count **[OPEN]**.
- **Terrain:**

| Terrain | Holds | Starting amount per tile |
|---|---|---|
| Town lot | — | — |
| Forest | Timber $T$ | $T_0 = 30$, max $K = 30$ |
| Gold vein | Gold ore $G$ | $G_0 \in [20, 60]$ (rich and poor veins) |
| Iron deposit | Iron ore $I$ | $I_0 \in [100, 200]$ (much more plentiful than gold) |

- **Town center:** fixed tiles in the middle of the map. It holds the assay office and the market, and the public road network starts here.

### 3.1 Land

- **Town lots:** you rent them by paying land tax every tick, $\tau_{lot}$ per tile (placeholder $2). If you stop paying, the lot reverts to the town and any building on it is lost **[OPEN]**.
- **Resource land** (forest, gold, iron): must be **claimed**. For now a claim is a flat one-time fee (placeholder: forest $20, iron $30, gold $40 + $1 × $G_0$). The territory government will replace this with contested claims later (§9).

---

## 4. Buildings

All buildings are 1 tile at tier 1.

| Building | Placed on | Worker slots $s_1$ | Build cost (lumber, iron) | Build ticks | Tier-1 effect per tick |
|---|---|---|---|---|---|
| Lumber camp | Forest (claimed) | 4 | 4 L, 0 I | 1 | Harvests 4 timber → 4 logs |
| Sawmill | Town lot | 3 | 6 L, 2 I | 2 | 4 logs → 2 lumber |
| Iron mine | Iron (claimed) | 4 | 6 L, 1 I | 2 | Harvests 2 iron |
| Gold mine | Gold (claimed) | 5 | 8 L, 4 I | 3 | Harvests 3 ore |
| Stamp mill | Town lot | 4 | 8 L, 6 I | 3 | 2 ore → 1 oz gold |
| Private road | Owned lot or claim | 0 | 1 L | instant | Lets the owner's goods move (§6) |

Gold buildings need the most iron, as decided.

### 4.1 Construction

- **Up front:** the lumber and iron are paid when the build is placed.
- **Construction crew:** while a building is under construction it needs $s_1$ construction workers, paid normal wages each tick.
- **Progress:** each tick, a construction site advances by the fraction of its crew that is filled:

$$
\text{progress} \mathrel{+}= \frac{\text{crew filled}}{s_1}
$$

  It completes when progress reaches its build ticks.
- **Interruptions:** if the crew can't be filled, construction slows or stalls. Rivals can see sites under construction and react.

### 4.2 Upgrades (tiers 1–4)

Each tier adds one tile to the building's footprint. The new tile must be:

- orthogonally adjacent to the building's current footprint,
- empty,
- owned by you (a lot or claim), and
- valid terrain (resource buildings must expand onto the same resource type).

At tier $t$:

| Quantity | Formula |
|---|---|
| Footprint | $t$ tiles |
| Worker slots | $s_t = s_1 \cdot t$ |
| Base output | $q_t = q_1 \cdot t$ |
| Upgrade cost from $t$ to $t+1$ | $(t+1) \times$ the tier-1 build cost |
| Upgrade time | the tier-1 build ticks |

A building keeps running while it is being upgraded **[OPEN]**.

A bigger footprint also means **more neighbors** for adjacency (§5) and, for resource
buildings, **more tiles to harvest** (§4.4).

### 4.3 Tools

Spending $\tau_{tools}$ iron per worker slot equips a building with tools, which
multiplies its output by $(1 + b_{tools})$ (placeholder $b_{tools} = 0.25$).

**[OPEN]** Do tools wear out, and does a building have one tools level or several?

### 4.4 Harvesting

A resource building harvests from its **harvest set** $H_b$:

- its own footprint tiles, plus
- orthogonally and diagonally adjacent tiles of the same resource that you have claimed **[OPEN: only your own claims?]**.

Each tick it takes its output from the richest tile in $H_b$ first, then the next,
until its output is met or the tiles are empty.

### 4.5 Output

For building $b$ at tier $t$:

$$
Q_b = q_1 \cdot t \cdot \frac{\text{filled}_b}{s_t} \cdot M_b \cdot (1 + b_{tools}[\text{tools}_b])
$$

- Output scales linearly with filled worker slots. An empty building produces nothing.
- $M_b$ is the adjacency multiplier (§5).
- **Harvest buildings** are capped by what's left in $H_b$.
- **Processors** are capped by the input in the company stockpile:

$$
\text{runs}_b = \min\!\left(Q_b,\; \frac{\text{input available}}{\text{input ratio}}\right)
$$

Fractional output accumulates in the building and is delivered in whole units.

---

## 5. Adjacency

- **Who counts as a neighbor:** the 8 tiles around a building, counting corners. For a multi-tile building, its neighbors are all tiles touching any of its tiles, excluding its own.
- **Each neighbor counts once:** a neighboring building affects it once, no matter how many tiles touch.
- **Owners don't matter:** effects apply to every neighbor regardless of who owns it. Your stamp mill hurts a rival's sawmill. Your sawmill next to a rival's lumber camp boosts both of you.

The multiplier:

$$
M_b = \operatorname{clamp}\!\left(1 + \sum_{n \in N(b)} a_{\text{type}(b),\,\text{type}(n)},\;\; 0.5,\;\; 2.0\right)
$$

Adjacency table $a$ (first draft). Read it as: the **row** building gets this change
when the **column** building is next to it.

| row gets ↓ / neighbor → | Lumber camp | Sawmill | Iron mine | Gold mine | Stamp mill | Road |
|---|---|---|---|---|---|---|
| Lumber camp | −0.15 | +0.20 | 0 | 0 | 0 | +0.05 |
| Sawmill | +0.25 | −0.20 | 0 | 0 | −0.20 | +0.05 |
| Iron mine | 0 | 0 | −0.15 | 0 | 0 | +0.05 |
| Gold mine | +0.10 | 0 | +0.10 | −0.15 | +0.25 | +0.05 |
| Stamp mill | 0 | 0 | +0.10 | +0.25 | −0.20 | +0.05 |

Why each effect exists:

- **Self-crowding (negative diagonal):** two of the same building next to each other compete for the same stream or labor. This pushes companies apart and makes good tiles contested.
- **Supply chains (+):** a camp next to a sawmill, or a gold mine next to a stamp mill, is short haul.
- **Pit timbers:** a lumber camp next to a gold mine supplies timbers for the shafts.
- **Iron tools:** an iron mine next to a gold mine or stamp mill supplies tools.
- **Stamp mill → sawmill (−):** stamp mill vibration and tailings hurt the neighboring sawmill. This is the main hostile-placement weapon.
- **Roads (+0.05):** a small bonus for frontage, capped at one road.

**[PROPOSAL]** A stamp mill also halves forest regrowth on adjacent forest tiles
(tailings in the stream). That gives you a way to damage a rival's timber supply.

---

## 6. Roads and delivery

- **Road kinds:**
  - **Public roads:** already on the map at the start, radiating from the town center. Anyone can use them. Later the town government builds more from taxes and can take land for them by eminent domain (§9).
  - **Private roads:** built by a company on its own lots or claims. Only the owner's goods move on them.
- **Connected buildings:** a building is connected if some tile orthogonally adjacent to its footprint is a road with a 4-connected path to the town center. The path may use only roads its owner can use, meaning public roads plus that company's own private roads.
- **When connected:**
  - outputs go into the **company stockpile** each tick,
  - processors draw their inputs from it, and
  - gold is sold at the assay office.
- **When not connected:** output piles up in the building up to a buffer of $3 \times q_1 t$, and then the building stalls. Unconnected processors receive no input.

Private roads can **block**. They need land, so a company that claims or leases a ring
of tiles can force rivals onto longer routes, or cut them off unless public roads reach them.

**[OPEN]** Does road distance matter (slower or lossy hauling), or is it only connected
vs. not connected? I recommend connected vs. not connected for v1.

---

## 7. Resources over time

- **Gold ore:** $G \leftarrow G - h$ for each unit harvested. An empty vein is dead. Veins differ in starting richness.
- **Iron ore:** same rule as gold, with much larger starting amounts.
- **Timber:** forest regrows only if some timber is left. Clear-cut a tile to 0 and it stays dead.

$$
T \leftarrow \min\!\big(K,\; T + g\big)\;\text{ if } T > 0,
\qquad
g = 1 \text{ per tick (placeholder)}
$$

  Leaving a tile standing keeps it renewable. Stripping it is a choice.

---

## 8. Workers, wages, and money (placeholder for this loop)

Workers are just slots to fill for now. The real settler competition is parked (§9).

- **Arrivals:** a shared town pool of unemployed workers grows by $\lambda$ per tick (placeholder 3).
- **Posted wage:** each company posts one wage $w_p$ per worker per tick.
- **Hiring (placeholder rule):** each tick, unemployed workers fill open slots at the highest-wage company first. Ties are split evenly, and within a company they fill buildings in the player's priority order.
- **Costs per tick:** wages for every filled slot, including construction crews, plus land tax for every leased lot.
- **Revenue:** gold sells at a fixed price at the assay office (placeholder $20/oz).
- **[OPEN]** Can surplus lumber and iron be sold at fixed low prices (placeholder $3 and $5)? If they can't, they only matter as building inputs.
- **Starting stock per company:** $300 cash, 20 lumber, 6 iron. That is enough for one lumber camp plus a sawmill, with a little left over.
- **Elimination:** a company that cannot pay wages and land tax for 3 consecutive ticks is bankrupt and eliminated. The last company standing wins. Bankruptcy and asset auctions get more detail when finance is designed (§9).

---

## 9. Parked systems (design later)

These systems exist in [game-full-sketch.md](game-full-sketch.md) and will be redesigned
once this loop is fun.

- **Settler model:** wages, housing, conditions, cooldown.
- **Government:**
  - *Territory:* contested claims.
  - *Town:* taxes, public roads, eminent domain.
- **Markets:** local prices and railroad export.
- **Housing and amenities.**
- **Finance:** loans, bankruptcy auctions, buyouts.
- **Win condition detail:** the Company Town Index.

---

## 10. Open questions

1. Can a resource building harvest neighboring tiles that are unclaimed, or claimed by a rival? I recommend only your own claims.
2. Does a building keep running while it's being upgraded?
3. Do tools wear out? One tools level or several?
4. Does iron need a smelter (iron ore → iron), or is raw iron usable? Currently raw.
5. Are gold veins visible from the start, or hidden until prospected?
6. Grid size per player count.
7. Can surplus lumber and iron be sold?
8. Road distance: does it matter, or only connected vs. not?
9. What happens to a building when its lot's tax goes unpaid?

---

## 11. Decision log

| Date | Decision |
|---|---|
| 2026-11-28 | One shared town; 2–5 players; elimination only. |
| 2026-11-28 | First loop to build: building, resource collection, adjacency. Everything else is parked. |
| 2026-11-28 | Industries: lumber, gold, iron. |
| 2026-11-28 | Town lots pay land tax; resource land is claimed. |
| 2026-11-28 | Construction costs lumber (and iron) and needs workers paid cash wages. |
| 2026-11-28 | 1 tick = 1 real minute; construction takes several ticks. |
| 2026-11-28 | Buildings start at 1 tile; footprint to revisit later. |
| 2026-11-28 | Resources live on tiles. Gold depletes; iron depletes but is far more plentiful; forest regrows. |
| 2026-11-28 | Processing chains: logs → sawmill → lumber; ore → stamp mill → gold. |
| 2026-11-28 | Adjacency: bonuses and penalties, 8 surrounding tiles, applies across companies. |
| 2026-11-28 | Goods move over roads. Companies build private roads; the government builds public roads from taxes and can use eminent domain. |
| 2026-11-28 | Iron is a building input (gold buildings need more) and is used for tools and upgrades. |
| 2026-11-28 | Workers are slots to fill for this loop. |
| 2026-11-28 | Upgrades go up to tier 4; each tier adds one tile. |
