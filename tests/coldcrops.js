// @suite fast
// Crops that will not ripen (Kim, 19 Dec 2026: the head refuses a crop that will not ripen on its tile, and the Yield overlay marks it).
// A tiny farm at seed 7 with its fields' tiles made colder than the usual field (sim/weather GROW): a degree and a half shuts wheat's
// window (sim/weather ripensOn), so the player's crop out of turn and a rotation with wheat are warned of (not refused), a good head's
// choice passes over it, and a farm already in barley and wheat leaves it for a rotation that ripens; barley still ripens there.
const assert = require('assert'),
  VB = require('../src/load.js');
const W = VB['sim/weather'],
  R = VB['sim/rotations'],
  { CLIMATE } = VB['sim/climate'];
const { cal } = VB['sim/rules'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');

const w = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24)));
const st = tinyState(w, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 });
const f = st.farmsteads[0],
  hh = st.households[f.household],
  fd = f.fields[0];
assert(fd, 'the farm has a field');
assert(W.ripensOn(st.w, fd.tile, 'wheat'), 'on the tiny world (inland, the middle world) wheat ripens');
assert.strictEqual(R.turnWhy(st, f, hh, fd.tile, 'wheat', cal(st.t)), null, 'and may be chosen out of turn');
// the farm's fields a degree and a half colder than the usual field
const { mean, amp } = VB['world/climate'].curve(CLIMATE.worlds.middle);
for (const q of f.fields) {
  st.w.tJan[q.tile] = mean - amp + CLIMATE.seaJan * W.GROW.hold - 1.5;
  st.w.tJul[q.tile] = mean + amp + CLIMATE.seaJul * W.GROW.hold - 1.5;
}
const cold = { ...st.w }; // a fresh world object: the tiles' normal and shifts are kept per world (sim/weather), not state
st.w = cold;
assert(!W.ripensOn(st.w, fd.tile, 'wheat'), 'a degree and a half colder: wheat does not ripen');
assert(W.ripensOn(st.w, fd.tile, 'barley'), 'barley does');
// the player is warned, not refused (Kim, 19 Dec 2026): the verb takes it, the field's view marks it cold
assert.strictEqual(
  R.turnWhy(st, f, hh, fd.tile, 'wheat', cal(st.t)),
  null,
  "the player's wheat out of turn is not refused",
);
const FV = R.fieldView(st, fd.tile);
assert(
  FV.crops.find((x) => x.crop === 'wheat').cold && !FV.crops.find((x) => x.crop === 'barley').cold,
  'wheat warned, barley not',
);
assert.strictEqual(FV.rotations.find((x) => x.key === 'wheat').cold, 'wheat', 'barley and wheat warned of its wheat');
assert.strictEqual(R.turnWhy(st, f, hh, fd.tile, 'peas', cal(st.t)), null, 'peas may be chosen');
hh.grain = { ...(hh.grain || {}), wheat: 500, barley: 500 };
assert.strictEqual(R.rotationWhy(st, f, hh, 'wheat'), null, 'nor barley and wheat for the player');
// a farm in barley and wheat already, its fields free: the head leaves it for one that ripens
for (const q of f.fields)
  Object.assign(q, { rotation: 'wheat', step: 0, crop: 'barley', stage: 'stubble', sown: null });
const ch = R.rotationChoice(st, f, hh, cal(st.t), null);
assert(ch && ch.to !== 'wheat' && !VB['sim/crops'].ROTATIONS[ch.to].courses.includes('wheat'), JSON.stringify(ch));
const rk = W.ripenReckoning(st.w, fd.tile, 'wheat');
assert(rk.got < rk.need, `the reckoning: needs ${rk.need}, gets ${rk.got}`);
console.log(
  `coldcrops ok: wheat warned of a degree and a half colder (needs ${Math.round(rk.need)} °C·d, gets ${Math.round(rk.got)}); ` +
    `the head leaves barley and wheat for ${ch.to}`,
);
