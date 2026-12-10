import { test, assert } from './harness.js';
import { quickScramble, makeRng, randomState } from '../src/scramble.js';

console.log('Scrambles');
const OPP = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };
test('quick scramble: 25 moves, no same-face repeats, no X Y X opposite triples (1000 scrambles)', () => {
  const rng = makeRng(9);
  for (let n = 0; n < 1000; n++) {
    const s = quickScramble(25, rng);
    assert(s.length === 25);
    for (let i = 1; i < s.length; i++) {
      assert(s[i][0] !== s[i - 1][0], 'repeat ' + s.join(' '));
      if (i > 1) assert(!(s[i][0] === s[i - 2][0] && OPP[s[i][0]] === s[i - 1][0]), 'triple ' + s.join(' '));
    }
  }
});
test('seeded scrambles are deterministic', () => {
  assert(quickScramble(25, makeRng(2026)).join(' ') === quickScramble(25, makeRng(2026)).join(' '));
});
test('random states are always valid (10000)', () => {
  const rng = makeRng(4);
  for (let n = 0; n < 10000; n++) assert(randomState(rng).isValid());
});
