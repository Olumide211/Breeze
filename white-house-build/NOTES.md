# White House build: notes

## Files

| What | Where |
|---|---|
| Animation (three.js, single file) | `index.html` |
| 16:9 video, 1920x1080, 60 fps, 42 s | `white-house-build_16x9.mp4` |
| 9:16 video, 1080x1920, 60 fps, 42 s | `white-house-build_9x16.mp4` |
| Frame renderer (headless Chromium) | `render/render_frames.cjs`, `render/render_all.sh` |
| Audio event dump + ffmpeg mix | `render/dump_audio_events.cjs`, `render/mix_audio.py` |
| Encode + checks | `render/encode_verify.sh` |

### Running it

```
cd white-house-build
python3 -m http.server 8765
# open http://localhost:8765/index.html  (add ?vertical=1 for 9:16)
```

- Press **H** to show the controls: play/pause, scrub, restart and Record.
- Record captures the canvas and the audio with MediaRecorder and downloads a `.webm`.
- `?t=25&pause=1` opens on a given second.
- `?render=1` is the deterministic mode the video pipeline uses. Nothing runs on the clock; `WH.renderFrame(i)` draws frame *i*.

### Rebuilding the videos

```
./render/render_all.sh                      # 2 x 2520 PNG frames
node render/dump_audio_events.cjs           # the page's exact sound event list
python3 render/mix_audio.py render/mix.wav  # ffmpeg mix, 42.000 s
./render/encode_verify.sh                   # H.264 + AAC, then length, black and freeze checks
```

## How each beat is built

The whole film is a function of `t`, and the random seed is fixed (1792). Each part has a slot in one timeline table, `T`. The camera, lights, sky, sound and the year counter all read from that same table, so they stay in step.

**Beat 1, 0–5 s, dawn, 1792.**
- Eye-level camera on the south-west corner. Dawn sky with heavy exponential fog plus drifting fog cards.
- On the ground: survey stakes, batter boards and string lines. The muddy site comes from a mud/meadow/lawn blend computed per pixel in the ground shader.
- Workers in 1790s dress: tricorns, waistcoats, breeches and stockings.
- A timber shear-leg derrick lowers the cornerstone on a rope. It touches down at 3.6 s with a dust puff and the heavy landing thud.
- The counter reads 1792.

**Beat 2, 5–18 s, the walls.**
- The camera cranes up to drone height and orbits slowly.
- The walls are real geometry:
  - Every stone course of the pack's 11-bay, 51.2 x 26.1 m block, laid in running bond with real window openings, jambs and heads.
  - The ground floor is exposed on the south side, where the ground drops 3 m.
- Each 1.2 m block has its own landing time in a small data texture. The wall shader hides each block until its stone arrives.
- The arriving stone is a flying copy that comes in from off screen on a cubic curve. It slows down, drops the last 30 cm, bumps once and settles, and only then does the wall block appear.
- Order: foundations, ground floor, scaffolding tier 1, state floor, scaffolding tier 2, windows and pediments, second floor, cornice, balustrade, roof, chimneys.
  - State-floor windows alternate triangular and segmental pediments.
  - The cornice, balustrade, roof and chimneys are laid by "crews" working round the perimeter.
- Trails are additive ribbons, coloured by kind: stone is amber, timber orange-red, windows blue, roof violet, trim gold.
- Workers move on the scaffold decks, ox carts haul stone, and two tall derricks swing.
- The counter runs 1792 to 1797.

**Beat 3, 18–24 s, whitewash.**
- The scaffolding flies out bay by bay.
- The camera settles on a clean three-quarter view of the south-east corner. The whitewash then sweeps the walls in this order: east, south, west, north.
- The wash front climbs each wall unevenly. The pack's `whitewash_wipe_mask` breaks up the edge, with brush streaks and a darker wet band just behind it.
- Workers with long-pole brushes and lime buckets work along the foot of each wall.
- The counter ends at 1800.

**Beat 4, 24–32 s, additions.**
- **South Portico (1824):** a semicircular platform with six Ionic columns two storeys tall on the bow, an entablature and a balustrade.
- **North Portico (1829):** a carriage porch with Ionic columns. The pack's pediment and entablature fly in, and the steps rise.
- **West Wing (1902) and East Wing (1942):** each slides in with a growing colonnade and a dust trail.
- **Truman Balcony (1948):** at second-floor level inside the colonnade, with a railing.

**Beat 5, 32–40 s, dusk.**
- The skies cross-fade from sunset to night. The sun drops and the exposure comes down.
- Windows warm one by one (each has its own switch-on time).
- Twelve floodlights light the facade, through analytic lights in the stone shader.
- The lamp posts come on and the South Lawn fountain starts.
- The flag rises on the pack's flagpole.
- The Washington Monument has appeared on the skyline from 1884 onwards: two-tone stone, aircraft lights and an uplight.
- The camera ends on the hero frame: the North Portico from the North Lawn, with the monument rising behind and a little to the left. The last frame then holds for 2 s.

**Look**
- The PBR maps are the pack's textures. Procedural extras are added on top: per-block tone variation, rising damp, mortar narrowed to real joint widths, mowing stripes and contact shadows.
- The four pack skies are blended and rotated so their suns sit on real bearings: dawn east, midday south, sunset west-south-west. The sun light follows them.
- The environment map is regenerated from the sky four times a second.
- Rendering uses soft shadows, ACES tone mapping and subtle bloom.
- Depth of field is driven by the depth buffer, with the focus distance set per camera key.
- A grade pass adds vignette and grain. The camera is one continuous Hermite spline with no cuts.

**Sound**
- The pack score is already timed to the beats: lift at 18 s, swell at 32 s.
- On top of it, one event list drives everything:
  - Birds and wind at dawn.
  - A thud, set-down or knock for every landing, grouped into 0.12 s slots.
  - Whooshes and chisel taps under the build, and rope creaks at the cranes.
  - Brush strokes during the wash, then a chime.
  - A long whoosh per addition.
  - The boom and chime at 32 s, then the fountain and crowd loops.
- The page plays the list through Web Audio. The video soundtrack is mixed from the same list with ffmpeg, so the two match exactly.

## Pack files used

- **3d:**
  - `white_house_stone_stage.glb`: floor slabs, cornice, balustrade, roof, chimneys, North Portico entablature, pediment and steps.
  - Props: `prop_scaffold_bay_4_levels`, `prop_stone_block_aquia`, `prop_column_drum`, `prop_flagpole`, `prop_ox_cart` (bed only), `prop_wheelbarrow`, `prop_lime_bucket`.
  - `parts.json`: dimensions and layout.
- **textures:** colour, normal and roughness maps for `aquia_sandstone_ashlar`, `limewash_over_stone`, `rough_timber`, `scaffold_planks`, `lawn_grass`, `site_mud`, `gravel_drive` and `standing_seam_roof`, plus `whitewash_wipe_mask`.
- **skies:** all four skies, plus `horizon_washington_silhouette` (its painted monument is removed so the 3D one stands in its place).
- **audio:** the 42 s score, and the birds, wind, fountain and crowd loops.
  - Sound effects: `stone_block_land_heavy`, `stone_block_set_down_01/02`, `chisel_tap_01-03`, `wood_scaffold_knock_01/02`, `rope_pulley_creak`, `whoosh_fly_in_01/02`, `whoosh_pass_long`, `brush_sweep_01/02`, `impact_boom_low` and `shimmer_chime`.
- **Not used:**
  - `white_house_finished_white.glb`: the finished house is the same code-built walls after the wash.
  - The crane prop: its rope is not attached.
  - The pack worker.
  - The fire and soot assets: they belong to the optional 1814 beat.
  - The private style frames: never loaded, never committed.

**Built in code instead:**
- The walls with real openings.
- Windows with sashes and muntins.
- The pediments.
- Ionic columns: shaft, volutes and base.
- The South Portico.
- The wings.
- A rigged derrick: the pack crane's rope floats free.
- Oxen and spoked wheels: the pack cart's wheels lie flat and it has no oxen.
- The workers.

## Deviations and limits

- **Push-in direction.** The brief asks for a slow push-in to a hero frame "with the monument behind". The Washington Monument stands about 0.9 km south of the house. A camera on the South Lawn looking north would have the monument behind the camera, not behind the house. So the dusk move swings round to the north side and pushes in on the North Portico, which puts the monument behind the house, as it really is. The South Portico, colonnade and Truman Balcony get their close-up in beat 4.
- **Workers** are simple instanced figures, readable at drone height but not close-up character models.
- **60 fps:** this machine has no GPU (the videos were rendered on the CPU through SwiftShader, so it was not measured here). The page is built for 60 fps on an ordinary laptop GPU: instanced geometry, a handful of draw calls per system, and an adaptive render scale that drops resolution if frames run long.
- **The monument** appears only from the 1884 caption onward, because it was finished that year.
