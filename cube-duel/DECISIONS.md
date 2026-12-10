# DECISIONS (ambiguities resolved autonomously)

1. **Folder.** The repository root already contains an unrelated app (Easel: its own `src/`, `tests/`,
   `index.html`, `package.json`). To avoid clobbering it, CUBE DUEL lives in `cube-duel/`; all paths in
   the brief (`dist/index.html`, `out/*.mp4`, `REPORT.md`, `src/`, `tests/`) are relative to that folder.
2. **Slices/rotations with fixed centres.** The cubie model keeps fixed centres; slice moves and
   rotations update a whole-cube orientation frame (M = R L' x', E = U D' y', S = F' B z). The
   54-facelet view is the physical view. Solvers see the centre-relative state; before a solve the app
   re-grips the cube (animated rotation) when the scramble left it rotated.
3. **Simplification** is applied within each human stage (never across a stage boundary) so the stage
   captions stay truthful: every stage ends exactly at its milestone.
4. **"20-move position"**: the fixed 20-turn sequence `F U' F2 D' B U R' F' L D' R' U' L U B' D2 R' F U2 D2`.
   We report what both solvers do on it; we make no claim about its optimal distance.
5. **Machine budget.** The app keeps improving for 1.5 s (wall clock). Film renders use a fixed *node*
   budget instead, so both videos (and re-renders) get the identical solution. The browser stress-test
   button uses a shorter budget (configurable) so 1000 solves finish in minutes; `tests/stress.js` uses the
   full 1.5 s budget across worker threads.
6. **Human last layer** is solved with yellow conceptually on top (the cube is "flipped" after the first
   two layers, as beginners do); algorithms are shown in that frame and translated to actual face turns.
7. **Three.js** r160 (0.160.0) from cdnjs. Addons (OrbitControls, RoomEnvironment, RoundedBoxGeometry)
   are not on cdnjs as modules, so orbit control, the procedural environment and rounded geometry are
   written by hand.
8. **Timer semantics.** Each cube's timer shows playback time of its own solve on screen (it starts with
   the solve and stops on the last move). The scoreboard also shows the real compute time of each solver.
9. **Headless capture flags.** Playwright's headless Chromium (SwiftShader) prints "GL Driver Message … GPU
   stall due to ReadPixels" even on a blank WebGL page. All captures run with `--use-angle=vulkan`, which
   uses the same software device without that driver warning, so "zero console warnings" holds for our code.
10. **Fonts.** No font files are shipped (no asset files). The stacks are system grotesk
    (`Inter, ui-sans-serif, system-ui, … Arial, sans-serif`) and mono (`"JetBrains Mono", ui-monospace,
    SF Mono, Menlo, Consolas, monospace`); whichever is installed is used.
11. **Film length.** The shot list targets about 33 s: a 4.5 s title, then a race whose playback speed ramps
    up, then a pull-out for the scoreboard. The human solve is sped up through the middle so the whole duel
    fits in 30–40 s. Every turn is still rendered and counted, and the tickers show every move.
