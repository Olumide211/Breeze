// worker.js — Web Worker: builds (or loads from IndexedDB) the Kociemba tables with progress
// reports, runs both solvers off the main thread, generates random-state scrambles and runs the
// in-browser stress test.

import { buildTables, solve, tablesLookValid } from './solver-kociemba.js';
import { solveHuman } from './solver-human.js';
import { CubeState, invertMoves } from './cube-state.js';
import { makeRng, randomState } from './scramble.js';
import { runStressChunk, summarize } from './stress-core.js';

const DB_NAME = 'cube-duel', STORE = 'tables', KEY = 'kociemba-v1';
let T = null;

function idb() {
  return new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') return rej(new Error('no IndexedDB'));
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function cacheGet() {
  const db = await idb();
  return new Promise((res) => {
    const q = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
    q.onsuccess = () => res(q.result || null);
    q.onerror = () => res(null);
  });
}
async function cachePut(tables) {
  const db = await idb();
  return new Promise((res) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(tables, KEY);
    tx.oncomplete = () => res(true);
    tx.onerror = () => res(false);
  });
}

async function init(useCache) {
  const t0 = performance.now();
  if (useCache) {
    try {
      const c = await cacheGet();
      if (tablesLookValid(c)) {
        T = c;
        postMessage({ type: 'tables', source: 'cache', ms: performance.now() - t0 });
        return;
      }
    } catch { /* fall through to building */ }
  }
  let last = -1;
  T = buildTables((f, label) => {
    const pct = Math.floor(f * 100);
    if (pct !== last) { last = pct; postMessage({ type: 'progress', pct, label }); }
  });
  const ms = performance.now() - t0;
  let cached = false;
  if (useCache) { try { cached = await cachePut(T); } catch { cached = false; } }
  postMessage({ type: 'tables', source: 'built', ms, cached });
}

function stateFrom(facelets) { return CubeState.fromFacelets(facelets); }

onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'init') await init(m.cache !== false);
    else if (m.type === 'solve') {
      const s = stateFrom(m.facelets);
      const h0 = performance.now();
      const human = solveHuman(s);
      const hMs = performance.now() - h0;
      const machine = solve(T, s, { budgetMs: m.budgetMs ?? 1500, maxNodes: m.maxNodes ?? Infinity });
      postMessage({ type: 'solved', id: m.id, human: { ...human, timeMs: hMs }, machine });
    } else if (m.type === 'randomScramble') {
      const rng = makeRng(m.seed ?? (Math.random() * 2 ** 32) >>> 0);
      const s = randomState(rng);
      const sol = solve(T, s, { budgetMs: m.budgetMs ?? 400, maxNodes: m.maxNodes ?? Infinity });
      postMessage({ type: 'scramble', id: m.id, moves: invertMoves(sol.moves.join(' ')), facelets: s.facelets() });
    } else if (m.type === 'generate') {
      // a move sequence that produces the given (painted) state
      const s = stateFrom(m.facelets);
      const sol = solve(T, s, { budgetMs: m.budgetMs ?? 400 });
      postMessage({ type: 'generated', id: m.id, moves: invertMoves(sol.moves.join(' ')) });
    } else if (m.type === 'stress') {
      const rows = runStressChunk(T, m.seed, 0, m.n, m.budgetMs, (row) => {
        postMessage({ type: 'stressRow', i: row.i, mOk: row.mOk, hOk: row.hOk, mMoves: row.mMoves, hMoves: row.hMoves });
      });
      postMessage({ type: 'stressDone', summary: summarize(rows) });
    }
  } catch (err) {
    postMessage({ type: 'error', id: m.id, request: m.type, message: err.message });
  }
};
