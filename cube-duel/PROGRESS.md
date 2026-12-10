# PROGRESS

| Time (UTC) | Step | Result / fix |
|---|---|---|
| 08:38 | Start. Repo already holds an unrelated app (Easel) at the root → project lives in `cube-duel/` | see DECISIONS.md |
| 08:45 | PLAN.md written; esbuild + three@0.160.0 installed (dev only; three for offline Playwright routing) | ok |
| 08:55 | geometry.js + cube-state.js + selftest.js | all 9 identity checks passed first run (incl. geometric cross-check of cubie tables) |
| 09:05 | solver-kociemba.js | tables 0.96 s in Node; first random solves 19–21 moves. Fix: test script used Math.max(...1M array) → stack overflow (test bug, not solver) |
| 09:15 | solver-human.js first run | **961/1000 failed**: orient-corner stage checked the corner after a single R' D' R D (the corner leaves the slot after one trigger). Fix: apply the trigger in pairs; white-corner stage repeats the trigger while the corner is in/below its slot. → 1000/1000 |
| 09:25 | tests (35) | 1 fail: stage invariant after "Middle Layer Edges" broken because the simplifier merged a move across a stage boundary. Fix: simplify per stage. → 35/35 |
| 09:33 | tests/stress.js 1000 states, 1.5 s budget, 4 threads | **1000/1000 both**; machine mean 19.74 / max 22; human mean 163.1 |
| 09:45 | render + UI + worker + build.js | first build 96 KB |
| 09:50 | first Playwright smoke | worked first time. Console showed 4× "GL Driver Message … GPU stall due to ReadPixels". Reproduced on a blank WebGL page → headless SwiftShader compositor, not app code. Tried 13 flag combos; `--use-angle=vulkan` (same SwiftShader device) emits none → used for all captures |
| 09:55 | screenshot critique **pass 0** (smoke) | cube far too large; reflection ~40% strong; lit grey floor with a visible hard seam between the two viewports; caption text awkward. Fix: fit-to-slot camera distance, darker rougher floor, floor alpha fades to 0 |
| 10:00 | pass 0b | the mirrored cube leaked past the floor disc (unattenuated). Fix: shader-side reflection fade (uMirror uniform patched into the cube materials, fades with depth below the floor, premultiplied alpha → transparent) |
| 10:10 | **critique pass 1** (shots/pass1, 1440×900 + 390×844) | (1) VERIFIED badge sat on the cube's face → moved below the cube; (2) scoreboard overlapped captions → captions hide while it shows, close button; (3) mobile title wrapped "CUBE / DUEL" → nowrap + smaller badges; (4) table-progress label showed code names ("sliceMove") → human labels with sizes; (5) cube small on mobile → larger fit in portrait; (6) faint banding rings on the floor → dithering on floor/shadow/AO |
| 10:25 | pass-1 film frames | **BUG found by render read-back**: film shows "render ✗ 38 differ" — the film loads the solution while the scramble is still animating and those scramble turns were applied to the logic copy a second time. Fix: only solve moves advance the player's logic copy. Also: opening light sweep washed out greens (55→16), orbit drifted ~40° by the end (capped at 0.3 rad, eased), scoreboard overlapped the human caption (captions fade out in the outro) |
| 10:35 | floor banding rings | isolated by toggling AO / shadow / reflection: rings persisted → the floor's 8-bit alpha texture. Replaced by an analytic, dithered falloff in the floor shader → rings gone (checked with auto-contrast crops) |
| 10:45 | **critique pass 2** (shots/pass2) | read-back now `render ✓` in both film aspects and both viewports; drift test 10,000 turns, grid error 2.2e-16; paint rejections all correct; console 0. Found: (1) landscape film outro — scoreboard covered both VERIFIED badges → bigger pull-out + badges lift to 62%; (2) mobile badge too large for the 390 px slot → smaller in portrait; (3) film race ended at 29.5 s (< 30 s minimum) → human tail lengthened, film ≈ 33 s |
| 10:55 | final MP4 renders started (landscape + portrait in parallel, fixed 1/60 s timestep) | ~0.5 s per frame in headless SwiftShader |
