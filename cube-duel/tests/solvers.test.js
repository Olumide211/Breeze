// Solver tests: coordinates, hard states, stage invariants, simplifier.
import { test, assert } from './harness.js';
import { CubeState, FACE_MOVES, wrongStickers } from '../src/cube-state.js';
import { buildTables, solve, tablesLookValid, _internals as K, getTwist, getFlip, getSlice, getCPerm, getEPerm, getSPerm } from '../src/solver-kociemba.js';
import { solveHuman, simplify, STAGES } from '../src/solver-human.js';
import { HARD_STATES } from '../src/hard-states.js';
import { makeRng, randomState } from '../src/scramble.js';

console.log('Solvers');
let T;
test('build Kociemba tables', () => {
  const t0 = Date.now();
  T = buildTables();
  assert(tablesLookValid(T), 'tables invalid');
  console.log(`        tables built in ${Date.now() - t0} ms`);
});

test('coordinate get/set round-trips (twist, flip, slice, cperm, eperm, sperm)', () => {
  const c = new CubeState();
  for (let i = 0; i < 2187; i++) { K.setTwist(c, i); assert(getTwist(c) === i, 'twist ' + i); }
  for (let i = 0; i < 2048; i++) { K.setFlip(c, i); assert(getFlip(c) === i, 'flip ' + i); }
  for (let i = 0; i < 495; i++) { K.setSlice(c, i); assert(getSlice(c) === i, 'slice ' + i); }
  for (let i = 0; i < 40320; i += 7) { K.setCPerm(c, i); assert(getCPerm(c) === i, 'cperm ' + i); }
  for (let i = 0; i < 40320; i += 7) { K.setEPerm(c, i); assert(getEPerm(c) === i, 'eperm ' + i); }
  for (let i = 0; i < 24; i++) { K.setSPerm(c, i); assert(getSPerm(c) === i, 'sperm ' + i); }
});

for (const h of HARD_STATES) {
  test(`hard state: ${h.name}`, () => {
    const s = new CubeState().apply(h.moves);
    const m = solve(T, s, { budgetMs: 1500 });
    assert(wrongStickers(s.normalized().apply(m.moves)) === 0, 'machine failed');
    const hu = solveHuman(s);
    assert(wrongStickers(s.normalized().apply(hu.moves.map((x) => x.move))) === 0, 'human failed');
    console.log(`        machine ${m.length} moves, human ${hu.length} moves`);
    if (h.name === 'solved') assert(m.length === 0 && hu.length === 0, 'solved must take 0 moves');
  });
}

test('human stages hold their invariants after each stage (200 random states)', () => {
  const rng = makeRng(5);
  const solvedAfter = {
    'White Cross': (f) => [1, 3, 5, 7].every((k) => f[k] === 'U') && f[19] === 'F' && f[10] === 'R' && f[46] === 'B' && f[37] === 'L',
    'White Corners': (f) => f.slice(0, 9) === 'UUUUUUUUU' && f.slice(9, 12) === 'RRR' && f.slice(18, 21) === 'FFF',
    'Middle Layer Edges': (f) => f.slice(9, 15) === 'RRRRRR' && f.slice(18, 24) === 'FFFFFF' && f.slice(36, 42) === 'LLLLLL' && f.slice(45, 51) === 'BBBBBB',
    'Yellow Cross': (f) => [28, 30, 32, 34].every((k) => f[k] === 'D'),
    'Yellow Edges': (f) => f[25] === 'F' && f[16] === 'R' && f[52] === 'B' && f[43] === 'L',
    'Position Yellow Corners': () => true,
    'Orient Yellow Corners': (f) => f === 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB',
  };
  for (let n = 0; n < 200; n++) {
    const s = randomState(rng);
    const r = solveHuman(s);
    const c = s.normalized();
    for (const st of STAGES) {
      for (const m of r.moves.filter((x) => x.stage === st)) c.apply(m.move);
      assert(solvedAfter[st](c.facelets()), `stage ${st} invariant broken on state #${n}`);
    }
  }
});

test('simplifier: R R -> R2, R R\' -> nothing, R4 -> nothing', () => {
  const tag = (ms) => ms.map((m) => ({ move: m, stage: 's', alg: 'a' }));
  const s = (ms) => simplify(tag(ms)).map((x) => x.move).join(' ');
  assert(s(['R', 'R']) === 'R2', s(['R', 'R']));
  assert(s(['R', "R'"]) === '', s(['R', "R'"]));
  assert(s(['R', 'R', 'R', 'R']) === '');
  assert(s(['U', 'R', "R'", 'U']) === 'U2');
  assert(s(['R2', 'R']) === "R'");
});

test('machine solver: 100 random states, all verified, mean <= 22, max <= 30', () => {
  const rng = makeRng(11);
  let sum = 0, max = 0;
  for (let n = 0; n < 100; n++) {
    const s = randomState(rng);
    const r = solve(T, s, { budgetMs: 300 });
    assert(r.length === r.moves.length && wrongStickers(s.normalized().apply(r.moves)) === 0, 'not solved');
    sum += r.length; max = Math.max(max, r.length);
  }
  console.log(`        mean ${(sum / 100).toFixed(2)}, max ${max} (300 ms budget)`);
  assert(sum / 100 <= 22 && max <= 30);
});

test('deterministic node budget gives identical solutions', () => {
  const s = randomState(makeRng(3));
  const a = solve(T, s, { budgetMs: 1e9, maxNodes: 2e6 }).moves.join(' ');
  const b = solve(T, s, { budgetMs: 1e9, maxNodes: 2e6 }).moves.join(' ');
  assert(a === b, `${a} vs ${b}`);
});

void FACE_MOVES;
