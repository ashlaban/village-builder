// @suite integration
// The gift as a task of the plan (Kim, 6 Dec 2026: "it's an ordinary task"): the holder plans grain for another farm; the plan comes to
// it, the holder's verb give is issued with the task's pawn as the carrier, and the task leaves the plan as given; the grain leaves the
// store when the receiver's yes sets the carrier out (sim/gifts).
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'];
const { island } = require('./lib/probe.js');
const assert = require('assert');
const st = Sim.seed(island(7), 7, 'founders', null, {});
const hh = st.households.find((h) => !h.dissolved && h.holder !== null && h.farmstead !== null);
const id = hh.holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const f = st.farmsteads[hh.farmstead],
  g = st.farmsteads.find((x) => x !== f && x.household !== null && !st.households[x.household].dissolved);
assert(g, 'another farm to give to');
// the planning: only at another farm's house, by its holder, a back-load at most
assert.notStrictEqual(K.goalWhy(st, id, 'give', f.house), null, 'not to its own house');
assert.strictEqual(K.goalWhy(st, id, 'give', g.house), null, `to another farm: ${K.goalWhy(st, id, 'give', g.house)}`);
assert.strictEqual(
  typeof Sim.plan(st, id, 'add', { give: g.house, n: 999 }),
  'string',
  'more than a back-load is refused',
);
assert.strictEqual(Sim.plan(st, id, 'add', { give: g.house, n: 5 }), true);
const steps = K.goalSteps(st, hh.id, 'give', g.house);
assert(steps && steps.steps.length === 1 && steps.steps[0].trip.go > 0, 'its walk there and back is reckoned');
const before = Sim.grainOf(st.households[g.household]);
let k = 0;
while (k++ < 400 && Sim.planView(st, id).tasks.some((t) => t.kind === 'give')) Sim.advance(st, 0.1);
const P = Sim.planView(st, id);
assert(!P.tasks.some((t) => t.kind === 'give'), 'the gift task ended');
assert.strictEqual(P.last && P.last.which, 'given', `it ended given: ${JSON.stringify(P.last)}`);
for (let d = 0; d < 3; d++) Sim.advance(st, Sim.DAY);
const after = Sim.grainOf(st.households[g.household]);
console.log(
  `giftplan: gift of 5 to ${g.name} given after ${k} steps; its grain ${before.toFixed(1)} -> ${after.toFixed(1)}`,
);
