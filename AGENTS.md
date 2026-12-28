# beltborn agent guide

Use CodeGraph for code discovery before `grep` or reading files: the `codegraph` MCP server when bound, otherwise the `codegraph` CLI; `grep`/`read` only for non-code files, and always read the exact file before editing.

## Project

beltborn is a single-player, top-down 2D space mining and trading game built with Vite, strict TypeScript and Three.js using an orthographic camera on the XY plane. The current slice is one fixed bounded 2000×1200 sector containing a belt station, a loose ring of 11 asteroids, a hold-to-beam mining tool, cargo, credits and two one-time upgrades. Run state auto-saves to localStorage on dock, undock and mission completion, and the title screen offers Continue. There are no external assets and no audio: every visual is generated placeholder vector geometry or DOM.

The wider campaign data model is defined in `src/config.ts` and `src/simulation/types.ts`: four sectors with stations, asteroid slots, gates and hazard zones; four ore types with rising prices; four crafted goods and four refining recipes; an 18-node three-branch skill tree; progression (XP thresholds, skill points, respec costs); mission chapters/side-order settings and hazards/hull values; and audio volume defaults. Pure lookup helpers live in `src/simulation/campaign.ts`. The simulation logic for gates/travel, per-sector ore, skills, refining, hazards/hull, story missions and audio playback lands in sibling tickets; this slice keeps the home-sector flight/mining/trading loop and adds the foundations data model, save/continue and the app shell.

## Commands

- `npm install` — install dependencies.
- `npm run dev` — start the Vite dev server.
- `npm run build` — type-check with strict `tsc` and build production assets into `dist/`.
- `npm test` — run the headless Vitest suite over the simulation core.

## Structure

- `src/config.ts` — all tunable gameplay data: sector size and view padding, ship physics, station/dock radius, asteroid slots and respawn delay, mining range/arc/rate, cargo capacity, ore/crafted prices, recipes, sectors/gates/hazards, skill tree, progression, mission chapters/side-order config, audio defaults, starting credits, upgrade costs/effects, and input deadzone/mouse movement threshold.
- `src/simulation/` — pure, deterministic fixed-timestep core and models with no Three.js or DOM imports. `types.ts` holds the data model, run state and `GameConfig`; `campaign.ts` holds pure config lookups (`findOreType`, `findCraftedGood`, `findCargoItem`, `getItemPrice`, `findRecipe`, `findSkillNode`, `findMission`, `findSector`, `findGate`); `save.ts` holds the versioned save schema (`SAVE_SCHEMA_VERSION`, `serializeRunState`, `deserializeRunState`, `isRunState`, `autoSaveShouldWrite`); `uiInput.ts` holds pure UI navigation mapping (`uiActionsForKey`, `uiActionForGamepadButton`, `GAMEPAD_BUTTONS`); `inputMode.ts` holds the pure last-device-wins `resolveActiveDevice` rule plus the pure ship-frame helpers (`normalizeThrust`, `applyDeadzone`, `thrustToWorld`, `noseReticlePoint`); `simulation.ts` holds `Simulation` (`tick`, `sellAll`, `buyUpgrade`, `undock`, `notifyMissionCompleted`, `getRunState`, `getSnapshot`).
- `src/app/shellModel.ts`, `src/app/settingsModel.ts`, `src/app/saveStore.ts` — pure app shell screen/focus reducer (`reduceShell`, `shellItems`, `initialShellState`), volume settings clamping/serialization, and the `SaveStore` browser-storage adapter (`StorageLike`, `createMemoryStorage`, keys `beltborn.save` and `beltborn.settings`). The storage adapter stays out of `src/simulation/`.
- `src/input/inputController.ts` — browser keyboard+mouse and standard-mapping gamepad adapter producing `TickInput` snapshots. Polls the gamepad, applies the deadzone and mouse-movement threshold for layout switching, latches one-shot dock/cancel actions and one-shot UI navigation edges (`takeUiActions`), and keeps both layouts at action parity.
- `src/render/gameRenderer.ts` — Three.js renderer: generated star field, outlined ship, faceted asteroids, hex/ring belt station marker, mining beam, nose-attached aim reticle, and a fixed camera that fits the whole sector to the window. Exposes `screenToWorld` and `projectToScreen`. `src/render/cameraFit.ts` holds the pure fixed-camera fit calculation (`fitSectorToWindow`).
- `src/ui/hud.ts`, `src/ui/shellUi.ts`, `src/ui/focusNav.ts`, `src/style.css` — DOM HUD showing credits, cargo, level/XP, objective, active-layout control hint and dock prompt; the DOM station label; the dock overlay with Sell all, the two Upgrades and Undock plus keyboard/gamepad focus navigation (`focusNav.ts`); and the title screen, new-game confirmation, settings and pause overlays with volume sliders and control hints (`shellUi.ts`).
- `src/main.ts` — wiring: `SaveStore` over `window.localStorage` (with in-memory fallback), boot save/settings load, shell event/effect dispatch, fixed-timestep accumulator loop that only advances the simulation while `playing`, input sampling once per frame with dock/cancel and UI navigation edge routing, auto-save polling on snapshot save revision changes, then renderer, HUD and shell UI updates.
- `tests/` — headless Vitest suites covering input-mode switching, UI input parity and the app shell reducer, mining/cargo/respawn, economy/upgrades, docking/pause, flight/boundary/collisions, the campaign data model/lookups, and save round-trip, schema discard and auto-save triggers.

## Rules

- Keep `src/simulation/` pure: it must not import Three.js, DOM or browser APIs. The renderer and HUD consume only the read-only snapshot.
- Keep gameplay tunables in `src/config.ts` data rather than scattering constants in logic.
- The simulation runs at a fixed 1/60 s timestep. Mining extracts whole ore units (10 per asteroid, 20 starting cargo capacity); a depleted asteroid vanishes and respawns in its slot after 10 s; mining pauses when cargo is full; asteroid respawn timers pause while docked.
- Selling and buying require the ship to be docked. `sellAll` sells raw ore and crafted goods at their configured per-unit prices (raw ore is 5 credits per unit in the home sector). Upgrades are one-time-only and reject already-owned, unknown or insufficient-credit purchases. Docking anchors the ship and pauses the simulation; undocking (interact toggle, cancel/Esc/B, or Undock) resumes it.
- Save schema is versioned via `SAVE_SCHEMA_VERSION`; an incompatible schema or corrupt save is discarded with a message shown on the title screen. There is one auto-save slot, and it is written only on dock, undock and mission completion. Settings are stored separately under `beltborn.settings`.
- Keyboard+mouse and gamepad have full parity on every screen: title, new-game confirmation, settings, pause, HUD dock overlay and flight. Menus use Arrow keys/D-pad to navigate, Left/Right to adjust sliders, Enter/A to confirm and Esc/B to back out; mouse click/hover works on every control. Custom focus highlight classes are used instead of native DOM focus.
- Keep browser storage adapters in `src/app/saveStore.ts` (through `StorageLike`), never in `src/simulation/`.
- The extended campaign data model lives as data in `src/config.ts`/`src/simulation/types.ts` with pure helpers in `src/simulation/campaign.ts`; gates, per-sector ore, skill effects, refining, hazards/hull, story missions and audio playback are implemented by sibling tickets.
- Input layouts have full action parity and switch immediately to the last used device: any keyboard key, mouse button or mouse movement above the threshold selects keyboard+mouse; any gamepad button or axis beyond the deadzone selects gamepad. HUD hints and shell menu highlights reflect `activeDevice`.
- Use generated placeholder geometry and DOM only: no textures, models, images, sprites, web fonts, audio files, UI frameworks, or dependencies beyond the agreed stack (`three`, `vite`, `typescript`, `vitest`, `@types/three`).
- Desktop browsers only (latest Chrome, Firefox, Safari); no mobile/touch support and no E2E browser harness. Behaviour is proven with headless Vitest tests; render/input wiring is checked manually in the browser.
- CodeGraph hygiene: `.codegraph/.gitignore` is committed; never add `.codegraph/` to the root `.gitignore`.
- Commit subjects and PR titles follow Conventional Commits with the bare ticket key at the end; one squash commit uses the PR title as its subject.

## Vocabulary

| Term | Meaning |
| --- | --- |
| ship | The player's old vessel, piloted with ship-relative thrust (`W`/left-stick forward along the nose, `S` back, `A`/`D` strafe) while aiming (mouse or right stick) sets its facing; the aim reticle sits in front of the nose. It has momentum, drag, a speed cap, a hull radius and soft circular collisions, and is represented by an outlined generated triangle. |
| tool | The ship's mining apparatus; the starter tool is a short-range hold-to-beam laser whose range, arc and mining rate live in config, and it is upgraded by the tool-track upgrade. |
| ore | Mineable material. The playable home slice uses Raw ore (`ore`), 10 units per asteroid, sold at 5 credits per unit; asteroids hold their sector's configured ore type. Four ore types are data-driven in config (Raw ore, Rimstone, Deep cobalt, Voidglass) with rising prices, one per sector. |
| cargo | The ship's held ore and crafted goods, counted in units against a capacity (20 starting, +20 from the ship upgrade); mining pauses when cargo is full and cargo is sold all at once while docked. |
| credits | The player's currency, starting at 0, earned by selling ore and crafted goods at the belt station and spent on upgrades (and, in sibling tickets, refining fees, repairs and respecs). |
| belt station | Belt Station 9, the dockable station near the middle of the home sector, drawn as a ring/hex marker with a label; flying within its dock radius shows the dock prompt and interacting opens the dock overlay. |
| upgrade | A one-time purchase made while docked: the ship-track "Expanded hold" (+20 cargo capacity for 60 credits) or the tool-track "Improved mining laser" (×2 mining rate for 40 credits). Both also exist as nodes in the data-driven skill tree. |
| sector | One of four data-driven areas (`home-belt`, `inner-rim`, `deep-field`, `sealed-claim`), each with a size, unlock chapter, ore type, station, asteroid slots, gates and hazards. Only the home sector is simulated in this slice; travel and per-sector spawning are sibling tickets. |
| gate | A ring in a sector that targets another sector and has an `unlockChapter`; docking-style interact travel is implemented in the world sibling ticket. |
| skill tree | Three branches (ship, tool, trade) with 6 nodes each, 1–3 ranks and branch prerequisites; XP and skill-point spending are implemented in the progression sibling ticket. |
| recipe | A refining conversion (tier 1 refined ingot from raw ore; tier 2 alloy, catalyst and hull panel from ingots) with inputs, output and credit fee; the refining flow is implemented in the refining sibling ticket. |
| mission | Data-driven chapter mission row with objective verb, rewards and transmission; story issuing and tracking are implemented in the story sibling ticket. |
| hull / hazard | Hull health with repair and tow-home rules, and hazard zones (drifting rock, debris field, ion storm); damage and towing are implemented in the refining/hazards sibling ticket. |
| save | One versioned localStorage auto-save slot (`beltborn.save`, `SAVE_SCHEMA_VERSION`) written on dock, undock and mission completion, plus a separate `beltborn.settings` entry for volume sliders. |
