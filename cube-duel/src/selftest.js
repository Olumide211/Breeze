// selftest.js — identity tests for the state engine. Run live in the browser on load (the
// "STATE ENGINE OK" badge) and from tests/state.test.js in Node. Pure logic, no DOM.

import { CubeState, FACE_MOVES, parseMoves, invertMoves, SOLVED_FACELETS } from './cube-state.js';
import { geometricPerm } from './geometry.js';

function permute(str, src) {
  let s = '';
  for (let j = 0; j < 54; j++) s += str[src[j]];
  return s;
}

/** Small deterministic PRNG so self-tests are reproducible. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ALL_TOKENS = [];
for (const f of 'URFDLBMESxyz') ALL_TOKENS.push(f, f + '2', f + "'");

/**
 * Returns [{name, pass, detail}]. `scale` (0..1) shrinks the random-sequence counts for the
 * live browser badge; Node tests use scale 1.
 */
export function runSelfTests(scale = 1) {
  const results = [];
  const check = (name, fn) => {
    try {
      const r = fn();
      results.push({ name, pass: r === true, detail: r === true ? '' : String(r) });
    } catch (e) {
      results.push({ name, pass: false, detail: e.message });
    }
  };

  check('every move x4 = identity', () => {
    for (const f of 'URFDLBMESxyz') {
      const c = new CubeState().apply(`${f} ${f} ${f} ${f}`);
      if (c.facelets() !== SOLVED_FACELETS) return `${f}x4 failed`;
    }
    return true;
  });

  check("(R U R' U') x6 = identity", () =>
    new CubeState().apply("R U R' U' ".repeat(6)).facelets() === SOLVED_FACELETS);

  check('Sune x6 = identity', () =>
    new CubeState().apply("R U R' U R U2 R' ".repeat(6)).facelets() === SOLVED_FACELETS);

  check('move + inverse = identity (18 moves)', () => {
    for (const m of FACE_MOVES) {
      const c = new CubeState().apply(m).apply(invertMoves(m));
      if (c.facelets() !== SOLVED_FACELETS) return `${m} failed`;
    }
    return true;
  });

  check('cubie tables match geometric permutations', () => {
    const r = rng(7);
    for (let n = 0; n < Math.max(5, Math.round(50 * scale)); n++) {
      const c = new CubeState();
      for (let k = 0; k < 25; k++) c.apply(ALL_TOKENS[Math.floor(r() * ALL_TOKENS.length)]);
      for (const t of ALL_TOKENS) {
        const m = parseMoves(t)[0];
        const expect = permute(c.facelets(), geometricPerm(m.face, m.turns));
        const got = c.clone().applyMove(m).facelets();
        if (expect !== got) return `${t} disagrees with geometry`;
      }
    }
    return true;
  });

  const nSeq = Math.max(50, Math.round(10000 * scale));
  check(`${nSeq} random sequences + inverse = solved`, () => {
    const r = rng(42);
    for (let n = 0; n < nSeq; n++) {
      const len = 1 + Math.floor(r() * 40);
      const seq = [];
      for (let k = 0; k < len; k++) seq.push(ALL_TOKENS[Math.floor(r() * ALL_TOKENS.length)]);
      const c = new CubeState().apply(seq).apply(invertMoves(seq.join(' ')));
      if (c.facelets() !== SOLVED_FACELETS) return `sequence #${n} "${seq.join(' ')}" failed`;
    }
    return true;
  });

  const nRt = Math.max(20, Math.round(1000 * scale));
  check(`facelet <-> cubie round-trip (${nRt} states)`, () => {
    const r = rng(99);
    for (let n = 0; n < nRt; n++) {
      const c = new CubeState();
      for (let k = 0; k < 30; k++) c.apply(FACE_MOVES[Math.floor(r() * 18)]);
      const f = c.facelets();
      const back = CubeState.fromFacelets(f);
      if (back.facelets() !== f) return `round-trip #${n} lost information`;
      for (let i = 0; i < 8; i++) if (back.cp[i] !== c.cp[i] || back.co[i] !== c.co[i]) return 'corner mismatch';
      for (let i = 0; i < 12; i++) if (back.ep[i] !== c.ep[i] || back.eo[i] !== c.eo[i]) return 'edge mismatch';
    }
    return true;
  });

  check('superflip round-trips', () => {
    const sf = "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2";
    const c = new CubeState().apply(sf);
    for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 1) return 'not a superflip';
    for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return 'corners disturbed';
    const back = CubeState.fromFacelets(c.facelets());
    if (back.facelets() !== c.facelets()) return 'round-trip failed';
    return back.clone().apply(invertMoves(sf)).isSolved() === true || 'inverse failed';
  });

  check('slices and rotations keep centres consistent', () => {
    const c = new CubeState().apply('M2 E2 S2');
    if (!c.isStandardOrientation()) return 'checkerboard should end in standard orientation';
    const f = c.facelets();
    // checkerboard: every face alternates with its opposite colour
    for (let i = 0; i < 6; i++) for (let k = 0; k < 9; k++) {
      const want = k % 2 === 0 ? 'URFDLB'[i] : 'DLBURF'[i];
      if (f[9 * i + k] !== want) return 'checkerboard pattern wrong';
    }
    return true;
  });

  return results;
}
