// @suite integration
// A church's walls laid in stone (Kim, 27 Dec 2026; sim/churchstone): by its village's vote, the stone broken and carried to its yard, the
// standing shared by those who laid them; as a farm's gift; and the stone of a smaller church kept for a larger. On small constructed states.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState, aldermen } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { YEAR, DAY } = VB['sim/rules'],
  Parish = VB['sim/parish'],
  Works = VB['sim/works'],
  Stone = VB['sim/churchstone'],
  Records = VB['sim/facilityrecords'],
  { projectsOf } = VB['sim/projects'],
  { issue } = VB['sim/commands'],
  { statusOf } = VB['sim/society'],
  PIETY = VB['sim/traits'].IDX.piety;
for (const k of Works.CHURCHES) Works.WORKS.flock[k] = 5;
Works.WORKS.on.church = Works.WORKS.on.bridge = false; // no head gives one of its own accord here
const land = (rock) =>
  Array.from({ length: 20 }, (_, y) => (y < 5 ? 'F'.repeat(24) : '.'.repeat(18) + (rock ? '^' : '.').repeat(6)));
const made = (rock) => {
  const st = tinyState(tinyWorld(land(rock), { seed: 3 }), [{ at: [11, 10], farms: 4, sizes: [6, 6, 5, 6] }], {
    seed: 5,
  });
  st.w.metres ??= 300;
  aldermen(st);
  return st;
};
const works = (st, id) => statusOf(st, id).from.find((x) => x.k === 'works')?.v ?? 0,
  near = (a, b, text) => assert.ok(Math.abs(a - b) < 1e-6, `${text}: ${a}, not ${b}`),
  stand = (st, fac) => Object.assign(fac, { stage: 5, done: 0, built: st.t, condAt: st.t, condition: 1, structure: 1 });

// ---- by the village ----
const st = made(true),
  v = st.villages[0],
  houses = v.farmsteads.map((id) => st.households[st.farmsteads[id].household]),
  tile = Works.villageSite(st, v, 'chapel'),
  plan = {};
Works.raiseTogether(st, v, plan, 'chapel', tile);
const fac = Records.at(st, tile);
stand(st, fac);
houses.forEach((hh) => (st.pawns[hh.holder].traits[PIETY] = 1));
fac.built = st.t - 6 * YEAR;
Parish.meeting(st, v);
assert.strictEqual(v.parish, undefined, 'with no grain beyond two years there is no stone');
houses.forEach((hh) => (hh.grain.barley += 3000));
Parish.meeting(st, v);
assert.strictEqual(v.parish.kind, Stone.WHAT, 'a village that does well agrees to stone');
const start = st.t;
let saved = false;
while (st.t < start + 3 * YEAR && fac.walls !== 'stone') {
  Sim.advance(st, DAY / 4);
  if (saved || !(fac.stones > 3)) continue;
  saved = true;
  assert.strictEqual(fac.walls, undefined, 'the walls wait for their stone');
  const again = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(st))));
  assert.strictEqual(Records.at(again, tile).stones, fac.stones, 'saved and loaded, its stone lies there');
}
const took = (st.t - start) / DAY;
assert.strictEqual(fac.walls, 'stone', 'laid within three years');
assert.ok(fac.built !== null, 'the church stood meanwhile');
assert.ok((fac.stones ?? 0) < 3, `the stone went into the walls (${fac.stones} left)`);
const masons = Object.keys(fac.masons).filter((id) => st.pawns[id].alive),
  sum = masons.reduce((n, id) => n + works(st, +id), 0);
assert.ok(masons.length > 2, 'several laid them');
assert.ok(sum > 0 && sum <= Works.WORKS.stone * Works.WORKS.term.chapel + 1e-6, 'they share what the walls give');
assert.match(Stone.wallsWhy(st, fac, v.id), /already/);
checkState(st);
// stone wears half as fast and stands three times as long
Object.assign(fac, { condAt: st.t, condition: 1, structure: 1 });
const F = VB['sim/facilities'],
  now = st.t;
st.t += 5 * YEAR;
const worn = 1 - F.conditionOf(st, fac),
  aged = 1 - F.structureOf(st, fac);
delete fac.walls;
near(1 - F.conditionOf(st, fac), 2 * worn, 'the wear in timber');
assert.ok(1 - F.structureOf(st, fac) > 2.9 * aged, 'the age in timber');
fac.walls = 'stone';
st.t = now;

// ---- as a gift ----
{
  const st = made(true),
    v = st.villages[0],
    [f, g] = v.farmsteads.map((id) => st.farmsteads[id]),
    [hh, other] = [f, g].map((x) => st.households[x.household]),
    t = Works.churchFor(st, f, 'chapel'),
    ask = (by, args) =>
      issue(st, { actor: by.holder, verb: 'project', target: by.id, args: { tile: t, ...args }, source: 'pawn' }),
    finish = (by, kind) => {
      const list = projectsOf(st, 'household', by.id),
        plan = list.find((p) => p.what === kind);
      VB['sim/kinds'].KINDS.wallchurch.done(st, {
        kind: 'wallchurch',
        site: t,
        owner: { type: 'household', id: by.id },
        project: plan.id,
      });
    };
  assert.strictEqual(ask(hh, { what: 'work', kind: 'chapel' }), true);
  assert.match(String(ask(other, { what: Stone.WHAT })), /no church stands/, 'not before it stands');
  const chapel = stand(st, Records.at(st, t));
  projectsOf(st, 'household', hh.id).splice(0);
  assert.ok(Works.worksAt(st, other, t).includes(Stone.WHAT), 'another farm of the village may give the walls');
  assert.strictEqual(ask(other, { what: Stone.WHAT }), true);
  assert.match(String(ask(hh, { what: Stone.WHAT })), /being laid/, 'one at a time');
  assert.match(String(Works.placeWhy(st, f, 'church', t)), /being laid/, 'and no larger church meanwhile');
  chapel.stones = 40;
  finish(other, Stone.WHAT);
  assert.strictEqual(chapel.walls, 'stone');
  assert.strictEqual(chapel.stones, undefined);
  assert.strictEqual(projectsOf(st, 'household', other.id).length, 0, 'its plan is done');
  near(works(st, hh.holder), Works.WORKS.term.chapel, 'the giver of the chapel');
  near(works(st, other.holder), Works.WORKS.stone * Works.WORKS.term.chapel, 'the giver of its walls');
  // a larger church in its place has its stone
  assert.strictEqual(ask(hh, { what: 'work', kind: 'church/small' }), true);
  const small = Records.at(st, t),
    p = projectsOf(st, 'household', hh.id).find((x) => x.facility === small.id);
  small.stage = 4;
  Records.raiseOn(st, p);
  projectsOf(st, 'household', hh.id).splice(0);
  assert.strictEqual(small.stones, 40, 'the stone of the chapel lies in the yard');
  assert.strictEqual(small.walls, undefined, 'the larger is of timber at first');
  near(works(st, other.holder), Works.WORKS.stone * Works.WORKS.term.chapel, 'the name of the walls is kept');
  const [step] = Works.workSteps(st, t, Stone.WHAT);
  assert.deepStrictEqual([step.stone, step.brought], [80, 40], 'and is laid again in the new one');
  // fallen in, its stone is left and its names are gone
  small.stones = 80;
  assert.strictEqual(ask(other, { what: Stone.WHAT }), true);
  finish(other, Stone.WHAT);
  small.condAt -= 2000 * YEAR;
  Works.season(st);
  assert.ok(small.built === null && !small.walls && !small.walled);
  assert.strictEqual(small.stones, 80);
  near(works(st, other.holder), 0, 'the name gone with it');
}
// ---- no rock near ----
{
  const st = made(false),
    v = st.villages[0],
    t = Works.villageSite(st, v, 'chapel');
  Works.raiseTogether(st, v, {}, 'chapel', t);
  assert.match(Stone.wallsWhy(st, stand(st, Records.at(st, t)), v.id), /no rock/);
}
console.log(
  `churchstone ok: a village laid its chapel in stone in ${took.toFixed(0)} days, ${masons.length} at the walls`,
);
