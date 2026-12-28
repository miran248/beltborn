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

- `src/config.ts` — all tunable gameplay data: sector size and view padding, ship physics, station/dock radius, asteroid slots and respawn delay, mining range/arc/rate, cargo capacity, ore prices, starting credits, upgrade costs/effects, input deadzone/mouse movement threshold, and the `story` data (speakers and portrait paths, chapters with gate unlocks and outro lines, the 15 mission rows with objectives/transmissions/completion lines/rewards, side orders, generated-order pool, epilogue lines, transmission timing, item names and gate ids).
- `src/simulation/` — pure, deterministic fixed-timestep core with no Three.js or DOM imports. `types.ts` holds the data model and `GameConfig`; `inputMode.ts` holds the pure last-device-wins `resolveActiveDevice` rule plus the pure ship-frame helpers (`normalizeThrust`, `applyDeadzone`, `thrustToWorld`, `noseReticlePoint`); `story.ts` holds the pure campaign `StoryState` (chapters, 15 auto-issued missions, timed transmissions, blocking dialogue, side orders, post-game generated orders, epilogue and versioned save data); `simulation.ts` holds `Simulation` (`tick`, `sellAll`, `buyUpgrade`, `undock`, `getSnapshot`) plus the story seam (`startStory`, `recordStoryEvent`, `reportTravel`, `reportScan`, `reportDelivery`, `advanceStoryDialogue`, `acceptSideOrder`, `acceptGeneratedOrder`, `getStorySave`, `restoreStory`).
- `src/input/inputController.ts` — browser keyboard+mouse and standard-mapping gamepad adapter producing `TickInput` snapshots. Polls the gamepad, applies the deadzone and mouse-movement threshold for layout switching, latches one-shot dock/cancel actions, and keeps both layouts at action parity.
- `src/render/gameRenderer.ts` — Three.js renderer: generated star field, outlined ship, faceted asteroids, hex/ring belt station marker, mining beam, nose-attached aim reticle, and a fixed camera that fits the whole sector to the window. Exposes `screenToWorld` and `projectToScreen`. `src/render/cameraFit.ts` holds the pure fixed-camera fit calculation (`fitSectorToWindow`).
- `src/ui/hud.ts`, `src/style.css` — DOM HUD showing credits, cargo, active-layout control hint and dock prompt; the DOM station label; and the dock overlay with Sell all, the two Upgrades and Undock.
- `src/ui/storyUi.ts` — DOM story surfaces: objective panel (chapter, active mission, objective progress, rewards, accepted side orders/contracts), timed transmission / blocking dialogue panel with speaker, text and portrait `<img>` (text-only fallback when the portrait is missing or fails to load), mission log overlay toggled by `M` / gamepad `Y` (closed by `Esc` / gamepad `B`), and the station order board appended to the dock panel when docked.
- `src/main.ts` — wiring: fixed-timestep accumulator loop, input sampling once per frame with one-shot dock/cancel edges consumed by the first simulation step, then renderer and HUD updates.
- `tests/` — headless Vitest suites covering input-mode switching, mining/cargo/respawn, economy/upgrades, docking/pause, flight/boundary/collisions, and the story campaign (objective/trigger progression, mission issuing, chapter gate unlocks, side orders, generated post-game orders, epilogue/post-game state, story save round-trip and schema rejection, and a scripted headless playthrough from new game to epilogue).

## Rules

- Keep `src/simulation/` pure: it must not import Three.js, DOM or browser APIs. The renderer and HUD consume only the read-only snapshot.
- Keep gameplay tunables in `src/config.ts` data rather than scattering constants in logic.
- The simulation runs at a fixed 1/60 s timestep. Mining extracts whole ore units (10 per asteroid, 20 starting cargo capacity); a depleted asteroid vanishes and respawns in its slot after 10 s; mining pauses when cargo is full; asteroid respawn timers pause while docked.
- Selling and buying require the ship to be docked. `sellAll` sells all cargo at 5 credits per unit. Upgrades are one-time-only and reject already-owned, unknown or insufficient-credit purchases. Docking anchors the ship and pauses the simulation; undocking (interact toggle, cancel/Esc/B, or Undock) resumes it.
- Input layouts have full action parity and switch immediately to the last used device: any keyboard key, mouse button or mouse movement above the threshold selects keyboard+mouse; any gamepad button or axis beyond the deadzone selects gamepad. HUD hints reflect `activeDevice`.
- Story rules: the 15 chapter missions are linear and auto-issued in config order when the previous one completes; each mission queues its speaker's transmission on issue and its completion lines when done. Timed transmissions drain only while the simulation is flying (not docked); blocking dialogue (the epilogue) waits for interact (`E` / `A`, or the panel Continue button) and consumes that interact instead of docking/undocking. Chapter completion unlocks the chapter's configured gates (plus per-mission `unlockGateIds` such as the sealed claim relay), and the post-game unlocks every gate and offers repeatable generated orders on the docked order board. Side orders are repeatable, gated by `minChapter`, and progress in parallel with the active story mission from the same `mine`/`deliver` events. Story rewards are returned as `{ credits, xp }`; the simulation currently adds credits to the run and the story snapshot tracks `creditsEarned` / `xpEarned`. `StoryState.serialize()` / `StoryState.fromSave()` own the versioned `StorySaveData` schema (`STORY_SAVE_VERSION`); a version mismatch is rejected with `schema-version` and a malformed save with `invalid-save`. Story stays idle until `startStory()` so a fresh simulation keeps baseline behaviour, and the browser boot starts the story automatically until the title/continue shell lands.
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
| chapter | One of three campaign acts in `src/config.ts` (`story.chapters`), each owning five linear missions, optional outro lines and `unlockGateIds` that open when its last mission completes. |
| mission | A story objective set in `src/config.ts` (`story.missions`, 15 total) with a speaker, transmission lines, completion lines, reward `{ credits, xp }`, objective verbs `mine` / `deliver` / `dock` / `travel` / `scan`, and optional gate unlocks. Issued automatically in order; the next mission's transmission is queued when the previous one completes. |
| transmission | A timed narrative message while flying: speaker name, text and portrait, auto-advancing after `story.timing.transmissionLineSeconds`; the queue plays in order and pauses timers while docked. |
| dialogue | A blocking narrative message (the epilogue) shown in the same panel with a Continue button and advanced by interact (`E` / `A`) or click; it consumes the interact press instead of docking/undocking and never times out. |
| side order | A repeatable optional station order from `story.sideOrders` (deliver quota, gated by `minChapter`), accepted at the docked order board and progressed in parallel with story missions; completing it grants credits/XP and resets it for another run. |
| generated order | A deterministic repeatable post-game contract drawn from `story.generatedOrders` and shown on the docked order board after the epilogue; completing one grants its reward and rolls a fresh contract seeded by a saved counter. |
| mission log | The `M` / gamepad `Y` overlay listing chapters, mission states and objectives, side orders, post-game contracts and unlocked gates. |
| epilogue / post-game | The final blocking dialogue lines (`story.epilogue`) after mission 15, then the sandbox phase where `postGame` is true, every gate is unlocked and generated orders appear on the order board. |
