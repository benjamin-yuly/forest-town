# Gold Rush Company Town: Design Brief (v0, pre-build)

> **Superseded for design detail:** the living design (decisions, systems, math) is in [game.md](game.md). This file remains the original brief.

**Status for Claude Code:** This is a planning document. Read it, ask me any clarifying questions you have, and propose a project layout and a first-session plan. Do NOT write code, scaffold the project, or install anything until I say to start.

## Concept

A competitive multiplayer city-building and economy game set in a late 19th-century West Coast boomtown (gold rush era, roughly 1850s-1890s). Each player runs a company opening businesses: logging, fishing/canneries, gold mining, other mining. Companies need workers, and the central tension is that **people are the scarce resource**. Settlers arrive in a shared pool, and competing companies try to attract and keep them.

The government is a third force. Companies need licenses for land and for trade (timber claims, mining claims, fishing/cannery permits, trade licenses). Licenses are limited and contested, not a fixed price list.

The design goal is that the fight over settlers is already tense and interesting at very small scale. Everything else is secondary to that.

## Core mechanics (draft, expect to change)

- **Settler pool:** Settlers arrive over time. Arrival rate depends on town attractiveness and on boom/bust reputation. Each settler picks an employer based on wages, housing, amenities, safety, and reputation, and can quit and move.
- **Levers to attract/keep settlers:** wages, housing (boarding houses), a general store (fair pricing vs. company-store gouging), saloon, church, doctor, safe vs. dangerous working conditions.
- **Production:** Each industry building needs workers and a license, and produces goods or income. Resources deplete (a mine can play out), which drives boom/bust.
- **Licenses:** The government is an NPC system at first. Licenses are limited per period and awarded by bidding or favor, so players compete for them. Real historical hooks for flavor: Mining Law of 1872, Timber and Stone Act of 1878, homestead-style land claims.
- **Win condition:** Undecided. Likely highest company value or net worth at the end of a fixed match (see below).

## Match structure

Match-based, not persistent. A lobby, a game of roughly 45-90 minutes, a winner, then a fresh town next time. No offline raiding or world that drifts over months. An async/daily-turn mode can be considered later.

## Architecture

- **Server-authoritative.** A Node server owns all game state and runs the simulation on a fixed tick (about 1-2 seconds; players can pause or vote to speed up).
- **Thin browser clients.** Clients send commands ("build X at tile Y", "set wage to Z", "bid on license") and render the state the server sends back. State is small, so full-state or simple-diff updates over WebSockets are fine. No clever netcode.
- **Transport:** WebSockets (plain `ws`, or Colyseus if rooms and state sync save real effort; recommend one with reasoning).
- **Client rendering:** 2D top-down or isometric in the browser (plain canvas or Phaser). No 3D for v1.
- **AI competitors are clients.** A bot sends the same commands a human would. This gives AI opponents nearly for free and enables headless balance testing.
- **Hosting:** Browser game on a small VPS or hobby-tier app host. Scale is dozens of concurrent games at most.

## Build order (important)

1. **Simulation core first:** a pure, deterministic module with no network and no graphics: settlers, buildings, wages, licenses, a `tick()` function, and a command interface. Fully unit-testable.
2. **Headless harness and bots:** run many full games headless with bot players to find dominant strategies and settler-pool death spirals. Balance with data, not guesses.
3. **Crude single-player UI** on top of the sim against AI competitors.
4. **Server and real multiplayer** wrapped around the same sim.
5. **Art and polish** last.

Do not start with networking. The first question to answer is whether competing for settlers is fun.

## Suggested first vertical slice

One small map, three building types (a mine, a lumber camp, a boarding house), settlers arriving each tick based on town attractiveness, and one AI competitor. If the settler competition is tense at that size, add systems. If not, rethink the core before adding anything.

## Graphics plan

Keep art out of the critical path until the sim is fun. Start with colored shapes and labels.

Sources to evaluate when it is time (check each license before use, and record the license for every asset in the repo):
- **Kenney.nl:** large CC0 asset packs (tiles, buildings, UI, icons). Best first stop; no attribution required.
- **OpenGameArt.org:** mixed licenses (CC0, CC-BY, others); verify each asset.
- **itch.io asset packs:** many affordable or free packs in pixel and isometric styles; license varies per pack.
- **Public-domain period imagery** (Library of Congress, Wikimedia Commons, state archives) for UI backgrounds, event illustrations, and mood. Verify the individual item's rights status.
- **AI-generated art** for event cards or portraits, if desired; consider consistency of style and any platform terms.

Pick one consistent visual style early (for example, a single pixel-art tileset) so assets from different sources do not clash.

## Open questions for me

1. Do competing companies share one town, or each build their own settlement while fighting over the same arriving settlers? (Affects map design and networking.)
2. Win condition: highest net worth at match end, or something else?
3. How many players per match is the target (2-4? up to 8?), and are AI fillers expected?
4. Should the government license system stay fully NPC, or can a player ever hold a government role?

## Working preferences

- Be direct about tradeoffs and push back if a design choice looks like it will cause problems.
- Prefer small, testable steps and commit after each one.
- Keep this document updated as decisions get made.
