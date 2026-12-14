# White House build pack

Everything for the "White House being built" model test (Claude vs GPT 6.3 Astra vs Gemini 4 Neon).
Made Dec 14, 2026. Every file in `3d/`, `textures/`, `skies/` and `audio/` was generated in code
(scripts in `tools/`), so you can use it freely. The reference photos have their own licences (below).

## Start here
1. `PROMPT.md`: the main prompt, to paste unchanged into all three models, plus an optional add-on for an "assisted" round.
2. `FACTS.md`: checked sizes and dates for captions and the on-screen year counter.
3. Run the prompt, record each result, then edit with the files below.

## What's in the folders
- `reference/photos/`: north front at night, south front by day, aerial view with both wings, and the 1814 burned shell before the porticoes. Use these to judge which model got the building right.
- `reference/style-cathedral-frames/`: 7 frames from @notjazii's cathedral video (open, build, sunset, reveal). For your eyes only, as the style target. Don't post or hand them to the models.
- `3d/white_house_stone_stage.glb`: to-scale block-out in bare sandstone (before whitewash).
- `3d/white_house_finished_white.glb`: same model, painted white.
  - Part names start with the build-order number (01 foundations to 19 lit night windows), listed in `3d/parts.json`. In Blender or three.js you can show or hide parts by name to stage the build.
  - Window sizes, column sizes and portico depth are estimates; the overall size is real.
- `3d/props/`: worker, 4-level timber scaffold, timber crane, stone block, column drum, ox cart, wheelbarrow, lime bucket, flagpole. Simple stand-ins (`construction_props_all.glb` has them side by side).
- `3d/preview_*.png`: renders of the models, so you can see them without opening Blender.
- `textures/`: 1024 px tiling maps (colour, normal, roughness, height) for Aquia sandstone blocks, limewash over stone, rough timber, scaffold planks, lawn, building-site mud, gravel and a metal roof. Plus `whitewash_wipe_mask` (use it as a threshold to animate the walls turning white) and `scorch_soot_overlay` (for an 1814 fire beat).
- `skies/`: dawn fog, midday, sunset and night backgrounds (2048x1024, equirectangular) and a Washington skyline silhouette with the monument, for the dusk shot.
- `audio/sfx/`: chisel taps, stone set-downs, a heavy landing, timber knocks, rope and pulley creak, three whooshes for flying parts, two whitewash brush sweeps, a shimmer chime and a low boom for the reveal.
- `audio/ambience/`: seamless loops: wind, morning birds, fire crackle (1814 option), fountain, distant crowd.
- `audio/music/white_house_build_music_42s.wav`: original 42-second score timed to the five beats (lift at 18 s, swell at 32 s), plus 3 stems in `music/stems/` so you can turn the drums or strings up or down.

## Sound cue sheet (for CapCut)
| Time | Beat | Sounds |
|---|---|---|
| 0-5 s | ground, 1792 | birds loop + wind loop, one `stone_block_land_heavy` on the cornerstone |
| 5-18 s | walls | `whoosh_fly_in_01/02` on flying parts, `stone_block_set_down` on landings, chisel taps under it, `rope_pulley_creak` at the crane |
| 18-24 s | whitewash | `brush_sweep_01/02` across the wipe, fade the construction sounds |
| 24-32 s | additions | `whoosh_pass_long` per addition, `stone_block_set_down_02` as each lands |
| 32-40 s | reveal | `impact_boom_low` + `shimmer_chime` at 32 s, fountain loop and crowd loop low |

## Being straight about quality
The audio and textures are made in code, so they're clean and original but simpler than studio samples.
If you want richer sound later, the score and effects can be swapped without changing anything else.

## Licences for the reference photos (all from Wikimedia Commons)
- `01-north-facade-night.jpg`: Tim Evanson, CC BY-SA 2.0.
- `02-south-facade-day.jpg`: HiraV, CC BY 3.0.
- `03-aerial-north-with-wings.jpg`: Carol M. Highsmith (Library of Congress), public domain.
- `04-1814-burned-shell-before-porticoes.jpg`: George Munger, watercolour c. 1814-15, public domain.
If you post any of the first two, credit the photographer.

## Rebuild anything
`python3 tools/build_3d.py 3d` · `python3 tools/make_textures.py textures` · `python3 tools/make_skies.py skies` · `python3 tools/make_audio.py audio`
(needs Python 3 with numpy, scipy, trimesh, soundfile, pillow)
