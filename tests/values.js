// @suite fast
// Task values (sim/value; Kim, 4 Dec: design.md, Task values): each first kind's worth is finite and not below 0, read only; a day of
// food counts more the shorter the stores, and a day of warmth counts less than a day of food at the same stores.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const V = VB['sim/value'];
const { tinyWorld } = require('./lib/tiny.js'),
  { canon, sha, kept } = require('./lib/canon.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = Sim.seed(tinyWorld(rows), 7, 'founders');
st.naturalDeaths = false;
let read = 0;
for (let d = 0; d < 30; d++) {
  Sim.advance(st, Sim.DAY);
  for (const hh of st.households) {
    if (hh.dissolved) continue;
    const before = sha(canon(kept(st))),
      vals = V.values(st, hh);
    assert.strictEqual(sha(canon(kept(st))), before, 'read only');
    for (const [k, w] of Object.entries(vals)) {
      assert.ok(Number.isFinite(w.days) && w.days >= 0, `${k}: days ${w.days}`);
      assert.ok(Number.isFinite(w.perHour) && w.perHour >= 0, `${k}: perHour ${w.perHour}`);
    }
    read++;
  }
}
assert.ok(read > 0, 'some household read');
// scarcity: 10 rations are worth more days to a household whose stores are emptied
const hh = st.households.find((h) => !h.dissolved);
const full = V.foodDays(st, hh, 10);

hh.flour = 0;
hh.larder = [];
hh.fresh = [];
VB['sim/stores'].take(st, hh, 'grain', VB['sim/stores'].grainOf(hh), 'meal');
const empty = V.foodDays(st, hh, 10);
assert.ok(empty > full, `emptier stores value food more: ${empty} vs ${full}`);

console.log(`values: ${read} reads; 10 rations ${full.toFixed(2)} days at its stores, ${empty.toFixed(2)} emptied`);
