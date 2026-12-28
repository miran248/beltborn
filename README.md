# beltborn

Single-player, top-down 2D space mining and trading game built with Vite, strict TypeScript and Three.js, using an orthographic camera and generated placeholder vector geometry (no external assets, no audio).

You pilot an old ship in the home sector (2000×1200): fly around, mine asteroids with a hold-to-beam tool, carry ore to Belt Station 9, sell it for credits, buy one ship upgrade and one tool upgrade, then head back out to mine. Run state auto-saves to browser localStorage when you dock, undock or complete a mission; reload the page and choose Continue from the title screen. The wider campaign data model (four sectors, gates, four ore types, crafted goods and recipes, a skill tree, missions, hazards, progression and audio defaults) is already defined as data for sibling tickets; see Campaign data model below.

## Commands

```bash
npm install    # install dependencies
npm run dev    # start the Vite dev server
npm run build  # type-check with strict tsc and build to dist/
npm test       # run headless Vitest simulation tests
```

## Controls

- **Keyboard + mouse:** `WASD` thrust relative to the ship's facing (`W` forward, `S` back, `A`/`D` strafe) · mouse aim · hold left mouse button to mine · `E` interact (dock while in range) · `Esc` pause / back out of overlays
- **Gamepad (standard mapping):** left stick thrust relative to the ship's facing · right stick aim · hold `RT` to mine · `A` interact (dock while in range) · `B` pause / back out of overlays (`Start` also backs out / pauses)
- **Menus (title, new-game confirm, settings, pause):** keyboard Arrow keys navigate, Left/Right adjust sliders, `Enter`/`Space` confirm, `Esc` back; gamepad D-pad navigates, Left/Right adjust sliders, `A` confirm, `B` back. Mouse clicks and hover work on every button and slider.
- **Dock overlay (identical mapping on both layouts):** Arrow keys/D-pad move the highlight across Sell all, the Upgrades buttons and Undock; `Enter`/`Space` or `E`/`A` confirm the focused control (sell, buy or undock); `Esc` or `B` (`Start` also) backs out, which closes the overlay and undocks. Clicking or hovering with the mouse keeps working, and the Undock button also closes it.

In both layouts aiming sets the ship's facing and the aim reticle sits in front of the ship's nose; thrust stays relative to the nose. The active layout switches immediately to the last device you used, and the HUD hint line and menu highlights update to match.

## Gameplay

- The camera is fixed: it fits the whole sector (plus view padding) to the window and never scrolls or zooms.
- The belt station sits near the middle of the home sector with 11 asteroids in a loose ring around it; the ship spawns beside the station and is stopped by the sector boundary.
- Hold the mining beam while an asteroid is inside range and the beam arc to drain its ore into cargo. Each asteroid holds 10 ore units and vanishes when depleted, respawning in its slot after 10 seconds.
- Cargo starts at 20 units; mining pauses when cargo is full. Dock at the station to open the overlay: sell ore and crafted goods at their configured prices, buy the ship upgrade "Expanded hold" (+20 cargo capacity, 60 credits) and the tool upgrade "Improved mining laser" (×2 mining rate, 40 credits), or undock. The simulation pauses while docked.
- HUD lines show credits, cargo, level and XP, the current objective (or "no active objective"), dock prompts and the active-layout control hint.
- The dock overlay supports keyboard/gamepad focus navigation over Sell all, the Upgrades buttons and Undock with a visible highlight; mouse click and hover keep working.
- Title screen: New game, Continue (disabled when there is no save) and Settings. Continue restores the auto-save; New game asks for confirmation before overwriting an existing save.
- Pause/Settings overlay: Resume, music and SFX volume sliders (0–100%), Quit to title and a control hints block for both keyboard+mouse and gamepad. Settings are stored under the `beltborn.settings` localStorage key.
- Save: one versioned auto-save slot in localStorage under the `beltborn.save` key (`SAVE_SCHEMA_VERSION = 1`), written only on dock, undock and mission completion. A save with an incompatible schema version or corrupt data is discarded with a message on the title screen.
- All tunable values (sector size, view padding, ship physics, station and asteroid layout, mining stats, cargo capacity, ore/crafted prices, recipes, upgrade costs/effects, sectors, gates, hazards, progression, skill tree, missions, audio defaults, dock radius, respawn delay, input thresholds) live in `src/config.ts`.

## Campaign data model

`src/config.ts` and `src/simulation/types.ts` define the campaign data model: four sectors (`home-belt`, `inner-rim`, `deep-field`, `sealed-claim`) with stations, asteroid slots, gates and hazard zones; four ore types with rising prices; four crafted goods and four refining recipes; an 18-node three-branch skill tree; progression (XP thresholds, skill points, respec costs); mission chapters and side-order settings; hazards and hull values; and audio volume defaults. Pure lookup helpers live in `src/simulation/campaign.ts`.

The playable simulation in this slice still runs the home-sector flight/mining/trading loop plus save/continue and the app shell; sector travel, per-sector ore spawning, skill effects, refining, hazards/hull, story missions and audio playback are implemented by sibling tickets.

## Layout

- `src/config.ts` — all tunable campaign and gameplay data
- `src/simulation/` — pure fixed-timestep logic, run-state/save code and snapshot types (no Three.js or DOM imports): `types.ts`, `simulation.ts`, `campaign.ts`, `save.ts`, `inputMode.ts`, `uiInput.ts`
- `src/app/` — browser-independent app shell, settings, frame input routing and storage adapter: `shellModel.ts`, `settingsModel.ts`, `frameRouter.ts`, `saveStore.ts` (only this folder touches browser storage, through the `StorageLike` interface and the `createBrowserStorage` factory)
- `src/input/` — keyboard/mouse and gamepad adapter, latching one-shot dock/cancel and UI navigation edges (`takeUiActions`)
- `src/render/` — Three.js orthographic renderer
- `src/ui/` — DOM HUD and dock overlay (`hud.ts`), title/settings/pause screens (`shellUi.ts`) and reusable focus navigation (`focusNav.ts`)
- `tests/` — headless Vitest suites for input-mode/UI-input parity, frame input routing, mining/cargo/respawn, economy/upgrades, docking, flight, campaign data model, save round-trip/auto-save and the app shell reducer
- `AGENTS.md` — project rules, structure and vocabulary
