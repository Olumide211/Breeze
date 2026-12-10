# CUBE DUEL — Plan

## Architecture
```
src/cube-state.js      pure cubie model (cp/co/ep/eo) + 24-orientation frame, 54-facelet view, notation parser
src/geometry.js        facelet <-> (position, normal) table shared by logic, solver and renderer read-back
src/solver-kociemba.js two-phase IDA* (coords, move tables, pruning tables in typed arrays) — no DOM
src/solver-human.js    beginner layer-by-layer, 7 stages, named algorithms, iteration caps, simplifier
src/scramble.js        seeded RNG, random-state scramble, quick-25 scramble
src/validate.js        facelet-string validation with plain-English errors (paint mode)
src/selftest.js        identity tests run live in the browser ("STATE ENGINE OK" badge) and in node
src/worker.js          Web Worker: builds/caches tables (IndexedDB), solves, stress test
src/render/*           scene (lights, env, floor, reflection), cubies, animation (pivot + snap), camera, audio
src/ui/*               controls, captions, ticker, scoreboard, paint, film director
src/main.js            app wiring
build.js               esbuild bundle -> inline into dist/index.html (Three.js r160 from cdnjs)
tools/shoot.js         Playwright screenshots + console capture
tools/film.js          deterministic frame capture + offline audio + ffmpeg encode
```

## Data structures
* Cubie state: `cp` Uint8Array(8), `co`(8), `ep`(12), `eo`(12), Kociemba ordering (URF..DRB, UR..BR).
  Moves are multiplication by the 6 basic face cubies (`s = s * m`).
* Orientation frame `src[54]`: physical facelet j shows logical facelet `src[j]`. Rotations x y z and
  slices (M = R L' x', E = U D' y', S = F' B z) update the frame, so the cubie model keeps fixed centres
  while the 54-facelet view stays physically correct. Solvers solve the centre-relative cubie state.
* Facelets: 54-char string, URFDLB, colour letters = home face letters (U white, R red, F green, D yellow,
  L orange, B blue).
* Geometry table: every facelet has an integer position (-1..1)^3 and outward normal; every move is also
  derived geometrically as a 54-permutation — tests cross-check the hand-written cubie tables against it.

## Solvers
* Human: geometric piece queries on the facelet view; per-piece case logic exactly like a beginner
  (cross edges via D-layer/middle-layer/U-layer cases; corners via R' D' R D; middle edges via the
  right/left insert algorithms; yellow cross F R U R' U' F'; Sune+U for edges; Niklas for corner
  positions; R' D' R D for corner orientation). Last layer algorithms are written in a "yellow-up"
  canonical frame and translated to actual faces through a frame (rotation) map. Each emitted move is
  tagged {stage, algName, algText}. Iteration caps throw.
* Machine: Kociemba two-phase. Phase 1 coords twist(2187) flip(2048) slice(495); pruning tables
  twist×slice and flip×slice (Int8). Phase 2 coords cornerPerm(40320) udEdgePerm(40320) slicePerm(24);
  pruning cornerPerm×slicePerm and udEdgePerm×slicePerm. BFS with forward/backward switching.
  Iterative deepening over phase-1 length, phase 2 bounded by best-so-far; stops on a time (or, for the
  deterministic film, node) budget.

## Verification
Node tests (plain node): identities, 10k random sequences, facelet round-trips, superflip, geometric
cross-check, solver hard states, validation rejects. Stress test 1000 random states through both
solvers (worker_threads). In the browser: live self-test badge, logic verification of every solution,
render read-back comparing sticker world normals/colours with the logic facelets, 10,000-turn drift test.
