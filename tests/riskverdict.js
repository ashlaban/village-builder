// @suite integration
// "At risk" by the same estimate as the plan's verdict (Kim, 11 Dec; the playtest of 11 Dec: nearly every task of the played settler's
// plan read "At risk: N hours short" beside "in time"). A hand-driven plan's step is weighed by its plan laid out (sim/ahead, injected by
// sim/strip into sim/authored); a `by` reckoned at its adding (byAuto, no date of the player's) puts it at no risk; a date the player
// set that the laid plan ends past puts it at risk, short by the hours laid past that day.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'];
const { island } = require('./lib/probe.js');
const assert = require('assert');
const { bfs } = VB['sim/hex'],
  { walkable } = VB['sim/walking'];
const st = Sim.seed(island(3), 3, 'solo', null, {}); // seed 3 (7 until lakes stood at their own level, 20 Dec 2026: its settler then walked hours to water)
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
Sim.plan(st, id, 'sleep', { from: 21, until: 6 });
const hh = st.households[st.pawns[id].household],
  f = st.farmsteads[hh.farmstead];
const tiles = [];
for (const [t, d] of bfs(st.w, f.house, 6, walkable(st.w)).dist)
  if (d >= 3 && st.w.trees[t] >= 30 && K.goalWhy(st, id, 'wood', t) === null) tiles.push(t);
assert(tiles.length >= 3, 'three wooded tiles to fell');
const steps = () => VB['sim/steps'].householdTasks(st, hh.id, false).steps;
for (const t of tiles.slice(0, 3)) assert.strictEqual(Sim.plan(st, id, 'add', { wood: t, n: 20 }), true);
assert(
  steps().every((s) => s.byAuto),
  'each reckoned its `by` at its adding',
);
let seen = 0;
for (let d = 0; d < 8; d++) {
  Sim.advance(st, Sim.DAY);
  seen += steps().filter((s) => s.state === 'at-risk').length;
}
assert.strictEqual(seen, 0, 'no reckoned `by` puts a step of the hand-driven plan at risk');
// a date of the player's the laid plan ends past: the last task dated today
const last = steps()[steps().length - 1];
assert(last, 'a task is left in the plan');
last.by = Math.floor(st.t / Sim.DAY);
delete last.byAuto;
Sim.advance(st, Sim.DAY);
const s = steps().find((x) => x === last) || null;
assert(
  s && s.state === 'at-risk' && s.risk && s.risk.short > 0,
  `a date the laid plan misses: ${JSON.stringify(s && s.risk)}`,
);
console.log(`riskverdict: no reckoned date at risk over 8 days; a missed date at risk, ${s.risk.short} hours short`);
