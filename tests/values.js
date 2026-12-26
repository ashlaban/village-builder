// @suite fast
// Task values (sim/value; Kim, 4 Dec: design.md, Task values): the worth of cooking, wood and fishing is finite and not below 0, read
// only, and their urgency is VALUE.scale times its days an hour; a day of food counts more the shorter the stores.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const V = VB['sim/value'],
  { KINDS } = VB['sim/kinds'],
  { MATCH } = VB['sim/roles'];
const { tinyWorld } = require('./lib/tiny.js'),
  { canon, sha, kept } = require('./lib/canon.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = Sim.seed(tinyWorld(rows), 7, 'founders');
st.naturalDeaths = false;
let read = 0;
for (let d = 0; d < 30; d++) {
  Sim.advance(st, Sim.DAY);
  const before = sha(canon(kept(st))); // the day's state, before every household's worth is read: any write by any of them shows below
  for (const hh of st.households) {
    if (hh.dissolved) continue;
    const f = st.farmsteads[hh.farmstead],
      c = Sim.cal(st.t);
    for (const k of ['cook', 'wood']) {
      const j = { kind: k, farm: f },
        w = KINDS[k].worth(st, j, c);
      assert.ok(Number.isFinite(w.days) && w.days >= 0 && w.perHour >= 0, `${k}: ${JSON.stringify(w)}`);
      // one value: the kind declares its worth alone, and sim/fit reads its urgency from it (VALUE.scale × perHour)
      assert.strictEqual(KINDS[k].urgency, undefined, `${k}: no urgency of its own`);
    }
    // with no cooking pot the cook takes longer, and an hour of it is worth less
    const per = (hours) => KINDS.cook.worth(st, { kind: 'cook', farm: f, hours }, c).perHour;
    assert.ok(Math.abs(per(3) * 3 - per(undefined) * KINDS.cook.hours) < 1e-9, "the cook's worth by its own hours");
    read++;
  }
  assert.strictEqual(sha(canon(kept(st))), before, 'read only');
}
assert.ok(read > 0, 'some household read');
// scarcity: 10 rations are worth more days to a household whose stores are emptied
const hh = st.households.find((h) => !h.dissolved);
const full = V.foodDays(st, hh, 10);

hh.goods.flour = 0;
hh.larder = [];
hh.fresh = [];
hh.unthreshed = []; // the sheaves in the barn are food too (sim/foodneed foodSum)
VB['sim/stores'].take(st, hh, 'grain', VB['sim/stores'].grainOf(hh), 'meal');
const empty = V.foodDays(st, hh, 10);
assert.ok(empty > full, `emptier stores value food more: ${empty} vs ${full}`);

console.log(`values: ${read} reads; 10 rations ${full.toFixed(2)} days at its stores, ${empty.toFixed(2)} emptied`);
