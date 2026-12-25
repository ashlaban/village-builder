// @suite integration
// Brewing as a task of the plan (Kim, 11 Dec 2026): a hand-planned household's head adds "brew 2 barrels" at the house; a member brews
// them from the grain above the household's floor, each counted on the task as it is brewed, and the task ends 'brewed'. Its barrels wait
// while the spare grain makes none (held back: the grain), and brewing is refused anywhere but the house.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'],
  Stores = VB['sim/stores'];
const { island } = require('./lib/probe.js');
const assert = require('assert');
const st = Sim.seed(island(7), 7, 'solo', null, {});
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const hh = st.households[st.pawns[id].household],
  f = st.farmsteads[hh.farmstead];
Sim.advance(st, Sim.DAY);
assert.notStrictEqual(K.goalWhy(st, id, 'brewing', f.house + 1), null, 'no brewing off the house');
assert.strictEqual(K.goalWhy(st, id, 'brewing', f.house), null, 'brewing at the house');
Stores.put(st, hh, 'grain/barley', 40, 'start'); // grain enough to spare for two barrels
const ale = () => Stores.aleOf(st, hh),
  ale0 = ale();
assert.strictEqual(Sim.plan(st, id, 'add', { brewing: f.house, n: 2 }), true);
const task = () => Sim.planView(st, id).tasks.find((t) => t.kind === 'brewing');
assert(task(), 'the brewing task is in the plan');
{
  // the task's job, posted with a kettle's hours and not begun, takes a barrel's once the kettle is worn out
  const job = st.jobs.get(`brew:h${hh.id}:plan`);
  assert(job && !job.claims.length && !job.done, 'the brewing is posted');
  job.hours = 6; // a test's write
  K.KINDS.brew.available(st, hh, f, Sim.cal(st.t), () => {});
  assert.strictEqual(job.hours, undefined, "a barrel's own hours again");
}
for (let h = 0; h < 24 * 6 && task(); h++) Sim.advance(st, 1);
const P = Sim.planView(st, id);
assert(!task(), 'the brewing task ended within 6 days');
assert.strictEqual(P.last && P.last.which, 'brewed', `it ended brewed: ${JSON.stringify(P.last)}`);
assert.strictEqual(ale() - ale0, 2, `two barrels brewed: ${ale0} -> ${ale()}`);
console.log(`brewing-task: brew 2 barrels at the house ended brewed`);
