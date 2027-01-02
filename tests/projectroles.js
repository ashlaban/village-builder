// @suite integration
// What the head has to look after, by its roles (sim/projectroles; Kim, 28 Dec 2026): the fields its people live on, those it has and those
// its plan is to sow; the hay its animals eat until the spring grass, and what of it is covered; hay from wild grass in the plan is shown.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { DAY, cal } = VB['sim/rules'];
const Steps = VB['sim/steps'],
  Stores = VB['sim/stores'];
const { tinyWorld } = require('./lib/tiny.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = Sim.seed(tinyWorld(rows), 7, 'founders');
st.naturalDeaths = false;
const hh = st.households.find((h) => h && !h.dissolved && h.farmstead !== null),
  id = hh.holder,
  f = st.farmsteads[hh.farmstead];
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const clear = () => {
    for (let i = Steps.householdTasks(st, hh.id)?.tasks.length ?? 0; i--;) Sim.plan(st, id, 'remove', { i });
  },
  view = () => Sim.projectsView(st, id),
  add = (goal) => [...Array(st.w.N).keys()].find((i) => Sim.plan(st, id, 'add', { [goal]: i, hand: id }) === true);
clear();
// a start without fields: all it wants are missing; one put in the plan counts, one it has is not counted twice
const { fields } = view().roles;
assert.strictEqual(fields.have, f.fields.length);
assert.strictEqual(fields.planned, 0);
assert.strictEqual(fields.need, VB['sim/fieldplans'].yearlyRations(st, hh), 'what its people eat in a year');
assert.ok(fields.each > 20, `a field gives ${fields.each}`);
assert.ok(fields.has < fields.need, 'fields are missing');
// short of a year's food: gold while what is at home lasts through the winter after the harvest, red when it does not
assert.strictEqual(
  view().needs.fields,
  fields.home + fields.has >= fields.until ? 'tight' : 'red',
  'the one verdict of the row and the alert',
);
assert.ok(fields.when.close > st.t && cal(fields.when.open).season === 0, 'sown in spring');
const field = add('plant');
assert.ok(field !== undefined, 'a field planned');
assert.strictEqual(view().roles.fields.planned, f.fields.some((fd) => fd.tile === field) ? 0 : 1);
assert.ok(view().roles.fields.has > fields.has, 'and its food');
clear();
// one count (Kim, 2 Jan 2027): a new field laid out in the crop planning gives the alert and the row the same food, by its own crops
const { has } = view().roles.fields,
  ground = [...Array(st.w.N).keys()].find((i) => Sim.head(st, id, 'project', { what: 'field', tile: i }) === true);
assert.ok(ground !== undefined, 'a field begun in the crop planning');
const laid = (k) => {
  const P = Sim.cropPlan(st, f.id);
  const r = Sim.head(st, id, 'cropPlan', {
    fields: P.fields.map((q) => ({ tile: q.tile, courses: [k, k], bare: [false, false] })),
  });
  assert.strictEqual(r, true);
  const { roles, needs } = view(),
    L = Sim.cropLook(st, f.id);
  assert.strictEqual(roles.fields.has, L.food[roles.fields.next ? 1 : 0], `the food of ${k}`);
  assert.strictEqual(needs.fields === 'ok', roles.fields.has >= roles.fields.need - roles.fields.other);
  return roles.fields.has;
};
const barley = laid('barley');
assert.ok(barley > has, 'more with the field');
assert.ok(laid('fallow') < barley, 'and none of it lying fallow');
laid('barley');
// with nothing at home and too few fields it is red
const P0 = VB['sim/projectroles'].needsOf(
  { fields: { ...fields, has: fields.until - 2, home: 1, need: fields.until * 2 }, hay: null },
  { fuel: { out: null, short: false } },
);
assert.strictEqual(P0.fields, 'red');
for (const p of VB['sim/projects'].projectsOf(st, 'household', hh.id).filter((q) => q.what === 'field'))
  Sim.head(st, id, 'dropProject', { id: p.id });
clear();
// the hay: enough of it or too little, by what the animals eat
while (cal(st.t).season !== 1 || cal(st.t).sday < 1) Sim.advance(st, DAY);
clear();
Stores.put(st, hh, 'hay', 2000, 'start');
Sim.advance(st, DAY); // the head's outlook of the day
const { hay } = view().roles;
assert.strictEqual(view().needs.hay, 'ok');
assert.ok(hay && hay.safe && hay.share === 1 && hay.need > 0 && !hay.over, 'enough');
assert.strictEqual(cal(hay.when.open).season, 1, 'mown from summer');
// grass that is no meadow of the farm's, in the plan, is haymaking in the panel
const wild = add('hay');
assert.ok(wild !== undefined && !f.meadows.some((m) => m.tile === wild), 'wild grass to mow');
const P = view().projects.find((x) => x.key === 'hay');
assert.ok(P && P.tiles.includes(wild) && P.steps[0].tasks.some((x) => x.task.hay === wild && x.i !== null));
clear();
Stores.take(st, hh, 'hay', Stores.heldOf(hh, 'hay'), 'fodder');
Sim.advance(st, DAY);
const short = view().roles.hay;
assert.strictEqual(view().needs.hay, 'red', 'short before the winter is over');
// the stores' verdict is the same, by when the supply runs out: in summer the winter ends three seasons on
const { standOf } = VB['sim/outlook'];
assert.deepStrictEqual(
  [4, 3, 2.9].map((x) => standOf({ with: x }, 1)),
  ['ok', 'tight', 'red'],
);
assert.deepStrictEqual(
  [4, 1, 0.9].map((x) => standOf({ with: x }, 3)),
  ['ok', 'tight', 'red'],
);
assert.ok(!short.safe && short.share < 1 && short.store < short.need, 'too little');
// the firewood: what the numbers say is burnt in a year is what the store row burns
const { fuel } = view().roles;
assert.ok(fuel.winter > fuel.year / 4 && fuel.winter < fuel.year, 'most in winter');
assert.strictEqual(fuel.each, st.ECON.woodPerTrip);
Stores.put(st, hh, 'wood', 1000, 'start');
assert.strictEqual(view().needs.fuel, 'ok', 'firewood for more than the year');
const { levels } = view().goods.fuel,
  burnt = levels[0] - levels[levels.length - 1];
assert.ok(Math.abs(burnt - view().roles.fuel.year) < 0.35 * burnt, `${burnt} on the row, ${fuel.year} said`);
console.log('projectroles: ok');
