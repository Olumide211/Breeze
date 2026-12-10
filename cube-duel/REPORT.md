# CUBE DUEL — REPORT

Everything below was measured on this machine (a cloud Linux container with headless Chromium/SwiftShader and Node).
Raw data: `out/stress-node-1500ms.json`, `out/functional.json`, `out/film-*.json`, `shots/pass{1,2,3}/results.json`.

## Acceptance checklist

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | `dist/index.html`: a single self-contained file under 1.5 MB | **PASS** | 102,004 bytes (99.6 KB). CSS, JS and the solver worker (Blob URL) are all inlined. The only external URL is Three.js r160 on cdnjs. |
| 2 | Three.js r160+ pinned, no other runtime libraries | **PASS** | `three@0.160.0` via importmap → `https://cdnjs.cloudflare.com/ajax/libs/three.js/0.160.0/three.module.min.js` (only URL in dist). |
| 3 | No cube-solving library or copied solver code; solvers written from scratch | **PASS** | Grep proof below; `src/solver-kociemba.js`, `src/solver-human.js`. |
| 4 | No audio or image asset files | **PASS** | Sound is WebAudio-synthesised (`src/render/audio.js`). Textures (environment, AO, floor) are generated in code. No font files are shipped. |
| 5 | Cubie model + 54-facelet view; slices, rotations and the parser | **PASS** | 35/35 node tests (output below). |
| 6 | Human solver: 7 named stages, named algorithms, iteration caps that throw, simplification | **PASS** | Stage invariants hold on 200 random states; 1000/1000 in stress. |
| 7 | Machine solver: Kociemba two-phase, tables in typed arrays in a Web Worker, progress UI, IndexedDB cache | **PASS** | Tables built in 0.9–1.3 s; badge shows "building tables… N%", then "TABLES · BUILT 1.0 S"; cached afterwards. |
| 8 | Machine: 1.5 s improve budget, mean ≤ 22, max ≤ 30 | **PASS** | 1000 random states @ 1.5 s: mean **19.74**, max **22**. In-browser @ 150 ms: mean 20.3, max 24. |
| 9 | Logic verification (54 facelets) + render read-back "render ✓" | **PASS** | All solves end with `wrong 0, renderOk true` (app, film, paste, mobile). Drift test: 10,000 animated turns, read-back still matches, grid error 2.2e-16. |
| 10 | Stress 1000/1000 both, via `tests/stress.js` **and** the UI button | **PASS** | Node: 1000/1000 both (1.5 s budget). UI button: 1000/1000 both (152 s). |
| 11 | Hard states (superflip, checkerboard, cube-in-cube, 20-move position, solved) | **PASS** | Table below. |
| 12 | STATE ENGINE OK badge (self-tests on load) | **PASS** | Badge reads "STATE ENGINE OK" in every screenshot pass. |
| 13 | Scrambles: random-state + quick 25; paste; paint mode with validation and plain-English errors | **PASS** | Paste with a bad token gives a clear error, and a slices + rotations paste is re-gripped and verified. Paint rejects a twisted corner, a flipped edge, a parity swap and wrong counts ("white has 8, red has 10"), and accepts a valid cube. |
| 14 | Look: rounded bodies, raised stickers, PMREM environment, floor with contact shadow + reflection, ACES, sRGB, charcoal, no gold/purple/glass/emoji | **PASS** | shots/pass3. |
| 15 | Turn animation with overshoot + exact snapping; tickers, counters, timers, captions, 7-segment stage bar; click + chord + mute; scoreboard "Machine used X% fewer moves" | **PASS** | Screenshots and film frames. |
| 16 | Controls (play/pause, step, speed 0.25–8×, reset, scramble, paste, paint, stress, film, mute; keyboard; touch) | **PASS** | functional.js: R / Shift+U / F keyboard turns re-solve, and Space pauses. Touch orbit/pinch/double-tap are wired up (pointer events) but were not driven by a test. |
| 17 | Landscape MP4 1920×1080 60 fps, 30–40 s, H.264 yuv420p, with audio | **PASS** | ffprobe below: 32.73 s, AAC audio. |
| 18 | Portrait MP4 1080×1920 60 fps | **PASS** | ffprobe below. |
| 19 | 6 frames extracted from each MP4 and inspected | **PASS** | `out/frames/*.png` (t = 1.5, 6, 11, 18, 26, 32.4 s). |
| 20 | Screenshots 1440×900 + 390×844, ≥ 2 critique passes | **PASS** | 3 passes after a smoke pass (`shots/pass1`, `pass2`, `pass3`), logged in PROGRESS.md. |
| 21 | Zero console errors/warnings | **PASS** | 0 in every pass, in the functional run and in both film renders (with `--use-angle=vulkan`; see DECISIONS 9). |
| 22 | Credit "Built by Claude Opus 5.5" in the footer and on the final video frame | **PASS** | Visible in the screenshots and in frame 32.4 s of both MP4s. |

No check is marked FAILED.

## Numbers

### Stress test — `node tests/stress.js` (1000 random states, seed 20261210, 1.5 s machine budget, 4 worker threads, 376.7 s)

```
STRESS PASS  machine 1000/1000  human 1000/1000
MACHINE moves  mean 19.74  min 16  max 22  p95 21
        time   mean 1500.11 ms  p95 1500.13 ms   first solution mean 8.59 ms  p95 24.74 ms  max 112 ms
        length histogram: 16:2  17:13  18:57  19:274  20:478  21:174  22:2
HUMAN   moves  mean 163.09  min 81  max 233  p95 205
        time   mean 2.17 ms  p95 4.3 ms
        stage means: White Cross 11.4 · White Corners 48.91 · Middle Layer Edges 36.89 · Yellow Cross 9.3 ·
                     Yellow Edges 8.43 · Position Yellow Corners 12.7 · Orient Yellow Corners 35.46
```

### Stress test — in-browser "Stress test" button (functional.js, N = 1000, 150 ms machine budget)

```
DONE in 152.0 s (machine budget 150 ms)
MACHINE  pass 1000/1000  moves mean 20.3 min 16 max 24
         time mean 150.15 ms  p95 150.2 ms  first solution mean 8.28 ms
HUMAN    pass 1000/1000  moves mean 162.89 min 80 max 233
         time mean 1.65 ms  p95 2.2 ms
```

### Hard states (1.5 s budget, from `node tests/run-all.js`)

| State | Machine | Human | Verified |
|---|---|---|---|
| Superflip | 21 | 172 | both |
| Checkerboard (M2 E2 S2) | 6 | 203 | both |
| Cube-in-cube | 15 | 154 | both |
| 20-move position (DECISIONS 4) | 23 | 178 | both |
| Solved | 0 | 0 | both |

The machine's superflip solution is 21 moves; the optimum is 20, and we make no optimality claim.

### Node tests — `node tests/run-all.js`: **35/35 passed**

These cover the state engine (identities, the geometric cross-check, 10,000 random sequences, round-trips, slices/rotations, the parser),
scrambles, validation (7 rejection kinds), the solvers (tables, coordinates, hard states, stage invariants, the simplifier, 100 random solves with
mean 20.08 / max 22 at 300 ms, deterministic node budget).

### Films

```
$ ffprobe -v error -show_entries stream=codec_name,codec_type,width,height,r_frame_rate,avg_frame_rate,pix_fmt,duration,nb_frames,sample_rate,channels -show_entries format=duration,size,bit_rate -of default=nw=1 out/cube-duel-landscape.mp4
codec_name=h264  codec_type=video  width=1920  height=1080  pix_fmt=yuv420p
r_frame_rate=60/1  avg_frame_rate=60/1  duration=32.733333  nb_frames=1964
codec_name=aac  codec_type=audio  sample_rate=48000  channels=2  duration=32.725000
format: duration=32.733333  size=14579069  bit_rate=3563112

$ ffprobe ... out/cube-duel-portrait.mp4
codec_name=h264  codec_type=video  width=1080  height=1920  pix_fmt=yuv420p
r_frame_rate=60/1  avg_frame_rate=60/1  duration=32.733333  nb_frames=1964
codec_name=aac  codec_type=audio  sample_rate=48000  channels=2  duration=32.725000
format: duration=32.733333  size=13352286  bit_rate=3263287
```

- Fixed seed 20261210. Scramble (random state): `U' B2 D L2 U B2 U2 L2 D2 L F2 R' B2 F' U' B' U R U' F`.
- Human 168 moves, machine 20 moves. Both cubes end with `wrong 0, renderOk true` in both aspects.
- Rendered with a fixed 1/60 s timestep: landscape took 22.0 min and portrait 21.3 min. Audio was rendered with OfflineAudioContext and muxed as AAC on the first attempt.
- Frames inspected (`out/frames/`):
  - 1.5 s: title card.
  - 6 s: scramble in flight.
  - 11 s: both solving, with stage/phase captions.
  - 18 s: machine VERIFIED; human on Middle Layer Edges / Orient Yellow Corners.
  - 26 s: human finishing.
  - 32.4 s: pull-out, both VERIFIED, scoreboard "Machine used 88.1% fewer moves", credit.
  - No overlaps.

### Grep proof (no solver libraries)

```
$ grep -rniE "cubejs|cube\.js|min2phase|twophase|kociemba-?js|rubiks-cube-solver|cube-solver" src tests tools build.js package.json dist
(no output, exit 1)
$ ls node_modules
@esbuild  esbuild  playwright  playwright-core  three
$ npm ls --depth=0
+-- esbuild@0.24.0          (build only)
+-- playwright@1.63.0       (symlink to the preinstalled global; capture tooling only)
+-- playwright-core@1.63.0  (same)
`-- three@0.160.0           (only used to serve Three offline to Playwright; the app loads it from cdnjs)
```

## Known compromises

- On a 390 px wide phone the scoreboard card covers the top of the machine cube until it is closed with ×.
  On desktop and in both films it does not.
- The film speeds up the human solve's playback through the middle so the duel fits in 30–40 s. Every turn is
  still animated, counted and verified (DECISIONS 11).
- Touch gestures were checked only by hand-reading the code paths, not by automated touch events.

## Time and iterations

- Wall clock: started 08:38 UTC, finished about 09:55 UTC on 2026-12-10, so **about 1 h 17 min**.
  The two film renders took ~22 min of that, running in parallel.
- **Fix iterations: 12** (each logged in PROGRESS.md):
  1. A test-script stack overflow.
  2. Human solver 961/1000 → 1000/1000.
  3. Stage invariant vs simplifier.
  4. Playwright import.
  5. Headless GL driver warnings.
  6. Pass 0 framing/floor.
  7. Reflection leak.
  8. Pass 1, six UI fixes.
  9. The film read-back bug (scramble applied twice to the logic copy) plus light sweep/orbit/caption fixes.
  10. Floor banding.
  11. Pass 2: outro overlap, mobile badge, film length.
  12. Temp video files accidentally committed → untracked and ignored.
