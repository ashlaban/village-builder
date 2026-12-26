// @suite fast
// The gifts that keep a name (sim/works): a rich head gives its village a bridge or a church, a facility of its household; a bridge opens the
// river and is saved, closes when it rots and falls in unmended; its giver has standing while it stands, by how it is kept, and after its
// death the head of its house who descends from it, but no stranger. On a small constructed state.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { state } = require('./lib/probe.js');
const Works = VB['sim/works'],
  Rec = VB['sim/facilityrecords'],
  { issue } = VB['sim/commands'],
  { YEAR } = VB['sim/rules'],
  { statusOf } = VB['sim/society'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('WORKS FAIL:', m);
  }
};
const st = state(),
  w = st.w,
  f = st.farmsteads.find((x) => x.household !== null),
  hh = st.households[f.household],
  giver = hh.holder,
  me = { type: 'household', id: hh.id };
const works = (id) => statusOf(st, id).from.find((x) => x.k === 'works').v;
const give = (kind, tile) =>
  issue(st, { actor: giver, verb: 'project', target: hh.id, args: { what: 'work', kind, tile }, source: 'pawn' });
// a river tile between two dry banks: laid by hand beside the farm
const river = [...Array(w.N).keys()].find(
  (t) =>
    !w.water[t] &&
    !w.river[t] &&
    !st.used.has(t) &&
    [0, 1, 2, 3, 4, 5].every((k) => w.nb[t * 6 + k] >= 0 && !w.water[w.nb[t * 6 + k]] && !w.river[w.nb[t * 6 + k]]),
);
check(/two banks/.test(give('bridge', river)), 'no bridge over dry land');
for (const d of [0, 3]) w.river[w.nb[river * 6 + d]] = 100;
w.river[river] = 100;
check(give('nosuch', river) === 'no such work', 'an unknown work is refused');
check(give('bridge', river) === true, 'a head gives a bridge');
const fac = Rec.at(st, river);
check(fac && fac.giver === giver && fac.from === f.id && fac.built === null, 'the work names its giver');
check(works(giver) === 0, 'half built it gives nothing');
check(/something stands/.test(give('bridge', river)), 'not begun twice');
// raised (its work is sim/facilities', tests/facilities.js)
const plan = VB['sim/projects'].projectsOf(st, 'household', hh.id).find((p) => p.facility === fac.id);
check(!!plan && plan.steps[0].timber === 6 && plan.steps[0].hours === 40, 'its cost is Kim’s of 12 Nov');
Rec.raiseOn(st, plan);
VB['sim/events'].emit(st, 'stepDone', { type: 'household', id: hh.id, plan });
check(w.crossing[river] === 2, 'the river is crossed there');
check(Math.abs(works(giver) - Works.WORKS.term.bridge) < 1e-9, 'its giver has standing from it');
// its house's later heads
const child = st.pawns.find(
  (p) => p.alive && p.id !== giver && p.household === hh.id && p.father !== giver && p.mother !== giver,
);
if (child) {
  const was = [child.father, hh.holder];
  hh.holder = child.id;
  check(works(child.id) === 0, 'a stranger who holds the farm has no part in it');
  child.father = giver;
  check(works(child.id) > 0, 'a descendant who heads the house has');
  [child.father, hh.holder] = was;
} else check(false, 'the household has another member');
// saved and loaded: the bridge is still open
const s = JSON.parse(JSON.stringify(Sim.save(st)));
check(JSON.stringify(s).includes('crossing'), 'the crossings are saved');
// unmended
fac.condAt -= 8 * YEAR;
Works.season(st);
check(
  w.crossing[river] === 2 && works(giver) < 0.7 * Works.WORKS.term.bridge,
  'worn, it is still crossed and gives less',
);
fac.condAt -= 9 * YEAR;
Works.season(st);
check(w.crossing[river] === 0 && fac.built !== null, 'under a fifth nobody crosses it');
fac.condAt -= 25 * YEAR;
Works.season(st);
check(fac.built === null && works(giver) === 0, 'at the end of its structure it falls in, and the name with it');
void me;
void checkState;
console.log(failed ? `works: ${failed} failed` : 'works ok');
process.exit(failed ? 1 : 0);
