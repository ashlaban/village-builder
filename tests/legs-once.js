// @suite fast
// A pawn's leg ends at most once a step (Kim, 10 Dec 2026; sim/legs dueLegs): a walk begun while the step's legs are taken is dated from
// the step before (walkTick), so a walk to a near spot would end at this very step; taken again in the same step, a pawn sent back and
// forth between two near spots walked on for ever and the step never ended (seed 4, year 12, a fisher between the rack and a stray pile).
// Here a pawn is sent off again at every arrival: it arrives once this step and its next walk ends at the next.
const assert = require('assert'),
  VB = require('../src/load.js'),
  Sim = VB.sim,
  L = VB['sim/legs'];
const { state } = require('./lib/probe.js');
const st = state();
Sim.advance(st, 1);
const a = st.agents.find((x, i) => x && st.pawns[i] && st.pawns[i].alive);
assert.ok(a, 'a living pawn');
const hop = (b) => {
  b.path = [
    [b.x, b.y],
    [b.x + 1, b.y, 1, -1],
  ];
  b.seg = 0;
  L.begin(st, b);
};
// the step's legs are being taken: a walk begun now is dated from the step before
st.stepAt.walked = st.tick - 1;
hop(a);
assert.strictEqual(a.leg.due, st.tick, 'a one-step walk begun mid-step ends at this step');
let arrivals = 0;
L.dueLegs(st, (s, b) => {
  if (b.id !== a.id) return;
  arrivals++;
  if (arrivals > 20) throw new Error('the pawn arrives again and again within one step');
  hop(b); // sent off again at once, as the fisher was
});
assert.strictEqual(arrivals, 1, 'one arrival a step');
assert.strictEqual(a.leg.kind, 'walk');
assert.strictEqual(a.leg.due, st.tick + 1, 'its next walk ends at the next step');
assert.strictEqual(a.leg.end - a.leg.t, 1, 'the walk keeps its length, begun after this step');
assert.ok(st.legDue.includes(a.id), 'and waits in the queue');
console.log('legs-once: a pawn sent off at every arrival arrives once a step');
