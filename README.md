# beltborn

Single-player, top-down 2D space mining and trading game built with Vite, strict TypeScript and Three.js, using an orthographic camera and generated placeholder vector geometry (no external assets, no audio).

You pilot an old ship in one fixed 2000×1200 sector: fly around, mine asteroids with a hold-to-beam tool, carry ore to the belt station, sell it or refine it into crafted goods, buy upgrades and hull repairs, then head back out to mine — while drifting rocks, a debris field and a cycling ion storm wear down your hull, and a three-chapter story unfolds through missions, timed transmissions and dialogue. Hull at 0 tows you back to the station losing a share of your cargo. State lives in memory only, so reloading resets the run.

## Commands

```bash
npm install    # install dependencies
npm run dev    # start the Vite dev server
npm run build  # type-check with strict tsc and build to dist/
npm test       # run headless Vitest simulation tests
```

## Controls

- **Keyboard + mouse:** `WASD` thrust relative to the ship's facing (`W` forward, `S` back, `A`/`D` strafe) · mouse aim · hold left mouse button to mine · `E` dock/undock or advance dialogue · `M` mission log · `Esc` close dock overlay or mission log
- **Gamepad (standard mapping):** left stick thrust relative to the ship's facing · right stick aim · hold `RT` to mine · `A` dock/undock or advance dialogue · `Y` mission log · `B` close dock overlay or mission log

In both layouts aiming sets the ship's facing and the aim reticle sits in front of the ship's nose; thrust stays relative to the nose. The active layout switches immediately to the last device you used, and the HUD hint line updates to match (flight hints include `M log` / `Y log`); while the dock overlay is open it shows `Arrows select · Enter confirm · E/Esc undock` (keyboard) or `D-pad select · A confirm · B undock` (gamepad) instead of the flight hints.

### Dock overlay navigation

- **Mouse:** click any button (native `Tab` focus still works).
- **Keyboard:** `ArrowUp` / `ArrowDown` move focus across enabled dock buttons (including the order board), `Enter` / `Space` activate the focused button; `E`/`Esc` still undock/close.
- **Gamepad:** D-pad up/down or left-stick vertical edges move focus, `A` activates the focused button while docked, `B` backs out/undocks.
- **Blocking dialogue (epilogue):** while the modal dialogue is up, `E` / `A` (and `Enter` / `Space` while docked) advance the dialogue, dock navigation and undock shortcuts are suppressed, and dock focus returns to the first enabled button once the dialogue closes. The order board keeps its content and focus while its data is unchanged.

## Gameplay

- The camera is fixed: it fits the whole sector (plus view padding) to the window and never scrolls or zooms.
- The belt station sits near the middle of the sector with 11 asteroids in a loose ring around it; the ship spawns beside the station and is stopped by the sector boundary.
- Hold the mining beam while an asteroid is inside range and the beam arc to drain its ore into cargo. Each asteroid holds 10 ore units and vanishes when depleted, respawning in its slot after 10 seconds.
- Cargo starts at 20 units and holds both ore and crafted goods; mining pauses when cargo is full. Dock at the station to open the overlay and the simulation pauses:
  - **Sell all:** sells every ore type and crafted good at its own price (default Raw ore: 5 credits per unit; Refined ingot 18, Alloy 90, Catalyst 80, Hull panel 130) and counts each sale as a delivery for story missions and orders.
  - **Refine:** tier 1 Refined ingot = 2 raw ore of any ore type (2-credit fee); tier 2 Alloy = 3 ingots (4-credit fee), Catalyst = 2 ingots + 1 raw ore (3-credit fee), Hull panel = 4 ingots (5-credit fee). Refining is instant, consumes cargo ingredients and adds the output to cargo. Buttons are disabled with a reason when ingredients, credits or cargo space are missing.
  - **Hull repair:** repairs hull to max for 1 credit per missing hull point.
  - **Upgrades:** the one-time ship upgrade "Expanded hold" (+20 cargo capacity, 60 credits) and tool upgrade "Improved mining laser" (×2 mining rate, 40 credits).
  - **Order board:** repeatable side orders (gated by chapter) and, after the epilogue, generated post-game contracts; accepting needs the ship docked and progress runs in parallel with the story mission.
  - **Undock:** resumes the simulation.
- Hazards in the home sector:
  - **Drifting rocks** drift slowly across the sector, bounce off the boundary and deal impact damage once when they collide with the ship.
  - The **debris field** damages the hull per second while the ship's center is inside it.
  - The **ion storm** cycles between active and calm phases and only damages while active and inside.
  - The HUD warns while the ship is in a damaging hazard.
- Hull starts at 100. If it reaches 0 the ship is disabled and towed to a berth by the belt station, losing 25% (rounded up per stack) of each cargo item, with hull restored to 25, docked and ready to repair or undock — there is no game over.
- All tunable values (sector size, view padding, ship physics, asteroid layout, mining stats, cargo capacity, ore types and prices, goods and recipes, hull and tow settings, per-sector hazards, upgrade costs/effects, dock radius, respawn delay, input thresholds, story missions, side orders and generated orders) live in `src/config.ts`.

## Storyline

- The single-player campaign is three chapters of five auto-issued missions (15 total) in `src/config.ts` under `story`: chapter 1 wakes up Belt Station 9 (mine, sell, refine and the first order), chapter 2 pushes into the inner rim with Vess and the derelict claim, and chapter 3 uncovers the truth in the deep field and the sealed claim before settling the debt.
- Cast: Nine (station AI), Marrow (broker), Vess (rival salvager) and the previous owner's log. Each mission is issued by a speaker through a timed transmission while flying; finishing a mission queues its follow-up transmission and the next mission. A short text epilogue plays as a blocking dialogue after the final mission, then the run enters the post-game sandbox with all gates open and generated contracts on the station order board.
- The dialogue/transmission panel shows the speaker name, text and a portrait when one exists (text-only fallback otherwise). The mission log overlay on `M` / `Y` lists chapters, mission states, objectives, side orders and unlocked gates.
- While docked, the station order board offers repeatable optional side orders in parallel with the story; after the epilogue it also offers repeatable generated contracts drawn from `src/config.ts`. Accepting an order needs the ship to be docked. Story mission and order rewards grant credits now and accumulate XP totals in the story snapshot for the progression system.
- Story state is a pure state machine (`src/simulation/story.ts`): objectives advance on `mine`, `deliver`, `dock`, `travel` and `scan` events; the simulation emits mining events, dock events (including tow docking) and sale deliveries for ore and crafted goods itself (Refined ingots sell under their story id `ingot`), and accepts travel, scan and refined-delivery reports through its story seam (`reportTravel`, `reportScan`, `reportDelivery`, `recordStoryEvent`). Story stays idle until `startStory()` so a fresh run can start with the title screen, and `getStorySave()` / `restoreStory()` round-trip the versioned story save data for the run save.

## Layout

- `src/simulation/` — pure fixed-timestep logic and snapshot types (no Three.js or DOM imports): `simulation.ts`, `types.ts`, `inputMode.ts`, `refining.ts` (pure refine check, pricing and sale summaries), `hazards.ts` (pure ion-storm cycle, repair and tow helpers) and `story.ts` (campaign state machine and versioned save data)
- `src/input/` — keyboard/mouse and gamepad adapter, including dock-overlay menu edges
- `src/render/` — Three.js orthographic renderer, including drifting rocks, debris fields and ion storms
- `src/ui/` — DOM HUD (credits, cargo, hull, warnings, tow notice), dock overlay (Sell, Refine, Hull repair, Upgrades, Undock), and the story dialogue/transmission panel, mission log and order board
- `tests/` — headless Vitest suites for input-mode switching, mining/cargo/respawn, economy/upgrades, docking, flight, refining/pricing, hazards and repair/tow, and the story campaign (state machine, side orders, generated post-game orders, save round-trip and a scripted playthrough to the epilogue)
- `AGENTS.md` — project rules, structure and vocabulary
