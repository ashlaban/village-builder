// @suite integration
// A routine kind worked on a stock (threshing, KINDS stock) is laid in the plan's days by its job's hours left, once, and not at all
// while no sheaves wait (the playtest of 12 Dec: a 30-hour threshing laid afresh every day pushed a 3½-day Plant from winter to autumn).
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { island } = require('./lib/probe.js');
const assert = require('assert');
const st = Sim.seed(island(3), 3, 'solo', null, {}); // seed 3 (7 until lakes stood at their own level, 20 Dec 2026: its settler then walked hours to water)
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
Sim.plan(st, id, 'routine', { kinds: ['water', 'cook', 'fodder', 'milk', 'grind', 'thresh'] });
Sim.plan(st, id, 'sleep', { from: 21, until: 6 });
const hh = st.households[st.pawns[id].household];
const threshHours = () =>
  Sim.agenda(st, id)
    .days.flat()
    .filter((g) => g.what === 'routine' && g.kind === 'thresh')
    .reduce((s, g) => s + g.to - g.from, 0);
hh.unthreshed = [];
Sim.advance(st, 1);
assert.strictEqual(threshHours(), 0, 'no threshing laid with the barn empty');
hh.unthreshed = [40];
for (let h = 0; h < 24 && !st.jobs.get(`thresh:h${hh.id}`); h++) Sim.advance(st, 1);
const j = st.jobs.get(`thresh:h${hh.id}`);
assert(j, 'a threshing job with sheaves in the barn');
const laid = threshHours();
assert(laid > 0 && laid <= j.hours + 1e-6, `threshing laid ${laid.toFixed(1)} h, its job ${j.hours} h`);
console.log(
  `stocklaid: none laid with the barn empty; ${laid.toFixed(1)} of the job's ${j.hours} h laid with 40 rations of sheaves`,
);
