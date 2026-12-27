// @suite integration
// The fell task carries its own leftovers home (the playtest of 2 Dec; Kim: one task, its steps over pawns and times): its pawn called
// away at the woods with the cart out leaves the cart standing there (sim/agents standCart); the fell task then lists fetching that cart
// as a step of its own, does it, and ends home with its loads in and the cart back, no task apart.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'];
const { island } = require('./lib/probe.js');
const assert = require('assert');
const { bfs } = VB['sim/hex'],
  { walkable } = VB['sim/walking'];
const st = Sim.seed(island(7), 7, 'solo', null, {}); // a winter start, as the game's
VB['sim/carts'].seedCarts(st, true); // a hand cart: the lone settler brings no ox cart (no oxen, Kim 12 Dec)
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const hh = st.households[st.pawns[id].household],
  f = st.farmsteads[hh.farmstead];
let tile = -1;
for (const [t, d] of bfs(st.w, f.house, 5, walkable(st.w)).dist)
  if (d >= 2 && st.w.trees[t] >= 20 && K.goalWhy(st, id, 'wood', t) === null) {
    tile = t;
    break;
  }
assert(tile >= 0, 'a wooded tile to fell');
assert.strictEqual(Sim.plan(st, id, 'add', { wood: tile, n: 8 }), true);
// on to the first moment its pawn is at the woods with the household's cart out and timber felled there
const at = () => (st.lying || []).some((l) => l.tile === tile && l.kind === 'wood' && l.owner.id === hh.id);
let k = 0;
while (k++ < 600 && !(hh.carts.some((c) => c.by === id) && at())) Sim.advance(st, 0.1);
assert(k < 600, 'the pawn took the cart to the woods and felled');
// called away there, as a hand command does: released at its work
VB['sim/agents'].release(st, st.agents[id]);
const left = () => hh.carts.some((c) => c.at && c.at.tile === tile);
assert(left(), 'its cart stands at the woods');
const S = K.goalSteps(st, hh.id, 'wood', tile);
assert.deepStrictEqual(
  S.steps.map((s) => s.kind),
  ['leftCart', 'wood'],
  `the fell task lists the cart's fetching first: ${S.steps.map((s) => s.kind)}`,
);
for (let d = 0; d < 8 && Sim.planView(st, id).tasks.some((t) => t.kind === 'wood'); d++) Sim.advance(st, Sim.DAY);
const P = Sim.planView(st, id);
assert(!P.tasks.some((t) => t.kind === 'wood'), 'the fell task ended');
assert.strictEqual(P.last && P.last.which, 'home', `it ended home: ${JSON.stringify(P.last)}`);
for (let k = 0; k < 40 && left(); k++) Sim.advance(st, 0.1); // the last load on its way in
assert(!left(), 'and the cart is home');
console.log(`fellcart: the cart left at ${tile} fetched as the fell task's own step; the task ended home`);
