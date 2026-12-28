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

- **Keyboard + mouse:** `WASD` thrust relative to the ship's facing (`W` forward, `S` back, `A`/`D` strafe) · mouse aim · hold left mouse button to mine · `E` dock/undock · `Esc` close dock overlay
- **Gamepad (standard mapping):** left stick thrust relative to the ship's facing · right stick aim · hold `RT` to mine · `A` dock/undock · `B` close dock overlay

In both layouts aiming sets the ship's facing and the aim reticle sits in front of the ship's nose; thrust stays relative to the nose. The active layout switches immediately to the last device you used, and the HUD hint line updates to match.

## Gameplay

- The camera is fixed: it fits the whole sector (plus view padding) to the window and never scrolls or zooms.
- The belt station sits near the middle of the sector with 11 asteroids in a loose ring around it; the ship spawns beside the station and is stopped by the sector boundary.
- Hold the mining beam while an asteroid is inside range and the beam arc to drain its ore into cargo. Each asteroid holds 10 ore units and vanishes when depleted, respawning in its slot after 10 seconds.
- Cargo starts at 20 units; mining pauses when cargo is full. Dock at the station to open the overlay: sell all ore at 5 credits per unit, buy the ship upgrade "Expanded hold" (+20 cargo capacity, 60 credits) and the tool upgrade "Improved mining laser" (×2 mining rate, 40 credits), or undock. The simulation pauses while docked.
- All tunable values (sector size, view padding, ship physics, asteroid layout, mining stats, cargo capacity, prices, upgrade costs/effects, dock radius, respawn delay, input thresholds) live in `src/config.ts`.

## Layout

- `src/simulation/` — pure fixed-timestep logic and snapshot types (no Three.js or DOM imports)
- `src/input/` — keyboard/mouse and gamepad adapter
- `src/render/` — Three.js orthographic renderer
- `src/ui/` — DOM HUD and dock overlay
- `tests/` — headless Vitest suites for input-mode switching, mining/cargo/respawn, economy/upgrades, docking and flight
- `AGENTS.md` — project rules, structure and vocabulary
