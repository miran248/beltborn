# beltborn agent guide

Use CodeGraph for code discovery before `grep` or reading files: the `codegraph` MCP server when bound, otherwise the `codegraph` CLI; `grep`/`read` only for non-code files, and always read the exact file before editing.

## Project

beltborn is a single-player, top-down 2D space mining and trading game built with Vite, strict TypeScript and Three.js using an orthographic camera on the XY plane. The current slice is one fixed bounded 2000×1200 sector containing a belt station, a loose ring of 11 asteroids, a hold-to-beam mining tool, cargo, credits and a progression track: XP and levels, skill points, a 3-branch/18-node skill tree with station respec. State is in memory only; reloading resets the run. There are no external assets and no audio: every visual is generated placeholder vector geometry or DOM.

## Commands

- `npm install` — install dependencies.
- `npm run dev` — start the Vite dev server.
- `npm run build` — type-check with strict `tsc` and build production assets into `dist/`.
- `npm test` — run the headless Vitest suite over the simulation core.

## Structure

- `src/config.ts` — all tunable gameplay data: sector size and view padding, ship physics and `hullMax`, station/dock radius, asteroid slots and respawn delay, mining range/arc/rate, cargo capacity, ore prices, starting credits, progression data (XP sources, cumulative level thresholds, skill points per level, respec base/per-point cost, the 3 branches and 18 skill nodes with tiers, level gates, prerequisites, max ranks, point costs and per-rank effects), and input deadzone/mouse movement threshold.
- `src/simulation/` — pure, deterministic fixed-timestep core with no Three.js or DOM imports. `types.ts` holds the data model and `GameConfig`; `progression.ts` holds the pure level-from-XP, skill-point totals, `canBuySkillNode` purchase rules, respec cost, `deriveSkillStats` and `baseSkillStats`; `inputMode.ts` holds the pure last-device-wins `resolveActiveDevice` rule plus the pure ship-frame helpers (`normalizeThrust`, `applyDeadzone`, `thrustToWorld`, `noseReticlePoint`); `simulation.ts` holds `Simulation` (`tick`, `sellAll`, `awardXp`, `awardCraftXp`, `awardMissionXp`, `buySkillNode`, `respecSkillTree`, `openSkillTree`, `closeSkillTree`, `toggleSkillTree`, `undock`, `getSnapshot`).
- `src/input/inputController.ts` — browser keyboard+mouse and standard-mapping gamepad adapter producing `TickInput` snapshots. Polls the gamepad, applies the deadzone and mouse-movement threshold for layout switching, latches one-shot dock/cancel/skill-tree actions (`E`/`A`, `Esc`/`B`, `K`/`Y`), exposes one-shot gamepad UI navigation edges (`consumeUiNav`) and keeps both layouts at action parity.
- `src/render/gameRenderer.ts` — Three.js renderer: generated star field, outlined ship, faceted asteroids, hex/ring belt station marker, mining beam, nose-attached aim reticle, and a fixed camera that fits the whole sector to the window. Exposes `screenToWorld` and `projectToScreen`. `src/render/cameraFit.ts` holds the pure fixed-camera fit calculation (`fitSectorToWindow`).
- `src/ui/hud.ts`, `src/style.css` — DOM HUD showing credits, cargo, level, XP progress, unspent skill points, active-layout control hint and dock prompt; the DOM station label; the dock overlay with Sell all, Skill tree and Undock; and the skill tree screen (3 branch columns, per-node ranks/requirements/reasons, Learn, Respec and Close) with mouse, keyboard arrow/Enter and gamepad D-pad/A navigation.
- `src/main.ts` — wiring: fixed-timestep accumulator loop, input sampling once per frame with one-shot dock/cancel/skill-tree edges consumed by the first simulation step, then renderer and HUD updates plus gamepad UI navigation.
- `tests/` — headless Vitest suites covering input-mode switching, mining/cargo/respawn, economy, docking/pause and flight/boundary/collisions, plus progression (XP award, level thresholds, mining/crafting trickle, node purchase rules, node effects on ship/mining/economy, respec, skill tree pause and config tree integrity).

## Rules

- Keep `src/simulation/` pure: it must not import Three.js, DOM or browser APIs. The renderer and HUD consume only the read-only snapshot.
- Keep gameplay tunables in `src/config.ts` data rather than scattering constants in logic.
- The simulation runs at a fixed 1/60 s timestep. Mining extracts whole ore units (10 per asteroid, 20 starting cargo capacity); a depleted asteroid vanishes and respawns in its slot after 10 s; mining pauses when cargo is full; asteroid respawn timers pause while docked.
- Selling and buying require the ship to be docked. `sellAll` sells all cargo at the ore price times the derived `sellPriceMultiplier` (rounded per ore type). Docking anchors the ship and pauses the simulation; undocking (interact toggle, cancel/Esc/B, or Undock) resumes it.
- Progression: `awardXp(amount)` adds XP and returns the XP gained, levels gained and new level; cumulative thresholds live in `config.progression.xpThresholds`; each level gained grants `skillPointsPerLevel` points. Mining awards `miningPerOre` XP per ore unit; `awardCraftXp(items)` awards `craftingPerItem` per item; `awardMissionXp(amount?)` awards `xp.missionComplete` by default (an override covers per-mission rewards).
- Skill nodes: purchases are allowed anywhere (the screen is not required) and are rejected with `unknown-node`, `max-rank`, `level-too-low`, `prerequisite-missing` or `insufficient-points` in that order, without mutating state. Ranks cost `pointCostPerRank` points; effects apply per rank as `(value + add) * multiplier` in config order. Derived stats drive cargo capacity, thrust acceleration, max speed, mining range/arc/rate and sale totals; `hullMax`, `refineryYield` and `contractRewardMultiplier` are exposed in `snapshot.skillStats` for the hull/refining/mission systems.
- Respec: only while docked, only when points are spent, and only with enough credits (`baseCost + costPerPoint * spentPoints`, both in config). It clears all node ranks, refunds every spent point and recomputes derived stats; it never changes XP or level. Carried cargo stays aboard if the reverted capacity is lower than the cargo used; mining simply stays paused until enough is sold.
- Skill tree screen: reachable anywhere with `K` (keyboard) or `Y` (gamepad) or the HUD/dock buttons; it pauses the simulation (no time, movement, mining or asteroid timers) until closed with the same key, `Esc`/`B`, or Close. Interact (`E`/`A`) does not undock while it is open; closing returns to the dock overlay if docked. Keyboard arrows/Enter and gamepad D-pad/A move the selection and activate the selected button; the mouse clicks buttons directly.
- Input layouts have full action parity and switch immediately to the last used device: any keyboard key, mouse button or mouse movement above the threshold selects keyboard+mouse; any gamepad button or axis beyond the deadzone selects gamepad. HUD hints reflect `activeDevice`.
- Use generated placeholder geometry and DOM only: no textures, models, images, sprites, web fonts, audio files, UI frameworks, or dependencies beyond the agreed stack (`three`, `vite`, `typescript`, `vitest`, `@types/three`).
- Desktop browsers only (latest Chrome, Firefox, Safari); no mobile/touch support and no E2E browser harness. Behaviour is proven with headless Vitest tests; render/input wiring is checked manually in the browser.
- CodeGraph hygiene: `.codegraph/.gitignore` is committed; never add `.codegraph/` to the root `.gitignore`.
- Commit subjects and PR titles follow Conventional Commits with the bare ticket key at the end; one squash commit uses the PR title as its subject.

## Vocabulary

| Term | Meaning |
| --- | --- |
| ship | The player's old vessel, piloted with ship-relative thrust (`W`/left-stick forward along the nose, `S` back, `A`/`D` strafe) while aiming (mouse or right stick) sets its facing; the aim reticle sits in front of the nose. It has momentum, drag, a speed cap, a hull radius and soft circular collisions, and is represented by an outlined generated triangle. |
| tool | The ship's mining apparatus; the starter tool is a short-range hold-to-beam laser whose range, arc and mining rate live in config, and it is improved by Tool-branch skill nodes. |
| ore | The single generic mineable material type in this slice; each asteroid holds 10 units, ore is stored in cargo, and selling it yields 5 credits per unit before skill modifiers. Ore types are data-driven in config for future additions. |
| cargo | The ship's held ore, counted in units against a capacity (20 starting, raised by Ship-branch skill nodes); mining pauses when cargo is full and cargo is sold all at once while docked. |
| credits | The player's currency, starting at 0, earned by selling ore at the belt station and spent on station respecs. |
| belt station | The dockable station near the middle of the sector, drawn as a ring/hex marker with a label; flying within its dock radius shows the dock prompt and interacting opens the dock overlay. |
| XP | Experience points earned mainly from completed missions plus a mining/crafting trickle; cumulative thresholds in config set the player's level. |
| level | The progression tier derived from total XP; each level gained grants skill points, and levels gate skill node tiers (1, 3, 6). |
| skill point | The currency spent to buy and rank up skill nodes, granted per level; unspent points are shown on the HUD. |
| upgrade | A purchasable ship or tool improvement; the former one-time "Expanded hold" and "Improved mining laser" upgrades are now skill tree nodes (`expanded-hold`, `improved-mining-laser`) with ranks. |
| skill node | One entry in the skill tree: branch, tier, required level, optional prerequisite node, 1–3 ranks, skill-point cost per rank and per-rank stat effects. |
| skill tree | The 3-branch, 18-node progression screen (Ship, Tool, Trade) reachable anywhere with `K`/`Y`, pausing the simulation; nodes are bought with skill points and respeced at the station for credits. |
| respec | A docked-only reset of all skill node ranks for credits, refunding every spent skill point and reverting every derived stat. |
