// scramble.js — seeded RNG, WCA-style random-state scrambles and quick 25-move scrambles.

import { CubeState, permParity, invertMoves } from './cube-state.js';

/** mulberry32 PRNG: deterministic for a given seed (used for the film). */
export function makeRng(seed = Date.now()) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** A uniformly random, solvable cubie state. */
export function randomState(rng = Math.random) {
  const c = new CubeState();
  c.cp = Uint8Array.from(shuffle([0, 1, 2, 3, 4, 5, 6, 7], rng));
  c.ep = Uint8Array.from(shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], rng));
  if (permParity(c.cp) !== permParity(c.ep)) { const t = c.ep[10]; c.ep[10] = c.ep[11]; c.ep[11] = t; }
  let tw = 0, fl = 0;
  for (let i = 0; i < 7; i++) { c.co[i] = Math.floor(rng() * 3); tw += c.co[i]; }
  c.co[7] = (3 - (tw % 3)) % 3;
  for (let i = 0; i < 11; i++) { c.eo[i] = Math.floor(rng() * 2); fl += c.eo[i]; }
  c.eo[11] = fl & 1;
  return c;
}

/**
 * Random-state scramble (WCA style): pick a random valid state, solve it with the machine solver,
 * and invert the solution. `solveFn(state) -> string[]` is injected so this stays table-agnostic.
 */
export function randomStateScramble(solveFn, rng = Math.random) {
  const s = randomState(rng);
  const sol = solveFn(s);
  return { state: s, moves: invertMoves(sol.join(' ')) };
}

const OPP = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };

/** Quick n-move scramble: no same-face repeats and no redundant opposite-face triples (R L R). */
export function quickScramble(n = 25, rng = Math.random) {
  const faces = 'URFDLB', suff = ['', "'", '2'];
  const out = [];
  while (out.length < n) {
    const f = faces[Math.floor(rng() * 6)];
    const a = out[out.length - 1]?.[0], b = out[out.length - 2]?.[0];
    if (f === a) continue;
    if (f === b && OPP[f] === a) continue;
    out.push(f + suff[Math.floor(rng() * 3)]);
  }
  return out;
}
