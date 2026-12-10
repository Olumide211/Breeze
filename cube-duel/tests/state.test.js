// State-engine tests: identities, random sequences, facelet round-trips, superflip, parser.
import { test, assert } from './harness.js';
import { runSelfTests } from '../src/selftest.js';
import { parseMoves, CubeState, SOLVED_FACELETS } from '../src/cube-state.js';

console.log('State engine');
const t0 = Date.now();
const self = runSelfTests(1);
console.log(`  (self-test suite ran in ${Date.now() - t0} ms)`);
for (const r of self) test(r.name, () => { if (!r.pass) throw new Error(r.detail); });

test('parser tolerates spacing, primes, parentheses and run-together moves', () => {
  const a = parseMoves("  R   U   R'   U' ").map((m) => m.face + m.turns).join(',');
  const b = parseMoves("RUR'U'").map((m) => m.face + m.turns).join(',');
  const c = parseMoves("(R U R’ U’)").map((m) => m.face + m.turns).join(',');
  assert(a === 'R1,U1,R3,U3' && a === b && b === c, `${a} | ${b} | ${c}`);
  assert(parseMoves("R2'")[0].turns === 2, "R2' should parse as a half turn");
  assert(parseMoves('').length === 0);
});
test('parser rejects bad tokens with a clear error', () => {
  for (const bad of ['R Q U', 'R3', 'U++', "R''", 'Rw', '2R']) {
    let msg = null;
    try { parseMoves(bad); } catch (e) { msg = e.message; }
    assert(msg && /Bad token/.test(msg), `"${bad}" should be rejected, got ${msg}`);
  }
});
test('solved state is solved; one move is not', () => {
  assert(new CubeState().isSolved() && new CubeState().facelets() === SOLVED_FACELETS);
  assert(!new CubeState().apply('R').isSolved());
});
test("x y z rotations leave the cube solved but re-oriented", () => {
  const c = new CubeState().apply('x y');
  assert(c.isSolved() && !c.isStandardOrientation());
  assert(c.facelets() !== SOLVED_FACELETS, 'physical view should be rotated');
});
