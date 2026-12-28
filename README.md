# beltborn

Single-player, top-down 3D stylized space mining and trading game with a three-chapter campaign, built with Vite, strict TypeScript and Three.js, using a fixed orthographic camera tilted ~25° over the ground plane and generated placeholder vector geometry (no external assets, no audio).

You pilot an old ship through four sectors connected by gates: the home belt around Belt Station 9, the Inner Rim, the Deep Field and The Sealed Claim. Fly around, mine asteroids with a hold-to-beam tool, carry your ore to a station, sell it or refine it into crafted goods, repair your hull, earn XP and spend skill points across the Ship, Tool and Trade branches, travel through unlocked gates to deeper sectors with richer ore, and play the campaign's missions and orders — while drifting rocks, debris fields and cycling ion storms wear down your hull. Hull at 0 tows you back to Belt Station 9 losing a share of your cargo. State lives in memory only, so reloading resets the run.

## Commands

```bash
npm install    # install dependencies
npm run dev    # start the Vite dev server
npm run build  # type-check with strict tsc and build to dist/
npm test       # run headless Vitest simulation tests
```

## Controls

- **Keyboard + mouse:** `WASD` thrust relative to the ship's facing (`W` forward, `S` back, `A`/`D` strafe) · mouse aim · hold left mouse button to mine · `E` dock/undock, travel through a gate, or advance dialogue · `K` open/close the skill tree · `M` mission log · `Esc` close the open overlay
- **Gamepad (standard mapping):** left stick thrust relative to the ship's facing · right stick aim · hold `RT` to mine · `A` dock/undock, travel through a gate, advance dialogue and confirm UI buttons · `X` open/close the skill tree · `Y` mission log · `B` close the open overlay

In both layouts aiming sets the ship's facing and the aim reticle sits in front of the ship's nose; thrust stays relative to the nose. The active layout switches immediately to the last device you used, and the HUD hint line updates to match (flight hints include `E dock/gate · K skills · M log` / `A dock/gate · X skills · Y log`); while the dock overlay is open it shows `Arrows select · Enter confirm · K skills · E/Esc undock` (keyboard) or `D-pad select · A confirm · X skills · B undock` (gamepad).

### Skill tree screen

- Reachable anywhere with `K` (keyboard), gamepad `X`, or the HUD / dock **Skill tree** button. The simulation pauses (time, movement, mining, asteroid/hazard timers and story transmissions) until it is closed with the same key, `Esc` / `B`, or Close. Closing returns to the dock overlay if docked.
- **Mouse:** click Learn / Respec / Close. **Keyboard:** arrows select (3 branch columns × node rows, then the Respec/Close footer), `Enter`/`Space` confirm. **Gamepad:** D-pad or left-stick vertical edges select, `A` confirms. Per-node ranks, level/prerequisite requirements and blockers (`Requires level 3`, `Requires Thruster tuning`, `Needs 1 skill point`, `Maxed`) are shown; Respec needs the ship docked and enough credits.

### Dock overlay navigation

- **Mouse:** click any button (native `Tab` focus still works).
- **Keyboard:** `ArrowUp` / `ArrowDown` move focus across enabled dock buttons (including the order board), `Enter` / `Space` activate the focused button; `E`/`Esc` still undock/close; `K` opens the skill tree.
- **Gamepad:** D-pad up/down or left-stick vertical edges move focus, `A` activates the focused button while docked, `B` backs out/undocks, `X` opens the skill tree.
- **Blocking dialogue (epilogue):** while the modal dialogue is up, `E` / `A` (and `Enter` / `Space` while docked) advance the dialogue, dock navigation and undock shortcuts are suppressed, and dock focus returns to the first enabled button once the dialogue closes. The order board keeps its content and focus while its data is unchanged.

## World

- **Sectors:** Four data-driven sectors in `src/config.ts`, varied around 2000×1200: `home-belt` (2000×1200, Belt Station 9), `inner-rim` (2200×1250), `deep-field` (2400×1300) and `sealed-claim` (2100×1200). Each has its own size, ship spawn, station, asteroid slots, gates, per-sector hazards and colour theme.
- **Ore types:** Four ore types with prices rising with depth — Raw ore (5 credits, home belt), Rimstone (12, inner rim), Deep cobalt (25, deep field) and Voidglass (50, sealed claim). Each sector's asteroids spawn that sector's ore type, and the station sell panel shows every ore type's price before skill modifiers. Selling counts each held ore type or crafted good at its own price times the derived sell multiplier.
- **Gates:** Every sector has gate rings; fly inside a ring to see the prompt with its destination. Interact (`E` / `A`) travels when the gate is open. The forward gates open with chapter progress — chapter 1 opens the Inner Rim, chapter 2 the Deep Field, chapter 3 The Sealed Claim — and all gates stay open in the post-game; with the campaign running, the story's chapter/mission gate unlocks drive travel. Return gates toward home are always open, and a sealed gate shows which chapter opens it. Travelling rebuilds the destination sector's station, asteroid field and hazards from config (carrying cargo, credits, XP, level, skill node ranks, derived stats and chapter progress over), places the ship at that sector's spawn and clears the mining beam.
- **Camera:** The camera is a fixed orthographic fit to the whole current sector, tilted 25° from straight down so models, outlines and shadows read as 3D while the whole sector stays visible; it never scrolls or zooms. Aiming casts a screen ray onto the ground plane (`src/render/cameraFit.ts`), so the mouse cursor lands on the ground under the pointer.

## Gameplay

- The belt station in each sector sits near the middle of the sector; the home belt has 11 asteroids in a loose ring around Belt Station 9, and the outer sectors have their own varied asteroid fields. The ship spawns beside the station (never inside the dock radius) and is stopped by the sector boundary.
- Hold the mining beam while an asteroid is inside range and the beam arc to drain its ore into cargo. Each asteroid holds 10 ore units of the sector's ore type and vanishes when depleted, respawning in its slot after 10 seconds.
- Cargo starts at 20 units and holds both ore and crafted goods; mining pauses when cargo is full. Dock at the station to open the overlay and the simulation pauses:
  - **Sell all:** sells every ore type and crafted good at its own price (Raw ore 5, Rimstone 12, Deep cobalt 25, Voidglass 50; Refined ingot 18, Alloy 90, Catalyst 80, Hull panel 130) times the derived sell multiplier, and counts each sale as a delivery for story missions and orders.
  - **Refine:** tier 1 Refined ingot = 2 raw ore of any ore type (2-credit fee); tier 2 Alloy = 3 ingots (4-credit fee), Catalyst = 2 ingots + 1 raw ore (3-credit fee), Hull panel = 4 ingots (5-credit fee). Refining is instant, consumes cargo ingredients, adds the output to cargo (scaled by the derived refinery yield, with a deterministic carry for fractions), awards crafting XP per output item, and disables buttons with a reason when ingredients, credits or cargo space are missing.
  - **Hull repair:** repairs hull to the derived maximum for 1 credit per missing hull point at whichever station the ship is docked at.
  - **Skill tree:** opens the progression screen (see above).
  - **Order board:** repeatable side orders (gated by chapter) and, after the epilogue, generated post-game contracts; accepting needs the ship docked and progress runs in parallel with the story mission.
  - **Undock:** resumes the simulation.
- **Progression:** XP comes mainly from completed story missions and side/generated orders (their `{ credits, xp }` rewards are applied to the run, credits scaled by the Trade branch's contract reward multiplier) plus a mining trickle per ore unit and a crafting trickle per refined output item. Cumulative XP thresholds in `src/config.ts` set the levels, each level grants skill points, and the HUD shows level, XP progress and unspent skill points.
- **Skill tree:** 3 branches with 6 nodes each (Ship: handling, hull, cargo; Tool: mining range, arc, rate; Trade: prices, refinery yield, contract reward). Each node has 1–3 ranks, a level-gated tier (1 / 3 / 6), optional prerequisite node and a skill-point cost. The former one-time upgrades are now nodes: "Expanded hold" (+20 cargo capacity per rank) and "Improved mining laser" (+4 mining rate per rank, doubling the starter rate at rank 1). Node effects drive the live simulation: cargo capacity, thrust acceleration and top speed, maximum hull (used by hazards, repair and tow), mining range/arc/rate, ore and crafted-good sale totals, refinery yield, and mission/order credit rewards. Respec only while docked, for credits (base cost plus cost per spent point), refunding every point and reverting every derived stat.
- **Hazards (per sector):** every sector defines its own drifting rocks, debris field and cycling ion storm in `src/config.ts` under `sectors[].hazards`.
  - **Drifting rocks** drift slowly across the active sector, bounce off its boundary and deal impact damage once when they collide with the ship.
  - A **debris field** damages the hull per second while the ship's center is inside it.
  - An **ion storm** cycles between active and calm phases and only damages while active and inside.
  - The HUD warns while the ship is in a damaging hazard; the renderer draws the active sector's hazards in its theme.
- **Hull and tow:** hull starts at 100 (the base of the derived hull maximum; Ship-branch nodes can raise it). If it reaches 0 the ship is disabled and towed to Belt Station 9 in the home sector (`config.startSectorId`): the home sector's asteroids and hazards are rebuilt, the ship is placed at a berth inside the home station's dock radius, losing 25% (rounded up per stack) of each cargo item, with hull restored to 25% of the derived maximum and the ship docked and ready to repair or undock — there is no game over.
- All tunable values (sectors, spawns, stations, gate locations/chapters, themes, per-sector hazards, view padding and tilt, ship physics, asteroid layouts, mining stats, cargo capacity, ore types and prices, goods and recipes, XP curve, node costs/effects, respec cost, hull and tow settings, dock radius, respawn delay, input thresholds, story missions, side orders and generated orders) live in `src/config.ts`.

## Storyline

- The single-player campaign is three chapters of five auto-issued missions (15 total) in `src/config.ts` under `story`: chapter 1 wakes up Belt Station 9 (mine, sell, refine and the first order), chapter 2 pushes into the inner rim with Vess and the derelict claim, and chapter 3 uncovers the truth in the deep field and the sealed claim before settling the debt.
- Cast: Nine (station AI), Marrow (broker), Vess (rival salvager) and the previous owner's log. Each mission is issued by a speaker through a timed transmission while flying; finishing a mission queues its follow-up transmission and the next mission. A short text epilogue plays as a blocking dialogue after the final mission, then the run enters the post-game sandbox with all gates open and generated contracts on the station order board.
- The dialogue/transmission panel shows the speaker name, text and a portrait when one exists (text-only fallback otherwise). The mission log overlay on `M` / gamepad `Y` lists chapters, mission states, objectives, side orders and unlocked gates.
- While docked, the station order board offers repeatable optional side orders in parallel with the story; after the epilogue it also offers repeatable generated contracts drawn from `src/config.ts`. Accepting an order needs the ship to be docked. Story mission and order rewards grant credits (scaled by the Trade branch's contract reward multiplier) and award XP through the progression track.
- Story state is a pure state machine (`src/simulation/story.ts`): objectives advance on `mine`, `deliver`, `dock`, `travel` and `scan` events; the simulation emits mining events, dock events (including tow docking), sale deliveries for ore and crafted goods (Refined ingots sell under their story id `ingot`) and gate travel itself, and accepts direct report calls through its story seam (`reportScan`, `reportDelivery`, `recordStoryEvent`, and `reportTravel` which records a travel event without moving the ship — real gate travel moves sectors and reports the same event). Story stays idle until `startStory()` so a fresh run can start with the title screen, and `getStorySave()` / `restoreStory()` round-trip the versioned story save data for the run save.

## Layout

- `src/simulation/` — pure fixed-timestep logic and snapshot types (no Three.js or DOM imports): `simulation.ts`, `types.ts`, `world.ts` (pure gate unlock/range rules and sector lookup), `progression.ts` (pure XP/level, skill-point, purchase-rule, respec-cost and derived-stat functions), `refining.ts` (pure refine check, pricing and sale summaries), `hazards.ts` (pure ion-storm cycle, repair and tow helpers) and `story.ts` (campaign state machine and versioned save data)
- `src/input/` — keyboard/mouse and gamepad adapter, including dock-overlay menu edges, skill-tree UI navigation edges and modal interact suppression
- `src/render/` — Three.js tilted top-down orthographic renderer; `cameraFit.ts` holds the pure tilted fit and ground-plane ray math, `gameRenderer.ts` rebuilds sector-specific stars, station, asteroids, gate rings, per-sector hazards and theme when the sector changes
- `src/ui/` — DOM HUD (credits, cargo, hull, level/XP/skill points, sector, prompts, warnings, tow notice, hint), station label, dock overlay (Sell, Refine, Hull repair, Skill tree, Undock), skill tree screen, and the story dialogue/transmission panel, mission log and order board
- `tests/` — headless Vitest suites for input-mode switching, mining/cargo/respawn, economy, docking, flight, worlds/gates/ore spawning, camera fit/ray math, module-boundary purity, refining/pricing, per-sector hazards and repair/tow, progression (XP, levels, skill node rules, respec, node effects, pause, travel carry-through and cross-system effects), and the story campaign (state machine, side orders, generated post-game orders, save round-trip and a scripted playthrough to the epilogue)
- `AGENTS.md` — project rules, structure and vocabulary
