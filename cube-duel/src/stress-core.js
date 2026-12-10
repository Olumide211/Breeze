// stress-core.js — shared by tests/stress.js (Node worker_threads) and the browser worker.
import { CubeState, wrongStickers } from './cube-state.js';
import { solve } from './solver-kociemba.js';
import { solveHuman, STAGES } from './solver-human.js';
import { makeRng, randomState } from './scramble.js';

/** Run solves for indices [from, to) of a seeded sequence of random states. */
export function runStressChunk(T, seed, from, to, budgetMs, onEach) {
  const rng = makeRng(seed);
  const rows = [];
  for (let i = 0; i < to; i++) {
    const s = randomState(rng);
    if (i < from) continue;
    const row = { i, facelets: s.facelets() };
    try {
      const m = solve(T, s, { budgetMs });
      row.mMoves = m.length; row.mMs = m.timeMs; row.mFirstMs = m.firstSolutionMs;
      row.mOk = wrongStickers(s.normalized().apply(m.moves)) === 0;
    } catch (e) { row.mOk = false; row.mErr = e.message; }
    try {
      const h = solveHuman(s);
      row.hMoves = h.length; row.hMs = h.timeMs; row.hStages = STAGES.map((st) => h.stageCounts[st]);
      row.hOk = wrongStickers(s.normalized().apply(h.moves.map((x) => x.move))) === 0;
    } catch (e) { row.hOk = false; row.hErr = e.message; }
    rows.push(row);
    if (onEach) onEach(row);
  }
  return rows;
}

const pct = (arr, p) => { const a = arr.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.ceil(p * a.length) - 1)]; };
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

export function summarize(rows) {
  const ok = (k) => rows.filter((r) => r[k]).length;
  const mm = rows.filter((r) => r.mOk), hh = rows.filter((r) => r.hOk);
  const stat = (list, k) => list.length ? {
    mean: +mean(list.map((r) => r[k])).toFixed(2), min: Math.min(...list.map((r) => r[k])),
    max: Math.max(...list.map((r) => r[k])), p95: +pct(list.map((r) => r[k]), 0.95).toFixed(2),
  } : null;
  return {
    n: rows.length,
    machine: { pass: ok('mOk'), moves: stat(mm, 'mMoves'), timeMs: stat(mm, 'mMs'), firstSolutionMs: stat(mm, 'mFirstMs'),
      errors: rows.filter((r) => !r.mOk).map((r) => r.mErr || 'wrong') },
    human: { pass: ok('hOk'), moves: stat(hh, 'hMoves'), timeMs: stat(hh, 'hMs'),
      stageMeans: Object.fromEntries(STAGES.map((st, k) => [st, +mean(hh.map((r) => r.hStages[k])).toFixed(2)])),
      errors: rows.filter((r) => !r.hOk).map((r) => r.hErr || 'wrong') },
  };
}
void CubeState;
