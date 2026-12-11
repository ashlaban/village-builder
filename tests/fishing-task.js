// @suite integration
// Fishing as a task of the plan (Kim, 11 Dec 2026): a hand-planned household's head adds "fish 3 trips" on a water tile; its members
// make the trips from the nearest bank of that water, each counted on the task as its catch comes home, and the task ends 'caught'
// after the third. The rule's own fishing stays a suggestion meanwhile (only what you plan).
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'],
  { isWater, stock } = VB['sim/fish'];
const { island } = require('./lib/probe.js');
const assert = require('assert');
const { bfs } = VB['sim/hex'];
const st = Sim.seed(island(7), 7, 'solo', null, {});
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const hh = st.households[st.pawns[id].household],
  f = st.farmsteads[hh.farmstead];
for (let d = 0; d < 13; d++) Sim.advance(st, Sim.DAY); // spring, the fishing season open
let tile = -1;
for (const [t] of bfs(st.w, f.house, 7, () => true).dist)
  if (isWater(st.w, t) && stock(st, t) >= VB['sim/rules'].FISH.least && K.goalWhy(st, id, 'fishing', t) === null) {
    tile = t;
    break;
  }
assert(tile >= 0, 'a water tile to fish');
assert.notStrictEqual(K.goalWhy(st, id, 'fishing', f.house), null, 'no fishing on the house tile');
assert.strictEqual(Sim.plan(st, id, 'add', { fishing: tile, n: 3 }), true);
const task = () => Sim.planView(st, id).tasks.find((t) => t.kind === 'fishing');
assert(task(), 'the fishing task is in the plan');
let trips = 0;
for (let h = 0; h < 24 * 6 && task(); h++) {
  const j = st.jobs.get(`fish:h${hh.id}:w${tile}`);
  assert(
    h === 0 || !j || !j.suggested,
    'its trip is planned work, not a suggestion (from the review the edit asks for)',
  );
  Sim.advance(st, 1);
}
const P = Sim.planView(st, id);
assert(!task(), 'the fishing task ended within 6 days');
assert.strictEqual(P.last && P.last.which, 'caught', `it ended caught: ${JSON.stringify(P.last)}`);
const ideas = [...st.jobs.values()].filter((j) => j.kind === 'fish' && j.owner.id === hh.id && !j.key.includes(':w'));
assert(
  ideas.every((j) => j.suggested),
  "the rule's own fishing is only suggested",
);
// a suggestion added from the suggestions row by its key is open to the household's hands at once, not only after the review (the
// playtest of 11 Dec: "job fish:h0:… is not pawn 0's to take" while Who was "whoever is free")
let idea = null;
for (let h = 0; h < 24 * 4 && !idea; h++) {
  Sim.advance(st, 1);
  idea = [...st.jobs.values()].find((j) => j.suggested && j.owner && j.owner.id === hh.id) || null;
}
assert(idea, 'an idea of the rules is suggested');
assert.strictEqual(Sim.plan(st, id, 'add', { key: idea.key }), true);
assert(
  !idea.suggested && !(idea.named && !idea.named.length),
  `planned by key, open at once: ${JSON.stringify(idea.named)}`,
);
console.log(`fishing-task: fish 3 trips at water ${tile} ended caught`);
