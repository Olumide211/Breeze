# PROGRESS

| Time (UTC) | Step | Result / fix |
|---|---|---|
| 08:38 | Start. Repo already holds an unrelated app (Easel) at the root → project lives in `cube-duel/` | see DECISIONS.md |
| 08:45 | PLAN.md written; esbuild + three@0.160.0 installed (dev only; three for offline Playwright routing) | ok |
| 08:55 | geometry.js + cube-state.js + selftest.js | all 9 identity checks passed first run (incl. geometric cross-check of cubie tables) |
| 09:05 | solver-kociemba.js | tables 0.96 s in Node; first random solves 19–21 moves. Fix: test script used Math.max(...1M array) → stack overflow (test bug, not solver) |
| 09:15 | solver-human.js first run | **961/1000 failed**: orient-corner stage checked the corner after a single R' D' R D (the corner leaves the slot after one trigger). Fix: apply the trigger in pairs; white-corner stage repeats the trigger while the corner is in/below its slot. → 1000/1000 |
| 09:25 | tests (35) | 1 fail: stage invariant after "Middle Layer Edges" broken because the simplifier merged a move across a stage boundary. Fix: simplify per stage. → 35/35 |
