// @suite integration
// A house may not close the only way past a cliff (sim/hex cutsOff; world/cliffs): no step crosses a cliff, so tiles side by side with one
// between them are apart, and a house on the one tile that joins them would shut one off.
const assert = require('assert');
const VB = require('../src/load.js'),
  { cutsOff } = VB['sim/hex'],
  { walkable } = VB['sim/walking'];
const { island } = require('./lib/probe.js');
const w = island(7),
  walk = walkable(w),
  none = () => false,
  shut = (j) => j < 0 || !walk(j),
  nbs = (t) => [0, 1, 2, 3, 4, 5].map((k) => w.nb[t * 6 + k]);
w.cliff = new Uint8Array(w.N); // flat ground, but for the cliffs laid here
// a tile with open ground two steps out on every side
let t = 0;
while (![t, ...nbs(t)].every((i) => !shut(i) && nbs(i).every((j) => !shut(j)))) t++;
assert.strictEqual(cutsOff(w, t, shut, none), false, 'on open ground a house closes no way');
// cliffs round its neighbour n, but for the side towards t: t is the only way there
const n = nbs(t)[0];
for (let k = 0; k < 6; k++) {
  const j = w.nb[n * 6 + k];
  if (j === t) continue;
  w.cliff[n] |= 1 << k;
  w.cliff[j] |= 1 << nbs(j).indexOf(n);
}
assert.strictEqual(
  cutsOff(w, t, shut, none),
  true,
  'a house on the only way past the cliff shuts the land behind it off',
);
// one side open again: the way goes round the house
const k = [0, 1, 2, 3, 4, 5].find((q) => w.nb[n * 6 + q] !== t && !nbs(t).includes(w.nb[n * 6 + q]));
w.cliff[n] &= ~(1 << k);
w.cliff[w.nb[n * 6 + k]] &= ~(1 << nbs(w.nb[n * 6 + k]).indexOf(n));
assert.strictEqual(cutsOff(w, t, shut, none), false, 'with another way past the cliff a house closes none');
console.log('cliffway OK');
