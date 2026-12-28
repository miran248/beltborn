# beltborn

Single-player, top-down 3D stylized space mining and trading game with a three-chapter campaign, built with Vite, strict TypeScript and Three.js, using a fixed orthographic camera tilted ~25° over the ground plane and generated placeholder vector geometry (no external assets, no audio).

You pilot an old ship through four sectors connected by gates: the home belt around Belt Station 9, the Inner Rim, the Deep Field and The Sealed Claim. Fly around, mine asteroids with a hold-to-beam tool, carry your ore to a station, sell it for credits, buy one ship upgrade and one tool upgrade, travel through unlocked gates to deeper sectors with richer ore, and play the campaign's missions and orders. State lives in memory only, so reloading resets the run.

## Commands

```bash
npm install    # install dependencies
npm run dev    # start the Vite dev server
npm run build  # type-check with strict tsc and build to dist/
npm test       # run headless Vitest simulation tests
```

## Controls

- **Keyboard + mouse:** `WASD` thrust relative to the ship's facing (`W` forward, `S` back, `A`/`D` strafe) · mouse aim · hold left mouse button to mine · `E` dock/undock, travel through a gate, or advance dialogue · `M` mission log · `Esc` close dock overlay or mission log
- **Gamepad (standard mapping):** left stick thrust relative to the ship's facing · right stick aim · hold `RT` to mine · `A` dock/undock, travel through a gate, or advance dialogue · `Y` mission log · `B` close dock overlay or mission log

In both layouts aiming sets the ship's facing and the aim reticle sits in front of the ship's nose; thrust stays relative to the nose. The active layout switches immediately to the last device you used, and the HUD hint line updates to match.

## World

- **Sectors:** Four data-driven sectors in `src/config.ts`, varied around 2000×1200: `home-belt` (2000×1200, Belt Station 9), `inner-rim` (2200×1250), `deep-field` (2400×1300) and `sealed-claim` (2100×1200). Each has its own size, ship spawn, station, asteroid slots, gates and colour theme.
- **Ore types:** Four ore types with prices rising with depth — Raw ore (5 credits, home belt), Rimstone (12, inner rim), Deep cobalt (25, deep field) and Voidglass (50, sealed claim). Each sector's asteroids spawn that sector's ore type, and the station sell panel shows every ore type's price. Selling counts each ore type at its own price.
- **Gates:** Every sector has gate rings; fly inside a ring to see the prompt with its destination. Interact (`E` / `A`) travels when the gate is open. The forward gates open with chapter progress — chapter 1 opens the Inner Rim, chapter 2 the Deep Field, chapter 3 The Sealed Claim — and all gates stay open in the post-game; with the campaign running, the story's chapter/mission gate unlocks drive travel. Return gates toward home are always open, and a sealed gate shows which chapter opens it. Travelling rebuilds the destination sector's station and asteroid field from config (carrying cargo, credits, upgrades and chapter progress over), places the ship at that sector's spawn and clears the mining beam.
- **Camera:** The camera is a fixed orthographic fit to the whole current sector, tilted 25° from straight down so models, outlines and shadows read as 3D while the whole sector stays visible; it never scrolls or zooms. Aiming casts a screen ray onto the ground plane (`src/render/cameraFit.ts`), so the mouse cursor lands on the ground under the pointer.

## Gameplay

- The belt station in each sector sits near the middle of the sector; the home belt has 11 asteroids in a loose ring around Belt Station 9, and the outer sectors have their own varied asteroid fields. The ship spawns beside the station (never inside the dock radius) and is stopped by the sector boundary.
- Hold the mining beam while an asteroid is inside range and the beam arc to drain its ore into cargo. Each asteroid holds 10 ore units of the sector's ore type and vanishes when depleted, respawning in its slot after 10 seconds.
- Cargo starts at 20 units; mining pauses when cargo is full. Dock at the station to open the overlay: sell all cargo at each ore type's price, buy the ship upgrade "Expanded hold" (+20 cargo capacity, 60 credits) and the tool upgrade "Improved mining laser" (×2 mining rate, 40 credits), or undock. The simulation pauses while docked.
- All tunable values (sectors, spawns, stations, gate locations/chapters, themes, view padding and tilt, ship physics, asteroid layouts, mining stats, cargo capacity, ore types and prices, upgrade costs/effects, dock radius, respawn delay, input thresholds, story missions, side orders and generated orders) live in `src/config.ts`.

## Storyline

- The single-player campaign is three chapters of five auto-issued missions (15 total) in `src/config.ts` under `story`: chapter 1 wakes up Belt Station 9 (mine, sell, refine and the first order), chapter 2 pushes into the inner rim with Vess and the derelict claim, and chapter 3 uncovers the truth in the deep field and the sealed claim before settling the debt.
- Cast: Nine (station AI), Marrow (broker), Vess (rival salvager) and the previous owner's log. Each mission is issued by a speaker through a timed transmission while flying; finishing a mission queues its follow-up transmission and the next mission. A short text epilogue plays as a blocking dialogue after the final mission, then the run enters the post-game sandbox with all gates open and generated contracts on the station order board.
- The dialogue/transmission panel shows the speaker name, text and a portrait when one exists (text-only fallback otherwise). The mission log overlay on `M` / `Y` lists chapters, mission states, objectives, side orders and unlocked gates.
- While docked, the station order board offers repeatable optional side orders in parallel with the story; after the epilogue it also offers repeatable generated contracts drawn from `src/config.ts`. Accepting an order needs the ship to be docked. Story mission and order rewards grant credits now and accumulate XP totals in the story snapshot for the progression system.
- Story state is a pure state machine (`src/simulation/story.ts`): objectives advance on `mine`, `deliver`, `dock`, `travel` and `scan` events; the simulation emits mining events, dock events, sale deliveries and gate travel itself and accepts direct report calls through its story seam (`reportScan`, `reportDelivery`, `recordStoryEvent`, and `reportTravel` which records a travel event without moving the ship — real gate travel moves sectors and reports the same event). Story stays idle until `startStory()` so a fresh run can start with the title screen, and `getStorySave()` / `restoreStory()` round-trip the versioned story save data for the run save.

## Layout

- `src/simulation/` — pure fixed-timestep logic and snapshot types (no Three.js or DOM imports); `world.ts` holds the pure gate unlock/range rules and sector lookup, `story.ts` holds the campaign state machine, `simulation.ts` holds `Simulation` (`tick`, `travelThroughGate`, `setChapter`, `setPostGame`, `sellAll`, `buyUpgrade`, `undock`, `getSnapshot`, plus the story seam `startStory`, `recordStoryEvent`, `reportTravel`, `reportScan`, `reportDelivery`, `advanceStoryDialogue`, `acceptSideOrder`, `acceptGeneratedOrder`, `getStorySave`, `restoreStory`)
- `src/input/` — keyboard/mouse and gamepad adapter
- `src/render/` — Three.js tilted top-down orthographic renderer; `cameraFit.ts` holds the pure tilted fit and ground-plane ray math, `gameRenderer.ts` rebuilds sector-specific stars, station, asteroids, gate rings and theme when the sector changes
- `src/ui/` — DOM HUD (credits, cargo, sector, prompts, hint), station label, dock overlay, and the story dialogue/transmission panel, mission log and order board
- `tests/` — headless Vitest suites for input-mode switching, mining/cargo/respawn, economy/upgrades, docking, flight, worlds/gates/ore spawning, camera fit/ray math, module-boundary purity, and the story campaign (state machine, side orders, generated post-game orders, save round-trip and a scripted playthrough to the epilogue)
- `AGENTS.md` — project rules, structure and vocabulary
