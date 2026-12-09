# GLACIER HEART — Asset Manifest

All files extract to `./assets/...`. Everything is CC0 / public domain (see `LICENSES.md`). Audio is described in `assets/audio/AUDIO_MANIFEST.md`.

**Colour spaces:** `*_diff*`, baseColor and HDR skies are sRGB (set `texture.colorSpace = THREE.SRGBColorSpace` on diffuse only). Normal, ARM/rough/AO/metal/spec/disp, noise and sprite-alpha maps are linear (`NoColorSpace`). `nor_gl` = OpenGL normal map (+Y up, three.js default, no flip). ARM = R: ambient occlusion, G: roughness, B: metalness (use as `aoMap`, `roughnessMap`, `metalnessMap` from the same texture). Displacement maps are 1k greyscale; use only with plenty of subdivisions.

## HDRI skies (`assets/hdri/`) — Radiance .hdr, equirectangular
| File | Use | Size | Notes |
|---|---|---|---|
| `assets/hdri/kloppenheim_02_puresky_2k.hdr` | same as 4k, lighter version for PMREM / environment | 5.6 MB | use this for PMREM and the 4k only for the visible background |
| `assets/hdri/kloppenheim_02_puresky_4k.hdr` | LAKE/AURORA FINALE background + lighting (main) | 22.0 MB | clear moonlit night sky, bright moon/halo near the horizon, no ground (pure sky); add your own ground/lake/aurora |
| `assets/hdri/kloppenheim_07_puresky_2k.hdr` | CAVE environment lighting (neutral, dim) | 5.0 MB | soft grey-blue overcast sky, low contrast; tint it blue and drop intensity to ~0.3 for the ice cave |
| `assets/hdri/qwantani_moonrise_puresky_2k.hdr` | alternate finale sky | 4.9 MB | deep blue twilight with moon low on the horizon, pure sky |
| `assets/hdri/snow_field_2k.hdr` | GLACIER opening: cold overcast snowy field | 5.4 MB | low contrast overcast, snow ground baked in, flat horizon; very bright snow, lower exposure |

Set `texture.mapping = THREE.EquirectangularReflectionMapping`, load with `RGBELoader`/`HDRLoader`. Origin: Poly Haven, see LICENSES.md.

## PBR textures (`assets/textures/<name>/`) — tile with `RepeatWrapping`
| Set | Maps present | Res | Avg colour (sRGB) | Source | Tiling / use hint |
|---|---|---|---|---|---|
| `brown_leather` | arm, diff, disp, nor_gl | 2k (disp 1k) | rgb(80,45,15) | Poly Haven | seat/strap leather |
| `cliff_side` | arm, diff, disp, nor_gl | 2k (disp 1k) | rgb(123,82,49) | Poly Haven | warm eroded cliff: tint down to grey-blue |
| `coated_pine` | arm, diff, disp, nor_gl | 2k (disp 1k) | rgb(104,56,7) | Poly Haven | VARNISHED WOOD: sled body/rails |
| `dark_rock` | arm, diff, disp, nor_gl | 2k (disp 1k) | rgb(32,28,23) | Poly Haven | dark cracked rock, cave walls, tint blue-grey |
| `dark_rock_02` | arm, diff, disp, nor_gl | 2k (disp 1k) | rgb(58,51,44) | Poly Haven | dark fractured rock, cave walls/cliffs |
| `dark_wooden_planks` | arm, diff, disp, nor_gl | 1k (disp 1k) | rgb(83,73,62) | Poly Haven | weathered planks: sled deck / worn wood |
| `european_walnut_veneer_04` | arm, diff, disp, nor_gl | 1k (disp 1k) | rgb(170,136,111) | Poly Haven | polished warm walnut, sled trim (darken) |
| `fabric_leather_02` | arm, diff, disp, nor_gl | 1k (disp 1k) | rgb(128,77,26) | Poly Haven | stitched leather, straps |
| `glass_frosted_003` | ao, diff, disp, nor, rough, transmissive | 1k (disp 1k) | rgb(98,98,98) | 3dtextures.me (Katsu) | FROSTED GLASS: lantern panes / frost patches (has `transmissive` map) |
| `gray_rocks` | arm, diff, disp, nor_gl | 1k (disp 1k) | rgb(120,113,100) | Poly Haven | icy grey rocks, glacier rim |
| `ice_001` | ao, diff, disp, nor, spec | 1k (disp 1k) | rgb(107,104,99) | 3dtextures.me (Katsu) | ICE: cave walls/tunnel; add blue tint + transmission/subsurface look |
| `ice_002` | ao, diff, disp, nor, spec | 1k (disp 1k) | rgb(135,135,135) | 3dtextures.me (Katsu) | ICE: smoother clear ice, lake and tunnel floor |
| `knitted_fleece` | arm, diff, disp, nor_gl | 1k (disp 1k) | rgb(85,75,62) | Poly Haven | wool fabric, seat blanket |
| `low_tide_rocks` | arm, diff, disp, nor_gl | 1k (disp 1k) | rgb(102,89,70) | Poly Haven | wet rock, cave floor |
| `marble_cliff_03` | arm, diff, disp, nor_gl | 1k (disp 1k) | rgb(154,125,90) | Poly Haven | pale cracked cliff, ice-cave side walls |
| `metal_plate` | arm, diff, disp, nor_gl | 1k (disp 1k) | rgb(61,49,27) | Poly Haven | dark worn iron: sled runners / fittings |
| `metal_weathered_light_brass_001` | ao, diff, disp, metal, nor, rough | 1k (disp 1k) | rgb(199,172,138) | 3dtextures.me (Katsu) | BRASS: lantern fittings, sled brass (normal map is flat) |
| `rock_face_03` | arm, diff, disp, nor_gl | 1k (disp 1k) | rgb(130,104,80) | Poly Haven | grey cliff face |
| `snow_01` | arm, diff, disp, nor_gl | 2k (disp 1k) | rgb(184,182,181) | Poly Haven | snow drift, tile 3–6 m |
| `snow_02` | arm, diff, disp, nor_gl | 2k (disp 1k) | rgb(165,165,167) | Poly Haven | smooth powdery snow, main ground, tile 4 m |
| `snow_field_aerial` | arm, diff, disp, nor_gl | 2k (disp 1k) | rgb(134,134,147) | Poly Haven | dirty aerial snow, terrain far field (tile 20 m+) |
| `wool_boucle` | arm, diff, disp, nor_gl | 1k (disp 1k) | rgb(117,108,96) | Poly Haven | wool, rug/blanket |

Notes: 3dtextures.me sets are 1024 px, converted from PNG to JPG q92; `ice_*` have `spec` (greyscale reflectance, use as inverted roughness / specularIntensity) and the normal-map convention is not documented by the author (treated as OpenGL; if lighting looks inverted, set `normalScale.y = -1`). Brass `normal` and `metal` maps are effectively flat/constant. Poly Haven rock/cliff sets are warm brown/yellow: multiply by a cold blue-grey colour (~#8fa4b8) to match an icy palette. There is **no real ice/frost/rope texture beyond the ice_001/002 sets**: build frost and rope procedurally.

## Models (`assets/models/props/*.glb`) — GLB, Y-up, metres, Poly Haven (CC0)
Textures are embedded (JPEG, resized to 1k; Lantern 2k). The origin is at the object base (minY about 0) unless noted. **Size shown is the real scale in the file; nothing was rescaled.**

| File | Size (W×H×D m) | Triangles | Size MB | Materials | Origin / quirks |
|---|---|---|---|---|---|
| `assets/models/props/Lantern_01.glb` | 0.122×0.294×0.097 | 33,902 | 3.4 | Lantern_01_brass[baseColor,normal,ORM/metalRough](transmission); Lantern_01_glass[baseColor,normal,ORM/metalRough](BLEND) | Sled lantern. 29 cm tall. Brass body material uses KHR transmission (glass is BLEND). Add a PointLight at its centre (about y 0.12) for the flame; glow is NOT baked. |
| `assets/models/props/boulder_01.glb` | 1.272×1.004×1.83 | 57,464 (from 66,122) | 3.3 | boulder_01[baseColor,normal,ORM/metalRough] | Single boulder, base slightly buried (minY −0.07). |
| `assets/models/props/dead_quiver_trunk.glb` | 0.306×1.994×0.268 | 17,978 | 1.0 | dead_quiver_trunk[baseColor,normal,ORM/metalRough] | Pale standing dead trunk 2 m (desert tree), good as a bare tree on the rim. |
| `assets/models/props/dead_tree_trunk.glb` | 3.051×0.29×0.278 | 30,000 (from 101,802) | 1.5 | dead_tree_trunk[baseColor,normal,ORM/metalRough] | Fallen log 3 m long lying on X axis. |
| `assets/models/props/dead_tree_trunk_02.glb` | 4.051×1.054×1.055 | 29,996 (from 83,128) | 1.8 | dead_tree_trunk_02[baseColor,normal,ORM/metalRough] | Fallen branchy trunk 4 m, minY −0.33. |
| `assets/models/props/dry_branches_medium_01.glb` | 1.059×0.341×1.299 | 16,803 | 1.4 | dry_branches_medium_01[baseColor,normal,ORM/metalRough] | Scatter of dry branches 1×1.3 m. |
| `assets/models/props/fir_sapling.glb` | 2.742×1.301×0.817 | 38,682 (from 433,021) | 4.6 | fir_sapling_branches[baseColor,normal,ORM/metalRough]; fir_sapling_twigs[baseColor,normal,ORM/metalRough] | Clump of 3 small firs in one file (2.7 m wide, trees ≈1.3 m tall). Scale ×3–4 for a rim forest. Needle cards use alpha (MASK/BLEND); no snow, add white on top faces. |
| `assets/models/props/fir_sapling_medium.glb` | 14.697×8.839×5.199 | 61,420 (from 1,533,513) | 6.8 | fir_sapling_medium_branches[baseColor,normal,ORM/metalRough]; fir_sapling_medium_twigs[baseColor,normal,ORM/metalRough](BLEND); fir_sapling_medium_branches_dead[baseColor,normal,ORM/metalRough] | Clump of 3 firs in one file, 14.7 m wide, trees ≈8.8 m tall (decimated from 1.5M tris to 61k). Alpha-blended twigs. Best rim tree. |
| `assets/models/props/mountainside.glb` | 10.209×10.52×5.247 | 29,999 (from 153,472) | 1.8 | mountainside[baseColor,normal,ORM/metalRough] | 10 m cliff section, one-sided surface, place at wall edges. |
| `assets/models/props/namaqualand_rocks_01.glb` | 1.448×0.152×0.217 | 60,742 (from 85,716) | 2.4 | namaqualand_rocks_02[baseColor,normal,ORM/metalRough] | Cluster of 4 small pebbles in a row (1.4 m total), scale up ×5+. |
| `assets/models/props/namaqualand_stones_01.glb` | 1.022×0.084×0.112 | 49,014 (from 70,124) | 2.0 | namaqualand_stones_01[baseColor,normal,ORM/metalRough] | Row of 4 tiny stones (1 m), scale up. |
| `assets/models/props/pine_sapling_small.glb` | 2.642×1.299×0.77 | 46,819 (from 398,144) | 4.4 | pine_sapling_small_bark[baseColor,normal,ORM/metalRough]; pine_sapling_small_twig[baseColor,normal,ORM/metalRough](MASK) | Clump of 3 small pines 2.6 m wide, ≈1.3 m tall; alpha MASK twigs. |
| `assets/models/props/rock_07.glb` | 0.169×0.144×0.32 | 14,844 | 1.0 | rock_07[baseColor,normal,ORM/metalRough] | Tiny rock (0.3 m): scale ×3–10 for icy debris. |
| `assets/models/props/rock_09.glb` | 0.074×0.033×0.145 | 12,416 | 0.8 | rock_09[baseColor,normal,ORM/metalRough] | Tiny flat rock (0.15 m): scale up. |
| `assets/models/props/rock_face_01.glb` | 4.954×3.564×3.827 | 20,174 | 1.4 | rock_face_01[baseColor,normal,ORM/metalRough] | Cliff chunk 5×3.6×3.8 m, good for tunnel walls. |
| `assets/models/props/rock_face_02.glb` | 2.711×2.472×2.127 | 29,566 | 1.7 | rock_face_02[baseColor,normal,ORM/metalRough] | Cliff slab, 2.7 m. |
| `assets/models/props/seadogs_compass.glb` | 0.081×0.087×0.144 | 11,645 | 1.2 | seadogs_compass[baseColor,normal,ORM/metalRough] | Brass compass 8 cm, sled dash prop. |
| `assets/models/props/tree_stump_01.glb` | 1.426×0.573×1.59 | 41,046 | 2.0 | tree_stump_01[baseColor,normal,ORM/metalRough] | Stump 1.4 m, base buried 0.19 m. |
| `assets/models/props/vintage_oil_lamp.glb` | 0.22×0.802×0.22 | 7,208 | 0.9 | vintage_oil_lamp_glass[baseColor,normal,ORM/metalRough](BLEND); vintage_oil_lamp[baseColor,normal,ORM/metalRough]; vintage_oil_lamp_flame[baseColor](BLEND) | Alt lantern; flame is a flat BLEND card, glass BLEND. |
| `assets/models/props/vintage_suitcase.glb` | 1.608×0.568×0.239 | 16,474 | 1.4 | vintage_suitcase_01[baseColor,normal,ORM/metalRough]; vintage_suitcase_02[baseColor,normal,ORM/metalRough] | Two suitcases in one file (1.6 m wide together), cargo. |
| `assets/models/props/wooden_crate_01.glb` | 0.825×0.35×0.409 | 6,576 | 0.8 | wooden_crate_01[baseColor,normal,ORM/metalRough] | Wood crate 0.83×0.35×0.41 m with rope handles — cargo. |
| `assets/models/props/wooden_crate_02.glb` | 0.529×0.464×1.166 | 5,176 | 0.8 | wooden_crate_02[baseColor,normal,ORM/metalRough] | Wood chest 0.53×0.46×1.17 m (long axis is Z) with rope handles — cargo. |

**Not found / procedural:** no sled/sledge/toboggan, runners, icicles or ice crystals exist as CC0 models: build them in code (the sled from the wood + brass + leather textures; icicles as cones with ice material and transmission; crystals as extruded hexagonal prisms). The Poly Haven pine/fir full trees (1M+ tris) were left out for size; use the sapling clumps.

## Noise & helper textures (`assets/noise/`) — all generated by `scripts/build_3dt_and_sprites.py` (numpy, own work, CC0)
| File | What | Notes |
|---|---|---|
| `blue_noise_256.png` | 256² greyscale, high-pass-filtered white noise rank-equalised | blue-ish noise (NOT true void-and-cluster); tileable; use for dithering / jitter, linear |
| `perlin_fbm_512.png` | 512² tileable 5-octave Perlin fbm | linear greyscale; aurora curtain shaping, cloud/wind drift |
| `perlin_rgb_512.png` | 512² tileable, three independent Perlin channels | warp/flow vectors, aurora colour variation |
| `worley_f1_512.png` | 512² tileable Worley (cellular) | ice cracks / bubbles / snow sparkle masks |
| `caustics_tile_512.png` | 512² tileable caustics-style web (Worley edge distance) | **procedural, not a real caustics capture**; scroll two copies at different speeds and multiply/add over the floor light |
| `caustics_frames/caustics_00..15.png` | 16 frames 256² seamless loop (points orbit on circles) | procedural; loop at ~12 fps for animated caustics |

## Sprites (`assets/sprites/`, RGBA PNG, white with alpha — tint in material) — procedural
`soft_particle_128`, `glow_128`, `snow_puff_128` (ice dust spray from runners), `snowflake_256` (six-fold crystal), `glint_star_128` (sparkle flare), `ice_shard_128` (angular fleck). Generated by script, no external sources.

## Fonts (`assets/fonts/`) — SIL OFL 1.1 (Google Fonts)
| File | Use |
|---|---|
| `Cinzel[wght].ttf` | TITLE "GLACIER HEART" (variable weight 400–900, caps only) |
| `Cormorant Garamond [wght] + Italic` | elegant alternative title / subtitle |
| `Marcellus-Regular.ttf` | clean letter-spaced credit "Breeze × {model}" |
| `OFL_*.txt` | licence texts |

Load with `@font-face` / `FontFace`. File names contain brackets: reference them URL-encoded (`%5Bwght%5D`) or copy/rename.
