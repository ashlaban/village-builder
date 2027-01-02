// @suite fast
// Peas (VB-349; design.md, Crops and rotations, The first crops). A field forced to peas on a tiny farm at seed 7, run by the simulation:
// hoed, sown from the household's peas in spring days 1-10, ripe by its tile's degree-days (sim/weather GROW), pulled (35 hours a normal crop) and carried in as peas, 120 rations a
// field at soil 1, the soil mended 0.04 to at most 1.0 (a manured field keeps its soil); a pea left to the frost is lost as barley is.
// Then the pot: barley and peas are two sources and go 10% further; peas alone are one source; peas held for seed are not cooked.
const assert = require('assert'),
  VB = require('../src/load.js'),
  Sim = VB.sim;
const { ECON, DAY, YEAR_DAYS, SEASON_DAYS, cal } = VB['sim/rules'],
  { FOODS } = VB['sim/goods'],
  { CROPS, ROTATIONS } = VB['sim/crops'];
const { KINDS } = VB['sim/kinds'];
const { fieldsFrost } = VB['sim/fields'];
const Stores = VB['sim/stores'],
  Pot = VB['sim/pot'];
const { setClock } = require('./lib/clock.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
for (const C of Object.values(CROPS)) C.hours.plow /= 3; // as with oxen: the scene's hands till all its fields in the window
const w = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24)));

// ---- the table ----
const P = CROPS.peas;
assert(P.yield === 120 && P.seed === 40 && P.gain === 0.04 && P.wear === 0, 'the row of peas'); // its ripening is tuned (docs/research/crops-history.md), not pinned
assert.deepStrictEqual(P.sow, [0, 0, 9]);
assert.deepStrictEqual(P.hours, { plow: 40, sow: 4, reap: 35 }); // 120 by hand, a third of it here
assert(
  FOODS.pulses.worth === 1 && FOODS.pulses.keeps === null && FOODS.pulses.source === 'pulses' && !FOODS.pulses.raw,
  'pulses',
);

// ---- a field of peas, run by the simulation ----
const st = tinyState(w, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 });
const f = st.farmsteads[0],
  hh = st.households[f.household],
  fd = f.fields[0];
// the farm and its village hold barley and peas by turns (VB-350), the field followed at peas and the others staggered after it
st.villages[f.village].rotation = 'peas';
f.fields.forEach((q, i) =>
  Object.assign(q, { rotation: 'peas', step: (i + 1) % 2, crop: ROTATIONS.peas.courses[(i + 1) % 2] }),
);
fd.nutrients = 0.9;
fd.stage = 'stubble'; // to be hoed first
// the seed for each field at peas (VB-1758): whichever is hoed first is sown first, and the field followed may come after another
Stores.put(st, hh, Stores.grainGood('peas'), P.seed * f.fields.filter((q) => q.crop === 'peas').length + 5, 'start');
Stores.put(st, hh, Stores.grainGood('barley'), 300, 'start'); // fed meanwhile: a hungry household eats its seed
const hours = {};
let seen = null,
  max = 0;
for (let d = 0; d < YEAR_DAYS && !(fd.stage === 'stubble' && fd.reaped !== null); d++) {
  for (let h = 0; h < DAY; h++) {
    Sim.advance(st, 1);
    for (const j of st.jobs.values()) if (j.field === fd) hours[j.kind] = j.hours ?? KINDS[j.kind].hours;
  }
  if (fd.sown !== null)
    seen = { sown: fd.sown, reaped: fd.reaped, held: Math.max(fd.held || 0, (seen && seen.held) || 0) }; // at its most: sheaves are carried in over days
  max = Math.max(max, Stores.grainOf(hh, 'peas'));
  if (d > 0) assert.deepStrictEqual(checkState(st), [], `invariants on day ${d}`);
}
assert(seen && seen.reaped !== null, 'the peas are sown and reaped');
const s = cal(seen.sown * DAY);
assert(s.year === 1 && s.season === 0 && s.sday <= 9, `sown in spring days 1-10: ${JSON.stringify(s)}`);
// ripe by its tile's degree-days from its sowing (sim/weather GROW): on spring day 2 the cold ground gives little, so later than CROPS'
// days, which are the usual field's sown on spring day 7
const ripeIn = VB['sim/weather'].ripeAfter(st.w, fd.tile, 'peas', seen.sown);
assert(
  seen.reaped - seen.sown >= ripeIn && seen.reaped - seen.sown < ripeIn + 8,
  `ripe after ${ripeIn} days, reaped ${seen.reaped - seen.sown} on`,
);
assert(seen.held > 0.7 * P.yield && seen.held < 1.3 * P.yield, `a harvest of about ${P.yield} rations: ${seen.held}`);
// carried in as peas: the pot takes some of them as they come in (a pulse eaten from the store), so most of the crop held at once
assert(max >= 0.7 * seen.held, `carried in as peas: at most ${max} held, ${seen.held} reaped`);
assert.equal(hours.plow, P.hours.plow + P.hours.sow, `hoeing and sowing ${P.hours.plow + P.hours.sow}`);
// pulling: P.hours.reap hours for a normal crop of P.yield, by the crop that stood (VB-475): within the reaping's own draw (0.9 to 1.1)
const pull = (P.hours.reap * seen.held) / P.yield;
assert(
  Math.abs(hours.reap - pull) <= 0.12 * pull + 0.5,
  `pulling ${P.hours.reap} by the crop: ${hours.reap}, ${seen.held} reaped`,
);
assert(near(fd.nutrients, 0.94), `the soil mended 0.04: ${fd.nutrients}`);

// ---- the soil: to at most 1.0, never lowering a manured field ----
const st2 = tinyState(w, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 });
const f2 = st2.farmsteads[0],
  hh2 = st2.households[f2.household],
  g = f2.fields[0],
  j = { farm: f2, field: g };
for (const [soil, after] of [
  [0.8, 0.84],
  [0.98, 1],
  [1, 1],
  [1.12, 1.12],
]) {
  Object.assign(g, { crop: 'peas', stage: 'ripe', sown: 0, nutrients: soil, held: 0 });
  setClock(st2, 40 * DAY);
  KINDS.reap.done(st2, j, hh2, cal(st2.t));
  assert(near(g.nutrients, after), `peas on soil ${soil}: ${g.nutrients}, not ${after}`);
}
// spoiling wears peas in the stook away, as it does barley (VB-2001; Kim, 20 Dec 2026: a share a warm or wet day, gone under the quantum)
Object.assign(g, { crop: 'peas', stage: 'stooks', sown: 0, held: 17 });
fieldsFrost(st2);
assert(g.stage === 'stooks' && g.held === 17, 'the frost leaves the stooks standing');
setClock(st2, (YEAR_DAYS + SEASON_DAYS + 4) * DAY); // a summer day
VB['sim/fields'].stooksDecay(st2, 200);
assert(g.stage === 'stubble' && g.held === 0, 'peas left in the field spoil away');

// ---- the pot: barley and peas are two sources ----
const home = (grain) => {
  const s2 = tinyState(w, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 }),
    h = s2.households[s2.farmsteads[0].household];
  VB['sim/projectplans'].dropAll(s2, 'household', h.id);
  for (const fld of s2.farmsteads[0].fields) fld.stage = 'growing'; // no seed to hold back
  h.larder = [];
  h.goods.meals = 0;
  h.grain = grain;
  return { s: s2, h };
};
{
  const { s: s3, h } = home({ barley: 500, peas: 500 });
  const need = 10;
  assert.equal(Pot.pot(s3, h, need), 2, 'barley and peas count two sources');
  assert(near(h.goods.meals, need), `meals ${h.goods.meals}`);
  const eatenPeas = 500 - Stores.grainOf(h, 'peas'),
    eatenBarley = 500 - Stores.grainOf(h, 'barley');
  // 10 meals at the factor 0.9: 9 rations of food, peas at 1 a unit, barley unground at 1 / unground
  assert(
    near(eatenPeas + eatenBarley / ECON.unground, 0.9 * need, 1e-6),
    `10% less food: ${eatenPeas} peas, ${eatenBarley} barley`,
  );
  assert(eatenPeas > 0 && eatenBarley > 0, 'both are eaten');
}
// peas go in beside flour as beside grain, and beside other food in a pot of three sources
for (const [what, goods, fresh, dried, k] of [
  ['flour', { flour: 50 }, 0, 0, 2],
  ['gathered food and barley', {}, 3, 0, 3],
  ['dried fish and barley', {}, 0, 50, 3],
]) {
  const { s: s3, h } = home({ barley: goods.flour ? 0 : 50, peas: 50 });
  Object.assign(h.goods, goods);
  if (dried) setClock(s3, 3 * SEASON_DAYS * DAY + 12); // winter: the fish put by goes in
  h.goods['dried fish'] = dried;
  if (fresh) Pot.putFresh(s3, h, 'gathered', fresh, 'gathering');
  assert.equal(Pot.pot(s3, h, 10), k, `peas beside ${what}: ${k} sources`);
  assert(near(h.goods.meals, 10, 1e-6), `meals ${h.goods.meals}`);
  assert(Stores.grainOf(h, 'peas') < 50, 'peas are eaten');
}
{
  const { s: s3, h } = home({ barley: 0, peas: 500 });
  assert.equal(Pot.pot(s3, h, 10), 1, 'peas alone are one source');
  assert(near(500 - Stores.grainOf(h, 'peas'), 10), 'a ration a unit');
}
{
  const { s: s3, h } = home({ barley: 500, peas: 500 });
  Stores.reserve(s3, h, s3.plans.households.get(h.id), Stores.grainGood('peas'), 500, 'field');
  assert.equal(Pot.pot(s3, h, 10), 1, 'peas held for seed are not cooked while barley serves');
  assert.equal(Stores.grainOf(h, 'peas'), 500);
}
console.log('peas ok: the row, a forced field through the year, the soil, the frost, and the pot of barley and peas');
