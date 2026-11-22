# Volcano Eruption · 3 s vertical · three.js + Remotion

A volcanic island at dusk rumbles, then erupts: a 3-second, 1080×1920, 30 fps animation rendered in real 3D with three.js inside Remotion.

Output: `out/volcano.mp4` (H.264, yuv420p, CRF 16, 90 frames, no audio track).

## Re-render

```bash
cd volcano
npm install
npm run stills   # check stills at t = 0.3, 0.6, 1.2, 2.5 s -> out/still_*.png
npm run render   # all 90 frames -> out/volcano.mp4
npm run check    # ffprobe: 1080x1920, 30 fps, 90 frames, 3.0 s, h264 yuv420p, no audio
npm run build    # all three in sequence
```

- Extra stills: `node scripts/render.mjs stills 0.78 1.9`
- Live preview: `npm run studio`
- GL backend: `angle` by default. The script falls back to `swangle` if `angle` fails. Force one with `REMOTION_GL=swangle`.
- Browser: if `REMOTION_BROWSER` is set (or the pre-installed Chrome Headless Shell under `/opt/pw-browsers` exists), that binary is used. Otherwise Remotion downloads its own.
- Parallel tabs: `CONCURRENCY=4 npm run render` (default 2).

On Windows, run the same npm scripts from PowerShell. Leave `REMOTION_BROWSER` unset so Remotion uses its own Chrome Headless Shell.

## Determinism

- Time is always `t = frame / 30`. No `requestAnimationFrame`, `Date.now`, `performance.now` or three.js Clock is used for motion. The world is re-rendered from scratch from `t` in a React effect keyed on the Remotion frame.
- All randomness comes from one `seedrandom("volcano")` generator, drawn in a fixed order while the world is built. Film grain is seeded per frame.
- Every particle is a closed-form function of `t`: ballistic arcs, looped spray, plume rise and spread, falling ash. Nothing is step-simulated.
- Two renders of the same frame are byte-identical.

## Layout

```
src/
  index.ts, Root.tsx, Volcano.tsx   Remotion composition + ThreeCanvas bridge
  scene/
    config.ts      sizes, camera, palette, fountain target (340 px at 0.78 s)
    timeline.ts    all envelopes: shake, kick, flash, exposure bump, fountain, rivers
    rng.ts noise.ts  seeded generator + smooth value noise
    terrain.ts     512x512 displaced cone, crater, radial ridges, explicit gullies
    rivers.ts      3 TubeGeometry lava rivers traced along gully floors
    palms.ts       silhouette palms (curved trunk + frond cards), sway + shockwave
    eruption.ts    fountain, spray, 70 bombs (12 with long trails), plume, steam, ash, embers
    billboards.ts  instanced camera-facing sprite pools
    camera.ts      push-in 6 %, tilt-up 60 px, smooth-noise rumble, damped-spring kick
    textures.ts    seeded procedural sea normal map, smoke puff, frond alpha
    world.ts       scene assembly, fountain-height solve, per-frame update
  shaders/         GLSL: terrain bands, sea (fresnel sky + glow + lava streaks), sky, lava, palms, sprites
  fx/              EffectComposer: HDR -> UnrealBloom (1.2 / 0.6 / 0.85) -> ACES + sRGB -> FXAA -> vignette + grain
scripts/
  render.mjs       stills / video via @remotion/renderer
  check.mjs        ffprobe verification
out/               renders
```

## Notes

- **Fountain height.** `world.ts` projects the vent and the fountain top through the camera pose at t = 0.78 s. It then binary-searches the world height until the column spans exactly 340 px on screen. Measured in the rendered frame, the glowing top lands within about 12 px of the target.
- **Bloom.** Only the lava, fountain, bombs, crater and flash carry HDR values above the 0.85 threshold. The sky, terrain and smoke stay below it.
- **Shake.** The rumble grows from 0 to 4 px using low-frequency value noise, at most about 1 px per frame. A 25 px damped-spring kick lands on the first frame after 0.55 s and settles within about 0.4 s. The shake fades out before the 2.6–3.0 s hold.
