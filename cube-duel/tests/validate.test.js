// Paint-mode validation tests: each kind of impossible cube is rejected with a clear message.
import { test, assert } from './harness.js';
import { validateFacelets } from '../src/validate.js';
import { CubeState, SOLVED_FACELETS } from '../src/cube-state.js';
import { quickScramble, makeRng } from '../src/scramble.js';

console.log('Validation');
const swap = (s, i, j) => { const a = s.split(''); [a[i], a[j]] = [a[j], a[i]]; return a.join(''); };
const scrambled = new CubeState().apply(quickScramble(25, makeRng(1))).facelets();

test('accepts solved and scrambled cubes', () => {
  assert(validateFacelets(SOLVED_FACELETS).ok);
  assert(validateFacelets(scrambled).ok);
});
test('rejects a twisted corner', () => {
  // rotate the stickers of the URF corner (8, 9, 20)
  const a = scrambled.split(''); const t = a[8]; a[8] = a[20]; a[20] = a[9]; a[9] = t;
  const r = validateFacelets(a.join(''));
  assert(!r.ok && r.errors[0].code === 'twist', JSON.stringify(r.errors));
  assert(/twisted/.test(r.errors[0].message));
});
test('rejects a flipped edge', () => {
  const r = validateFacelets(swap(scrambled, 5, 10));
  assert(!r.ok && r.errors[0].code === 'flip', JSON.stringify(r.errors));
});
test('rejects a parity swap (two edges swapped)', () => {
  // swap UR and UF edges entirely: stickers 5<->7 and 10<->19
  const r = validateFacelets(swap(swap(SOLVED_FACELETS, 5, 7), 10, 19));
  assert(!r.ok && r.errors[0].code === 'parity', JSON.stringify(r.errors));
});
test('rejects a wrong colour count', () => {
  const r = validateFacelets('U' + SOLVED_FACELETS.slice(1, 9) + 'U' + SOLVED_FACELETS.slice(10));
  assert(!r.ok && r.errors[0].code === 'count', JSON.stringify(r.errors));
  assert(/white has 10/.test(r.errors[0].message) && /red has 8/.test(r.errors[0].message));
});
test('rejects wrong centres', () => {
  const r = validateFacelets(swap(SOLVED_FACELETS, 4, 13));
  assert(!r.ok && r.errors[0].code === 'centres');
});
test('rejects a piece that cannot exist', () => {
  // make URF corner white/red/orange by swapping its green sticker with an orange one (counts stay 9)
  const r = validateFacelets(swap(SOLVED_FACELETS, 20, 36));
  assert(!r.ok && r.errors[0].code === 'piece', JSON.stringify(r.errors));
});
test('rejects blanks', () => {
  const r = validateFacelets('.' + SOLVED_FACELETS.slice(1));
  assert(!r.ok && r.errors[0].code === 'blank');
});
