// geometry.js — the single source of truth for where every facelet lives in 3D.
// Facelets are numbered in the Kociemba convention: U1..U9, R1..R9, F1..F9, D1..D9, L1..L9, B1..B9.
// Coordinates: x to the right, y up, z towards the viewer (front). Cubie centres are in {-1,0,1}^3.

export const FACES = ['U', 'R', 'F', 'D', 'L', 'B'];

/** Outward unit normal of each face. */
export const FACE_NORMAL = {
  U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1],
  D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1],
};

/** Position (cubie centre) of facelet `idx` (0..53) and its outward normal. */
function faceletGeometry(idx) {
  const f = FACES[Math.floor(idx / 9)];
  const k = idx % 9, r = Math.floor(k / 3), c = k % 3;
  let p;
  switch (f) {
    case 'U': p = [c - 1, 1, r - 1]; break;
    case 'R': p = [1, 1 - r, 1 - c]; break;
    case 'F': p = [c - 1, 1 - r, 1]; break;
    case 'D': p = [c - 1, -1, 1 - r]; break;
    case 'L': p = [-1, 1 - r, c - 1]; break;
    case 'B': p = [1 - c, 1 - r, -1]; break;
  }
  return { pos: p, normal: FACE_NORMAL[f].slice(), face: f };
}

export const FACELET_GEO = Array.from({ length: 54 }, (_, i) => faceletGeometry(i));

const key = (p, n) => `${p[0]},${p[1]},${p[2]}|${n[0]},${n[1]},${n[2]}`;
const GEO_INDEX = new Map(FACELET_GEO.map((g, i) => [key(g.pos, g.normal), i]));

/** Facelet index for a (position, normal) pair, or -1. Used by the render read-back. */
export function faceletAt(pos, normal) {
  const v = GEO_INDEX.get(key(pos, normal));
  return v === undefined ? -1 : v;
}

/** Rotate integer vector v by quarter turns `q` (1 = 90° counter-clockwise looking from +axis). */
export function rotateVec(v, axis, q) {
  let [x, y, z] = v;
  q = ((q % 4) + 4) % 4;
  for (let i = 0; i < q; i++) {
    if (axis === 0) [y, z] = [-z, y];
    else if (axis === 1) [z, x] = [-x, z];
    else [x, y] = [-y, x];
  }
  return [x, y, z];
}

/**
 * Geometric definition of every move, independent of the cubie tables.
 * axis: 0=x,1=y,2=z; sign: outward direction of the turning face; layers: which coordinate values turn.
 * A clockwise turn (viewed from outside the face) is a -90° rotation about the outward normal.
 */
export const MOVE_GEO = {
  U: { axis: 1, sign: 1, layers: [1] },
  D: { axis: 1, sign: -1, layers: [-1] },
  R: { axis: 0, sign: 1, layers: [1] },
  L: { axis: 0, sign: -1, layers: [-1] },
  F: { axis: 2, sign: 1, layers: [1] },
  B: { axis: 2, sign: -1, layers: [-1] },
  M: { axis: 0, sign: -1, layers: [0] },   // follows L
  E: { axis: 1, sign: -1, layers: [0] },   // follows D
  S: { axis: 2, sign: 1, layers: [0] },    // follows F
  x: { axis: 0, sign: 1, layers: [-1, 0, 1] }, // follows R
  y: { axis: 1, sign: 1, layers: [-1, 0, 1] }, // follows U
  z: { axis: 2, sign: 1, layers: [-1, 0, 1] }, // follows F
};

/** Quarter-turn count (about +axis) for `turns` clockwise turns of move `m`. */
export function moveQuarterTurns(m, turns) {
  const g = MOVE_GEO[m];
  return -turns * g.sign;
}

/**
 * 54-permutation for a move: result[j] = i means the sticker at i moves to j
 * (i.e. newFacelets[j] = oldFacelets[result[j]]).
 */
export function geometricPerm(m, turns = 1) {
  const g = MOVE_GEO[m];
  const q = moveQuarterTurns(m, turns);
  const src = new Array(54);
  for (let i = 0; i < 54; i++) {
    const { pos, normal } = FACELET_GEO[i];
    if (g.layers.includes(pos[g.axis])) {
      const j = faceletAt(rotateVec(pos, g.axis, q), rotateVec(normal, g.axis, q));
      src[j] = i;
    } else src[i] = i;
  }
  return src;
}
