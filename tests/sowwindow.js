// @suite fast
// The plant job (hoeing, then sowing) and its window (VB-2121; design.md section 7, Sowing first; Kim, 2 Dec). On a tiny farm at seed
// 7, barley's spring window on its last day: a field hoed at noon, after the day was allotted, is sown that day (its sowing,
// the job's next step, is asked the hour after the hoeing, not left to the next review, which comes after the window); and a field in
// stubble is offered for hoeing only while the household's hands can hoe and sow it before the window closes.
const assert = require('assert'),
  VB = require('../src/load.js');
const { DAY, SEASON_DAYS, cal } = VB['sim/rules'],
  { CROPS } = VB['sim/crops'],
  { KINDS } = VB['sim/kinds'],
  Sim = VB.sim,
  Plans = VB['sim/plans'];
const { setClock } = require('./lib/clock.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const w = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24)));
const [season, , last] = CROPS.barley.sow;
const at = (sday, hour) => (season * SEASON_DAYS + sday) * DAY + hour; // year 1
const st = tinyState(w, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 });
const f = st.farmsteads[0],
  hh = st.households[f.household],
  plan = Plans.planOf(st, 'household', hh.id);
hh.grain = { barley: 400 };
for (const fd of f.fields) Object.assign(fd, { rotation: 'every', crop: 'barley', stage: 'sown', sown: 0 });
const [hoedOne, stubble] = f.fields;
setClock(st, at(last, 4));
plan.nextReview = at(last + 2, 6); // its next planning day after the window
Sim.advance(st, 12 - 4); // the day allotted in the morning
const day = cal(st.t).day;
// the field is hoed now, its hoeing ended as a hand at the job ends it
Object.assign(hoedOne, { stage: 'stubble', sown: null });
KINDS.plow.done(st, { field: hoedOne, farm: f, owner: { type: 'household', id: hh.id } }, hh, cal(st.t));
assert.strictEqual(hoedOne.stage, 'plowed', 'hoed');
Sim.advance(st, 1.9); // over the next hour's reviews (sim/plandays HOURLY)
assert.ok(st.jobs.has(`sow:f${f.id}.${hoedOne.id}`), 'its sowing is posted the next hour, not at the next review');
Sim.advance(st, at(last, 18) - st.t);
assert.strictEqual(hoedOne.stage, 'sown', 'the hoed field is sown before the window closes');
assert.strictEqual(hoedOne.sown, day, 'sown that day');
assert.deepStrictEqual(checkState(st), [], 'invariants');
// a field in stubble: offered for hoeing while its plant job fits the work hours left in the window by the household's hands
const hands = VB['sim/fieldplans'].fieldsWorkable(st, hh, 1),
  job = (CROPS.barley.hours.plow + CROPS.barley.hours.sow) / hands;
const offered = (t) => {
  setClock(st, t);
  Object.assign(stubble, { stage: 'stubble', sown: null });
  let n = 0;
  KINDS.plow.available(st, hh, stubble, cal(st.t), () => n++, f);
  return n > 0;
};
assert.ok(job > 2 && job < 12, `the plant job takes the ${hands} hands ${job} hours`);
assert.ok(offered(at(last, 6)), 'with the last day before it, the plant job is offered');
assert.ok(!offered(at(last, 16)), 'with 2 work hours left, the plant job that ends after the window is not');
assert.ok(offered(at(last - 2, 16)), 'two days before, it is');
// the played head sees why: its plan names the window as what holds the field's hoeing, not its next planning day
setClock(st, at(last, 16));
Object.assign(stubble, { stage: 'stubble', sown: null });
Sim.inhabit(st, hh.holder);
assert.strictEqual(Sim.plan(st, st.player.pawn, 'add', { plant: stubble.tile }), true);
VB['sim/jobs'].refreshJobs(st, cal(st.t), true);
const held = Sim.planView(st, st.player.pawn).tasks.find((x) => x.site === stubble.tile);
assert.strictEqual(held && held.waits && held.waits.rule, 'window', JSON.stringify(held && held.waits));
// and with less seed than the least part of a field takes, that it is the seed that lacks
hh.grain = { barley: 9 };
const why = () => Sim.planView(st, st.player.pawn).tasks.find((x) => x.site === stubble.tile).waits;
setClock(st, at(2, 9));
VB['sim/jobs'].refreshJobs(st, cal(st.t), true);
assert.strictEqual(why().rule, 'sowing', JSON.stringify(why()));
assert.match(why().text, /no seed for the field: it takes at least 10 rations of barley/);
Sim.uninhabit(st);
console.log(
  'sowwindow: a field hoed on the window last day is sown that day; no plant job begun that ends after the window',
);
