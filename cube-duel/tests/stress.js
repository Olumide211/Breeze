// Stress test: N random-state scrambles through both solvers, in parallel worker threads.
// Usage: node tests/stress.js [N=1000] [budgetMs=1500] [seed=20261210]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { writeFileSync, mkdirSync } from 'node:fs';
import { buildTables } from '../src/solver-kociemba.js';
import { runStressChunk, summarize } from '../src/stress-core.js';

if (isMainThread) {
  const N = +(process.argv[2] || 1000), budget = +(process.argv[3] || 1500), seed = +(process.argv[4] || 20261210);
  const W = Math.max(1, Math.min(availableParallelism(), 8));
  console.log(`Stress test: ${N} random states, machine budget ${budget} ms, ${W} threads, seed ${seed}`);
  const t0 = Date.now();
  let done = 0;
  const parts = await Promise.all(Array.from({ length: W }, (_, w) => new Promise((res, rej) => {
    const from = Math.floor((N * w) / W), to = Math.floor((N * (w + 1)) / W);
    const wk = new Worker(new URL(import.meta.url), { workerData: { seed, from, to, budget } });
    wk.on('message', (m) => {
      if (m.tick) { done++; if (done % 50 === 0) console.log(`  ${done}/${N}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`); }
      if (m.rows) res(m.rows);
    });
    wk.on('error', rej);
  })));
  const rows = parts.flat().sort((a, b) => a.i - b.i);
  const s = summarize(rows);
  s.wallClockS = +((Date.now() - t0) / 1000).toFixed(1); s.budgetMs = budget; s.seed = seed; s.threads = W;
  mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../out/stress-node.json', import.meta.url), JSON.stringify({ summary: s, rows }, null, 1));
  console.log(JSON.stringify(s, null, 2));
  const pass = s.machine.pass === N && s.human.pass === N;
  console.log(pass ? `STRESS PASS ${N}/${N} both solvers` : 'STRESS FAIL');
  process.exit(pass ? 0 : 1);
} else {
  const { seed, from, to, budget } = workerData;
  const T = buildTables();
  const rows = runStressChunk(T, seed, from, to, budget, () => parentPort.postMessage({ tick: 1 }));
  parentPort.postMessage({ rows });
}
