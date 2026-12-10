// validate.js — checks a painted (or pasted) 54-sticker cube and explains problems in plain English.
// Input: 54-char facelet string in URFDLB order using colour letters W Y G B R O or face letters.

import { CubeState, CORNER_FACELET, EDGE_FACELET, CORNER_COLOR, EDGE_COLOR, permParity } from './cube-state.js';

export const COLOUR_NAME = { U: 'white', R: 'red', F: 'green', D: 'yellow', L: 'orange', B: 'blue' };
const FROM_COLOUR = { W: 'U', R: 'R', G: 'F', Y: 'D', O: 'L', B: 'B' };

/** Convert "WWW...GGG" colour notation to face letters (pass-through for face letters). */
export function toFaceLetters(str, colourNotation = false) {
  if (!colourNotation) return str;
  return str.split('').map((c) => FROM_COLOUR[c] || c).join('');
}

/**
 * Validate a facelet string. Returns { ok: true, state } or { ok: false, errors: [...] }.
 * Each error is { code, message } with a plain-English message.
 */
export function validateFacelets(str) {
  const errors = [];
  const err = (code, message) => errors.push({ code, message });
  if (typeof str !== 'string' || str.length !== 54) {
    err('length', 'A cube needs exactly 54 stickers.');
    return { ok: false, errors };
  }
  const blanks = [...str].filter((c) => !'URFDLB'.includes(c)).length;
  if (blanks) {
    err('blank', `${blanks} sticker${blanks > 1 ? 's are' : ' is'} not painted yet.`);
    return { ok: false, errors };
  }
  // 1. colour counts
  const counts = {};
  for (const c of str) counts[c] = (counts[c] || 0) + 1;
  const bad = Object.keys(COLOUR_NAME).filter((c) => (counts[c] || 0) !== 9);
  if (bad.length) {
    err('count', 'Every colour must appear exactly 9 times: ' +
      bad.map((c) => `${COLOUR_NAME[c]} has ${counts[c] || 0}`).join(', ') + '.');
    return { ok: false, errors };
  }
  // 2. centre scheme
  const centres = [4, 13, 22, 31, 40, 49].map((i) => str[i]).join('');
  if (centres !== 'URFDLB') {
    err('centres', `The centres are wrong (${[...centres].map((c) => COLOUR_NAME[c]).join(', ')}). ` +
      'Hold the cube white on top and green in front: right is red, left orange, back blue, bottom yellow.');
    return { ok: false, errors };
  }
  // 3. every piece is a real piece, and each appears exactly once
  const cornerSeen = new Array(8).fill(0), edgeSeen = new Array(12).fill(0);
  let twist = 0, flip = 0;
  const cp = [], ep = [];
  for (let i = 0; i < 8; i++) {
    const cols = CORNER_FACELET[i].map((k) => str[k]);
    const ori = cols.findIndex((c) => c === 'U' || c === 'D');
    const j = ori < 0 ? -1 : CORNER_COLOR.findIndex((cc) => cc[1] === cols[(ori + 1) % 3] && cc[2] === cols[(ori + 2) % 3]);
    if (j < 0) {
      err('piece', `The corner with ${cols.map((c) => COLOUR_NAME[c]).join('/')} does not exist on a real cube (check those three stickers).`);
      continue;
    }
    cornerSeen[j]++; cp.push(j); twist += ori;
  }
  for (let i = 0; i < 12; i++) {
    const cols = EDGE_FACELET[i].map((k) => str[k]);
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === cols[0] && ec[1] === cols[1]);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === cols[1] && ec[1] === cols[0]); o = 1; }
    if (j < 0) {
      err('piece', `The edge with ${cols.map((c) => COLOUR_NAME[c]).join('/')} does not exist on a real cube.`);
      continue;
    }
    edgeSeen[j]++; ep.push(j); flip += o;
  }
  if (errors.length) return { ok: false, errors };
  const dupC = cornerSeen.map((n, j) => (n > 1 ? CORNER_COLOR[j] : null)).filter(Boolean);
  const dupE = edgeSeen.map((n, j) => (n > 1 ? EDGE_COLOR[j] : null)).filter(Boolean);
  for (const d of dupC) err('duplicate', `There are two ${d.map((c) => COLOUR_NAME[c]).join('/')} corners.`);
  for (const d of dupE) err('duplicate', `There are two ${d.map((c) => COLOUR_NAME[c]).join('/')} edges.`);
  if (errors.length) return { ok: false, errors };
  // 4. invariants
  if (twist % 3 !== 0) {
    err('twist', 'One corner is twisted: this cube was reassembled wrong (corner twist does not add up). Twist one corner back.');
  }
  if (flip % 2 !== 0) {
    err('flip', 'One edge is flipped: this cube was reassembled wrong (edge flip does not add up). Flip one edge back.');
  }
  if (permParity(cp) !== permParity(ep)) {
    err('parity', 'Two pieces are swapped: a single swap like this cannot happen by turning. Swap two edges (or two corners) back.');
  }
  if (errors.length) return { ok: false, errors };
  const state = CubeState.fromFacelets(str);
  return { ok: true, errors: [], state };
}
