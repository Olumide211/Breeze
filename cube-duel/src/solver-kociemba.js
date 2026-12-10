// solver-kociemba.js — Kociemba's two-phase algorithm, written from scratch. Pure logic, no DOM.
//
// Phase 1: IDA* from any state into G1 = <U, D, R2, L2, F2, B2>, using the coordinates
//          twist (corner orientation, 2187), flip (edge orientation, 2048) and slice (positions of
//          the 4 UD-slice edges, C(12,4) = 495). Heuristic: max of twist×slice and flip×slice tables.
// Phase 2: IDA* inside G1 to solved, using cornerPerm (8! = 40320), udEdgePerm (8! = 40320) and
//          slicePerm (4! = 24). Heuristic: max of cornerPerm×slicePerm and udEdgePerm×slicePerm.
// All move and pruning tables are typed arrays built at runtime (≈6 MB total).

import { CubeState, BASIC_MOVES, FACE_MOVES, wrongStickers } from './cube-state.js';

const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495;
const N_CPERM = 40320, N_EPERM = 40320, N_SPERM = 24;
const N_MOVE = 18;
// Moves allowed in phase 2 (indices into FACE_MOVES): U U2 U' R2 F2 D D2 D' L2 B2
const P2_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IS_P2_MOVE = new Uint8Array(18);
for (const m of P2_MOVES) IS_P2_MOVE[m] = 1;

// ---- combinatorics ----------------------------------------------------------------------------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function cnk(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return Math.round(r);
}
/** Lehmer rank of a permutation of 0..n-1 (values given as an array-like). */
function permRank(p, n) {
  let r = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) s++;
    r += s * FACT[n - 1 - i];
  }
  return r;
}
function permUnrank(r, n) {
  const avail = Array.from({ length: n }, (_, i) => i), p = new Array(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i], k = Math.floor(r / f);
    r -= k * f;
    p[i] = avail.splice(k, 1)[0];
  }
  return p;
}

// ---- coordinates on a CubeState -------------------------------------------------------------
export function getTwist(c) { let t = 0; for (let i = 0; i < 7; i++) t = 3 * t + c.co[i]; return t; }
function setTwist(c, t) {
  let s = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = t % 3; s += c.co[i]; t = Math.floor(t / 3); }
  c.co[7] = (3 - (s % 3)) % 3;
}
export function getFlip(c) { let f = 0; for (let i = 0; i < 11; i++) f = 2 * f + c.eo[i]; return f; }
function setFlip(c, f) {
  let s = 0;
  for (let i = 10; i >= 0; i--) { c.eo[i] = f & 1; s += c.eo[i]; f >>= 1; }
  c.eo[11] = s & 1;
}
/** Which 4 of the 12 positions hold UD-slice edges (FR FL BL BR = 8..11). 0 when they are home. */
export function getSlice(c) {
  let a = 0, x = 0;
  for (let j = 11; j >= 0; j--) if (c.ep[j] >= 8) { a += cnk(11 - j, x + 1); x++; }
  return a;
}
function setSlice(c, idx) {
  const slice = [8, 9, 10, 11], other = [0, 1, 2, 3, 4, 5, 6, 7];
  let a = idx, x = 4;
  c.ep.fill(255);
  for (let j = 0; j < 12; j++) {
    if (x > 0 && a - cnk(11 - j, x) >= 0) { c.ep[j] = slice[4 - x]; a -= cnk(11 - j, x); x--; }
  }
  let y = 0;
  for (let j = 0; j < 12; j++) if (c.ep[j] === 255) c.ep[j] = other[y++];
}
export function getCPerm(c) { return permRank(c.cp, 8); }
function setCPerm(c, r) { c.cp.set(permUnrank(r, 8)); }
export function getEPerm(c) { return permRank(c.ep, 8); }  // only meaningful in G1 (ep[0..7] < 8)
function setEPerm(c, r) { c.ep.set(permUnrank(r, 8)); c.ep[8] = 8; c.ep[9] = 9; c.ep[10] = 10; c.ep[11] = 11; }
export function getSPerm(c) { return permRank([c.ep[8] - 8, c.ep[9] - 8, c.ep[10] - 8, c.ep[11] - 8], 4); }
function setSPerm(c, r) { const p = permUnrank(r, 4); for (let i = 0; i < 4; i++) c.ep[8 + i] = 8 + p[i]; }

// The 18 move cubies (quarter, half, inverse of each face).
const MOVE_CUBIES = FACE_MOVES.map((m) => new CubeState().apply(m));

// ---- tables ------------------------------------------------------------------------------------
export const TABLE_SIZES = {
  twistMove: N_TWIST * N_MOVE, flipMove: N_FLIP * N_MOVE, sliceMove: N_SLICE * N_MOVE,
  cpermMove: N_CPERM * N_MOVE, epermMove: N_EPERM * N_MOVE, spermMove: N_SPERM * N_MOVE,
  pruneTwistSlice: N_TWIST * N_SLICE, pruneFlipSlice: N_FLIP * N_SLICE,
  pruneCPermSPerm: N_CPERM * N_SPERM, pruneEPermSPerm: N_EPERM * N_SPERM,
};

function buildMoveTable(n, set, get, moves = null, fresh = () => new CubeState()) {
  const t = new Uint16Array(n * N_MOVE);
  const c = fresh();
  for (let i = 0; i < n; i++) {
    for (let m = 0; m < N_MOVE; m++) {
      if (moves && !moves[m]) continue;
      set(c, i);
      // apply move cubie: multiply (only the relevant arrays matter for the coordinate)
      c.multiply(MOVE_CUBIES[m]);
      t[i * N_MOVE + m] = get(c);
    }
  }
  return t;
}

/**
 * Breadth-first fill of a pruning table over coordinate pair (a, b), index a*nb + b.
 * Forward BFS until the table is half full, then backward search (visit unfilled entries and look
 * for a neighbour at the current depth), which is much faster for the last, largest layers.
 */
function buildPruneFast(na, nb, moveA, moveB, moves, onStep) {
  const n = na * nb;
  const t = new Int8Array(n).fill(-1);
  t[0] = 0;
  let done = 1, depth = 0;
  while (done < n) {
    const backward = done > n / 2;
    let added = 0;
    if (!backward) {
      for (let i = 0; i < n; i++) {
        if (t[i] !== depth) continue;
        const a = (i / nb) | 0, b = i - a * nb;
        for (let k = 0; k < moves.length; k++) {
          const m = moves[k];
          const j = moveA[a * N_MOVE + m] * nb + moveB[b * N_MOVE + m];
          if (t[j] === -1) { t[j] = depth + 1; added++; }
        }
      }
    } else {
      for (let i = 0; i < n; i++) {
        if (t[i] !== -1) continue;
        const a = (i / nb) | 0, b = i - a * nb;
        for (let k = 0; k < moves.length; k++) {
          const m = moves[k];
          const j = moveA[a * N_MOVE + m] * nb + moveB[b * N_MOVE + m];
          if (t[j] === depth) { t[i] = depth + 1; added++; break; }
        }
      }
    }
    done += added;
    depth++;
    if (onStep) onStep(done / n);
    if (added === 0) throw new Error('pruning table BFS stalled — unreachable entries');
  }
  return t;
}

const ALL_MOVES = Array.from({ length: 18 }, (_, i) => i);
const P2_MASK = Array.from({ length: 18 }, (_, i) => !!IS_P2_MOVE[i]);

/**
 * Build every table. `progress(fraction, label)` is called along the way (used for the
 * "building tables… N%" UI). Returns a plain object of typed arrays (transferable / cacheable).
 */
export function buildTables(progress = () => {}) {
  const T = {};
  // Rough cost weights so the progress bar moves evenly.
  const steps = [
    ['twistMove', 3, () => buildMoveTable(N_TWIST, setTwist, getTwist)],
    ['flipMove', 3, () => buildMoveTable(N_FLIP, setFlip, getFlip)],
    ['sliceMove', 1, () => buildMoveTable(N_SLICE, setSlice, getSlice)],
    ['cpermMove', 14, () => buildMoveTable(N_CPERM, setCPerm, getCPerm, P2_MASK)],
    ['epermMove', 14, () => buildMoveTable(N_EPERM, setEPerm, getEPerm, P2_MASK)],
    ['spermMove', 1, () => buildMoveTable(N_SPERM, setSPerm, getSPerm, P2_MASK, () => { const c = new CubeState(); return c; })],
    ['pruneTwistSlice', 16, (cb) => buildPruneFast(N_TWIST, N_SLICE, T.twistMove, T.sliceMove, ALL_MOVES, cb)],
    ['pruneFlipSlice', 16, (cb) => buildPruneFast(N_FLIP, N_SLICE, T.flipMove, T.sliceMove, ALL_MOVES, cb)],
    ['pruneCPermSPerm', 14, (cb) => buildPruneFast(N_CPERM, N_SPERM, T.cpermMove, T.spermMove, P2_MOVES, cb)],
    ['pruneEPermSPerm', 14, (cb) => buildPruneFast(N_EPERM, N_SPERM, T.epermMove, T.spermMove, P2_MOVES, cb)],
  ];
  const total = steps.reduce((s, x) => s + x[1], 0);
  let acc = 0;
  for (const [name, w, fn] of steps) {
    progress(acc / total, name);
    T[name] = fn((f) => progress((acc + w * f) / total, name));
    acc += w;
  }
  progress(1, 'done');
  return T;
}

/** Sanity check that a table object (e.g. loaded from IndexedDB) is complete. */
export function tablesLookValid(T) {
  if (!T) return false;
  for (const [k, n] of Object.entries(TABLE_SIZES)) if (!T[k] || T[k].length !== n) return false;
  return T.pruneTwistSlice[0] === 0 && T.pruneEPermSPerm[0] === 0;
}

// ---- search ------------------------------------------------------------------------------------
const FACE_OF = Array.from({ length: 18 }, (_, m) => (m / 3) | 0);

/** Can move m follow a move on face `lastFace`? (no same face; opposite faces in one order only) */
function allowedAfter(lastFace, m) {
  if (lastFace < 0) return true;
  const f = FACE_OF[m];
  if (f === lastFace) return false;
  if (f === lastFace - 3) return false; // U after D, R after L, F after B are redundant orderings
  return true;
}

/**
 * Solve a CubeState (centre-relative cubie state).
 * options: { budgetMs = 1500, maxNodes = Infinity, maxLength = 30, now = Date.now }
 *  - Keeps improving until the time budget (or node budget, for deterministic film renders) runs
 *    out, or until no shorter solution can exist for the remaining phase-1 depths.
 * Returns { moves: string[], length, timeMs, nodes, firstSolutionMs, improvements }.
 */
export function solve(T, state, options = {}) {
  const budgetMs = options.budgetMs ?? 1500;
  const maxNodes = options.maxNodes ?? Infinity;
  const now = options.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const t0 = now();
  const cube = state.normalized();
  if (!cube.isValid()) throw new Error('Cube state is not solvable');

  const { twistMove, flipMove, sliceMove, cpermMove, epermMove, spermMove,
    pruneTwistSlice, pruneFlipSlice, pruneCPermSPerm, pruneEPermSPerm } = T;

  if (cube.isSolved()) return { moves: [], phase1Length: 0, length: 0, timeMs: now() - t0, nodes: 0, firstSolutionMs: 0, improvements: 0 };

  let bestP1 = 0, best = null, bestLen = (options.maxLength ?? 30) + 1;
  let nodes = 0, stop = false, firstSolutionMs = null, improvements = 0;
  const p1 = new Int8Array(32), p2 = new Int8Array(32);

  const timeUp = () => {
    if ((nodes & 1023) === 0 && now() - t0 > budgetMs) stop = true;
    if (nodes > maxNodes) stop = true;
    return stop;
  };

  // Phase 2 IDA*: returns true when a solution of exactly `depth` more moves was found.
  function search2(cp, ep, sp, depth, n, lastFace) {
    if (depth === 0) return cp === 0 && ep === 0 && sp === 0;
    for (let k = 0; k < P2_MOVES.length; k++) {
      const m = P2_MOVES[k];
      if (!allowedAfter(lastFace, m)) continue;
      nodes++;
      const cp1 = cpermMove[cp * 18 + m], ep1 = epermMove[ep * 18 + m], sp1 = spermMove[sp * 18 + m];
      const h = Math.max(pruneCPermSPerm[cp1 * 24 + sp1], pruneEPermSPerm[ep1 * 24 + sp1]);
      if (h >= depth) continue;
      p2[n] = m;
      if (search2(cp1, ep1, sp1, depth - 1, n + 1, FACE_OF[m])) return true;
    }
    return false;
  }

  function enterPhase2(len1) {
    // Rebuild the cube after the phase-1 moves to read the phase-2 coordinates.
    const c = cube.clone();
    for (let i = 0; i < len1; i++) c.multiply(MOVE_CUBIES[p1[i]]);
    const cp = getCPerm(c), ep = getEPerm(c), sp = getSPerm(c);
    const h = Math.max(pruneCPermSPerm[cp * 24 + sp], pruneEPermSPerm[ep * 24 + sp]);
    const lastFace = len1 > 0 ? FACE_OF[p1[len1 - 1]] : -1;
    const maxD2 = bestLen - 1 - len1;
    for (let d2 = h; d2 <= maxD2; d2++) {
      if (d2 === 0 ? (cp === 0 && ep === 0 && sp === 0) : search2(cp, ep, sp, d2, 0, lastFace)) {
        const moves = [];
        for (let i = 0; i < len1; i++) moves.push(FACE_MOVES[p1[i]]);
        for (let i = 0; i < d2; i++) moves.push(FACE_MOVES[p2[i]]);
        best = moves; bestLen = moves.length; bestP1 = len1; improvements++;
        if (firstSolutionMs === null) firstSolutionMs = now() - t0;
        return;
      }
      if (timeUp()) return;
    }
  }

  function search1(tw, fl, sl, depth, n, lastFace) {
    if (depth === 0) {
      // Must end on a quarter turn of R, L, F or B (otherwise a shorter phase 1 exists).
      if (tw === 0 && fl === 0 && sl === 0 && (n === 0 || !IS_P2_MOVE[p1[n - 1]])) enterPhase2(n);
      return;
    }
    for (let m = 0; m < 18; m++) {
      if (!allowedAfter(lastFace, m)) continue;
      nodes++;
      if (timeUp()) return;
      const tw1 = twistMove[tw * 18 + m], fl1 = flipMove[fl * 18 + m], sl1 = sliceMove[sl * 18 + m];
      const h = Math.max(pruneTwistSlice[tw1 * 495 + sl1], pruneFlipSlice[fl1 * 495 + sl1]);
      if (h > depth - 1) continue;
      p1[n] = m;
      search1(tw1, fl1, sl1, depth - 1, n + 1, FACE_OF[m]);
      if (stop) return;
    }
  }

  const tw = getTwist(cube), fl = getFlip(cube), sl = getSlice(cube);
  const h0 = Math.max(pruneTwistSlice[tw * 495 + sl], pruneFlipSlice[fl * 495 + sl]);
  for (let d1 = h0; d1 < bestLen && !stop; d1++) {
    search1(tw, fl, sl, d1, 0, -1);
  }
  if (!best) throw new Error(`Machine solver found no solution within budget (${nodes} nodes)`);
  // Final self-check (cheap): the solution must solve the cube.
  const check = cube.clone().apply(best);
  if (wrongStickers(check) !== 0) throw new Error('Machine solver produced a wrong solution');
  return { moves: best, phase1Length: bestP1, length: best.length, timeMs: now() - t0, nodes, firstSolutionMs, improvements };
}

// Exposed for tests.
export const _internals = { setTwist, setFlip, setSlice, setCPerm, setEPerm, setSPerm, permRank, permUnrank, N_TWIST, N_FLIP, N_SLICE };
