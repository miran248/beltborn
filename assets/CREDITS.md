# Asset credits

Every asset committed under `assets/` is listed here with its author, source
and licence. No asset is added without a row in this table; the headless test
`tests/assets-credits.test.ts` fails if an asset file on disk has no credit
row or a row names a missing file.

Third-party assets are Creative Commons Zero (CC0 1.0 Universal,
https://creativecommons.org/publicdomain/zero/1.0/) unless the row says
otherwise. Project-original assets (the Blender hero models and the portraits
rendered from them) may be used under the same CC0 terms; their source script
is `tools/blender/build_models.py`.

| Asset | Path | Author | Source | Licence | Changes |
| --- | --- | --- | --- | --- | --- |
| Miner ship hero model (Blender) | `assets/models/hero/ship.glb` | beltborn project | Original, built by `tools/blender/build_models.py` | Original work (CC0) | none |
| Belt Station 9 hero model (Blender) | `assets/models/hero/station.glb` | beltborn project | Original, built by `tools/blender/build_models.py` | Original work (CC0) | none |
| Nine character bust (Blender) | `assets/models/hero/nine.glb` | beltborn project | Original, built by `tools/blender/build_models.py` | Original work (CC0) | none |
| Marrow character bust (Blender) | `assets/models/hero/marrow.glb` | beltborn project | Original, built by `tools/blender/build_models.py` | Original work (CC0) | none |
| Vess character bust (Blender) | `assets/models/hero/vess.glb` | beltborn project | Original, built by `tools/blender/build_models.py` | Original work (CC0) | none |
| Nine dialogue portrait | `assets/portraits/nine.png` | beltborn project | Rendered from `assets/models/hero/nine.glb` by `tools/blender/build_models.py` | Original work (CC0) | none |
| Marrow dialogue portrait | `assets/portraits/marrow.png` | beltborn project | Rendered from `assets/models/hero/marrow.glb` by `tools/blender/build_models.py` | Original work (CC0) | none |
| Vess dialogue portrait | `assets/portraits/vess.png` | beltborn project | Rendered from `assets/models/hero/vess.glb` by `tools/blender/build_models.py` | Original work (CC0) | none |
| Asteroid rock model | `assets/models/space-kit/rock.glb` | Kenney (kenney.nl) | Kenney Space Kit, https://kenney.nl/assets/space-kit (mirror: https://github.com/shorepine/kenney) | CC0 1.0 | none |
| Crystal asteroid model | `assets/models/space-kit/rock_crystals.glb` | Kenney (kenney.nl) | Kenney Space Kit, https://kenney.nl/assets/space-kit | CC0 1.0 | none |
| Large crystal asteroid model | `assets/models/space-kit/rock_crystalsLargeA.glb` | Kenney (kenney.nl) | Kenney Space Kit, https://kenney.nl/assets/space-kit | CC0 1.0 | none |
| Large asteroid model A | `assets/models/space-kit/rock_largeA.glb` | Kenney (kenney.nl) | Kenney Space Kit, https://kenney.nl/assets/space-kit | CC0 1.0 | none |
| Large asteroid model B | `assets/models/space-kit/rock_largeB.glb` | Kenney (kenney.nl) | Kenney Space Kit, https://kenney.nl/assets/space-kit | CC0 1.0 | none |
| Small rocks cluster | `assets/models/space-kit/rocks_smallA.glb` | Kenney (kenney.nl) | Kenney Space Kit, https://kenney.nl/assets/space-kit | CC0 1.0 | none |
| Meteor model | `assets/models/space-kit/meteor.glb` | Kenney (kenney.nl) | Kenney Space Kit, https://kenney.nl/assets/space-kit | CC0 1.0 | none |
| Detailed meteor model | `assets/models/space-kit/meteor_detailed.glb` | Kenney (kenney.nl) | Kenney Space Kit, https://kenney.nl/assets/space-kit | CC0 1.0 | none |
| Satellite dish environment prop | `assets/models/space-kit/satelliteDish_large.glb` | Kenney (kenney.nl) | Kenney Space Kit, https://kenney.nl/assets/space-kit | CC0 1.0 | none |
| Gate frame model | `assets/models/space-kit/gate_simple.glb` | Kenney (kenney.nl) | Kenney Space Kit, https://kenney.nl/assets/space-kit | CC0 1.0 | none |
| Outpost structure prop | `assets/models/space-kit/structure.glb` | Kenney (kenney.nl) | Kenney Space Kit, https://kenney.nl/assets/space-kit | CC0 1.0 | none |
| Landing platform prop | `assets/models/space-kit/platform_large.glb` | Kenney (kenney.nl) | Kenney Space Kit, https://kenney.nl/assets/space-kit | CC0 1.0 | none |
| Miner craft (fallback/reference) | `assets/models/space-kit/craft_miner.glb` | Kenney (kenney.nl) | Kenney Space Kit, https://kenney.nl/assets/space-kit | CC0 1.0 | none |
| Title theme music | `assets/audio/music/title-theme.mp3` | CleytonKauffman | "Exploration Theme", OpenGameArt https://opengameart.org/content/exploration-theme | CC0 1.0 | re-encoded from OGG to MP3 |
| Chapter 1 ambient loop | `assets/audio/music/ambient-chapter-1.mp3` | wipics | "Outer Space Loop", OpenGameArt https://opengameart.org/content/outer-space-loop | CC0 1.0 | re-encoded at MP3 VBR q4 |
| Chapter 2 ambient loop | `assets/audio/music/ambient-chapter-2.mp3` | Tozan | "Deep Space Array", OpenGameArt https://opengameart.org/content/deep-space-array | CC0 1.0 | re-encoded from OGG to MP3 |
| Chapter 3 ambient loop | `assets/audio/music/ambient-chapter-3.mp3` | Tsorthan Grove | "Rain In Space", OpenGameArt https://opengameart.org/content/rain-in-space | CC0 1.0 | converted from WAV loop to MP3 |
| Chapter 4 ambient loop | `assets/audio/music/ambient-chapter-4.mp3` | Tsorthan Grove | "Lonely Echoes", OpenGameArt https://opengameart.org/content/lonely-echoes | CC0 1.0 | converted from FLAC loop to MP3 |
| Mining beam loop SFX | `assets/audio/sfx/mining-beam-loop.ogg` | zeroisnotnull | "Seamless Energy Emission Loop", OpenGameArt https://opengameart.org/content/seamless-energy-emission-loop | CC0 1.0 | none |
| Thrust hum loop SFX | `assets/audio/sfx/thrust-hum.ogg` | EZduzziteh | "Thruster", OpenGameArt https://opengameart.org/content/thruster | CC0 1.0 | none |
| Ore collected SFX | `assets/audio/sfx/ore-collected.ogg` | Kenney (kenney.nl) | Kenney Interface Sounds, `pluck_001.ogg`, https://kenney.nl/assets/interface-sounds | CC0 1.0 | renamed, unchanged audio |
| Sale chime SFX | `assets/audio/sfx/sale-chime.ogg` | Kenney (kenney.nl) | Kenney Digital Audio, `threeTone1.ogg`, https://kenney.nl/assets/digital-audio | CC0 1.0 | renamed, unchanged audio |
| Dock SFX | `assets/audio/sfx/dock.ogg` | Kenney (kenney.nl) | Kenney Interface Sounds, `open_001.ogg`, https://kenney.nl/assets/interface-sounds | CC0 1.0 | renamed, unchanged audio |
| Undock SFX | `assets/audio/sfx/undock.ogg` | Kenney (kenney.nl) | Kenney Interface Sounds, `close_001.ogg`, https://kenney.nl/assets/interface-sounds | CC0 1.0 | renamed, unchanged audio |
| Gate whoosh SFX | `assets/audio/sfx/gate-whoosh.ogg` | Kenney (kenney.nl) | Kenney Digital Audio, `phaseJump3.ogg`, https://kenney.nl/assets/digital-audio | CC0 1.0 | renamed, unchanged audio |
| UI click SFX | `assets/audio/sfx/ui-click.ogg` | Kenney (kenney.nl) | Kenney Interface Sounds, `click_001.ogg`, https://kenney.nl/assets/interface-sounds | CC0 1.0 | renamed, unchanged audio |
| Mission complete SFX | `assets/audio/sfx/mission-complete.ogg` | Kenney (kenney.nl) | Kenney Music Jingles, `jingles_PIZZI01.ogg`, https://kenney.nl/assets/music-jingles | CC0 1.0 | renamed, unchanged audio |
| Transmission ping SFX | `assets/audio/sfx/transmission-ping.ogg` | Kenney (kenney.nl) | Kenney Digital Audio, `twoTone1.ogg`, https://kenney.nl/assets/digital-audio | CC0 1.0 | renamed, unchanged audio |
| Debris shard SFX | `assets/audio/sfx/debris.ogg` | Kenney (kenney.nl) | Kenney Digital Audio, `spaceTrash2.ogg`, https://kenney.nl/assets/digital-audio | CC0 1.0 | renamed, unchanged audio |

## Pipeline notes

- Hero models and character portraits are produced by the committed Blender
  script `tools/blender/build_models.py` (Blender 5.3, headless). Blender is a
  build-time tool only and is not shipped or added as a dependency.
- The third-party packs were downloaded from the mirror
  https://github.com/ETdoFresh/kenney.nl (Kenney packs) and
  https://github.com/shorepine/kenney (Space Kit), and from OpenGameArt for the
  music and loop SFX. Their original `License.txt` files state CC0 1.0.
- Music tracks were converted to MP3 (44.1 kHz stereo, VBR q4) with ffmpeg so
  every browser target can decode them; SFX are the original OGG files.
