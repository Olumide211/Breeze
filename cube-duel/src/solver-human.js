// solver-human.js — beginner layer-by-layer method, the way a person solves. Pure logic, no DOM.
//
// The cube is held white-up / green-front for the first two stages (white cross and corners on U),
// then conceptually flipped so yellow is on top for the last five stages. Algorithms are written in
// that person's frame ("canonical" frame) and translated to actual face turns through a rotation
// frame, so the output contains face turns only. Every emitted move is tagged with its stage, the
// algorithm name, and the canonical algorithm text. Every loop is capped; hitting a cap throws.

import { CubeState, parseMoves, moveToString, wrongStickers } from './cube-state.js';
import { FACELET_GEO, FACE_NORMAL, moveQuarterTurns, rotateVec } from './geometry.js';

export const STAGES = [
  'White Cross', 'White Corners', 'Middle Layer Edges', 'Yellow Cross',
  'Yellow Edges', 'Position Yellow Corners', 'Orient Yellow Corners',
];

export const ALGS = {
  cornerTrigger: "R' D' R D",
  cornerPop: "R' D' R",
  rightInsert: "U R U' R' U' F' U F",
  leftInsert: "U' L' U L U F U' F'",
  yellowCross: "F R U R' U' F'",
  suneU: "R U R' U R U2 R' U",
  niklas: "U R U' L' U R' U' L",
};

// ---- vector helpers ------------------------------------------------------------------------------
const V = FACE_NORMAL;
const add = (...vs) => vs.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const neg = (a) => [-a[0], -a[1], -a[2]];
const eq = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function faceOf(v) {
  for (const f of 'URFDLB') if (eq(V[f], v)) return f;
  throw new Error(`not a face vector: ${v}`);
}
const SIDES = ['F', 'R', 'B', 'L'];

/** Map canonical faces to actual faces given where canonical U and F point. */
function makeFrame(up, front) {
  const u = V[up], f = V[front], r = cross(u, f);
  return { U: up, F: front, R: faceOf(r), D: faceOf(neg(u)), L: faceOf(neg(r)), B: faceOf(neg(f)) };
}
/** Translate a canonical algorithm into actual face turns. */
function translate(alg, frame) {
  return parseMoves(alg).map((m) => moveToString({ face: frame[m.face], turns: m.turns }));
}

// ---- piece queries ------------------------------------------------------------------------------
/** All pieces with their position and {colour: normal} stickers, from the facelet view. */
function pieces(state) {
  const f = state.facelets();
  const map = new Map();
  for (let i = 0; i < 54; i++) {
    const { pos, normal } = FACELET_GEO[i];
    const k = pos.join(',');
    if (!map.has(k)) map.set(k, { pos, stickers: {} });
    map.get(k).stickers[f[i]] = normal;
  }
  return map;
}
function locate(state, colours) {
  for (const p of pieces(state).values()) {
    const cs = Object.keys(p.stickers);
    if (cs.length === colours.length && colours.every((c) => cs.includes(c))) return p;
  }
  throw new Error(`piece ${colours.join('')} not found`);
}
function pieceAt(state, pos) {
  return pieces(state).get(pos.join(','));
}
const sim = (state, moves) => state.clone().apply(moves);

/** Number of quarter turns k (0..3) of `face` that carry position `from` to `to`, or -1. */
function turnsToCarry(face, from, to) {
  const g = { U: 1, D: 1, R: 0, L: 0, F: 2, B: 2 }[face];
  for (let k = 0; k < 4; k++) if (eq(rotateVec(from, g, moveQuarterTurns(face, k)), to)) return k;
  return -1;
}
const turnStr = (face, k) => (k === 0 ? [] : [face + (k === 2 ? '2' : k === 3 ? "'" : '')]);

// ---- the solver ---------------------------------------------------------------------------------
class Recorder {
  constructor(state) { this.state = state; this.out = []; this.stage = null; }
  emit(moves, alg, algText) {
    for (const m of moves) {
      this.state.apply(m);
      this.out.push({ move: m, stage: this.stage, alg, algText: algText ?? moves.join(' ') });
    }
  }
}

function capped(name, cap, body) {
  for (let i = 0; i < cap; i++) if (body() === true) return;
  throw new Error(`Human solver iteration cap hit in ${name}`);
}

function whiteCross(R) {
  for (const X of SIDES) {
    const target = add(V.U, V[X]);
    capped(`White Cross (${X})`, 8, () => {
      const p = locate(R.state, ['U', X]);
      if (eq(p.pos, target) && eq(p.stickers.U, V.U)) return true;
      const y = p.pos[1];
      if (y === 1) {
        const S = faceOf(sub(p.pos, V.U));
        R.emit([S + '2'], 'Drop edge to the bottom');
      } else if (y === -1) {
        const under = faceOf(sub(p.pos, V.D));
        if (under !== X) {
          const k = turnsToCarry('D', p.pos, add(V.D, V[X]));
          R.emit(turnStr('D', k), 'Move edge under its centre');
        } else if (eq(p.stickers.U, V.D)) {
          R.emit([X + '2'], 'Flip edge up into the cross');
        } else {
          // White faces sideways: lift it into the middle layer (it is then inserted from there).
          const t = [X, X + "'"].find((m) => sim(R.state, [m]) && locate(sim(R.state, [m]), ['U', X]).pos[1] === 0);
          R.emit([t], 'Lift edge into the middle layer');
        }
      } else {
        // Middle layer: turn the face showing the non-white colour so white comes up,
        // with the U layer pre-turned so the target slot sits above that face.
        const B = faceOf(p.stickers[X]);
        const k = turnsToCarry('U', target, add(V.U, V[B]));
        const pre = turnStr('U', k);
        const t = [B, B + "'"].find((m) => {
          const q = locate(sim(R.state, [...pre, m]), ['U', X]);
          return eq(q.pos, add(V.U, V[B])) && eq(q.stickers.U, V.U);
        });
        if (!t) throw new Error('White Cross: no insertion turn found');
        R.emit([...pre, t, ...turnStr('U', (4 - k) % 4)], 'Insert edge from the middle layer');
      }
      return false;
    });
  }
}

function whiteCorners(R) {
  for (const X of SIDES) {
    const fr = makeFrame('U', X); // canonical R is the neighbouring side face
    const Y = fr.R;
    const target = add(V.U, V[X], V[Y]);
    const below = add(V.D, V[X], V[Y]);
    capped(`White Corners (${X}${Y})`, 14, () => {
      const p = locate(R.state, ['U', X, Y]);
      if (eq(p.pos, target) && eq(p.stickers.U, V.U)) return true;
      if (eq(p.pos, target) || eq(p.pos, below)) {
        // In its slot (twisted) or right below it: repeat the trigger until it is solved.
        R.emit(translate(ALGS.cornerTrigger, fr), 'Corner trigger', ALGS.cornerTrigger);
      } else if (p.pos[1] === 1) {
        // In the wrong top slot: pop it down with R' D' R from that slot's perspective.
        const faces = SIDES.filter((s) => { const v = V[s]; return v[0] === p.pos[0] && v[0] !== 0 || v[2] === p.pos[2] && v[2] !== 0; });
        const A = faces.find((s) => faces.includes(makeFrame('U', s).R));
        R.emit(translate(ALGS.cornerPop, makeFrame('U', A)), 'Take corner out', ALGS.cornerPop);
      } else {
        R.emit(turnStr('D', turnsToCarry('D', p.pos, below)), 'Move corner under its slot');
      }
      return false;
    });
  }
}

function middleEdges(R) {
  for (const X of SIDES) {
    const Y = makeFrame('U', X).R;
    const target = add(V[X], V[Y]);
    capped(`Middle Layer (${X}${Y})`, 10, () => {
      const p = locate(R.state, [X, Y]);
      if (eq(p.pos, target) && eq(p.stickers[X], V[X])) return true;
      if (p.pos[1] === 0) {
        // In a middle slot but wrong: pop it out with the right-insert algorithm.
        const faces = SIDES.filter((s) => { const v = V[s]; return (v[0] !== 0 && v[0] === p.pos[0]) || (v[2] !== 0 && v[2] === p.pos[2]); });
        const A = faces.find((s) => faces.includes(makeFrame('D', s).R));
        R.emit(translate(ALGS.rightInsert, makeFrame('D', A)), 'Pop edge out of the middle layer', ALGS.rightInsert);
      } else if (p.pos[1] === -1) {
        const side = Object.keys(p.stickers).find((c) => !eq(p.stickers[c], V.D));
        const top = Object.keys(p.stickers).find((c) => c !== side);
        const aligned = add(V.D, V[side]);
        if (!eq(p.pos, aligned)) {
          R.emit(turnStr('D', turnsToCarry('D', p.pos, aligned)), 'Align edge with its centre');
        } else {
          const fr = makeFrame('D', side);
          if (fr.R === top) R.emit(translate(ALGS.rightInsert, fr), 'Right insert', ALGS.rightInsert);
          else if (fr.L === top) R.emit(translate(ALGS.leftInsert, fr), 'Left insert', ALGS.leftInsert);
          else throw new Error('Middle layer: edge colours do not match neighbouring centres');
        }
      } else throw new Error('Middle layer edge found in the white layer');
      return false;
    });
  }
}

/** Side faces whose yellow-layer edge has yellow facing down (canonical "up"). */
function orientedYellowEdges(state) {
  return SIDES.filter((X) => eq(pieceAt(state, add(V.D, V[X])).stickers.D || [9, 9, 9], V.D));
}

function yellowCross(R) {
  capped('Yellow Cross', 6, () => {
    const o = orientedYellowEdges(R.state);
    if (o.length === 4) return true;
    if (o.length % 2) throw new Error('Yellow Cross: odd number of oriented edges (invalid cube)');
    let front = 'F', name = 'Yellow cross from the dot';
    if (o.length === 2) {
      for (const F0 of SIDES) {
        const fr = makeFrame('D', F0);
        if (o.includes(fr.L) && o.includes(fr.R)) { front = F0; name = 'Yellow cross from the line'; break; }
        if (o.includes(fr.B) && o.includes(fr.L)) { front = F0; name = 'Yellow cross from the L-shape'; break; }
      }
    }
    R.emit(translate(ALGS.yellowCross, makeFrame('D', front)), name, ALGS.yellowCross);
    return false;
  });
}

function matchedYellowEdges(state) {
  return SIDES.filter((X) => {
    const p = pieceAt(state, add(V.D, V[X]));
    return Object.keys(p.stickers).some((c) => c !== 'D' && eq(p.stickers[c], V[X]) && c === X);
  });
}

function yellowEdges(R) {
  capped('Yellow Edges', 8, () => {
    for (let k = 0; k < 4; k++) {
      if (matchedYellowEdges(sim(R.state, turnStr('D', k))).length === 4) {
        R.emit(turnStr('D', k), 'Align yellow edges');
        return true;
      }
    }
    for (let k = 0; k < 4; k++) {
      const s = sim(R.state, turnStr('D', k));
      const m = matchedYellowEdges(s);
      for (const F0 of SIDES) {
        const fr = makeFrame('D', F0);
        if (m.includes(fr.B) && m.includes(fr.R)) {
          R.emit(turnStr('D', k), 'Match two yellow edges');
          R.emit(translate(ALGS.suneU, fr), 'Swap yellow edges (Sune + U)', ALGS.suneU);
          return false;
        }
      }
    }
    R.emit(translate(ALGS.suneU, makeFrame('D', 'F')), 'Swap yellow edges (Sune + U)', ALGS.suneU);
    return false;
  });
}

function cornerPositioned(state, pos) {
  const p = pieceAt(state, pos);
  const want = ['D', ...SIDES.filter((s) => { const v = V[s]; return (v[0] !== 0 && v[0] === pos[0]) || (v[2] !== 0 && v[2] === pos[2]); })];
  const have = Object.keys(p.stickers);
  return want.every((c) => have.includes(c));
}

function positionYellowCorners(R) {
  capped('Position Yellow Corners', 6, () => {
    const frames = SIDES.map((F0) => makeFrame('D', F0));
    const urf = (fr) => add(V[fr.U], V[fr.F], V[fr.R]);
    const good = frames.filter((fr) => cornerPositioned(R.state, urf(fr)));
    if (good.length === 4) return true;
    const fr = good.length ? good[0] : frames[0];
    R.emit(translate(ALGS.niklas, fr), good.length ? 'Cycle corners (Niklas)' : 'Cycle corners from anywhere (Niklas)', ALGS.niklas);
    return false;
  });
}

function orientYellowCorners(R) {
  const fr = makeFrame('D', 'F');
  const urfPos = add(V[fr.U], V[fr.F], V[fr.R]);
  const topTurn = translate('U', fr)[0];
  const unoriented = () => SIDES.map((F0) => makeFrame('D', F0))
    .filter((f) => !eq(pieceAt(R.state, add(V[f.U], V[f.F], V[f.R])).stickers.D, V.D)).length;
  capped('Orient Yellow Corners', 6, () => {
    if (unoriented() === 0) return true;
    // bring an unoriented corner to the front-right-top position by turning the top layer only
    capped('Orient Yellow Corners (find)', 4, () => {
      if (!eq(pieceAt(R.state, urfPos).stickers.D, V.D)) return true;
      R.emit([topTurn], 'Next corner (turn top layer)', 'U');
      return false;
    });
    // (R' D' R D) x2 keeps the corner in place and twists it; repeat 1 or 2 times.
    capped('Orient Yellow Corners (twist)', 3, () => {
      if (eq(pieceAt(R.state, urfPos).stickers.D, V.D)) return true;
      const twice = translate(ALGS.cornerTrigger + ' ' + ALGS.cornerTrigger, fr);
      R.emit(twice, "Twist corner: (R' D' R D) x2", ALGS.cornerTrigger + ' ×2');
      return false;
    });
    return false;
  });
  for (let k = 0; k < 4; k++) {
    if (sim(R.state, turnStr('D', k)).isSolved()) { R.emit(turnStr('D', k), 'Align the last layer'); return; }
  }
  throw new Error('Orient Yellow Corners: cube not solved after orienting');
}

/**
 * Merge adjacent turns of the same face: R R -> R2, R R' -> nothing, R R R R -> nothing.
 * Tags (stage/alg) of the first move of a merged pair are kept. Applied per stage.
 */
export function simplify(list) {
  const stack = [];
  for (const item of list) {
    const m = parseMoves(item.move)[0];
    const top = stack[stack.length - 1];
    if (top && top.face === m.face) {
      const t = (top.turns + m.turns) % 4;
      if (t === 0) stack.pop();
      else { top.turns = t; top.move = moveToString({ face: m.face, turns: t }); }
    } else stack.push({ ...item, face: m.face, turns: m.turns });
  }
  return stack.map(({ face, turns, ...rest }) => rest);
}

/**
 * Solve. Returns { moves: [{move, stage, alg, algText}], stageCounts: {stage: n}, length, timeMs }.
 */
export function solveHuman(state) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const R = new Recorder(state.normalized());
  const steps = [whiteCross, whiteCorners, middleEdges, yellowCross, yellowEdges, positionYellowCorners, orientYellowCorners];
  steps.forEach((fn, i) => { R.stage = STAGES[i]; fn(R); });
  if (!R.state.isSolved()) throw new Error('Human solver finished but the cube is not solved');
  // Simplify within each stage, so every stage still ends exactly at its milestone.
  const moves = STAGES.flatMap((st) => simplify(R.out.filter((m) => m.stage === st)));
  // Independent re-check of the simplified list.
  const check = state.normalized().apply(moves.map((m) => m.move));
  if (wrongStickers(check) !== 0) throw new Error('Human solver simplification broke the solution');
  const stageCounts = Object.fromEntries(STAGES.map((s) => [s, 0]));
  for (const m of moves) stageCounts[m.stage]++;
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { moves, stageCounts, length: moves.length, timeMs: t1 - t0 };
}

export const _test = { makeFrame, translate };
void CubeState;
