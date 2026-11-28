# Company Town — Game Design

**Status:** living design sketch. This file documents decisions as they are made.
Every equation is a first draft and every constant is a tuning knob with an initial
guess (see §13). Items marked **[PROPOSAL]** are suggestions not yet agreed.
Items marked **[OPEN]** need a decision.

---

## 1. Pillars

**Aesthetics:** scarcity, cut-throat economics, monopolization, shrewd resource management.

Design test for every system: *does it create something scarce that companies fight over?*

| Scarce thing | Where it is fought over |
|---|---|
| People (settlers / workers) | Settler model (§5) |
| Land and resource claims | Territory government (§10.1) |
| Natural resources (ore, timber, fish) | Production and depletion (§6) |
| Export capacity (rail) | Market (§7.3) |
| Council seats / local policy | Town government (§10.2) |
| Cash and credit | Finance (§9) |

**Core loops**

1. **Market:** produce goods, sell locally or export via the railroad back east.
2. **Government:** win claims from the territory; win influence in the town council.
3. **City building / resource management:** place buildings, manage employees, exploit adjacency, manage depleting resources.

---

## 2. Match structure

- **Players:** 2–5 companies. Empty seats are filled by AI companies.
- **Town:** one shared town on one map. All companies build in it.
- **Length:** target roughly 45–90 real minutes. Since there is no time cap (§3.3), this is a tuning target, not a guarantee.
- **Time:** 1 tick = 1 in-game day. At 1–2 s per tick, a match covers about 4–8 in-game years.

| Cadence | Period (ticks) | What happens |
|---|---|---|
| Daily | 1 | Production, accidents, settler moves, arrivals |
| Weekly | 7 | Payroll, rent, store sales, upkeep |
| Monthly | 30 | Territory claim session, loan interest, reputation report |
| Quarterly | 90 | Property tax |
| Semi-annual | 180 | Town council election **[PROPOSAL]** |

---

## 3. Win condition

**Decision:** a company wins when it is **the only company in town** and the town is
**a company town**.

### 3.1 Elimination

A company is eliminated by any of the following:

- **Bankruptcy** (§9.3): its assets are auctioned to the remaining companies.
- **Buyout** (§9.4): another company buys it out entirely.
- **Abandonment:** it has no buildings and no claims for $T_{abandon}$ ticks.

### 3.2 Company Town Index

For company $p$, define shares over the whole town (NPC independents included):

$$
CTI_p = w_E \cdot \frac{E_p}{E_{town}} + w_H \cdot \frac{H_p}{H_{town}} + w_S \cdot \frac{S_p}{S_{town}} + w_C \cdot \frac{C_p}{C_{total}}
$$

- $E$: jobs held by employed settlers.
- $H$: housing capacity (beds).
- $S$: retail capacity (stores and saloons).
- $C$: council seats.
- The weights sum to 1. Initial guess: $w_E = 0.3$, $w_H = 0.25$, $w_S = 0.2$, $w_C = 0.25$.

**Win:** company $p$ wins at tick $t$ if, for $T_{hold}$ consecutive ticks:

1. $p$ is the only non-eliminated company, **and**
2. $CTI_p \ge CTI_{win}$ (initial guess 0.85), **and**
3. $p$ holds a council majority: $C_p > C_{total}/2$.

The 0.85 threshold means a company can't just outlast its rivals. It also has to buy
out or squeeze the NPC independents (the independent saloon, merchant, and boarding
house) and capture the town council.

### 3.3 No time cap

**Decision:** elimination only. There is no time cap and no score fallback. The match
ends only when one company meets §3.2.

Known risks this accepts:

- **Stalls:** two healthy companies can coexist indefinitely.
- **Idle players:** a player eliminated early sits out for the rest of the match.
- **Kingmaking:** losing players hand the game to whoever they prefer.

Without a time cap, the sim itself has to push toward consolidation. **[PROPOSAL]**
mechanisms (to be validated in headless runs, where stall rate and match length are
primary metrics):

- **Bust phase** (§6.4): falling export prices squeeze margins and bankrupt weaker companies.
- **Depletion:** rich deposits play out, so late-game income depends on fewer and fewer claims.
- **Advantages that compound:** council control (§10.2) and freight contracts (§7.3) reward whoever is already ahead.

---

## 4. Map and adjacency

### 4.1 Grid

A tile grid. Tile kinds:

- **Town lots:** buildable; owned by the town until sold or leased.
- **Territory land:** forest, river/coast, hills (possible ore). Obtained only through claims (§10.1).
- **Commons:** public land where squatters can pitch tents (§8.3).

Distance $d(a,b)$ is the Manhattan distance between building centers. Later this
becomes road-network distance.

**[PROPOSAL]** Ore deposits are hidden until prospected. Prospecting costs money and
time, so information itself becomes scarce.

### 4.2 Adjacency multiplier

Each building $b$ of type $\text{type}(b)$ gets a multiplier from the buildings within its
adjacency radius $R_{adj}$:

$$
M_b = \operatorname{clamp}\!\left(1 + \sum_{n \in N(b)} a_{\text{type}(b),\,\text{type}(n)} \cdot f(d(b,n), R_{adj}),\; M_{min},\; M_{max}\right)
$$

The falloff is linear:

$$
f(d, R) = \max\!\left(0,\; 1 - \frac{d}{R}\right)
$$

Adjacency matrix $a$ (first draft; rows are the building affected, columns are its neighbor):

| affected \ neighbor | Lumber camp | Sawmill | Mine | Stamp mill | Boarding house | Saloon | Store |
|---|---|---|---|---|---|---|---|
| Lumber camp | −0.1 | +0.2 | 0 | 0 | 0 | 0 | 0 |
| Sawmill | +0.2 | −0.1 | 0 | 0 | 0 | 0 | 0 |
| Mine | 0 | 0 | −0.1 | +0.25 | 0 | 0 | 0 |
| Stamp mill | 0 | 0 | +0.25 | 0 | 0 | 0 | 0 |
| Boarding house | 0 | −0.1 | −0.05 | −0.3 | 0 | +0.15 | +0.15 |
| Saloon | 0 | 0 | +0.1 | 0 | +0.2 | −0.2 | 0 |
| Store | 0 | 0 | 0 | 0 | +0.2 | +0.05 | −0.25 |

Negative self-adjacency models competition for the same customers or resources.
Industry next to housing applies a **nuisance** penalty (noise, smoke, tailings).

---

## 5. Settlers

Settlers are individual agents (hundreds per match, not aggregates).

### 5.1 Settler state

| Field | Meaning |
|---|---|
| `employer` | Building they work at, or none |
| `home` | Housing they rent, a tent on the commons, or none |
| `savings` | Cash on hand |
| `storeDebt` $D_i$ | Debt owed to a company store (§7.4) |
| `skill[g]` $k_{i,g} \in [0,1]$ | Skill per industry; grows with tenure |
| `tenure` | Ticks at the current employer |
| `instability` $\iota_i \in [0,1]$ | Personal-life instability (§5.4) |
| `cooldown` $c_i$ | Ticks until they will next consider moving |

### 5.2 Utility of a (job, home) option

Settlers move toward:

1. Higher wages.
2. Better working conditions.
3. Living closer to better housing and amenities.

These are subject to a cooldown driven by personal-life instability.

Weekly disposable income for settler $i$ taking job $j$ and living at home $h$:

$$
y_{ijh} = w^{eff}_j - r_h - \text{COL}_h
$$

- $w^{eff}_j$: effective wage after scrip (§7.4).
- $r_h$: rent.
- $\text{COL}_h$: cost of living at home $h$ (§7.4).

Utility:

$$
U_{ijh} = \alpha_y \ln\!\left(\frac{\max(y_{ijh},\, y_{min})}{y_{ref}}\right)
+ \alpha_s S_j
+ \alpha_q Q_h
- \alpha_d \, d(j,h)
+ \alpha_\ell L_{ij}
- \alpha_D D_i \cdot [j \ne \text{employer}_i]
$$

- $\ln$ of income gives diminishing returns. A \$2 raise matters a lot to a poor miner and little to a well-paid one, which stops pure wage-bidding from dominating.
- $S_j \in [0,1]$: safety / working conditions at job $j$ (§6.3).
- $Q_h$: living quality at home $h$ (§8.2). This is the "closer to better living conditions" term.
- $d(j,h)$: commute distance.
- $L_{ij} = \min(1, \text{tenure}/T_L)$ if $j$ is the current employer, else 0. This is loyalty.
- $D_i$: store debt. It makes leaving your creditor's employ costly (debt peonage).

The settler's best home for job $j$:

$$
U_{ij} = \max_{h \in \text{vacant}(R_{commute}(j))} U_{ijh}
$$

**Outside options:**

- Unemployed in town: $U_{i,\varnothing} = \alpha_y \ln(y_{min}/y_{ref}) + \alpha_q Q_{home}$.
- Leave town: $U_{leave}$, a constant plus a penalty for high instability (§5.4).

### 5.3 Choice: logit

When settler $i$ evaluates, they draw from the options they know about, $K_i$:

$$
P_i(k) = \frac{\exp(U_{ik}/\tau)}{\sum_{m \in K_i} \exp(U_{im}/\tau)}
$$

- **Temperature $\tau$:** low $\tau$ means near-perfect optimizers; high $\tau$ means noisy choices. This is the main anti-bidding-war knob.
- **Known options $K_i$:** the current job, plus jobs within radius $R_{know}$ of home or work, plus up to $n_{rumor}$ random posted jobs. Imperfect information.

**Move rule:** a settler can evaluate only when $c_i = 0$. Then, each tick:

- With probability $p_{eval}$, sample $k \sim P_i$.
- Move if $U_{ik} - U_{i,\text{current}} > \theta_{move}$.

### 5.4 Cooldown and instability

- **Moving destabilizes:** $\iota_i \leftarrow \min(1,\; \iota_i + \delta_{move})$.
- **Life events:** each tick, with probability $p_{life}$, a life event (illness, injury, family trouble, a drinking binge) applies $\iota_i \leftarrow \min(1, \iota_i + \delta_{life})$ and may cost savings.
- **Stability recovers over time:** $\iota_i \leftarrow \iota_i (1 - \rho_\iota)$ per tick.
- **Cooldown after a move:**

$$
c_i = \left\lceil T_{cool} \cdot (1 + k_\iota \, \iota_i) \right\rceil
$$

  An unstable settler takes longer to make the next deliberate move.
- **Unstable settlers drift out of town:**

$$
U_{leave,i} = U_{leave}^0 + \alpha_\iota \, \iota_i
$$

Instability is a **churn cost** for whoever poaches aggressively. Settlers who are
pulled back and forth become unreliable and eventually leave town, which shrinks the
pool everyone shares.

### 5.5 Skill

Each tick worked in industry $g$:

$$
k_{i,g} \leftarrow k_{i,g} + \eta_k (1 - k_{i,g})
$$

Each tick not worked in $g$:

$$
k_{i,g} \leftarrow k_{i,g}(1 - \rho_k)
$$

Effective labor at building $b$:

$$
n^{eff}_b = \sum_{i \in \text{workers}(b)} \left(\tfrac{1}{2} + \tfrac{1}{2} k_{i,g}\right)
$$

Experienced workers are worth poaching, and also worth keeping.

### 5.6 Arrivals and town attractiveness

A newcomer reads every posted job. Town attractiveness is the expected best utility
for a newcomer (the logit log-sum):

$$
A_{town} = \tau \ln \sum_{k \in K_{new}} \exp(U_{new,k}/\tau)
$$

Arrivals per tick:

$$
N_{arrive}(t) \sim \text{Poisson}\big(\lambda(t)\big),
\qquad
\lambda(t) = \lambda_0 \cdot B(t) \cdot \exp\!\big(\beta_A (A_{town} - A_{ref})\big) \cdot \exp\!\big(\beta_R \, R_{town}(t)\big)
$$

**Boom factor** $B(t)$: news of strikes spreads and fades.

$$
B(t) = 1 + \sum_{e \in \text{strikes}} b_e \, \exp\!\left(-\frac{t - t_e}{T_{news}}\right)
$$

**Town reputation** $R_{town}$: an exponential moving average of town events.

$$
R_{town}(t+1) = (1 - \rho_R) R_{town}(t) + \rho_R \, e(t)
$$

$e(t)$ is a weighted sum of the day's events:

| Event | Weight |
|---|---|
| Death | −5 |
| Injury | −1 |
| Layoff | −0.5 |
| Wage cut | −0.3 per worker |
| Departure (settler left town) | −0.2 |
| Missed payroll | −3 |
| Strike / payout | +2 |

**Shared fate:** $R_{town}$ belongs to the whole town. A company that cuts corners on
safety lowers arrivals for everyone. Cut-throat players can do this deliberately once
they have a bigger labor pool than their rivals.

---

## 6. Production and resources

### 6.1 Production function

For building $b$ in industry $g$:

$$
Q_b = A_g \cdot M_b \cdot \min\!\big(n^{eff}_b,\, N_b\big)^{\alpha_g} \cdot \phi_g(R_b)
$$

- $A_g$: base productivity.
- $M_b$: adjacency multiplier (§4.2).
- $N_b$: job slots.
- $\alpha_g < 1$: diminishing returns to labor.
- $\phi_g$: resource-state factor.

### 6.2 Resource dynamics

**Non-renewable (mines, placer claims):** yield falls as the deposit is worked out.

$$
\phi(R) = \left(\frac{R}{R_0}\right)^{\gamma},
\qquad
R \leftarrow \max(0,\; R - Q_b)
$$

**Renewable (forest, fishery):** logistic growth with an Allee threshold $R_A$.
Below $R_A$ the stock collapses.

$$
R \leftarrow R + g \, R \left(\frac{R}{R_A} - 1\right)\left(1 - \frac{R}{K}\right) - H,
\qquad
\phi(R) = \min\!\left(1,\; \frac{R}{R_{full}}\right)
$$

A fishery or forest that several companies over-harvest collapses for all of them: a
tragedy of the commons on purpose.

### 6.3 Working conditions and accidents

Safety at job $j$, given safety spend $\sigma_j$ per worker per week:

$$
S_j = S_g^0 + (1 - S_g^0)\left(1 - e^{-\sigma_j/\sigma_g}\right)
$$

Spending has diminishing returns. Accidents per tick:

$$
N_{acc,j} \sim \text{Binomial}\!\left(n_j,\; p_g (1 - S_j)^2\right)
$$

Each accident is a death with probability $p_{death,g}$. Accidents lower $R_{town}$,
the company's favor with both governments (§10), and the injured settler's stability.

### 6.4 Boom and bust

- **Boom:** strikes (new rich deposits found by prospecting or by events) raise $B(t)$.
- **Bust:** deposits play out, fisheries crash, and railroad prices drift down (§7.3).

**[PROPOSAL]** A scripted late-match bust (for example, a national panic, as in 1873
or 1893) lowers export prices $\mu_g$ by 20–40% for a year. Margins thin and weak
companies are pushed into bankruptcy, which drives consolidation toward a winner.

### 6.5 Production chains (first draft)

| Raw source (needs a claim) | Raw good | Processor | Processed good |
|---|---|---|---|
| Placer claim | Gold dust | — | Gold |
| Hard-rock mine | Ore | Stamp mill | Gold / silver |
| Lumber camp | Logs | Sawmill | Lumber |
| Fishing wharf | Fish | Cannery | Canned salmon |
| — (imported) | Provisions | — | Consumed by settlers |

Lumber is also consumed by construction. A company that controls the only sawmill can
deny or price-gouge rivals' building.

---

## 7. Markets

### 7.1 Gold

Gold sells at the mint/assay office for a fixed price (historically \$20.67/oz), minus
an assay fee. Gold has no market risk; the fight is over the claims that produce it.

### 7.2 Local market

An NPC market maker holds inventory $I_g$ for each good. Price responds to inventory:

$$
P^{loc}_g = \operatorname{clamp}\!\left(P^{ref}_g \left(\frac{I^*_g}{\max(I_g, 1)}\right)^{\eta_g},\; P^{min}_g,\; P^{max}_g\right)
$$

- Selling $q$ units: $I_g \leftarrow I_g + q$. Proceeds are integrated over the price curve, so dumping lowers your own price.
- Local demand drains inventory each tick: $I_g \leftarrow \max(0, I_g - D_g(t))$, where $D_g$ comes from construction and settler consumption.

### 7.3 Railroad export

The railroad may be present from the start or granted mid-match by the territory
**[OPEN]**. Before it arrives, export goes by wagon or ship with higher freight.

Eastern price follows a mean-reverting random walk (Ornstein–Uhlenbeck):

$$
P^{rail}_g(t+1) = P^{rail}_g(t) + \kappa_g \big(\mu_g - P^{rail}_g(t)\big) + \sigma_g \, \varepsilon,
\qquad
\varepsilon \sim \mathcal N(0,1)
$$

Net revenue per unit is $P^{rail}_g - f_g$, where $f_g$ is freight.

**Capacity is scarce.** The railroad ships at most $C_{rail}$ units per week. Capacity
is sold as monthly **freight contracts** by sealed bid. A company holding most of the
contracts can lock rivals into the local market and then flood that market.

### 7.4 Company store, cost of living, and scrip

**Store price:** a store $s$ sets markup $m_s$ over wholesale.

$$
p_s = p_{wh}(1 + m_s)
$$

**Cost of living** for a settler at home $h$ buying a weekly basket $\beta$:

$$
\text{COL}_h = \beta \cdot \min\!\left(p_{frontier},\; \min_{s:\, d(h,s) \le R_{shop}} p_s\right)
$$

$p_{frontier}$ is an expensive fallback (peddlers, mail order).

**Scrip:** company $j$ pays a fraction $\pi_j$ of wages in scrip, redeemable only at
$j$'s stores. A settler values it as:

$$
w^{eff}_j = w_j \left[(1 - \pi_j) + \pi_j \, v_{ij}\right],
\qquad
v_{ij} = \min\!\left(1,\; \frac{\text{cheapest accessible price}}{p_{s_j}}\right)
$$

Scrip costs the company nothing up front. It comes back as store revenue at margin
$m_s$, and it is only worth the face value to settlers when the company store is
competitive.

**Store debt:** if $y_{ijh} < 0$, the shortfall is lent by the employer's store.

$$
D_i \leftarrow D_i + \max(0, -y) ,
\qquad
D_i \leftarrow D_i (1 + r_D) \text{ weekly}
$$

Debt raises the cost of quitting (the $-\alpha_D D_i$ term in §5.2). A settler can
skip town owing debt; the company writes it off.

---

## 8. Housing and amenities

### 8.1 Housing buildings

| Type | Beds | Base quality $q^0$ |
|---|---|---|
| Tent (commons) | ∞ | 0.0 |
| Bunkhouse | 20 | 0.2 |
| Boarding house | 12 | 0.4 |
| Cottage | 4 | 0.7 |

The owner sets rent $r_h$ and collects it weekly.

### 8.2 Living quality

$$
Q_h = q^0_h - \kappa_c \max\!\left(0,\; \frac{\text{occ}_h}{\text{beds}_h} - 1\right)
+ \sum_{a \in \text{amenities}} v_a \, f(d(h,a), R_a)
- \sum_{n \in \text{nuisances}} z_n \, f(d(h,n), R_n)
$$

- Overbooking beds lowers quality (the $\kappa_c$ term). Owners can overbook for more rent.
- Amenities and their value $v_a$: saloon, church, doctor, school.
- The doctor also lowers $p_{death}$ for settlers in range.
- Nuisances and their penalty $z_n$: stamp mill, sawmill, cannery, mine tailings.

### 8.3 The commons

Tents are free and always available, so they set the floor for settlers' housing
options. The town council can **ban tent camps** (§10.2), which forces settlers into
rented housing. That is a strong lever for whoever owns the beds.

---

## 9. Company finance

All money is stored as integer cents in the sim.

### 9.1 Weekly ledger

$$
\Delta \text{cash}_p = \text{sales} + \text{rent} + \text{store margin} - \text{payroll} - \text{upkeep} - \text{safety spend} - \text{taxes} - \text{interest} - \text{bribes}
$$

### 9.2 Credit

An NPC bank lends up to $LTV \cdot V_p$, where $V_p$ is appraised asset value. The rate
is:

$$
r_p = r_{base} + r_{risk} \cdot \frac{\text{debt}_p}{V_p}
$$

### 9.3 Bankruptcy

- If a company cannot meet payroll, wages go unpaid. This hits reputation, and workers become far more likely to evaluate a move.
- If $\text{cash}_p < 0$ for $T_{bk}$ ticks and the credit line is exhausted, the company is bankrupt.
- All of a bankrupt company's buildings and claims go to a **sheriff's auction**: sealed bids, one lot at a time. This is a key consolidation moment.

### 9.4 Buyouts

- **Asset offer:** any company can offer cash for a specific building or claim owned by another company or an NPC independent.
  - NPCs accept if the offer is at least $(1 + \text{premium}) \cdot$ appraisal.
  - Players accept or decline.
- **Whole-company tender:** offer to buy all of a rival company. If accepted, the seller is eliminated.

**[OPEN]** Under a binary win condition, a human player has no reason to accept a
tender. Either the seller needs a reason (a score that rewards selling well), or
tenders are only meaningful for AI companies and NPCs.

---

## 10. Government

Two NPC governments. Players influence them, and they act on players.

### 10.1 Territory government (land and resource claims)

**Claim sessions** run every 30 ticks. The territory offers a set of parcels (forest,
river frontage, a prospected ore vein, and so on).

- **Sealed bids:** each company bids $b_p$. The award score is:

$$
\text{Score}_p = b_p \cdot \left(1 + \varphi \, F^T_p\right)
$$

  The highest score wins and pays its bid (first-price).
- **Favor** $F^T_p \in [-1, 1]$, updated monthly:

$$
F^T_p \leftarrow \operatorname{clamp}\!\Big((1 - \rho_F) F^T_p + \rho_F\big(\omega_t \hat{T}_p + \omega_k \hat{K}_p - \omega_v V_p - \omega_s \Sigma_p\big),\, -1,\, 1\Big)
$$

  - $\hat T$: normalized taxes paid.
  - $\hat K$: normalized contributions (bribes).
  - $V$: violations (deaths, unworked claims).
  - $\Sigma$: scandals.
- **Bribes carry scandal risk.** Let $K^{rec}_p$ be the decayed sum of recent contributions. Per tick:

$$
P(\text{scandal}) = 1 - \exp\!\left(-\zeta \, K^{rec}_p\right)
$$

  A scandal collapses favor, brings a fine, and lowers $R_{town}$.
- **Assessment work** (after the Mining Law of 1872): an owned claim must be worked for at least $W_{min}$ labor-days per year, or it lapses back to the pool. This stops pure hoarding. A rich company can still afford to keep skeleton crews.
- **Other grants:** railroad spur rights, water rights, and possibly town incorporation **[OPEN]**.

### 10.2 Town government (taxes and local policy)

**Council:** $C_{total}$ seats (initial guess 5), elected every 180 ticks.

**Voting:** each adult settler votes for one slate:

- One slate per company.
- One NPC **Citizens' slate** (populist reformers).

Voting is logit over political utility:

$$
V_{i,p} = \gamma_e \, \text{Sat}_{i,p} + \gamma_c \ln\!\left(1 + \frac{\text{campaign}_p}{c_{ref}}\right) + \gamma_k \, [\text{employer}_i = p] \cdot (1 - \text{secretBallot})
$$

$$
V_{i,cit} = V^0_{cit} + \gamma_g \, \overline{G}_{town}
$$

- $\text{Sat}_{i,p}$: settler $i$'s satisfaction with company $p$ as employer, landlord, or store. Use utility relative to their outside option.
- The $\gamma_k$ term is employer coercion. It applies only without a secret ballot, which historically arrived in the U.S. around 1888–1892 and could be a council policy here.
- $\overline{G}_{town}$: average grievance across the town (low utility, debt, accidents). The Citizens' slate grows when everyone is squeezed. It is the anti-monopoly counterforce.

Seats are allocated from vote shares by the **D'Hondt** method.

**Policies:** council members propose policies, and a majority passes them.

| Policy | Range | Effect |
|---|---|---|
| Property tax $\tau_{prop}$ | 0–3% / quarter | Town revenue; costs owners per asset value |
| Business license fee | \$ per saloon/store | Raises the cost of retail competition |
| Safety ordinance | min $S_j$ | Inspections; fines below the minimum |
| Store price cap | max $m_s$ | Limits company-store gouging |
| Tent camp ban | on/off | Removes the free housing floor (§8.3) |
| Secret ballot | on/off | Removes employer coercion in votes |
| Public works | \$ from budget | Roads, school, or church owned by the town, which raise $A_{town}$ |

**Town budget:** tax revenue minus public works. The council can also sell or lease
town lots, deciding who gets them and at what price.

---

## 11. Player commands (draft)

Bots issue exactly the same commands as humans.

- `build(type, tile)`
- `demolish(building)`
- `setWage(building, w)`
- `setSafetySpend(building, σ)`
- `setScripFraction(π)`
- `setRent(housing, r)`
- `setMarkup(store, m)`
- `setBeds(housing, n)` — overbooking
- `sell(good, qty, market ∈ {local, rail})`
- `bidFreight(qty, price)`
- `bidClaim(parcel, bid)`
- `contribute(gov ∈ {territory, town}, amount)`
- `fundCampaign(amount)`
- `proposePolicy(policy, value)` — requires a council seat
- `offerAsset(target, price)`
- `offerTender(company, price)`
- `respondOffer(id, accept)`
- `borrow(amount)`, `repay(amount)`
- `prospect(tile)` **[PROPOSAL]**

---

## 12. Implementation notes for the sim

- **Determinism:** deterministic given (seed, command log). Use a seeded PRNG only; no `Math.random` and no wall-clock time.
- **Integer accounting:** money in integer cents. Utilities and probabilities may use floats.
- **Testability:** each system is a pure function. A system takes `(state, rng)` and returns `state`, and `tick()` composes the systems in a fixed order:

  1. Commands
  2. Production
  3. Accidents
  4. Markets
  5. Settlers
  6. Arrivals
  7. Weekly ledger
  8. Government
  9. Win check

---

## 13. Parameters (initial guesses)

| Symbol | Meaning | Initial |
|---|---|---|
| $\tau$ | Logit temperature | 0.5 |
| $\alpha_y$ | Income weight | 1.0 |
| $\alpha_s$ | Safety weight | 0.6 |
| $\alpha_q$ | Living quality weight | 0.8 |
| $\alpha_d$ | Commute cost / tile | 0.05 |
| $\alpha_\ell$ | Loyalty weight | 0.3 |
| $T_L$ | Ticks to full loyalty | 60 |
| $\alpha_D$ | Debt moving cost / \$ | 0.02 |
| $y_{ref}$, $y_{min}$ | Reference / floor weekly income | \$10, \$0.50 |
| $\theta_{move}$ | Move threshold | 0.15 |
| $p_{eval}$ | Daily evaluation chance | 0.1 |
| $T_{cool}$ | Base cooldown | 14 |
| $k_\iota$ | Instability → cooldown | 2.0 |
| $\delta_{move}$, $\delta_{life}$ | Instability per move / per life event | 0.25, 0.3 |
| $p_{life}$ | Daily life-event chance | 0.005 |
| $\rho_\iota$ | Daily stability recovery | 0.02 |
| $\alpha_\iota$ | Instability → leave utility | 1.5 |
| $\eta_k$, $\rho_k$ | Skill gain / decay | 0.01, 0.002 |
| $\lambda_0$ | Base arrivals per day | 1.5 |
| $\beta_A$, $\beta_R$ | Attractiveness / reputation sensitivity | 1.0, 0.5 |
| $\rho_R$ | Reputation EMA rate | 0.05 |
| $T_{news}$ | Strike news half-life-ish | 60 |
| $\alpha_g$ | Labor exponent | 0.8 |
| $\gamma$ | Depletion exponent | 0.5 |
| $\eta_g$ | Local price elasticity | 0.5 |
| $\kappa_g$, $\sigma_g$ | Rail price reversion / volatility | 0.02, 2% of $\mu_g$ |
| $r_D$ | Store debt weekly interest | 1% |
| $\varphi$ | Favor weight in claim score | 0.5 |
| $\zeta$ | Scandal hazard per \$ | 1e-5 |
| $CTI_{win}$, $T_{hold}$ | Company-town threshold / hold | 0.85, 60 |

---

## 14. Open questions

1. ~~Time cap and stalemate fallback~~ — decided: elimination only (§3.3).
2. **[OPEN]** Why would a human ever accept a buyout (§9.4)?
3. **[OPEN]** Is the railroad present at the start, or granted mid-match by the territory?
4. **[OPEN]** Does the town start unincorporated, with the council forming once population reaches $N$?
5. **[OPEN]** Which NPC independents exist at the start (saloon, merchant, boarding house)?
6. **[OPEN]** Do players see rivals' wages, rents, and markups? I'd say yes, since posted wages are public, while their cash and bids stay hidden.

---

## 15. Decision log

| Date | Decision |
|---|---|
| 2026-11-28 | One shared town. |
| 2026-11-28 | 2–5 players; AI fills empty seats. |
| 2026-11-28 | Win = sole company **and** company town (formalized in §3 as a proposal). |
| 2026-11-28 | Government is NPC with two levels: territory (claims) and town (taxes and policy). Players influence both and are affected by both. |
| 2026-11-28 | Settlers move for wages, working conditions, and proximity to better living conditions, with an instability-driven cooldown. |
| 2026-11-28 | Housing earns rent for its owner. |
| 2026-11-28 | Core loops: market (local + railroad), government, city building / resource management. |
| 2026-11-28 | Elimination only: no time cap, no score fallback. |
