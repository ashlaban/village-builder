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
assert.strictEqual(fields.want, Sim.fieldsWanted(st, hh));
assert.ok(fields.want > fields.have, 'fields are missing');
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
assert.ok(!short.safe && short.share < 1 && short.store < short.need, 'too little');
console.log('projectroles: ok');
