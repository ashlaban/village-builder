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
// a church (Kim, 27 Dec 2026): off the roads and up to eight steps from its giver, its yard closed, enlarged by an heir
w.metres ??= 300;
for (const k of Works.CHURCHES) Works.WORKS.flock[k] = 1;
const { hexSteps } = VB['sim/hex'],
  yard = Works.churchFor(st, f);
check(
  yard >= 0 && hexSteps(w, yard, f.house) <= 8 && hexSteps(w, yard, f.house) >= 2,
  'a church has a place near its giver',
);
check(w.worn[yard] < 2 && !w.trees[yard] && !w.water[yard] && !w.river[yard], 'on open ground off the roads');
check(give('church', yard) === true, 'a head gives a church');
const church = Rec.at(st, yard);
check(w.dev[yard] === 3 && st.used.has(yard), 'its yard is closed to other uses and to passers-by');
check(![-1, 1, 2].includes(w.gate[yard]), `its gate is not behind the church (${w.gate[yard]})`);
check(w.yard[yard] === -1, 'a churchyard is no farm yard: nothing of a farm stands there to walk round');
check(!!VB['sim/routes'].findRoute(w, f.house, yard, Infinity), 'it is reached by its gate');
Object.assign(church, { stage: 5, built: st.t, condAt: st.t, condition: 1 });
const { makingOf } = VB['sim/makings'],
  why = () => makingOf('enlarge').why(st, hh, f);
check(/an heir/.test(why()), 'its giver does not enlarge it');
const plans = VB['sim/projects'].projectsOf(st, 'household', hh.id);
plans.splice(0, plans.length);
hh.holder = child.id;
child.father = giver;
const before = works(child.id);
check(Math.abs(before - Works.WORKS.term.church) < 1e-9, "its giver's heir has the name of it");
check(why() === null, 'an heir may enlarge it');
const { steps } = makingOf('enlarge').begin(st, hh, f);
check(steps[0].place === yard && steps[0].hours === 500 && steps[0].timber === 12, 'at its cost');
const said = issue(st, {
  actor: child.id,
  verb: 'project',
  target: hh.id,
  args: { what: 'enlarge' },
  source: 'pawn',
});
check(said === true, `the heir begins it (${said})`);
const larger = VB['sim/projects'].projectsOf(st, 'household', hh.id).find((p) => p.what === 'enlarge');
VB['sim/kinds'].KINDS.enlargechurch.done(st, {
  kind: 'enlargechurch',
  site: yard,
  owner: { type: 'household', id: hh.id },
  project: larger.id,
});
check(church.enlarged && church.enlarged.by === child.id, 'enlarged, it names the heir too');
check(Math.abs(works(child.id) - before - Works.WORKS.enlarge.term) < 1e-9, 'and gives standing of its own');
check(/no church/.test(why()), 'it is enlarged once');
const again = Sim.load(state().w, JSON.parse(JSON.stringify(Sim.save(st))));
check(
  again.w.dev[yard] === 3 && again.w.gate[yard] === w.gate[yard] && again.used.has(yard),
  'saved and loaded: still closed',
);
check(Rec.at(again, yard).enlarged.by === child.id, 'and still enlarged');
church.condAt -= 400 * YEAR;
Works.season(st);
check(church.built === null && !church.enlarged && w.dev[yard] === 3, 'fallen in, its yard is still a churchyard');
// churches start small and can grow (Kim, 27 Dec 2026): on a second state a chapel, then in its yard a larger church given by another farm
{
  const st = state(),
    w = st.w,
    farms = st.farmsteads.filter((x) => x.household !== null),
    f = farms[0],
    g = farms.find((x) => x !== f && x.village === f.village) || f,
    [hh, other] = [f, g].map((x) => st.households[x.household]),
    ask = (by, kind, tile) =>
      issue(st, {
        actor: by.holder,
        verb: 'project',
        target: by.id,
        args: { what: 'work', kind, tile },
        source: 'pawn',
      }),
    name = (id) => statusOf(st, id).from.find((x) => x.k === 'works').v,
    clear = (by) => VB['sim/projects'].projectsOf(st, 'household', by.id).splice(0);
  w.metres ??= 300;
  const [a, b] = [hh.holder, other.holder],
    tile = Works.churchFor(st, f, 'chapel');
  check(ask(hh, 'chapel', tile) === true, 'a head gives a chapel');
  const chapel = Rec.at(st, tile),
    hours = (k) => Works.workSteps(st, -1, k).reduce((n, x) => n + x.hours + 100 * (x.timber / 12 || 0), 0);
  check(hours('chapel') < hours('church/small') && hours('church/small') < hours('church'), 'the smaller the cheaper');
  check(/something stands/.test(ask(other, 'church', tile)), 'no other while it is being raised');
  Object.assign(chapel, { stage: 5, built: st.t, condAt: st.t, condition: 1 });
  clear(hh);
  check(Math.abs(name(a) - Works.WORKS.term.chapel) < 1e-9, 'the chapel gives standing');
  check(/already/.test(Works.placeWhy(st, f, 'chapel')), 'one chapel is enough');
  const free = [...Array(w.N).keys()].find((t) => t !== tile && !w.water[t] && !w.river[t] && !st.used.has(t));
  check(/takes the place/.test(ask(other, 'church/small', free)), 'a larger one stands where the smaller does');
  check(Works.churchFor(st, g, 'church/small') === tile, 'and a head knows it');
  const said = ask(other, 'church/small', tile);
  check(said === true, `another farm of the village gives a larger one (${said})`);
  const small = Rec.at(st, tile),
    plan = VB['sim/projects'].projectsOf(st, 'household', other.id).find((p) => p.facility === small.id);
  check(small !== chapel && chapel.built !== null && name(a) > 0, 'the chapel stands until it does');
  const again = Sim.load(state().w, JSON.parse(JSON.stringify(Sim.save(st))));
  check(Rec.at(again, tile).id === small.id, 'saved and loaded: the one being raised is found there');
  small.stage = 4;
  Rec.raiseOn(st, plan);
  check(chapel.replaced === small.id && chapel.built === null, 'then it is gone');
  const both = Works.WORKS.term.chapel + Works.WORKS.term['church/small'];
  check(
    a === b ? Math.abs(name(a) - both) < 1e-9 : Math.abs(name(a) - Works.WORKS.term.chapel) < 1e-9,
    'and its giver keeps the name of it',
  );
  if (a !== b) check(Math.abs(name(b) - Works.WORKS.term['church/small']) < 1e-9, 'beside the new one');
  check(Works.churchOf(st, f.village) === small, 'the village has one church');
  small.condAt -= 400 * YEAR;
  Works.season(st);
  check(small.built === null && chapel.built === null && name(a) === 0, 'it falls in, and both names with it');
}
void me;
void checkState;
console.log(failed ? `works: ${failed} failed` : 'works ok');
process.exit(failed ? 1 : 0);
