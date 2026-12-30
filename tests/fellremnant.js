// @suite integration
// A fell task ends with none of its timber left lying (playtest round 5, 10 Dec: Fell 20 with the cart ended "home" while a remnant under
// a load lay at the woods, unfetched, and the frost took it): its loads home are counted to the part of a load (sim/steps), and a trip
// the plan sent fells no tree more than the task wants beyond its timber lying there (sim/wood), so the last trip takes the remnant home.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'];
const { island } = require('./lib/probe.js');
const assert = require('assert');
const { bfs } = VB['sim/hex'],
  { walkable } = VB['sim/walking'];
const st = Sim.seed(island(7), 7, 'solo', null, {});
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const hh = st.households[st.pawns[id].household],
  f = st.farmsteads[hh.farmstead];
for (let d = 0; d < 24; d++) Sim.advance(st, Sim.DAY); // into spring, the cart free
let tile = -1;
for (const [t, d] of bfs(st.w, f.house, 5, walkable(st.w)).dist)
  if (d >= 2 && st.w.trees[t] >= 30 && K.goalWhy(st, id, 'wood', t) === null) {
    tile = t;
    break;
  }
assert(tile >= 0, 'a wooded tile to fell');
const trees = st.w.trees[tile];
assert.strictEqual(Sim.plan(st, id, 'add', { wood: tile, n: 20 }), true);
for (let h = 0; h < 24 * 12 && Sim.planView(st, id).tasks.some((t) => t.kind === 'wood'); h++) Sim.advance(st, 1);
const P = Sim.planView(st, id);
assert(!P.tasks.some((t) => t.kind === 'wood'), 'the fell task ended');
assert.strictEqual(P.last && P.last.which, 'home', `it ended home: ${JSON.stringify(P.last)}`);
const left = (st.lying || []).filter((l) => l.tile === tile && l.kind === 'wood' && l.owner.id === hh.id);
assert.strictEqual(left.length, 0, `none of its timber lies at the woods: ${JSON.stringify(left.map((l) => l.n))}`);
assert.strictEqual(Math.round(trees - st.w.trees[tile]), 20, `20 trees felled, no more: ${trees - st.w.trees[tile]}`); // the wood grows a little meanwhile
console.log(`fellremnant: Fell 20 at ${tile} ended home with nothing left lying, 20 trees felled`);
