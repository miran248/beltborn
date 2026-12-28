# beltborn

Single-player, top-down 2D space mining and trading game built with Vite, strict TypeScript and Three.js, using an orthographic camera and generated placeholder vector geometry (no external assets, no audio).

You pilot an old ship in one fixed 2000×1200 sector: fly around, mine asteroids with a hold-to-beam tool, carry ore to the belt station, sell it for credits, buy one ship upgrade and one tool upgrade, then head back out to mine. State lives in memory only, so reloading resets the run.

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

In both layouts aiming sets the ship's facing and the aim reticle sits in front of the ship's nose; thrust stays relative to the nose. The active layout switches immediately to the last device you used, and the HUD hint line updates to match.

## Gameplay

- The camera is fixed: it fits the whole sector (plus view padding) to the window and never scrolls or zooms.
- The belt station sits near the middle of the sector with 11 asteroids in a loose ring around it; the ship spawns beside the station and is stopped by the sector boundary.
- Hold the mining beam while an asteroid is inside range and the beam arc to drain its ore into cargo. Each asteroid holds 10 ore units and vanishes when depleted, respawning in its slot after 10 seconds.
- Cargo starts at 20 units; mining pauses when cargo is full. Dock at the station to open the overlay: sell all ore at 5 credits per unit, buy the ship upgrade "Expanded hold" (+20 cargo capacity, 60 credits) and the tool upgrade "Improved mining laser" (×2 mining rate, 40 credits), or undock. The simulation pauses while docked.
- All tunable values (sector size, view padding, ship physics, asteroid layout, mining stats, cargo capacity, prices, upgrade costs/effects, dock radius, respawn delay, input thresholds, story missions, side orders and generated orders) live in `src/config.ts`.

## Storyline

- The single-player campaign is three chapters of five auto-issued missions (15 total) in `src/config.ts` under `story`: chapter 1 wakes up Belt Station 9 (mine, sell, refine and the first order), chapter 2 pushes into the inner rim with Vess and the derelict claim, and chapter 3 uncovers the truth in the deep field and the sealed claim before settling the debt.
- Cast: Nine (station AI), Marrow (broker), Vess (rival salvager) and the previous owner's log. Each mission is issued by a speaker through a timed transmission while flying; finishing a mission queues its follow-up transmission and the next mission. A short text epilogue plays as a blocking dialogue after the final mission, then the run enters the post-game sandbox with all gates open and generated contracts on the station order board.
- The dialogue/transmission panel shows the speaker name, text and a portrait when one exists (text-only fallback otherwise). The mission log overlay on `M` / `Y` lists chapters, mission states, objectives, side orders and unlocked gates.
- While docked, the station order board offers repeatable optional side orders in parallel with the story; after the epilogue it also offers repeatable generated contracts drawn from `src/config.ts`. Accepting an order needs the ship to be docked. Story mission and order rewards grant credits now and accumulate XP totals in the story snapshot for the progression system.
- Story state is a pure state machine (`src/simulation/story.ts`): objectives advance on `mine`, `deliver`, `dock`, `travel` and `scan` events; the simulation emits mining events, dock events and sale deliveries itself and accepts travel, scan and refined-delivery reports through its story seam (`reportTravel`, `reportScan`, `reportDelivery`, `recordStoryEvent`). Story stays idle until `startStory()` so a fresh run can start with the title screen, and `getStorySave()` / `restoreStory()` round-trip the versioned story save data for the run save.

## Layout

- `src/simulation/` — pure fixed-timestep logic and snapshot types (no Three.js or DOM imports)
- `src/input/` — keyboard/mouse and gamepad adapter
- `src/render/` — Three.js orthographic renderer
- `src/ui/` — DOM HUD, dock overlay, and the story dialogue/transmission panel, mission log and order board
- `tests/` — headless Vitest suites for input-mode switching, mining/cargo/respawn, economy/upgrades, docking, flight and the story campaign (state machine, side orders, generated post-game orders, save round-trip and a scripted playthrough to the epilogue)
- `AGENTS.md` — project rules, structure and vocabulary
