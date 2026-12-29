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
assert.ok(fields.each > 20 && fields.each < fields.need, `a field gives ${fields.each}: less than all of it`);
assert.ok(fields.have * fields.each < fields.need, 'fields are missing');
assert.strictEqual(view().needs.fields, fields.have ? 'tight' : 'red', 'the one verdict of the row and the alert');
assert.ok(fields.when.close > st.t && cal(fields.when.open).season === 0, 'sown in spring');
const field = add('plant');
assert.ok(field !== undefined, 'a field planned');
assert.strictEqual(view().roles.fields.planned, f.fields.some((fd) => fd.tile === field) ? 0 : 1);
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
assert.strictEqual(view().needs.hay, short.share >= 0.5 ? 'tight' : 'red');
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
