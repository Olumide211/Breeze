// cube-state.js — pure logic, no DOM.
// Cubie model (Kociemba ordering) with fixed centres, plus a whole-cube orientation frame so that
// slice moves (M E S) and rotations (x y z) are representable while the cubie model keeps its
// centres fixed. Exposes a 54-facelet view in the URFDLB facelet-string convention.

import { FACES, geometricPerm } from './geometry.js';

// ---- piece tables ---------------------------------------------------------------------------
// Corners: URF UFL ULB UBR DFR DLF DBL DRB.  Edges: UR UF UL UB DR DF DL DB FR FL BL BR.
export const CORNER_NAMES = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
export const EDGE_NAMES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// Facelet indices of each corner/edge position, starting with the U/D sticker (or F/B for slice edges).
export const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
export const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
// Colour (home face letter) of each corner/edge piece, in the same sticker order.
export const CORNER_COLOR = CORNER_NAMES.map((n) => n.split(''));
export const EDGE_COLOR = EDGE_NAMES.map((n) => n.split(''));

export const SOLVED_FACELETS = FACES.map((f) => f.repeat(9)).join('');

// ---- basic face moves as cubie permutations ("replaced-by" representation) --------------------
const BASIC = {
  U: { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
       ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  R: { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
       ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  F: { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
       ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  D: { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
       ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  L: { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
       ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  B: { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
       ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
};
export const BASIC_MOVES = BASIC;

// The 18 face turns in solver order: U U2 U' R R2 R' F F2 F' D D2 D' L L2 L' B B2 B'.
export const FACE_MOVES = [];
for (const f of FACES) FACE_MOVES.push(f, f + '2', f + "'");

// ---- notation --------------------------------------------------------------------------------
const TOKEN_RE = /^([URFDLBMESxyz])(2|')?$/;

/**
 * Parse notation into tokens {face, turns} (turns 1, 2 or 3). Tolerates any whitespace, commas,
 * parentheses, "2'" and the typographic prime. Throws an Error naming the bad token and position.
 */
export function parseMoves(text) {
  if (Array.isArray(text)) text = text.join(' ');
  const cleaned = String(text).replace(/[’`´′]/g, "'").replace(/[(),;]/g, ' ').trim();
  if (!cleaned) return [];
  // Split "RUR'U'" style input as well as spaced input.
  const raw = cleaned.match(/[^\s]+/g);
  const out = [];
  let pos = 0;
  for (const chunk of raw) {
    const parts = chunk.match(/[A-Za-z][^A-Za-z]*/g) || [chunk];
    if (parts.join('') !== chunk) throw new Error(`Bad token "${chunk}" at move ${pos + 1}`);
    for (let t of parts) {
      pos++;
      if (t.endsWith("2'")) t = t.slice(0, -1); // X2' == X2
      const m = TOKEN_RE.exec(t);
      if (!m) {
        throw new Error(`Bad token "${t}" at move ${pos}: expected one of U D L R F B M E S x y z, optionally followed by ' or 2`);
      }
      out.push({ face: m[1], turns: m[2] === '2' ? 2 : m[2] === "'" ? 3 : 1 });
    }
  }
  return out;
}

export function moveToString(m) {
  return m.face + (m.turns === 2 ? '2' : m.turns === 3 ? "'" : '');
}
export function movesToString(list) {
  return list.map((m) => (typeof m === 'string' ? m : moveToString(m))).join(' ');
}
/** Inverse of a move list (as strings). */
export function invertMoves(list) {
  const ms = typeof list === 'string' ? parseMoves(list) : list.map((m) => (typeof m === 'string' ? parseMoves(m)[0] : m));
  return ms.slice().reverse().map((m) => moveToString({ face: m.face, turns: (4 - m.turns) % 4 }));
}

// ---- orientation frame -----------------------------------------------------------------------
const IDENTITY54 = Array.from({ length: 54 }, (_, i) => i);
const ROT_SRC = {};
for (const r of ['x', 'y', 'z']) ROT_SRC[r] = [null, geometricPerm(r, 1), geometricPerm(r, 2), geometricPerm(r, 3)];

// ---- the state -------------------------------------------------------------------------------
export class CubeState {
  constructor() {
    this.cp = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7]);
    this.co = new Uint8Array(8);
    this.ep = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    this.eo = new Uint8Array(12);
    // frame[j] = logical facelet shown at physical facelet j (identity = standard orientation).
    this.frame = IDENTITY54.slice();
  }

  clone() {
    const c = new CubeState();
    c.cp.set(this.cp); c.co.set(this.co); c.ep.set(this.ep); c.eo.set(this.eo);
    c.frame = this.frame.slice();
    return c;
  }

  /** this = this * b (apply cubie permutation b after the current state). */
  multiply(b) {
    const cp = new Uint8Array(8), co = new Uint8Array(8), ep = new Uint8Array(12), eo = new Uint8Array(12);
    for (let i = 0; i < 8; i++) {
      cp[i] = this.cp[b.cp[i]];
      co[i] = (this.co[b.cp[i]] + b.co[i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      ep[i] = this.ep[b.ep[i]];
      eo[i] = (this.eo[b.ep[i]] + b.eo[i]) % 2;
    }
    this.cp = cp; this.co = co; this.ep = ep; this.eo = eo;
    return this;
  }

  /** Apply a face turn given in the cube's own (centre) frame. */
  applyLogicalFace(face, turns) {
    const b = BASIC[face];
    for (let t = 0; t < turns; t++) this.multiply(b);
  }

  /** Which logical face currently sits at physical face `f`. */
  logicalFaceAt(f) {
    const centre = FACES.indexOf(f) * 9 + 4;
    return FACES[Math.floor(this.frame[centre] / 9)];
  }

  isStandardOrientation() {
    for (let i = 0; i < 54; i++) if (this.frame[i] !== i) return false;
    return true;
  }

  rotate(axis, turns) {
    const s = ROT_SRC[axis][turns];
    const f = this.frame;
    this.frame = s.map((k) => f[k]);
  }

  /** Apply one physical move token {face, turns}. */
  applyMove(m) {
    const { face, turns } = typeof m === 'string' ? parseMoves(m)[0] : m;
    if (turns % 4 === 0) return this;
    switch (face) {
      case 'x': case 'y': case 'z': this.rotate(face, turns); break;
      case 'M': this.applyMove({ face: 'R', turns }).applyMove({ face: 'L', turns: (4 - turns) % 4 }); this.rotate('x', (4 - turns) % 4); break;
      case 'E': this.applyMove({ face: 'U', turns }).applyMove({ face: 'D', turns: (4 - turns) % 4 }); this.rotate('y', (4 - turns) % 4); break;
      case 'S': this.applyMove({ face: 'F', turns: (4 - turns) % 4 }).applyMove({ face: 'B', turns }); this.rotate('z', turns); break;
      default: this.applyLogicalFace(this.logicalFaceAt(face), turns);
    }
    return this;
  }

  /** Apply a sequence (string or array of tokens/strings). */
  apply(seq) {
    const list = typeof seq === 'string' ? parseMoves(seq) : seq.flatMap((m) => (typeof m === 'string' ? parseMoves(m) : [m]));
    for (const m of list) this.applyMove(m);
    return this;
  }

  /** 54-char facelet string relative to the centres (standard orientation, what solvers see). */
  logicalFacelets() {
    const f = new Array(54);
    for (let i = 0; i < 6; i++) f[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++) {
      const j = this.cp[i], ori = this.co[i];
      for (let n = 0; n < 3; n++) f[CORNER_FACELET[i][(n + ori) % 3]] = CORNER_COLOR[j][n];
    }
    for (let i = 0; i < 12; i++) {
      const j = this.ep[i], ori = this.eo[i];
      for (let n = 0; n < 2; n++) f[EDGE_FACELET[i][(n + ori) % 2]] = EDGE_COLOR[j][n];
    }
    return f.join('');
  }

  /** 54-char facelet string as physically seen (includes the whole-cube orientation). */
  facelets() {
    const l = this.logicalFacelets();
    let s = '';
    for (let j = 0; j < 54; j++) s += l[this.frame[j]];
    return s;
  }

  /** Solved in any orientation. */
  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  /** Copy with the orientation frame reset (cube re-gripped white-up, green-front). */
  normalized() {
    const c = this.clone();
    c.frame = IDENTITY54.slice();
    return c;
  }

  equals(o) {
    return this.facelets() === o.facelets();
  }

  /**
   * Build from a 54-char facelet string (standard orientation, centres must be URFDLB).
   * Throws if pieces are not real pieces. Use validate.js for user-facing messages.
   */
  static fromFacelets(str) {
    if (typeof str !== 'string' || str.length !== 54) throw new Error('Facelet string must have 54 characters');
    const c = new CubeState();
    for (let i = 0; i < 6; i++) if (str[9 * i + 4] !== FACES[i]) throw new Error('Centres must be in standard orientation');
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      for (; ori < 3; ori++) { const ch = str[CORNER_FACELET[i][ori]]; if (ch === 'U' || ch === 'D') break; }
      if (ori === 3) throw new Error(`Corner at ${CORNER_NAMES[i]} has no U/D sticker`);
      const c1 = str[CORNER_FACELET[i][(ori + 1) % 3]], c2 = str[CORNER_FACELET[i][(ori + 2) % 3]];
      const j = CORNER_COLOR.findIndex((col) => col[1] === c1 && col[2] === c2);
      if (j < 0) throw new Error(`Corner at ${CORNER_NAMES[i]} is not a real corner`);
      c.cp[i] = j; c.co[i] = ori;
    }
    for (let i = 0; i < 12; i++) {
      const a = str[EDGE_FACELET[i][0]], b = str[EDGE_FACELET[i][1]];
      let found = false;
      for (let j = 0; j < 12; j++) {
        if (EDGE_COLOR[j][0] === a && EDGE_COLOR[j][1] === b) { c.ep[i] = j; c.eo[i] = 0; found = true; break; }
        if (EDGE_COLOR[j][0] === b && EDGE_COLOR[j][1] === a) { c.ep[i] = j; c.eo[i] = 1; found = true; break; }
      }
      if (!found) throw new Error(`Edge at ${EDGE_NAMES[i]} is not a real edge`);
    }
    return c;
  }

  /** Is the cubie state physically reachable (permutations, twist, flip, parity)? */
  isValid() {
    const seenC = new Set(this.cp), seenE = new Set(this.ep);
    if (seenC.size !== 8 || seenE.size !== 12) return false;
    let t = 0, f = 0;
    for (let i = 0; i < 8; i++) t += this.co[i];
    for (let i = 0; i < 12; i++) f += this.eo[i];
    return t % 3 === 0 && f % 2 === 0 && permParity(this.cp) === permParity(this.ep);
  }
}

export function permParity(p) {
  let s = 0;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) s++;
  return s & 1;
}

/** Apply a move sequence to a fresh solved cube. */
export function fromMoves(seq) {
  return new CubeState().apply(seq);
}

/** Number of facelets (of 54) that differ from solved in the standard frame. */
export function wrongStickers(state) {
  const f = state.normalized().logicalFacelets();
  let n = 0;
  for (let i = 0; i < 54; i++) if (f[i] !== SOLVED_FACELETS[i]) n++;
  return n;
}
