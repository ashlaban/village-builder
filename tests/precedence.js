// @suite fast
// The household's plan before a member's own (Kim, 4 Dec: it restricts the member's own plan; pawn controller step 5): a member not its
// head, on its own plan, takes the household's tasks named for it before its own (those named for no one still come after its own).
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { nextOf } = VB['sim/controller'];
const { clearKept } = require('./lib/byhand.js')(VB);
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
Sim.advance(st, 3);
const hh = st.households[2],
  head = hh.holder,
  wife = hh.members.find((id) => id !== head && st.pawns[id].sex === 'f' && st.pawns[id].role !== 'child');
assert.ok(wife !== undefined, 'a wife');
const byHand = (id) => {
  const had = st.plans.pawns.has(id);
  Sim.setAuto(st, id, false);
  clearKept(st, id, had);
};
Sim.inhabit(st, head);
byHand(head);
Sim.advance(st, 24);
byHand(wife);
const f = st.farmsteads[hh.farmstead],
  plowed = () => f.fields.filter((fd) => fd.stage === 'plowed').map((fd) => fd.tile);
for (const fd of f.fields) if (fd.stage === 'stubble' && plowed().length < 2) fd.stage = 'plowed'; // as tests/controller.js
const [mine, free] = plowed();
assert.ok(mine !== undefined && free !== undefined, 'two fields to sow');
// her own task first in her plan, then the head's for her and one for no one named
assert.strictEqual(Sim.plan(st, wife, 'add', { plant: free }), true, 'her own sowing');
const own = () => nextOf(st, wife),
  posted = (tile) => [...st.jobsBy.get(`household:${hh.id}`)].some((j) => j.site === tile);
for (let n = 0; n < 480 && !posted(free); n++) Sim.advance(st, 0.1); // the household's next planning posts it
assert.ok(posted(free), 'her sowing is posted');
assert.strictEqual(Sim.plan(st, head, 'add', { plant: mine, hand: wife }), true, "the head's sowing, hers");
for (let n = 0; n < 480 && !posted(mine); n++) Sim.advance(st, 0.1);
assert.ok(posted(mine), "the head's sowing is posted");
const next = own();
assert.ok(
  next && next.plan && next.plan.site === mine,
  `the household's task named for her goes before her own: ${JSON.stringify(next && next.plan)}`,
);
assert.deepStrictEqual(checkState(st), [], 'invariants');

// a member on its own plan in a household its head runs automatically is given its list of the household's day, and its controller
// feeds it that list's work first (Kim, 4 Dec: the head lays out its day; sim/day dayCmd through sim/controller feed)
{
  const s2 = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
  Sim.advance(s2, 3);
  const h2 = s2.households[2],
    w2 = h2.members.find((id) => id !== h2.holder && s2.pawns[id].sex === 'f' && s2.pawns[id].role !== 'child');
  const had = s2.plans.pawns.has(w2);
  Sim.setAuto(s2, w2, false);
  clearKept(s2, w2, had);
  assert.strictEqual(Sim.plan(s2, w2, 'sleep', { from: 22, until: 6 }), true, 'she plans: her sleeping hours');
  const froms = new Set();
  let listed = false;
  for (let n = 0; n < 240; n++) {
    Sim.advance(s2, 0.1);
    const day = s2.plans.households.get(h2.id).day;
    if (day && day.lists[w2] && day.lists[w2].length) listed = true;
    const q = Sim.controlOf(s2, w2).queue[0];
    if (q && q.plan) froms.add(q.plan.from);
  }
  assert.ok(listed, 'her household allots her a list of its day');
  assert.ok(froms.has('day'), `her controller feeds her the day's work: ${[...froms]}`);
  assert.deepStrictEqual(checkState(s2), [], 'invariants, a member fed its day');
}
console.log(
  "precedence ok: a member takes the household's task named for it before its own; on its own plan, its day's list first",
);
