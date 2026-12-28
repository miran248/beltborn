# beltborn agent guide

Use CodeGraph for code discovery before `grep` or reading files: the `codegraph` MCP server when bound, otherwise the `codegraph` CLI; `grep`/`read` only for non-code files, and always read the exact file before editing.

## Project

beltborn is a single-player, top-down 2D space mining and trading game built with Vite, strict TypeScript and Three.js using an orthographic camera on the XY plane. The current slice is one fixed bounded 2000×1200 sector containing a belt station, a loose ring of 11 asteroids, a hold-to-beam mining tool, cargo, credits and two one-time upgrades. State is in memory only; reloading resets the run. There are no external assets and no audio: every visual is generated placeholder vector geometry or DOM.

## Commands

- `npm install` — install dependencies.
- `npm run dev` — start the Vite dev server.
- `npm run build` — type-check with strict `tsc` and build production assets into `dist/`.
- `npm test` — run the headless Vitest suite over the simulation core.

## Structure

- `src/config.ts` — all tunable gameplay data: sector size and view padding, ship physics, station/dock radius, asteroid slots and respawn delay, mining range/arc/rate, cargo capacity, ore prices, starting credits, upgrade costs/effects, and input deadzone/mouse movement threshold.
- `src/simulation/` — pure, deterministic fixed-timestep core with no Three.js or DOM imports. `types.ts` holds the data model and `GameConfig`; `inputMode.ts` holds the pure last-device-wins `resolveActiveDevice` rule plus the pure ship-frame helpers (`normalizeThrust`, `applyDeadzone`, `thrustToWorld`, `noseReticlePoint`); `simulation.ts` holds `Simulation` (`tick`, `sellAll`, `buyUpgrade`, `undock`, `getSnapshot`).
- `src/input/inputController.ts` — browser keyboard+mouse and standard-mapping gamepad adapter producing `TickInput` snapshots. Polls the gamepad, applies the deadzone and mouse-movement threshold for layout switching, latches one-shot dock/cancel actions, and keeps both layouts at action parity.
- `src/render/gameRenderer.ts` — Three.js renderer: generated star field, outlined ship, faceted asteroids, hex/ring belt station marker, mining beam, nose-attached aim reticle, and a fixed camera that fits the whole sector to the window. Exposes `screenToWorld` and `projectToScreen`. `src/render/cameraFit.ts` holds the pure fixed-camera fit calculation (`fitSectorToWindow`).
- `src/ui/hud.ts`, `src/style.css` — DOM HUD showing credits, cargo, active-layout control hint and dock prompt; the DOM station label; and the dock overlay with Sell all, the two Upgrades and Undock.
- `src/main.ts` — wiring: fixed-timestep accumulator loop, input sampling once per frame with one-shot dock/cancel edges consumed by the first simulation step, then renderer and HUD updates.
- `tests/` — headless Vitest suites covering input-mode switching, mining/cargo/respawn, economy/upgrades, docking/pause and flight/boundary/collisions.

## Rules

- Keep `src/simulation/` pure: it must not import Three.js, DOM or browser APIs. The renderer and HUD consume only the read-only snapshot.
- Keep gameplay tunables in `src/config.ts` data rather than scattering constants in logic.
- The simulation runs at a fixed 1/60 s timestep. Mining extracts whole ore units (10 per asteroid, 20 starting cargo capacity); a depleted asteroid vanishes and respawns in its slot after 10 s; mining pauses when cargo is full; asteroid respawn timers pause while docked.
- Selling and buying require the ship to be docked. `sellAll` sells all cargo at 5 credits per unit. Upgrades are one-time-only and reject already-owned, unknown or insufficient-credit purchases. Docking anchors the ship and pauses the simulation; undocking (interact toggle, cancel/Esc/B, or Undock) resumes it.
- Input layouts have full action parity and switch immediately to the last used device: any keyboard key, mouse button or mouse movement above the threshold selects keyboard+mouse; any gamepad button or axis beyond the deadzone selects gamepad. HUD hints reflect `activeDevice`.
- Use generated placeholder geometry and DOM only: no textures, models, images, sprites, web fonts, audio files, UI frameworks, or dependencies beyond the agreed stack (`three`, `vite`, `typescript`, `vitest`, `@types/three`).
- Desktop browsers only (latest Chrome, Firefox, Safari); no mobile/touch support and no E2E browser harness. Behaviour is proven with headless Vitest tests; render/input wiring is checked manually in the browser.
- CodeGraph hygiene: `.codegraph/.gitignore` is committed; never add `.codegraph/` to the root `.gitignore`.
- Commit subjects and PR titles follow Conventional Commits with the bare ticket key at the end; one squash commit uses the PR title as its subject.

## Vocabulary

| Term | Meaning |
| --- | --- |
| ship | The player's old vessel, piloted with ship-relative thrust (`W`/left-stick forward along the nose, `S` back, `A`/`D` strafe) while aiming (mouse or right stick) sets its facing; the aim reticle sits in front of the nose. It has momentum, drag, a speed cap, a hull radius and soft circular collisions, and is represented by an outlined generated triangle. |
| tool | The ship's mining apparatus; the starter tool is a short-range hold-to-beam laser whose range, arc and mining rate live in config, and it is upgraded by the tool-track upgrade. |
| ore | The single generic mineable material type in this slice; each asteroid holds 10 units, ore is stored in cargo, and selling it yields 5 credits per unit. Ore types are data-driven in config for future additions. |
| cargo | The ship's held ore, counted in units against a capacity (20 starting, +20 from the ship upgrade); mining pauses when cargo is full and cargo is sold all at once while docked. |
| credits | The player's currency, starting at 0, earned by selling ore at the belt station and spent on upgrades. |
| belt station | The dockable station near the middle of the sector, drawn as a ring/hex marker with a label; flying within its dock radius shows the dock prompt and interacting opens the dock overlay. |
| upgrade | A one-time purchase made while docked: the ship-track "Expanded hold" (+20 cargo capacity for 60 credits) or the tool-track "Improved mining laser" (×2 mining rate for 40 credits). |
