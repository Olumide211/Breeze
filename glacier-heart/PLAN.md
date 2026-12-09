# GLACIER HEART — build plan

## Constraints discovered first
- Build machine: 4 CPU cores, no GPU. Headless Chromium only gets WebGL2 through **SwiftShader**
  (`--use-angle=swiftshader --enable-unsafe-swiftshader`; `--use-angle=gl` fails, no GL driver).
  A 50-object transmission test scene costs ~0.45 s per 1080p frame, so the full film will be
  several seconds per frame. Everything is designed to be cheap per pixel; internal targets
  (AO, DOF, bloom, god rays, reflection) are reduced, never the 1920×1080 output.
- Rendering is resumable and splittable (frame ranges), so the 1800 frames can be rendered in
  several worker processes / sessions.

## Architecture / file layout
```
glacier-heart.html      built single-file page (inline CSS + one module script, commented sections)
src/*.js, src/head.html sources of the page, concatenated by build.mjs (edit these, then `node build.mjs`)
timeline.mjs            shared pure maths: PRNG/hash noise, PCHIP, track spline + arc length,
                        nominal→true arc length map, s(T), lateral weave, bank curve, exposure,
                        events, cave cross-section, sled pose. Imported by the page AND by Node.
server.mjs              tiny static server (ES modules cannot load from file://)
render.mjs              Puppeteer: ?render=1, renderFrame(n) → frames/%05d.png (resumable, ranges),
                        stills mode, motion tests, determinism check, ffmpeg encode + mux
mix_audio.mjs           builds audio/cues.json from timeline.mjs, renders audio/mix.wav with ffmpeg
                        (atrim/adelay/volume/afade/pan/aloop/lowpass/amix), two-pass loudnorm
vendor/                 three@0.170.0, postprocessing@6.36.7, n8ao@1.9.4 (local copies via import map)
```
Page sections: boot/params → loaders (textures, HDR, GLB, fonts, audio) → materials library
(PBR helper, snow-on-top, ice, caustics, fog patch) → track/world builders (glacier terrain, cliff,
rim forest, cave shell + inner shell + bubbles + cracks + frost, hall shafts, tunnel, chamber
chandeliers + crystals, ice wall, terminus, lake reflector, far mountains, aurora) → sled + lantern →
particles (snow, drift streaks, runner spray, pickups, icicle shatter, breakout) → camera rig
(pre-simulated spring table) → post chain → HUD/title overlay → cinematic update(T) → PLAY mode →
live audio.

## Determinism
All motion = f(T). mulberry32(0x61AC1E) for placement, integer hash for per-particle values.
Particles are closed form of (id, spawn s/T, sled pose at spawn). Camera springs and the lantern
pendulum are integrated at 1/240 s from T=0 at start-up into tables. Grain seeded by frame.
`?t=` and `renderFrame(n)` share the same `updateWorld(T)`.

## Risky parts and how each is verified
| Risk | Approach | Verification |
|---|---|---|
| Transmission ice | MeshPhysicalMaterial shell (transmission, thickness from fbm, attenuation) over opaque inner layers: offset inner shell with emissive fbm glow, instanced bubbles, alpha-tested Worley-ridge crack planes, emissive fracture strips, embedded cyan lights. Near shell chunks use transmission, far chunks a MeshStandard twin; per-fragment dithered crossfade 34–44 m. | stills 9/14/22: bubbles & cracks visible through walls, no pops in motion test |
| Reflector lake | three Reflector with a replaced fragment shader: 12-tap Poisson blur (radius ∝ roughness, grows with distance), normal-map UV perturbation, Fresnel mix with a parallax ice body, snow patches & scratches. | still 50: sled, lantern, aurora, moon visible in the reflection |
| Closed-form particles | CPU evaluates spawn index window per frame (spawn by arc-length step so rate ∝ speed), positions from spawn pose + ballistic/drag closed form; snow fully in the vertex shader. | ?t= vs sequential pixel compare; motion tests |
| Camera | critically damped spring on the sled-relative offset (no forward lag), separate look-at spring, roll = 0.7×bank, clamp inside the cave profile. | per-frame camera delta report, motion tests |
| Performance (SwiftShader) | fixed light count (no recompiles), shadow casters limited, chunk culling, half-res AO/DOF, 1024 reflection. | per-frame timing log |
| Audio sync | cues generated from timeline.mjs exports; offline ffmpeg mix; spectrogram + volumedetect checks. | §11 checks |
