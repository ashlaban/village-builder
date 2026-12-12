// @suite integration
// The cull at any time, as a task of the plan (Kim, 12 Dec 2026: cull any time; the Cull act on the house): a hand-planned household's
// head chooses an animal out of the autumn, its slaughter is only suggested until the head plans the cull at the house, then a member
// slaughters it and the task ends 'culled'. The cull is refused anywhere but the house, and with nothing marked.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'],
  H = VB['sim/herds'];
const { island } = require('./lib/probe.js');
const assert = require('assert');
const st = Sim.seed(island(7), 7, 'solo', null, {});
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const hh = st.households[st.pawns[id].household],
  f = st.farmsteads[hh.farmstead];
Sim.advance(st, Sim.DAY);
const herds = H.herdsOf(st, hh);
assert(herds.length, 'the settler keeps animals');
const c0 = VB['sim/rules'].cal(st.t);
assert.notStrictEqual(c0.season, 2, `out of the autumn: season ${c0.season}`);
assert.match(String(K.goalWhy(st, id, 'cull', f.house)), /no animal/, 'nothing marked: no cull to plan');
const herd = herds.find((x) => (x.species === 'sheep' ? x.ewes > 0 : x.head.length > 0));
const pick = herd.species === 'sheep' ? { herd: herd.id, sheep: 'ewe' } : { herd: herd.id, head: herd.head[0].id };
const count = () => (herd.species === 'sheep' ? herd.ewes : herd.head.length),
  n0 = count();
const r = Sim.command(st, { actor: id, verb: 'cull', target: hh.id, args: { animals: [pick] }, source: 'player' });
assert.strictEqual(r, true, `the head culls out of the autumn: ${r}`);
assert.strictEqual(herd.cull.length, 1, 'one animal marked');
const jobs = () => [...(st.jobsBy.get(`household:${hh.id}`) || [])].filter((j) => j.kind === 'slaughter');
for (let h = 0; h < 24 && !jobs().length; h++) Sim.advance(st, 1);
assert(jobs().length && jobs().every((j) => j.suggested), 'unplanned, its slaughter is only suggested');
assert.notStrictEqual(K.goalWhy(st, id, 'cull', f.house + 1), null, 'no cull off the house');
assert.strictEqual(Sim.plan(st, id, 'add', { cull: f.house }), true, 'the cull planned at the house');
const task = () => Sim.planView(st, id).tasks.find((t) => t.kind === 'cull');
assert(task(), 'the cull task is in the plan');
for (let h = 0; h < 24 * 6 && task(); h++) Sim.advance(st, 1);
const P = Sim.planView(st, id);
assert(!task(), 'the cull task ended within 6 days');
assert.strictEqual(P.last && P.last.which, 'culled', `it ended culled: ${JSON.stringify(P.last)}`);
assert.strictEqual(count(), n0 - 1, `the animal was slaughtered: ${n0} -> ${count()}`);
console.log(`culltask: a ${pick.sheep || 'head of cattle'} culled in season ${c0.season}, the task ended culled`);
