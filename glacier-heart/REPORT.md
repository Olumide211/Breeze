# GLACIER HEART: build report

## Build time
| | UTC |
|---|---|
| Start (`date` at the first command) | **2026-12-08 21:43:35** |
| End (after the final checks) | **2026-12-09 08:39:34** |
| Total wall-clock | **10 h 55 min** |

The machine has 4 CPU cores and no GPU. All rendering ran on headless Chromium with SwiftShader (software WebGL2) at native 1920×1080, with nothing upscaled. With 3 render workers, the 1800 frames took 2 h 00 min for the full pass (02:21–04:21 UTC, 3–43 s per frame; the cave and chamber are the slowest). Frames 0–545 were then re-rendered after the mouth lighting fix (1 h 14 min), and frames 0–300 after the mouth geometry fix (41 min).

## Deliverables
| File | What |
|---|---|
| `glacier-heart.html` | The single-file page: inline CSS and one module script in commented sections, built by `node build.mjs` from `src/`. Its import map pins `three@0.170.0`, `postprocessing@6.36.7` and `n8ao@1.9.4`, served from `./vendor/`. Modes: CINEMATIC (default) and PLAY (C toggles). Parameters: `?t=`, `?render=1` (`window.renderFrame(n)`). |
| `render/glacier-heart.mp4` | 1920×1080, 30 fps, 1800 frames, H.264 (`-preset slow -crf 16 -pix_fmt yuv420p -movflags +faststart`), AAC 192k, 48 kHz stereo. Sound effects only, no music. |
| `timeline.mjs` | The shared, pure timeline module, imported by both the page and Node. It holds the PRNG (`mulberry32(0x61AC1E)`), noise, the track spline with true arc length, s(T) (PCHIP), weave, bank, exposure, events, cave profile, sled pose and shard times. |
| `render.mjs` | Puppeteer frame capture (`frames`, resumable and split across workers), `stills`, `motion`, `check` (determinism) and `encode` (video, then mux with the mix). |
| `mix_audio.mjs` → `audio/cues.json`, `audio/mix.wav` | Cue sheet generated from `timeline.mjs` events (108 cues), an ffmpeg mix and a two-pass loudnorm. |
| `stills/` | Two QC passes (`qc_pass1/`, `qc_pass2/`) and `final_<T>.png` taken from the final render. |
| `audio/mix_spectrogram.png`, `audio/mix_waveform.png` | Audio QC images. |
| `PLAN.md` | The plan written before the build. |
| `tests/play_test.mjs`, `tests/prof.mjs` | Headless PLAY-mode smoke test and per-section frame-time probe. |

## What was built, per section
Section boundaries come from the true arc lengths of the track (`TL.SECTIONS`):

| Sec | T (s) | s (m) | Built |
|---|---|---|---|
| A Glacier approach | 0–6.0 | 0–78.9 | Snow valley heightfield (`snow_02`, anti-tiled, fbm tint, sparkle) with blue-ice crevasses. Far terrain (`dark_rock`, aerial snow on top). The ice cliff with its 16 m arch, framed by `mountainside` sections, with boulders, seracs and a rim forest of saplings, dead trunks, stumps and branches. Falling snow is closed form in the vertex shader. The sled has a swinging lantern (pendulum table) and closed-form runner spray. The HUD fades in at 1–2 s. |
| B Cave mouth + hall | 6.0–18.0 | 78.9–252 | Banked cave tube in 10.5 m chunks. A transmissive `ice_001` shell (near, dithered crossfade to a standard "far" twin) sits over an opaque inner shell with fbm subsurface glow. Bubbles, Worley crack planes, emissive fracture strips, frost rim (`glass_frosted_003`), floor (`ice_002`, snow drifts). Three moulins: an ice column, a sky disc, a volumetric dust cone, a conforming snow pool and 420 dust motes, plus moving spot lights at the light-shaft times 9.3 / 12.2 / 15.3 s. |
| C Banked tunnel | 18.0–32.0 | 252–573 | A narrower, faster tunnel with the three bank peaks (21.9 / 26.0 / 29.6 s, the camera rolling at 0.7 × bank), outside-runner spray flares at more than 12° of bank, and cave motes and glints. |
| D Crystal chamber | 32.0–43.5 | 573–724 | A tall chamber with icicle chandeliers, crystal clusters and floor caustics. Icicle falls F1 (detach 35.85, hit 36.2) and F2 (40.7 / 41.0) shatter into instanced fragments. The ice wall gets pre-cracks from 39 s, cracks at 41.8 / 42.9 / 43.8 and a glow at 44.3. |
| E Gate, breakout, lake | 43.5–54.0 | 724–1010 | The breakout at 44.6 s: 3200 instanced breakout fragments, 640 shatter fragments, a powder burst, a light flash, CA and bloom kick, and the cave environment switching to the exterior. The lake is a Reflector mirror with a custom shader: a Poisson blur that grows with roughness and distance, a parallax ice body, cracks, snow patches and scratches. Also rock islets, ice plates, drift streaks (12k instanced), the moon, and six aurora curtains drawn as part of the sky. |
| F Glide + pull-back | 54.0–57.0 | 1010–1040 | Deceleration and the camera pull-back. The HUD fades out at 53.5–54.5, then the picture fades to black at 56.6–57.0. |
| Title | 57.0–60.0 | — | Pure black. "GLACIER HEART" (Cinzel 600, tracking 0.30 → 0.315 em, halo and glow) from 57.4, full at 58.6. The credit "Breeze × Opus 5.5" (Marcellus) runs 58.6–59.4. |

All 16 shards are twisted-octahedron crystals with a core, glow and halo sprites and 48 closed-form glint sparks each, placed at `sledPose(T_i)` and collected with a pickup flash. The HUD counter reads `SHARDS nn / 16`.

Post chain (pmndrs `postprocessing`): HalfFloat composer, then N8AO (half res), Bloom (mipmap blur), GodRays (exterior only), DOF (world-space focus) with the grade, chromatic aberration (peaking at the breakout), then SMAA. The grade does exposure from `TL.exposureAt`, a cool white balance, Hill ACES, split tone, saturation, contrast, vignette and grain seeded per frame.

**PLAY mode** (C): steer with A/D or the arrows, boost with Space (energy drains in 3 s and recharges in 5 s), R to restart. It has section target speeds, curvature drift, wall scrapes (−15 % speed, a bounce and shake), falling icicle obstacles, the wall break, 16 main shards plus seeded extras with a combo, finishing at s = 1015 with the best score in localStorage. Live audio uses WebAudio (loops whose gains follow section and speed, plus event shots).

## Speed curve
s(T) is a PCHIP (Fritsch–Carlson) curve through the spec markers, rescaled to the true arc lengths of the track. It is continuous and never negative: the largest change between 5 ms samples is 0.077 m/s. **Max 34.7 m/s at T = 48.95 s**; min 5.5 m/s (at 57.0, where the picture is already black).

| T (s) | s (m) | v (m/s) | km/h | section |
|---|---|---|---|---|
| 0 | 0.0 | 12.7 | 46 | A |
| 1 | 12.8 | 12.8 | 46 | A |
| 2 | 25.7 | 13.0 | 47 | A |
| 3 | 38.7 | 13.1 | 47 | A |
| 4 | 51.9 | 13.3 | 48 | A |
| 5 | 65.3 | 13.5 | 49 | A |
| 6 | 78.9 | 13.7 | 49 | B |
| 7 | 92.4 | 13.5 | 48 | B |
| 8 | 105.8 | 13.3 | 48 | B |
| 9 | 119.1 | 13.3 | 48 | B |
| 10 | 132.4 | 13.4 | 48 | B |
| 11 | 145.9 | 13.5 | 49 | B |
| 12 | 159.5 | 13.8 | 50 | B |
| 13 | 173.5 | 14.2 | 51 | B |
| 14 | 187.9 | 14.7 | 53 | B |
| 15 | 202.9 | 15.3 | 55 | B |
| 16 | 218.5 | 15.9 | 57 | B |
| 17 | 234.8 | 16.7 | 60 | B |
| 18 | 252.0 | 17.6 | 63 | C |
| 19 | 270.8 | 19.9 | 72 | C |
| 20 | 291.6 | 21.8 | 78 | C |
| 21 | 314.2 | 23.3 | 84 | C |
| 22 | 338.1 | 24.5 | 88 | C |
| 23 | 363.0 | 25.3 | 91 | C |
| 24 | 388.6 | 25.8 | 93 | C |
| 25 | 414.5 | 25.9 | 93 | C |
| 26 | 440.3 | 25.6 | 92 | C |
| 27 | 465.6 | 25.0 | 90 | C |
| 28 | 490.2 | 24.1 | 87 | C |
| 29 | 513.6 | 22.7 | 82 | C |
| 30 | 535.5 | 21.1 | 76 | C |
| 31 | 555.6 | 19.0 | 68 | C |
| 32 | 573.4 | 16.6 | 60 | D |
| 33 | 589.4 | 15.3 | 55 | D |
| 34 | 604.1 | 14.1 | 51 | D |
| 35 | 617.7 | 13.2 | 48 | D |
| 36 | 630.6 | 12.5 | 45 | D |
| 37 | 642.9 | 12.1 | 44 | D |
| 38 | 654.8 | 11.8 | 43 | D |
| 39 | 666.6 | 11.8 | 43 | D |
| 40 | 678.5 | 12.0 | 43 | D |
| 41 | 690.7 | 12.4 | 45 | D |
| 42 | 703.5 | 13.1 | 47 | D |
| 43 | 716.9 | 13.9 | 50 | D |
| 44 | 731.4 | 15.0 | 54 | E |
| 45 | 749.3 | 21.9 | 79 | E |
| 46 | 774.2 | 27.6 | 99 | E |
| 47 | 803.9 | 31.6 | 114 | E |
| 48 | 836.8 | 34.0 | 122 | E |
| 49 | 871.3 | 34.7 | 125 | E |
| 50 | 905.8 | 33.8 | 122 | E |
| 51 | 938.5 | 31.3 | 113 | E |
| 52 | 967.8 | 27.1 | 97 | E |
| 53 | 992.0 | 21.2 | 76 | E |
| 54 | 1009.6 | 13.7 | 49 | F |
| 55 | 1022.3 | 11.5 | 41 | F |
| 56 | 1032.4 | 8.8 | 32 | F |
| 57 | 1039.6 | 5.5 | 20 | F |

## Audio
- 108 cues are generated from `timeline.mjs` events, so start times are computed, not copied. They are mixed with ffmpeg: `atrim`, `aformat`, `volume`, `afade`, `lowpass`, equal-power `pan`, `adelay` (ms), `-stream_loop -1` for loops, `amix=normalize=0`, then `apad`/`atrim` to exactly 60.000 s. Mastering is a safety `alimiter`, then two-pass `loudnorm=I=-16:TP=-1.5:LRA=11` (linear).
- Only files from `./assets/audio/` are used. There is no music, no synthesis and no pitch or rate change. Footsteps are not used (there is no character). `cave_wind_alt_loop` is not in the cue plan and is not used.
- **Skipped cues: none.** Every cue of the plan in §10 is in `audio/cues.json`, including the 16 shard tings (glass_ting 01–04 cycling, plus clink on 08 and 16) and the 57.6 s title chime.
- Stand-ins come from the manifest and are used as the plan asks: the sled loops and slash are skate/knife foley, `cave_drips_reverb_loop` is a reverberant faucet, and `ice_shatter_03` is glass.
- Results: mix.wav −15.9 LUFS (linear loudnorm). In the MP4: −16.0 LUFS integrated, LRA 7.9 LU, true peak −1.9 dBTP. 57.0–57.5 s mean −90.3 dB (max −61.7 dB). The spectrogram (`audio/mix_spectrogram.png`) and waveform (`audio/mix_waveform.png`) show the bank accents, the shatter cluster at 44.6 s, the silence from 57.0 s and the title chime at 57.6 s.

## Final checks
All results come from `final_checks.sh` (full output in `audio/final_checks.txt`) and the test scripts, run on the final MP4.

| Check | Result |
|---|---|
| ffprobe video | h264 High, 1920×1080, yuv420p, 30/1 fps, **1800 frames** (counted by decoding), 60.000 s |
| ffprobe audio | **1** AAC LC stream, 48000 Hz, stereo, 60.000 s, ~199 kb/s |
| File | `render/glacier-heart.mp4`, 660.9 MB, `+faststart` |
| Silence `-ss 57.0 -t 0.5` volumedetect | mean **−90.3 dB** (≤ −45 required), max −61.7 dB |
| ebur128 | **−16.0 LUFS** integrated, true peak **−1.9 dBTP** (≤ −1 required), LRA 7.9 LU |
| Motion (YDIF frame difference) | 20–25 s: mean 13.4, max 22.7 (the fast tunnel). 43–47 s: mean 10.5, with one intended spike of 91.4 at 44.6 s (the breakout cut). 53–57 s: mean 4.6, with one spike of 30.0 at 57.0 s (cut to black). There are no other spikes. The pops at 6.97 s and 8.3 s found in the first encode were fixed (see deviations) and are gone. |
| Determinism (`node render.mjs check`) | same frame twice: **byte-identical**; sequential vs `?t=`: **byte-identical** |
| PLAY smoke test (`tests/play_test.mjs`) | page ready, C switches to PLAY, steering and boost work, through the wall to the end, R restarts, C returns to cinematic; **no console errors** |
| Stills | `stills/qc_<T>.png` (QC pass 2; pass 1 in `stills/qc_pass1/`) and `stills/final_<T>.png` (from the final frames) at T = 3, 9, 14, 22, 28, 36, 40, 44.8, 50, 55.5, 58.8 |

## Known issues
- A faint concentric relief can still be seen far down the tunnel (wall geometry at 0.75 m ring spacing). The strong ring banding found in QC came from high-contrast world-space emissive noise compressing along the tube. It was fixed: the noise contrast fades with distance, world lookups are triplanar, and anti-tiling uses a random offset per cell.
- Some cave and chamber shots look slightly soft and dark at the far end, where the near transmissive shell gives way to the cheaper far material.
- At T = 3 the camera looks down the glacier at the cliff, so the rim forest (on the moraines, at least 100 m from the track) is mostly out of frame, and the aurora (placed beyond the cliff over the lake) is hidden behind it. The aurora is the main event of the lake shots instead.
- Lake reflections are blurred on purpose and do not show fine detail of the sled.
- Frame times on software WebGL are 5–40 s at 1080p. The real-time page needs a real GPU to run smoothly in either mode.

## Deviations from the asset plan / spec
- **Peak speed ≈ 34.7 m/s instead of ≈ 30 m/s.** Section E on the true track (gate → lake run) is 10.9 % longer than the nominal 730 → 980 m. s(T) keeps the spec's time markers and rescales distance to the true arc lengths, as §6 allows, so the lake run is faster.
- **Bank B1 is on a left-hand curve.** This follows the track's actual curvature at 21.9 s; banks follow the curves.
- **The lake surface is at y = 0** (the glacier runs down to it via the ramp) rather than at the terrain height under it.
- **Frost coverage comes from fbm noise.** `glass_frosted_003`'s `_transmissive` map is flat white, so it cannot serve as alpha. Its diffuse is still used for the frost colour.
- **Anisotropic filtering is capped at 2×.** At 8×, SwiftShader's software filtering of the grazing snow ground tripled the frame time for no visible difference at 1080p (measured: 38 s vs 21 s per glacier frame).
- **The aurora is drawn as part of the sky:** in the opaque list straight after the background, with no depth test. Every ridge then occludes it, as it would at 100 km altitude.
- **God rays fade with the moon's position on screen.** With the moon behind the camera, the radial blur washed the glacier opening into a flat, bright cyan. They are now only on when the moon is in or near frame and only after the breakout (the lake shots). Switching them off at the glacier also removed a visible brightness pop at 7.2 s. The glacier's visible sky is also graded darker and less saturated, so 0–8 s reads as a moonlit night.
- **An `alimiter` (limit 0.095) runs before loudnorm,** so the two-pass loudnorm stays in linear mode instead of falling back to dynamic. At 0.12 the AAC encode overshot to −0.4 dBTP; at 0.095 the final MP4 measures below −1 dBTP.
- **Cave-mouth geometry fix (found in the final motion check).** The 25 m far-terrain grid bridged from the approach ground (row z = −75) up to the 80 m glacier body (row z = −100). That slope stood in front of the ice cliff, buried the 9 m arch, and cut through the cave tube. The near snow patch's last row added a vertical wall across the tube too. The sled appeared to drive into solid rock, and the tunnel was black from outside. The far triangles under the near patch within the cliff's span are now dropped, the near patch stops one row short of z = −100, and the snow runs on under the first metres of the cave floor. The mouth cliff has its own, much dimmer ice material (the lake terminus keeps the strong glow). The exterior → cave environment-map swap now happens before the mouth, at zero intensity, so the tunnel reads through the arch. Frames 0–300 were re-rendered after this fix.
- **The cave mouth (6–9 s) is a ramp, not a switch.** Fog colour and density, environment intensity, background intensity, the moonlight and lantern levels all blend across ±6–9 m of track around the mouth, and the exposure keys rise briefly at the threshold (1.45–1.6) so the dark mouth does not crush.
- **The MP4 (≈ 630 MB at CRF 16) is not in git.** GitHub rejects files over 100 MB, so `render/*.mp4` is ignored. Rebuild it with `GH_SWIFTSHADER=1 node render.mjs frames --workers 3 && node render.mjs encode` (frames are deterministic).
- The page includes dev-only `?dbg=` look-development toggles. They are inactive unless the parameter is given and never used for the render.
