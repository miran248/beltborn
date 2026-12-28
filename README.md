# beltborn

Single-player, top-down 3D stylized low-poly/toon space mining and trading game with a three-chapter campaign, built with Vite, strict TypeScript and Three.js, using a fixed orthographic camera tilted ~25° over the ground plane, flat-shaded toon materials with ink outlines and sun shadows, and a committed set of models, dialogue portraits, music and sound effects.

You pilot an old ship through four sectors connected by gates: the home belt around Belt Station 9, the Inner Rim, the Deep Field and The Sealed Claim. Fly around, mine asteroids with a hold-to-beam tool, carry your ore to a station, sell it or refine it into crafted goods, buy upgrades and hull repairs, travel through unlocked gates to deeper sectors with richer ore, and play the campaign's missions and orders — while drifting rocks, debris fields and cycling ion storms wear down your hull. Hull at 0 tows you back to Belt Station 9 losing a share of your cargo. State lives in memory only, so reloading resets the run.

## Commands

```bash
npm install    # install dependencies
npm run dev    # start the Vite dev server
npm run build  # type-check with strict tsc and build to dist/
npm test       # run headless Vitest tests (simulation, camera, audio rules, assets/credits, purity)
```

## Controls

- **Keyboard + mouse:** `WASD` thrust relative to the ship's facing (`W` forward, `S` back, `A`/`D` strafe) · mouse aim · hold left mouse button to mine · `E` dock/undock, travel through a gate, or advance dialogue · `M` mission log · `Esc` close dock overlay or mission log
- **Gamepad (standard mapping):** left stick thrust relative to the ship's facing · right stick aim · hold `RT` to mine · `A` dock/undock, travel through a gate, or advance dialogue · `Y` mission log · `B` close dock overlay or mission log

In both layouts aiming sets the ship's facing and the aim reticle sits in front of the ship's nose; thrust stays relative to the nose. The active layout switches immediately to the last device you used, and the HUD hint line updates to match (flight hints include `E dock/gate · M log` / `A dock/gate · Y log`); while the dock overlay is open it shows `Arrows select · Enter confirm · E/Esc undock` (keyboard) or `D-pad select · A confirm · B undock` (gamepad).

Audio starts only after your first click or key press (browser autoplay rules). The **Audio** button under the HUD chips opens Master, Music and SFX volume sliders; volumes are saved in `localStorage` under their own versioned key (`beltborn.audio.v1`), separate from any game save.

### Dock overlay navigation

- **Mouse:** click any button (native `Tab` focus still works).
- **Keyboard:** `ArrowUp` / `ArrowDown` move focus across enabled dock buttons (including the order board), `Enter` / `Space` activate the focused button; `E`/`Esc` still undock/close.
- **Gamepad:** D-pad up/down or left-stick vertical edges move focus, `A` activates the focused button while docked, `B` backs out/undocks.
- **Blocking dialogue (epilogue):** while the modal dialogue is up, `E` / `A` (and `Enter` / `Space` while docked) advance the dialogue, dock navigation and undock shortcuts are suppressed, and dock focus returns to the first enabled button once the dialogue closes. The order board keeps its content and focus while its data is unchanged.

## World

- **Sectors:** Four data-driven sectors in `src/config.ts`, varied around 2000×1200: `home-belt` (2000×1200, Belt Station 9), `inner-rim` (2200×1250), `deep-field` (2400×1300) and `sealed-claim` (2100×1200). Each has its own size, ship spawn, station, asteroid slots, gates, per-sector hazards and colour theme.
- **Ore types:** Four ore types with prices rising with depth — Raw ore (5 credits, home belt), Rimstone (12, inner rim), Deep cobalt (25, deep field) and Voidglass (50, sealed claim). Each sector's asteroids spawn that sector's ore type, and the station sell panel shows every ore type's price. Selling counts each ore type at its own price.
- **Gates:** Every sector has gate rings; fly inside a ring to see the prompt with its destination. Interact (`E` / `A`) travels when the gate is open. The forward gates open with chapter progress — chapter 1 opens the Inner Rim, chapter 2 the Deep Field, chapter 3 The Sealed Claim — and all gates stay open in the post-game; with the campaign running, the story's chapter/mission gate unlocks drive travel. Return gates toward home are always open, and a sealed gate shows which chapter opens it. Travelling rebuilds the destination sector's station, asteroid field and hazards from config (carrying cargo, credits, upgrades and chapter progress over), places the ship at that sector's spawn and clears the mining beam.
- **Camera:** The camera is a fixed orthographic fit to the whole current sector, tilted 25° from straight down so models, outlines and shadows read as 3D while the whole sector stays visible; it never scrolls or zooms. Aiming casts a screen ray onto the ground plane (`src/render/cameraFit.ts`), so the mouse cursor lands on the ground under the pointer. The sector theme drives the plate tint, star colour, asteroid palette, gate colours and props.

## Gameplay

- The belt station in each sector sits near the middle of the sector; the home belt has 11 asteroids in a loose ring around Belt Station 9, and the outer sectors have their own varied asteroid fields. The ship spawns beside the station (never inside the dock radius) and is stopped by the sector boundary.
- Hold the mining beam while an asteroid is inside range and the beam arc to drain its ore into cargo. Each asteroid holds 10 ore units of the sector's ore type and vanishes when depleted, respawning in its slot after 10 seconds.
- Cargo starts at 20 units and holds both ore and crafted goods; mining pauses when cargo is full. Dock at the station to open the overlay and the simulation pauses:
  - **Sell all:** sells every ore type and crafted good at its own price (Raw ore 5, Rimstone 12, Deep cobalt 25, Voidglass 50; Refined ingot 18, Alloy 90, Catalyst 80, Hull panel 130) and counts each sale as a delivery for story missions and orders.
  - **Refine:** tier 1 Refined ingot = 2 raw ore of any ore type (2-credit fee); tier 2 Alloy = 3 ingots (4-credit fee), Catalyst = 2 ingots + 1 raw ore (3-credit fee), Hull panel = 4 ingots (5-credit fee). Refining is instant, consumes cargo ingredients and adds the output to cargo. Buttons are disabled with a reason when ingredients, credits or cargo space are missing.
  - **Hull repair:** repairs hull to max for 1 credit per missing hull point at whichever station the ship is docked at.
  - **Upgrades:** the one-time ship upgrade "Expanded hold" (+20 cargo capacity, 60 credits) and tool upgrade "Improved mining laser" (×2 mining rate, 40 credits).
  - **Order board:** repeatable side orders (gated by chapter) and, after the epilogue, generated post-game contracts; accepting needs the ship docked and progress runs in parallel with the story mission.
  - **Undock:** resumes the simulation.
- **Hazards (per sector):** every sector defines its own drifting rocks, debris field and cycling ion storm in `src/config.ts` under `sectors[].hazards`.
  - **Drifting rocks** drift slowly across the active sector, bounce off its boundary and deal impact damage once when they collide with the ship.
  - A **debris field** damages the hull per second while the ship's center is inside it.
  - An **ion storm** cycles between active and calm phases and only damages while active and inside.
  - The HUD warns while the ship is in a damaging hazard; the renderer draws the active sector's toon hazards in its theme (drifting rocks as low-poly rocks, debris fields as pulsing rings with shard marks, ion storms as rotating rings that brighten while active).
- **Hull and tow:** hull starts at 100. If it reaches 0 the ship is disabled and towed to Belt Station 9 in the home sector (`config.startSectorId`): the home sector's asteroids and hazards are rebuilt, the ship is placed at a berth inside the home station's dock radius, losing 25% (rounded up per stack) of each cargo item, with hull restored to 25 and the ship docked and ready to repair or undock — there is no game over.
- All tunable values (sectors, spawns, stations, gate locations/chapters, themes, per-sector hazards, view padding and tilt, ship physics, asteroid layouts, mining stats, cargo capacity, ore types and prices, goods and recipes, hull and tow settings, upgrade costs/effects, dock radius, respawn delay, input thresholds, story missions, side orders and generated orders) live in `src/config.ts`, together with the `presentation` section (toon look palette and light intensities, effect colour palettes, environment prop placements, asteroid model variants and audio volumes/gains/speed thresholds).

## Presentation, art and audio

- **Toon look:** flat-shaded `MeshToonMaterial` with a stepped gradient map, inverted-hull ink outlines, a shadow-casting sun plus hemisphere fill, a rounded sector plate with a chunky ink border and rim, a per-sector star field, a dashed dock-range ring, environment props, and pooled low-poly particle effects (mining beam core/glow/impact ring, impact sparks, ore pickup sparkles, debris bursts, thrust flames and puffs, and a depth-overlay aim reticle).
- **Models:** `assets/models/hero/` holds the custom Blender hero models (player ship, Belt Station 9 and the Nine/Marrow/Vess character busts) built by the committed script `tools/blender/build_models.py` (`blender -b -P tools/blender/build_models.py`; Blender 5.3 is a build-time tool only and not a dependency). `assets/models/space-kit/` holds CC0 Kenney Space Kit asteroids, rocks, props and the gate frame used for bulk pieces. Models load asynchronously with GLTFLoader and are normalized to the ground plane; procedural low-poly fallbacks are shown until a model loads or if a model is missing.
- **Dialogue portraits:** `assets/portraits/` holds the rendered portraits for Nine, Marrow and Vess, referenced by the story speakers in `src/config.ts` (`/portraits/…`) and shown in the dialogue/transmission panel (`src/ui/storyUi.ts`) with its text-only fallback when a portrait is missing or fails to load.
- **Audio:** title theme + one ambient loop per chapter in `assets/audio/music/`, and the SFX set in `assets/audio/sfx/` (mining beam loop, ore collected, sale chime, dock, undock, gate whoosh, thrust hum, UI click, mission complete, transmission ping, debris). `src/audio/audioEngine.ts` is a Web Audio engine with music crossfade, one-shot SFX and continuous loop gains; it creates no context and plays nothing until the first user input, and an already-playing track is never restarted by further input. Pure rules live in `src/audio/audioRules.ts` and `src/presentation/cues.ts`: settings clamping/versioned persistence, the autoplay gate, chapter-to-track mapping, and snapshot-to-cue/loop derivation (cargo delta, sale, dock/undock, upgrade purchase, asteroid destruction, gate travel, mission completion, new transmission line, thrust speed). The ambient loop follows `snapshot.chapter` (chapters 1..3) and the post-game sandbox plays the fourth ambient loop.
- **Credits and LFS:** every file under `assets/` is credited in `assets/CREDITS.md` with author, source, licence and changes; `tests/assets-credits.test.ts` fails if a file is uncredited, a credit row points at a missing file, a required soundtrack/SFX/portrait is absent, a story portrait path drifts from the manifest, or the Git LFS rules are dropped. Large binaries (`*.glb`, `*.mp3`, `*.ogg`, `*.png`) are tracked with Git LFS through `.gitattributes`. Assets are served at the site root (`/models/...`, `/audio/...`, `/portraits/...`) through Vite's `publicDir: 'assets'`.
- **Renderer contract:** `src/simulation/` stays pure; the renderer and HUD consume only the read-only snapshot plus static config data. `src/render/cameraFit.ts` is the single source of the tilted-camera fit and ground-plane ray math used by the renderer and tests.

## Storyline

- The single-player campaign is three chapters of five auto-issued missions (15 total) in `src/config.ts` under `story`: chapter 1 wakes up Belt Station 9 (mine, sell, refine and the first order), chapter 2 pushes into the inner rim with Vess and the derelict claim, and chapter 3 uncovers the truth in the deep field and the sealed claim before settling the debt.
- Cast: Nine (station AI), Marrow (broker), Vess (rival salvager) and the previous owner's log. Each mission is issued by a speaker through a timed transmission while flying; finishing a mission queues its follow-up transmission and the next mission. A short text epilogue plays as a blocking dialogue after the final mission, then the run enters the post-game sandbox with all gates open and generated contracts on the station order board.
- The dialogue/transmission panel shows the speaker name, text and a portrait when one exists (text-only fallback otherwise). The mission log overlay on `M` / `Y` lists chapters, mission states, objectives, side orders and unlocked gates.
- While docked, the station order board offers repeatable optional side orders in parallel with the story; after the epilogue it also offers repeatable generated contracts drawn from `src/config.ts`. Accepting an order needs the ship to be docked. Story mission and order rewards grant credits now and accumulate XP totals in the story snapshot for the progression system.
- Story state is a pure state machine (`src/simulation/story.ts`): objectives advance on `mine`, `deliver`, `dock`, `travel` and `scan` events; the simulation emits mining events, dock events (including tow docking), sale deliveries for ore and crafted goods (Refined ingots sell under their story id `ingot`) and gate travel itself, and accepts direct report calls through its story seam (`reportScan`, `reportDelivery`, `recordStoryEvent`, and `reportTravel` which records a travel event without moving the ship — real gate travel moves sectors and reports the same event). Story stays idle until `startStory()` so a fresh run can start with the title screen, and `getStorySave()` / `restoreStory()` round-trip the versioned story save data for the run save.

## Layout

- `src/simulation/` — pure fixed-timestep logic and snapshot types (no Three.js or DOM imports): `simulation.ts`, `types.ts`, `world.ts` (pure gate unlock/range rules and sector lookup), `refining.ts` (pure refine check, pricing and sale summaries), `hazards.ts` (pure ion-storm cycle, repair and tow helpers) and `story.ts` (campaign state machine and versioned save data)
- `src/presentation/` — asset manifest (`assets.ts`) and pure snapshot-to-cue/loop derivation (`cues.ts`: ore collected, cargo sold, dock/undock, upgrade bought, asteroid destroyed, gate travel, mission complete, transmission ping, mining beam, thrust)
- `src/audio/` — pure audio rules (`audioRules.ts`) and the browser Web Audio engine (`audioEngine.ts`)
- `src/input/` — keyboard/mouse and gamepad adapter, including dock-overlay menu edges
- `src/render/` — Three.js toon renderer; `cameraFit.ts` holds the single pure tilted fit and ground-plane ray math, `gameRenderer.ts` rebuilds the sector's toon plate, stars, station, asteroid field, props, gate rings, hazards and theme when the sector changes and loads hero/kit GLB models with fallbacks; `toonMaterials.ts` (stepped gradient map, toon materials, ink outline shader, flash tinting), `modelLibrary.ts` (GLTF loading/caching, Z-up normalization, procedural ship/station/asteroid fallbacks), `effects.ts` (pooled particles, beam, sparks, thrust, reticle)
- `src/ui/` — cartoon-styled DOM HUD (credits/cargo/hull/sector chips, prompts, warnings, tow notice, hint), station label, dock overlay (Sell, Refine, Hull repair, Upgrades, Undock, order board) with keyboard/gamepad focus navigation, story surfaces (`storyUi.ts`: objective panel, transmission/dialogue panel with portrait, mission log) and the audio volume panel (`audioSettings.ts`)
- `assets/` — committed models, portraits and audio served at the site root, plus `CREDITS.md`; `tools/blender/build_models.py` rebuilds the Blender hero assets
- `tests/` — headless Vitest suites for input-mode switching, mining/cargo/respawn, economy/upgrades, docking, flight, worlds/gates/ore spawning, camera fit/ray math, module-boundary purity, refining/pricing, per-sector hazards and repair/tow, the story campaign (state machine, side orders, generated post-game orders, save round-trip and a scripted playthrough to the epilogue), audio rules/cues, the browser audio engine (headless fake Web Audio), and asset manifest/credits/LFS checks
- `AGENTS.md` — project rules, structure and vocabulary
