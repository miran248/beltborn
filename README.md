# beltborn

Single-player, top-down 3D space mining and trading game built with Vite, strict TypeScript and Three.js, using a fixed tilted orthographic camera, a stylized low-poly/toon look (flat shading, ink outlines, simple shapes, sun shadows and cartoon effects) and a small committed asset and audio set.

You pilot an old ship in one fixed 2000×1200 sector: fly around, mine asteroids with a hold-to-beam tool, carry ore to Belt Station, sell it for credits, buy one ship upgrade and one tool upgrade, then head back out to mine. State lives in memory only in this slice, so reloading resets the run.

## Commands

```bash
npm install    # install dependencies
npm run dev    # start the Vite dev server
npm run build  # type-check with strict tsc and build to dist/
npm test       # run headless Vitest simulation and presentation-rule tests
```

## Controls

- **Keyboard + mouse:** `WASD` thrust relative to the ship's facing (`W` forward, `S` back, `A`/`D` strafe) · mouse aim · hold left mouse button to mine · `E` dock/undock · `Esc` close dock overlay
- **Gamepad (standard mapping):** left stick thrust relative to the ship's facing · right stick aim · hold `RT` to mine · `A` dock/undock · `B` close dock overlay

In both layouts aiming sets the ship's facing and the aim reticle sits in front of the ship's nose; thrust stays relative to the nose. The active layout switches immediately to the last device you used, and the HUD hint line updates to match.

Audio starts only after your first click or key press (browser autoplay rules). The **Audio** button in the top-right opens Master, Music and SFX volume sliders; volumes are saved in `localStorage` under their own key (`beltborn.audio.v1`), separate from any game save.

## Gameplay

- The camera is fixed: a tilted (`~25°` from straight down) orthographic camera that fits the whole sector (plus view padding and model headroom) to the window and never scrolls or zooms. Screen-to-world aim is a ray onto the ground plane.
- The belt station sits near the middle of the sector with 11 asteroids in a loose ring around it; the ship spawns beside the station and is stopped by the sector boundary.
- Hold the mining beam while an asteroid is inside range and the beam arc to drain its ore into cargo. Each asteroid holds 10 ore units and vanishes when depleted, respawning in its slot after 10 seconds.
- Cargo starts at 20 units; mining pauses when cargo is full. Dock at the station to open the overlay: sell all ore at 5 credits per unit, buy the ship upgrade "Expanded hold" (+20 cargo capacity, 60 credits) and the tool upgrade "Improved mining laser" (×2 mining rate, 40 credits), or undock. The simulation pauses while docked.
- All tunable values (sector size, view padding, ship physics, asteroid layout, mining stats, cargo capacity, prices, upgrade costs/effects, dock radius, respawn delay, input thresholds, and the whole `presentation` section: camera tilt, look palette/lighting, environment props, model variants, audio volumes/thresholds) live in `src/config.ts`.

## Presentation, art and audio

- **Look:** flat-shaded `MeshToonMaterial` with a stepped gradient map, inverted-hull ink outlines, a sun directional light with soft shadows, hemisphere fill, a rounded sector plate with chunky ink border, star field beyond the plate, dashed dock-range ring, and pooled low-poly particle effects (mining beam core/glow/impact ring, sparks, ore pickup sparkles, debris bursts, thrust flames and puffs, aim reticle).
- **Models:** `assets/models/hero/` holds the custom Blender hero models (player ship, Belt Station 9, and the Nine/Marrow/Vess character busts) built by the committed script `tools/blender/build_models.py` (`blender -b -P tools/blender/build_models.py`; Blender 5.3 is a build-time tool only and not a dependency). `assets/models/space-kit/` holds CC0 Kenney Space Kit asteroids, rocks, props and the gate frame used for bulk and environment pieces. The renderer shows procedural low-poly fallbacks until a model finishes loading (or if a model is missing).
- **Portraits:** `assets/portraits/` holds the rendered dialogue portraits for Nine, Marrow and Vess; `src/ui/portraits.ts` builds the portrait element for dialogue panels and falls back to a text initial if an image is missing.
- **Audio:** title theme + one ambient loop per chapter in `assets/audio/music/`, and the SFX set in `assets/audio/sfx/` (mining beam loop, ore collected, sale chime, dock, undock, gate whoosh, thrust hum, UI click, mission complete, transmission ping, debris). `src/audio/audioEngine.ts` is a Web Audio engine with music crossfade, one-shot SFX and continuous loop gains; it creates no context until the first user input. Pure rules live in `src/audio/audioRules.ts` and `src/presentation/cues.ts`: settings clamping/versioned persistence, the autoplay gate, chapter-to-track mapping, and snapshot-to-cue/loop derivation (cargo delta, sale, dock/undock, upgrade purchase, asteroid destruction, thrust speed).
- **Credits:** every file under `assets/` is credited in `assets/CREDITS.md` with author, source, licence and changes; `tests/assets-credits.test.ts` fails if a file is uncredited, a credit row points at a missing file, a required soundtrack/SFX/portrait is absent, or the Git LFS rules are dropped. Large binaries (`*.glb`, `*.mp3`, `*.ogg`, `*.png`) are tracked with Git LFS through `.gitattributes`.
- **Renderer contract:** `src/simulation/` stays pure; the renderer and HUD consume only the read-only `SimSnapshot`. `src/render/gameRenderer.ts` also renders optional snapshot extras when another ticket exposes them: `chapter` (1..4 sector plate tint), `gates` and `hazards` records (validated structurally in `src/render/presentationExtras.ts`). `src/render/tiltCamera.ts` holds the pure tilted-camera fit and ground-plane projection used by the renderer and its tests.
- **Integration hooks:** `AudioEngine.setMusic(musicTrackForChapter(chapter))` switches music, and `AudioEngine.playSfx('mission-complete' | 'transmission-ping' | 'gate-whoosh' | 'ui-click')` plays event SFX once story/gate code triggers them. `GameRenderer.setChapter(chapter)` changes the sector tint.

## Layout

- `src/simulation/` — pure fixed-timestep logic and snapshot types (no Three.js or DOM imports)
- `src/config.ts` — gameplay and presentation tunables data
- `src/presentation/` — asset manifest (`assets.ts`) and pure snapshot-to-cue derivation (`cues.ts`)
- `src/audio/` — pure audio rules (`audioRules.ts`) and the browser Web Audio engine (`audioEngine.ts`)
- `src/input/` — keyboard/mouse and gamepad adapter
- `src/render/` — Three.js toon renderer, model library, toon materials/outlines, effects, tilted-camera math and optional snapshot extras
- `src/ui/` — DOM HUD, dock overlay, audio volume panel and dialogue portraits
- `assets/` — committed models, portraits and audio (served at the site root by Vite) plus `CREDITS.md`
- `tools/blender/build_models.py` — reproducible Blender script for the hero models and portraits
- `tests/` — headless Vitest suites for input-mode switching, mining/cargo/respawn, economy/upgrades, docking, flight, audio/cue rules, tilted-camera math, asset credits and presentation extras
- `AGENTS.md` — project rules, structure and vocabulary
