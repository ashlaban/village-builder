// @suite integration
// Ditching as a task of the plan (Kim, 12 Dec: a Ditch act on a wet field's ring, only on wet ground; sim/drain GOALS.drain): the head
// plans a wet field of its farm; the plan comes to it, the head's verb project begins the drain making on that field, its ditching is
// worked as any project's step, and the task leaves the plan as ditched with the field's ditch new. A dry field is refused.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'],
  { WET, wetLoss } = VB['sim/crops'],
  Soil = VB['sim/soil'];
const { state } = require('./lib/probe.js');
const assert = require('assert');
const st = state();
const hh = st.households.find(
  (h) => !h.dissolved && h.holder !== null && h.farmstead !== null && st.farmsteads[h.farmstead].fields.length >= 2,
);
assert(hh, 'a household with two fields');
const id = hh.holder,
  f = st.farmsteads[hh.farmstead],
  [wet, dry] = f.fields;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
st.w.hm[wet.tile] = 1; // the wettest ground
st.w.hm[dry.tile] = WET.from; // no wetter than WET.from: dry
assert(wetLoss(st.w, wet.tile) > 0 && wetLoss(st.w, dry.tile) === 0);
// only on wet ground
assert.notStrictEqual(K.goalWhy(st, id, 'drain', dry.tile), null, 'a dry field is not ditched');
assert.strictEqual(typeof Sim.plan(st, id, 'add', { drain: dry.tile }), 'string', 'a dry field is refused');
assert.strictEqual(K.goalWhy(st, id, 'drain', wet.tile), null, `a wet field: ${K.goalWhy(st, id, 'drain', wet.tile)}`);
assert.strictEqual(Sim.plan(st, id, 'add', { drain: wet.tile }), true);
const s0 = K.goalSteps(st, hh.id, 'drain', wet.tile);
assert(
  s0 && s0.steps.length === 1 && s0.steps[0].kind === 'ditch' && s0.steps[0].hours > 0,
  'its one step, the ditching',
);
let k = 0;
while (k++ < 4000 && Sim.planView(st, id).tasks.some((t) => t.kind === 'drain')) Sim.advance(st, 0.5);
const P = Sim.planView(st, id);
assert(!P.tasks.some((t) => t.kind === 'drain'), `the ditch task ended (after ${k} steps)`);
assert.strictEqual(P.last && P.last.which, 'ditched', `it ended ditched: ${JSON.stringify(P.last)}`);
assert(Soil.ditchOf(st, wet) > 0.9, `the field's ditch is new: ${Soil.ditchOf(st, wet)}`);
console.log(`ditchtask: a wet field ditched as a task of the plan in ${(k * 0.5).toFixed(1)} hours; a dry one refused`);
