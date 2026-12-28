# beltborn

Single-player, top-down 2D space mining and trading game built with Vite, strict TypeScript and Three.js, using an orthographic camera and generated placeholder vector geometry (no external assets, no audio).

You pilot an old ship in one fixed 2000×1200 sector: fly around, mine asteroids with a hold-to-beam tool, carry ore to the belt station, sell it for credits, earn XP and spend skill points across the Ship, Tool and Trade branches, then head back out to mine. State lives in memory only, so reloading resets the run.

## Commands

```bash
npm install    # install dependencies
npm run dev    # start the Vite dev server
npm run build  # type-check with strict tsc and build to dist/
npm test       # run headless Vitest simulation tests
```

## Controls

- **Keyboard + mouse:** `WASD` thrust relative to the ship's facing (`W` forward, `S` back, `A`/`D` strafe) · mouse aim · hold left mouse button to mine · `E` dock/undock · `K` open/close the skill tree · `Esc` close the open overlay
- **Gamepad (standard mapping):** left stick thrust relative to the ship's facing · right stick aim · hold `RT` to mine · `A` dock/undock and confirm skill node purchases · `Y` open/close the skill tree · `B` close the open overlay

In both layouts aiming sets the ship's facing and the aim reticle sits in front of the ship's nose; thrust stays relative to the nose. The active layout switches immediately to the last device you used, and the HUD hint line updates to match. While the skill tree is open, the arrow keys / D-pad move the selection, `Enter` / `A` buys the selected node and respec or close, and the mouse can click any button directly.

## Gameplay

- The camera is fixed: it fits the whole sector (plus view padding) to the window and never scrolls or zooms.
- The belt station sits near the middle of the sector with 11 asteroids in a loose ring around it; the ship spawns beside the station and is stopped by the sector boundary.
- Hold the mining beam while an asteroid is inside range and the beam arc to drain its ore into cargo. Each asteroid holds 10 ore units and vanishes when depleted, respawning in its slot after 10 seconds.
- Cargo starts at 20 units; mining pauses when cargo is full. Dock at the station to open the overlay: sell all ore at 5 credits per unit before skill modifiers, open the skill tree, or undock. The simulation pauses while docked.
- Progression: XP comes mainly from completed missions (`awardMissionXp`, defaulting to `missionComplete` in config, plus generic `awardXp`) and a mining trickle per ore unit (and `awardCraftXp` for crafting later). Cumulative XP thresholds in `src/config.ts` set the levels, each level grants skill points, and the HUD shows level, XP progress and unspent skill points.
- Skill tree: 3 branches with 6 nodes each (Ship: handling, hull, cargo; Tool: mining range, arc, rate; Trade: prices, refinery yield, contract reward). Each node has 1–3 ranks, a level-gated tier (1 / 3 / 6), optional prerequisite node and a skill-point cost. The former one-time upgrades are now nodes: "Expanded hold" (+20 cargo capacity per rank) and "Improved mining laser" (+4 mining rate per rank, doubling the starter rate at rank 1).
- Press `K` (or gamepad `Y`, or the HUD/dock Skill tree button) anywhere to open the skill tree; the simulation pauses until it is closed. Buy nodes with unspent skill points; respec only while docked, for credits (base cost plus cost per spent point, both in config), which refunds every spent point and reverts every derived stat.
- Node effects are applied to the live simulation: cargo capacity, thrust acceleration and top speed, mining range/arc/rate, ore sale totals, plus `hullMax`, `refineryYield` and `contractRewardMultiplier` exposed in `skillStats` for hull, refining and mission systems.
- All tunable values (sector size, view padding, ship physics, asteroid layout, mining stats, cargo capacity, prices, XP curve, node costs/effects, respec cost, dock radius, respawn delay, input thresholds) live in `src/config.ts`.

## Layout

- `src/simulation/` — pure fixed-timestep logic and snapshot types (no Three.js or DOM imports); `progression.ts` holds the pure XP/level, skill-point, purchase-rule, respec-cost and derived-stat functions
- `src/input/` — keyboard/mouse and gamepad adapter
- `src/render/` — Three.js orthographic renderer
- `src/ui/` — DOM HUD, dock overlay and skill tree screen
- `tests/` — headless Vitest suites for input-mode switching, mining/cargo/respawn, economy, docking, flight and progression (XP, levels, skill node rules, respec, node effects, pause)
- `AGENTS.md` — project rules, structure and vocabulary
