# beltborn agent guide

Use CodeGraph for code discovery before `grep` or reading files: the `codegraph` MCP server when bound, otherwise the `codegraph` CLI; `grep`/`read` only for non-code files, and always read the exact file before editing.

## Project

beltborn is a single-player, top-down 2D space mining and trading game built with Vite, strict TypeScript and Three.js using an orthographic camera on the XY plane. The current slice is one fixed bounded 2000×1200 sector containing a belt station, a loose ring of 11 asteroids, a hold-to-beam mining tool, cargo, credits, two one-time upgrades, a station refinery with a two-tier crafted-goods chain, and drifting-rock, debris-field and ion-storm hazards with hull damage, repair and tow. State is in memory only; reloading resets the run. There are no external assets and no audio: every visual is generated placeholder vector geometry or DOM.

## Commands

- `npm install` — install dependencies.
- `npm run dev` — start the Vite dev server.
- `npm run build` — type-check with strict `tsc` and build production assets into `dist/`.
- `npm test` — run the headless Vitest suite over the simulation core.

## Structure

- `src/config.ts` — all tunable gameplay data: sector size and view padding, ship physics, station/dock radius, asteroid slots and respawn delay, mining range/arc/rate, cargo capacity, ore types and prices, crafted-goods catalogue (`goods`), refining recipes (`recipes`), starting credits, upgrade costs/effects, hull stats and tow settings (`hull`), per-sector hazard definitions (`hazards`), and input deadzone/mouse movement threshold.
- `src/simulation/` — pure, deterministic fixed-timestep core with no Three.js or DOM imports. `types.ts` holds the data model and `GameConfig`; `inputMode.ts` holds the pure last-device-wins `resolveActiveDevice` rule plus the pure ship-frame helpers (`normalizeThrust`, `applyDeadzone`, `thrustToWorld`, `noseReticlePoint`); `refining.ts` holds the pure recipe check/craft plan (`checkRefine`), per-item pricing and sale summary (`itemPrice`, `itemName`, `evaluateSale`), ingredient labels and output value; `hazards.ts` holds the pure ion-storm cycle (`isIonStormActive`), repair check/cost (`checkRepair`, `hullRepairCost`), tow cargo-loss and restored-hull helpers; `simulation.ts` holds `Simulation` (`tick`, `sellAll`, `refine`, `repairHull`, `buyUpgrade`, `undock`, `getSnapshot`).
- `src/input/inputController.ts` — browser keyboard+mouse and standard-mapping gamepad adapter producing `TickInput` snapshots. Polls the gamepad, applies the deadzone and mouse-movement threshold for layout switching, latches one-shot dock/cancel actions and dock-overlay menu edges, takes the current dock state via `setDocked`, and keeps both layouts at action parity.
- `src/render/gameRenderer.ts` — Three.js renderer: generated star field, outlined ship, faceted asteroids, hex/ring belt station marker, mining beam, nose-attached aim reticle, drifting-rock polygons, seeded debris-field circles and pulsing ion-storm rings updated from the snapshot, and a fixed camera that fits the whole sector to the window. Exposes `screenToWorld` and `projectToScreen`. `src/render/cameraFit.ts` holds the pure fixed-camera fit calculation (`fitSectorToWindow`).
- `src/ui/hud.ts`, `src/style.css` — DOM HUD showing credits, cargo, hull readout/bar, active-layout control hint, dock prompt, transient tow notice, hazard warning and the DOM station label; and the dock overlay with Sell all, the Refine recipe list, Hull repair, the two Upgrades and Undock, plus focus navigation for keyboard and gamepad menu edges.
- `src/main.ts` — wiring: fixed-timestep accumulator loop, input sampling once per frame with dock-overlay menu edges forwarded to the HUD, one-shot dock/cancel edges consumed by the first simulation step, dock state passed back to the input controller, then renderer and HUD updates.
- `tests/` — headless Vitest suites covering input-mode switching, mining/cargo/respawn, economy/upgrades, docking/pause, flight/boundary/collisions, refining/cargo space/pricing, hazard damage and station repair/tow.

## Rules

- Keep `src/simulation/` pure: it must not import Three.js, DOM or browser APIs. The renderer and HUD consume only the read-only snapshot.
- Keep gameplay tunables in `src/config.ts` data rather than scattering constants in logic.
- The simulation runs at a fixed 1/60 s timestep. Mining extracts whole ore units (10 per asteroid, 20 starting cargo capacity); a depleted asteroid vanishes and respawns in its slot after 10 s; mining pauses when cargo is full (ore and crafted goods share capacity); asteroid respawn timers pause while docked.
- Selling, refining, hull repair and buying require the ship to be docked. `sellAll` sells every ore type and crafted good at its own `pricePerUnit` (5 credits for the default raw ore) through the pure `evaluateSale` helper. `refine(recipeId)` is instant and uses the pure `checkRefine` plan: consumes ingredients (any-ore ingredients consume ore deterministically across `config.oreTypes` order), deducts the recipe's credit fee and adds the output to cargo, rejecting with typed reasons (`not-docked`, `unknown-recipe`, `insufficient-ingredients`, `insufficient-credits`, `insufficient-cargo`). Upgrade purchases are one-time-only and reject already-owned, unknown or insufficient-credit purchases.
- Hazards are data-driven per sector in `config.hazards` and deterministic at the fixed timestep: drifting rocks move each tick, bounce at the sector boundary accounting for their radius, soft-collide with the ship and deal impact damage once per contact (reset only after clear separation); debris fields deal `damagePerSecond` while the ship center is inside; ion storms cycle active/calm from deterministic simulation time plus phase offset and deal `damagePerSecond` only while active and inside. Hazard timers, rock drift and ion cycles pause while docked.
- Hull lives in `config.hull` (max, repair cost per point, tow cargo loss share, tow restored hull fraction). Hazard damage clamps hull at 0. Hull 0 disables the ship and immediately tows it to a dock berth inside the home station's dock radius: velocity/beam/mining clear, a share of every cargo stack is lost (`Math.ceil(count × towCargoLossFraction)`, none when the fraction is 0), hull is restored to the tow fraction rounded up (at least 1 so the run is never stuck), the ship is docked, and `towCount` / `lastTowCargoLost` update — there is no game over. `repairHull()` repairs to max for `missing × repairCostPerUnit` credits and rejects `not-docked`, `hull-full` and `insufficient-credits`.
- Docking anchors the ship and pauses the simulation; undocking (interact toggle, cancel/Esc/B, or Undock) resumes it.
- Input layouts have full action parity and switch immediately to the last used device: any keyboard key, mouse button or mouse movement above the threshold selects keyboard+mouse; any gamepad button or axis beyond the deadzone selects gamepad. HUD hints reflect `activeDevice` and switch to the dock-overlay controls (`Arrows select · Enter confirm · E/Esc undock` / `D-pad select · A confirm · B undock`) while docked. On the dock overlay, mouse click and native Tab work; keyboard ArrowUp/ArrowDown move focus across enabled buttons and Enter/Space activates the focused button; gamepad D-pad up/down or left-stick vertical edges move focus, A activates the focused button while docked (A still docks while flying) and B backs out/undocks; E and Esc keep their dock/undock and cancel behavior.
- Use generated placeholder geometry and DOM only: no textures, models, images, sprites, web fonts, audio files, UI frameworks, or dependencies beyond the agreed stack (`three`, `vite`, `typescript`, `vitest`, `@types/three`).
- Desktop browsers only (latest Chrome, Firefox, Safari); no mobile/touch support and no E2E browser harness. Behaviour is proven with headless Vitest tests; render/input wiring is checked manually in the browser.
- CodeGraph hygiene: `.codegraph/.gitignore` is committed; never add `.codegraph/` to the root `.gitignore`.
- Commit subjects and PR titles follow Conventional Commits with the bare ticket key at the end; one squash commit uses the PR title as its subject.

## Vocabulary

| Term | Meaning |
| --- | --- |
| ship | The player's old vessel, piloted with ship-relative thrust (`W`/left-stick forward along the nose, `S` back, `A`/`D` strafe) while aiming (mouse or right stick) sets its facing; the aim reticle sits in front of the nose. It has momentum, drag, a speed cap, a hull radius and soft circular collisions, and is represented by an outlined generated triangle. |
| tool | The ship's mining apparatus; the starter tool is a short-range hold-to-beam laser whose range, arc and mining rate live in config, and it is upgraded by the tool-track upgrade. |
| ore | The mineable material types in `config.oreTypes` (default single Raw ore at 5 credits per unit); each asteroid holds 10 units of its sector ore type and ore is stored in cargo. |
| cargo | The ship's held ore and crafted goods, counted in units against a capacity (20 starting, +20 from the ship upgrade); mining pauses when cargo is full and all cargo is sold at once while docked. |
| credits | The player's currency, starting at 0, earned by selling ore and crafted goods at the belt station and spent on upgrades, refining fees and hull repair. |
| belt station | The dockable station near the middle of the sector, drawn as a ring/hex marker with a label; flying within its dock radius shows the dock prompt and interacting opens the dock overlay (Sell, Refine, Hull repair, Upgrades, Undock). |
| upgrade | A one-time purchase made while docked: the ship-track "Expanded hold" (+20 cargo capacity for 60 credits) or the tool-track "Improved mining laser" (×2 mining rate for 40 credits). |
| refined goods | Crafted items made at the belt station refinery and listed in `config.goods`: Refined ingot, Alloy, Catalyst and Hull panel. They share cargo capacity with ore and sell at their own `pricePerUnit`. |
| refining | The station refinery chain defined in `config.recipes`: tier 1 Refined ingot = 2 raw ore of any ore type; tier 2 Alloy = 3 ingots, Catalyst = 2 ingots + 1 raw ore, Hull panel = 4 ingots. Instant while docked, consumes ingredients (any-ore across `config.oreTypes` order) and a credit fee, adds the output to cargo, and uses the pure `checkRefine` helper for availability and typed failures. |
| refined ingot | Tier 1 crafted good: 2 raw ore of any type -> 1 Refined ingot for a 2-credit fee; input to the tier 2 recipes and sellable for 18 credits. |
| alloy | Tier 2 crafted good: 3 Refined ingots -> 1 Alloy for a 4-credit fee; sells for 90 credits. |
| catalyst | Tier 2 crafted good: 2 Refined ingots + 1 raw ore -> 1 Catalyst for a 3-credit fee; sells for 80 credits. |
| hull panel | Tier 2 crafted good: 4 Refined ingots -> 1 Hull panel for a 5-credit fee; sells for 130 credits. |
| hull | The ship's structural health, configured in `config.hull` (max 100, repair cost per point, tow cargo loss share, tow restored hull fraction). Damaged by drifting-rock impacts, debris fields and active ion storms, clamped at 0; repaired to max at the station for credits while docked; hull 0 tows the ship home instead of a game over. |
| drifting rock | A slow hazard body in `config.hazards.driftingRocks` that drifts each tick, bounces off the sector boundary accounting for its radius, soft-collides with the ship pushing it out, and deals its impact damage once per contact (reset after clear separation). |
| debris field | A circular hazard zone in `config.hazards.debrisFields` that deals `damagePerSecond` to the ship while its center is inside the radius. |
| ion storm | A circular hazard zone in `config.hazards.ionStorms` that cycles active then calm deterministically from simulation time plus `phaseOffset` and deals `damagePerSecond` only while active and inside the radius. |
| tow | Recovery at hull 0: no game over; the ship is moved to a dock berth inside the home station's dock radius, velocity/beam/mining cleared, hull restored to `towRestoredHullFraction` rounded up (at least 1), each cargo stack loses `Math.ceil(count × towCargoLossFraction)` units, the ship is docked, and `towCount` and `lastTowCargoLost` record the event. |
