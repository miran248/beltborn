# beltborn

Single-player, top-down 3D stylized space mining and trading game with a three-chapter campaign, built with Vite, strict TypeScript and Three.js, using a fixed orthographic camera tilted ~25° over the ground plane and generated placeholder vector geometry (no external assets, no audio).

You pilot an old ship through four sectors connected by gates: the home belt around Belt Station 9, the Inner Rim, the Deep Field and The Sealed Claim. Fly around, mine asteroids with a hold-to-beam tool, carry your ore to a station, sell it for credits, buy one ship upgrade and one tool upgrade, travel through unlocked gates to deeper sectors with richer ore, and play the campaign's missions and orders. The run auto-saves to browser localStorage on dock, undock and mission completion; the title screen offers New game, Continue and Settings.

## Commands

```bash
npm install    # install dependencies
npm run dev    # start the Vite dev server
npm run build  # type-check with strict tsc and build to dist/
npm test       # run headless Vitest simulation tests
```

## Controls

- **Keyboard + mouse:** `WASD` thrust relative to the ship's facing (`W` forward, `S` back, `A`/`D` strafe) · mouse aim · hold left mouse button to mine · `E` interact (dock while in range, travel through a gate, advance dialogue, or confirm the focused dock control) · `M` mission log · `Esc` pause / back out of overlays and the mission log
- **Gamepad (standard mapping):** left stick thrust relative to the ship's facing · right stick aim · hold `RT` to mine · `A` interact (dock, travel, advance dialogue, or confirm the focused dock control) · `Y` mission log · `B` pause / back out of overlays and the mission log (`Start` also backs out / pauses)
- **Menus (title, new-game confirm, settings, pause):** keyboard Arrow keys navigate, Left/Right adjust sliders, `Enter`/`Space` confirm, `Esc` back; gamepad D-pad navigates, Left/Right adjust sliders, `A` confirm, `B` back. Mouse clicks and hover work on every button and slider.
- **Dock overlay (identical mapping on both layouts):** Arrow keys/D-pad move the highlight across Sell all, the Upgrades buttons and Undock; `Enter`/`Space` or `E`/`A` confirm the focused control (sell, buy or undock); `Esc` or `B` (`Start` also) backs out, which closes the overlay and undocks. Clicking or hovering with the mouse keeps working, and the Undock button also closes it. While a blocking story dialogue is on screen, interact advances the dialogue instead.

In both layouts aiming sets the ship's facing and the aim reticle sits in front of the ship's nose; thrust stays relative to the nose. The active layout switches immediately to the last device you used, and the HUD hint line and menu highlights update to match.

## World

- **Sectors:** Four data-driven sectors in `src/config.ts`, varied around 2000×1200: `home-belt` (2000×1200, Belt Station 9), `inner-rim` (2200×1250), `deep-field` (2400×1300) and `sealed-claim` (2100×1200). Each has its own size, ship spawn, station, asteroid slots, gates, hazards and colour theme.
- **Ore types:** Four ore types with prices rising with depth — Raw ore (5 credits, home belt), Rimstone (12, inner rim), Deep cobalt (25, deep field) and Voidglass (50, sealed claim). Each sector's asteroids spawn that sector's ore type, and the station sell panel shows every ore type's price. Selling counts each ore type (and crafted goods) at its own price.
- **Gates:** Every sector has gate rings; fly inside a ring to see the prompt with its destination. Interact (`E` / `A`) travels when the gate is open. The forward gates open with chapter progress — chapter 1 opens the Inner Rim, chapter 2 the Deep Field, chapter 3 The Sealed Claim — and all gates stay open in the post-game; with the campaign running, the story's chapter/mission gate unlocks drive travel. Return gates toward home are always open, and a sealed gate shows which chapter opens it. Travelling rebuilds the destination sector's station and asteroid field from config (carrying cargo, credits, upgrades, progression and chapter progress over), places the ship at that sector's spawn and clears the mining beam.
- **Camera:** The camera is a fixed orthographic fit to the whole current sector, tilted 25° from straight down so models, outlines and shadows read as 3D while the whole sector stays visible; it never scrolls or zooms. Aiming casts a screen ray onto the ground plane (`src/render/cameraFit.ts`), so the mouse cursor lands on the ground under the pointer.

## Gameplay

- The belt station in each sector sits near the middle of the sector; the home belt has 11 asteroids in a loose ring around Belt Station 9, and the outer sectors have their own varied asteroid fields. The ship spawns beside the station (never inside the dock radius) and is stopped by the sector boundary.
- Hold the mining beam while an asteroid is inside range and the beam arc to drain its ore into cargo. Each asteroid holds 10 ore units of the sector's ore type and vanishes when depleted, respawning in its slot after 10 seconds.
- Cargo starts at 20 units; mining pauses when cargo is full. Dock at the station to open the overlay: sell all cargo at each item's price, buy the ship upgrade "Expanded hold" (+20 cargo capacity, 60 credits) and the tool upgrade "Improved mining laser" (×2 mining rate, 40 credits), or undock. The simulation pauses while docked.
- Story mission and order rewards grant credits and feed progression XP; the HUD shows credits, cargo, sector, level and XP, the current objective line (from the active story mission, epilogue or post-game phase), dock and gate prompts, and the active-layout control hint.
- Title screen: New game, Continue (disabled when there is no save) and Settings. Continue restores the auto-save; New game asks for confirmation before overwriting an existing save (confirming clears the old slot).
- Pause/Settings overlay: Resume, music and SFX volume sliders (0–100%), Quit to title and a control hints block for both keyboard+mouse and gamepad. Settings are stored under the `beltborn.settings` localStorage key.
- Save: one versioned auto-save slot in localStorage under the `beltborn.save` key (`SAVE_SCHEMA_VERSION = 1`), written only on dock, undock and mission completion. It round-trips the full merged run state: current sector, ship, active-sector asteroid state, cargo, capacity, credits, upgrades, mining rate, progression, hull, chapter/post-game flags and the versioned story state (mission progress, completed missions and chapters, side orders, generated contracts, queued transmissions/dialogue and earned totals). A save with an incompatible schema version, an unknown sector or corrupt data is discarded with a message on the title screen.
- All tunable values (sectors, spawns, stations, gate locations/chapters, hazards, themes, view padding and tilt, ship physics, asteroid layouts, mining stats, cargo capacity, ore types and prices, crafted goods and recipes, skill tree, progression, hazards/hull, upgrade costs/effects, audio defaults, dock radius, respawn delay, input thresholds, story missions, side orders and generated orders) live in `src/config.ts`.

## Storyline

- The single-player campaign is three chapters of five auto-issued missions (15 total) in `src/config.ts` under `story`: chapter 1 wakes up Belt Station 9 (mine, sell, refine and the first order), chapter 2 pushes into the inner rim with Vess and the derelict claim, and chapter 3 uncovers the truth in the deep field and the sealed claim before settling the debt.
- Cast: Nine (station AI), Marrow (broker), Vess (rival salvager) and the previous owner's log. Each mission is issued by a speaker through a timed transmission while flying; finishing a mission queues its follow-up transmission and the next mission. A short text epilogue plays as a blocking dialogue after the final mission, then the run enters the post-game sandbox with all gates open and generated contracts on the station order board.
- The dialogue/transmission panel shows the speaker name, text and a portrait when one exists (text-only fallback otherwise). The mission log overlay on `M` / `Y` lists chapters, mission states, objectives, side orders and unlocked gates.
- While docked, the station order board offers repeatable optional side orders in parallel with the story; after the epilogue it also offers repeatable generated contracts drawn from `src/config.ts`. Accepting an order needs the ship to be docked. Story mission and order rewards grant credits into the run and feed progression XP (level-ups grant skill points); the story snapshot also tracks `xpEarned` / `creditsEarned`.
- Story state is a pure state machine (`src/simulation/story.ts`): objectives advance on `mine`, `deliver`, `dock`, `travel` and `scan` events; the simulation emits mining events, dock events, sale deliveries and gate travel itself and accepts direct report calls through its story seam (`reportScan`, `reportDelivery`, `recordStoryEvent`, and `reportTravel` which records a travel event without moving the ship — real gate travel moves sectors and reports the same event). Story stays idle until `startStory()` so a fresh simulation keeps baseline behaviour; the browser starts the story on every new game and the run save round-trips `StoryState.serialize()` / `StoryState.fromSave()`.

## Campaign data model

`src/config.ts` and `src/simulation/types.ts` also define the campaign data model that sibling tickets build on: the four sectors with their stations, asteroid fields, gates and hazard zones; four ore types with rising prices; four crafted goods (`ingot`, `alloy`, `catalyst`, `hull-panel`) and four refining recipes; an 18-node three-branch skill tree; progression (XP thresholds, skill points, respec costs); hazards and hull values (`hazards.hull`, drifting rock, debris field, ion storm); and audio volume defaults. Pure lookup helpers live in `src/simulation/campaign.ts` (`findOreType`, `findCraftedGood`, `findCargoItem`, `getItemPrice`, `findRecipe`, `findSkillNode`, `findMission`, `findSector`, `findGate`).

## Layout

- `src/config.ts` — all tunable campaign and gameplay data
- `src/simulation/` — pure fixed-timestep logic and snapshot types (no Three.js or DOM imports): `types.ts` (unified data model, run state), `world.ts` (pure gate unlock/range rules and sector lookup), `story.ts` (campaign state machine and story save data), `campaign.ts` (pure config lookups), `save.ts` (versioned run-state save schema and auto-save rule), `inputMode.ts` (last-device-wins rule and ship-frame helpers), `uiInput.ts` (keyboard/gamepad UI action parity), `simulation.ts` (`Simulation`: `tick`, `travelThroughGate`, `setChapter`, `setPostGame`, `sellAll`, `buyUpgrade`, `undock`, `getRunState`, `getSnapshot`, plus the story seam `startStory`, `recordStoryEvent`, `reportTravel`, `reportScan`, `reportDelivery`, `advanceStoryDialogue`, `acceptSideOrder`, `acceptGeneratedOrder`, `getStorySave`, `restoreStory`)
- `src/app/` — browser-independent app shell, settings, frame input routing and storage adapter: `shellModel.ts`, `settingsModel.ts`, `frameRouter.ts`, `saveStore.ts` (only this folder touches browser storage, through the `StorageLike` interface and the `createBrowserStorage` factory)
- `src/input/` — keyboard/mouse and gamepad adapter, latching one-shot interact/cancel and UI navigation edges (`takeUiActions`)
- `src/render/` — Three.js tilted top-down orthographic renderer; `cameraFit.ts` holds the pure tilted fit and ground-plane ray math, `gameRenderer.ts` rebuilds sector-specific stars, station, asteroids, gate rings and theme when the sector changes
- `src/ui/` — DOM HUD and dock overlay with keyboard/gamepad focus navigation (`hud.ts`, `focusNav.ts`), title/confirm/settings/pause screens (`shellUi.ts`), and the story dialogue/transmission panel, mission log and order board (`storyUi.ts`)
- `tests/` — headless Vitest suites for input-mode/UI-input parity, frame input routing, mining/cargo/respawn, economy/upgrades, docking, flight, campaign data model, save round-trip/auto-save, the app shell reducer, sector/gate/ore/travel world rules, tilted camera fit/ray math, module-boundary purity and the story campaign (state machine, side orders, generated post-game orders, save round-trip and a scripted playthrough to the epilogue)
- `AGENTS.md` — project rules, structure and vocabulary
