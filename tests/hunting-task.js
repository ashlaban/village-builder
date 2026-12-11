// @suite integration
// Hunting as a task of the plan (Kim, 11 Dec 2026): a hand-planned household's head adds "hunt 2 trips" on a forest edge with deer near;
// a man of the household makes the trips there, each counted on the task as he comes home, kill or none, and the task ends 'hunted'.
// Out of the hunting season (autumn and winter) the act is refused nothing, but its trips wait for the season.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'];
const { island } = require('./lib/probe.js');
const assert = require('assert');
const { bfs } = VB['sim/hex'];
const st = Sim.seed(island(7), 7, 'solo', null, {});
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const hh = st.households[st.pawns[id].household],
  f = st.farmsteads[hh.farmstead];
Sim.advance(st, Sim.DAY); // the game opens in winter, a hunting season (autumn and winter)
assert(Sim.cal(st.t).season >= 2, `in the hunting season: ${JSON.stringify(Sim.cal(st.t))}`);
let tile = -1;
for (const [t] of bfs(st.w, f.house, 6, () => true).dist)
  if (K.goalWhy(st, id, 'hunting', t) === null) {
    tile = t;
    break;
  }
assert(tile >= 0, 'a forest edge to hunt');
assert.notStrictEqual(K.goalWhy(st, id, 'hunting', f.house), null, 'no hunting at the house');
assert.strictEqual(Sim.plan(st, id, 'add', { hunting: tile, n: 2 }), true);
const task = () => Sim.planView(st, id).tasks.find((t) => t.kind === 'hunting');
assert(task(), 'the hunting task is in the plan');
for (let h = 0; h < 24 * 6 && task(); h++) {
  const j = st.jobs.get(`hunt:h${hh.id}:${tile}`);
  assert(
    h === 0 || !j || !j.suggested,
    'its trip is planned work, not a suggestion (from the review the edit asks for)',
  );
  Sim.advance(st, 1);
}
const P = Sim.planView(st, id);
assert(!task(), 'the hunting task ended within 6 days');
assert.strictEqual(P.last && P.last.which, 'hunted', `it ended hunted: ${JSON.stringify(P.last)}`);
console.log(`hunting-task: hunt 2 trips at ${tile} ended hunted`);
