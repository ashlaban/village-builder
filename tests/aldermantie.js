// @suite fast
// VB-2148: the alderman's tie-break reads the custom by its numeric index. A custom's question carries its dimension as the index in
// Customs.DIMS; a tied vote with nothing in force goes to the alderman, who takes of the tied options the one his own attitude holds
// highest. A constructed state, no simulation.
const assert = require('assert');
const VB = require('../src/load.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const Customs = VB['sim/customs'];
const { ask } = VB['sim/decisions'];

const map = Array.from({ length: 10 }, () => '..............');
const st = tinyState(tinyWorld(map), [{ at: [3, 5], farms: 3 }], { seed: 7 });
const v = st.villages[0];
const holder = st.households[st.farmsteads[v.farmsteads[0]].household].holder;
v.alderman = holder;

const d = Customs.IDX.heirCount;
const o = Customs.OFF[d],
  n = Customs.NOPT[d];
assert.ok(n >= 2, 'the dimension has at least two options');
// the alderman leans to the last option; the tie is between the first two options, with nothing in force
const att = st.pawns[holder].att;
for (let j = 0; j < n; j++) att[o + j] = j === n - 1 ? 0.9 : 0.1;
const support = Array.from({ length: n }, () => 0);
support[0] = 1;
support[1] = 1;
const need = support.map(() => 0);
const chosen = ask(st, { kind: 'custom', body: v.id, dim: d, current: null, options: n, support, need });
assert.strictEqual(chosen, 0, 'a tie between the first two, with the alderman leaning to neither, goes to the first');

// now lean to the second of the tied options: he picks it
for (let j = 0; j < n; j++) att[o + j] = j === 1 ? 0.9 : 0.1;
const chosen2 = ask(st, { kind: 'custom', body: v.id, dim: d, current: null, options: n, support, need });
assert.strictEqual(chosen2, 1, 'a tie with the alderman leaning to the second option picks the second');

console.log('aldermantie: ok');
