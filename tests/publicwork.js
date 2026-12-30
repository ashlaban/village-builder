// @suite integration
// A bridge or a church given by a player (Kim, 27 Dec 2026; sim/publicwork): a task of the plan at the tile chosen, held to the rules a head
// is held to; the plan begins it, fetches its timber and raises it stage by stage until it stands; an heir's task enlarges the church; its walls are laid in stone.
// Populous at seed 8 on the small island, a brook laid by hand beside the farm.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  Works = VB['sim/works'],
  Records = VB['sim/facilityrecords'],
  { projectsOf } = VB['sim/projects'],
  { taskPlan } = VB['sim/steps'],
  { goalWhy } = VB['sim/kinds'],
  { setAutoOff } = require('./lib/byhand.js')(VB),
  { checkState } = require('./lib/invariants.js');
for (const k of Works.CHURCHES) Works.WORKS.flock[k] = 0; // the island's few people are enough for a church
const st = Sim.seed(island(8), 8, 'populous'),
  { w } = st;
Sim.advance(st, 30);
let church = -1;
const f = st.farmsteads.find((x) => x.household !== null && (church = Works.churchFor(st, x)) >= 0),
  hh = st.households[f.household],
  id = hh.holder,
  around = (t) => [0, 1, 2, 3, 4, 5].map((k) => w.nb[t * 6 + k]),
  far = (t) => Math.hypot(w.hx[t] - w.hx[f.house], w.hy[t] - w.hy[f.house]),
  // the dry tile nearest the house with dry land all round it, and nothing on it: a river is laid through it
  river = [...Array(w.N).keys()]
    .filter(
      (t) => t !== church && [t, ...around(t)].every((j) => j >= 0 && !w.water[j] && !w.river[j] && !st.used.has(j)),
    )
    .sort((a, b) => far(a) - far(b))[0];
for (const t of [river, around(river)[0], around(river)[3]]) w.river[t] = 100;
w.crossing[river] = 0;
Sim.inhabit(st, id);
setAutoOff(st, id);
const add = (tile, pawn = id) => Sim.plan(st, pawn, 'add', { publicwork: tile }),
  last = () => taskPlan(st, id).last;
// the days until `ok` holds, at most `most`
const until = (ok, most) => {
  let d = 0;
  for (; d < most && !ok(); d++) Sim.advance(st, Sim.DAY);
  assert(ok(), `not within ${most} game days: ${JSON.stringify(Sim.planView(st, id).tasks)}`);
  return d;
};
// refused, each with its reason
assert.strictEqual(typeof add(f.house), 'string', 'no church on the house');
const other = st.living.find((p) => p !== id && st.pawns[p].household === hh.id);
assert.match(String(goalWhy(st, other, 'publicwork', church)), /head/, 'only the head gives');
// a bridge
assert.strictEqual(add(river), true);
assert.match(String(add(river)), /already planned/, 'once');
until(() => Records.at(st, river)?.built != null, 24);
assert.strictEqual(w.crossing[river], 2, 'it is crossed');
assert.strictEqual(Records.at(st, river).giver, id);
Sim.advance(st, 2);
assert.strictEqual(last().which, 'built', 'its task leaves the plan as done');
// a church: begun, and worked at by the plan
assert.strictEqual(add(church), true);
until(() => Records.at(st, church)?.done > 0, 12);
assert.strictEqual(goalWhy(st, id, 'publicwork', church), null, 'dropped, it could be planned again');
// raised by hand here; its giver may not enlarge it, an heir may
const fac = Records.at(st, church),
  plans = projectsOf(st, 'household', hh.id);
plans.splice(
  plans.findIndex((p) => p.facility === fac.id),
  1,
);
Object.assign(fac, { stage: 5, done: 0, built: st.t, condAt: st.t, condition: 1 });
Sim.advance(st, 2);
assert.notStrictEqual(Works.worksAt(st, hh, church)[0], 'enlarge', 'its giver does not enlarge it');
// its walls in stone, by its giver too
assert.strictEqual(add(church), true);
until(() => fac.stones > 0, 12);
assert.match(String(add(church)), /already planned/);
fac.stones = 170;
projectsOf(st, 'household', hh.id).find((p) => p.what === 'stonechurch').steps[0].brought = 170;
until(() => [...st.jobs.values()].some((j) => j.kind === 'wallchurch' && j.done > 0), 12);
while ([...st.jobs.values()].some((j) => j.kind === 'wallchurch' && j.claims.length)) Sim.advance(st, 1); // nobody at it: a leg under way keeps its length
projectsOf(st, 'household', hh.id).find((p) => p.what === 'stonechurch').steps[0].hours = 1;
for (const j of st.jobs.values()) if (j.kind === 'wallchurch') j.hours = j.done + 1;
until(() => fac.walls === 'stone', 6);
Sim.advance(st, 2);
assert.strictEqual(last().which, 'built');
fac.giver = st.living.find((p) => st.pawns[p].household !== hh.id);
assert.strictEqual(add(church), true);
until(() => projectsOf(st, 'household', hh.id).some((p) => p.what === 'enlarge'), 6);
// the river was laid by hand, so the walk to fresh water does not know it
const violations = (checkState(st) || []).filter((v) => !v.startsWith('w.fresh'));
assert.deepStrictEqual(violations, []);
console.log('publicwork ok');
