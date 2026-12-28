// @suite integration
// A mill given to its village by a rich farm (Kim, 27 Dec 2026; sim/millgift): a water mill by the brook, or a windmill with none; raised by the
// giver's household, it is the village's own once it stands, and the giver has the name of it, then an heir on the farm; and walls of stone for
// the mill the village has. On a small constructed state, as tests/mill.js.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { tinyWorld, tinyState, tileAt } = require('./lib/tiny.js'),
  { checkState, checkCaches } = require('./lib/invariants.js'),
  { FRESH } = VB['world/water'];
const Works = VB['sim/works'],
  Mill = VB['sim/mill'],
  Gift = VB['sim/millgift'],
  Records = VB['sim/facilityrecords'],
  Projects = VB['sim/projects'],
  { KINDS } = VB['sim/kinds'],
  { makingOf } = VB['sim/makings'],
  { issue } = VB['sim/commands'];
const state = (wet) => {
  const w = tinyWorld(Array(18).fill('.'.repeat(28)), { seed: 7 });
  if (wet) {
    const t = tileAt(w, 9, 3);
    w.river[t] = 1;
    w.fresh[t] = FRESH.BROOK;
  }
  return tinyState(w, [{ at: [9, 9], farms: 3, sizes: [5, 5, 5] }], { seed: 7, herds: true });
};
const standing = (st, id) => Works.nameTerm(st, st.pawns[id]);
const near = (a, b) => assert(Math.abs(a - b) < 1e-3, `${a}, not ${b}`);
for (const wet of [true, false]) {
  const st = state(wet),
    v = st.villages[0],
    [hh, next] = v.farmsteads.map((id) => st.households[st.farmsteads[id].household]),
    f = st.farmsteads[hh.farmstead],
    kind = wet ? 'mill' : 'windmill',
    other = wet ? 'windmill' : 'mill',
    // the offer of a head with grain to spare, and of one without
    offer = (grain) => Works.offers(st, hh, f, grain).find((o) => o.lean === 'mill');
  assert(offer(1000) && offer(1000).work === `${kind}/given`, `a ${kind} is offered`);
  assert(!offer(1), 'not by a head with no grain to spare');
  const last = v.farmsteads.pop();
  assert.match(Gift.millWhy(st, hh, f, kind), /3 farms/, 'not to a hamlet, as the village builds none there');
  v.farmsteads.push(last);
  assert.strictEqual(typeof Gift.millWhy(st, hh, f, other), 'string', `no ${other} there`);
  const { tile, work } = offer(1000),
    begin = (h, args) => issue(st, { actor: h.holder, verb: 'project', target: h.id, args, source: 'pawn' });
  assert(Works.worksAt(st, hh, tile).includes(work), 'a player may give it there too');
  assert.strictEqual(begin(hh, { what: 'work', kind: work, tile }), true);
  const fac = Records.at(st, tile),
    plan = Projects.projectsOf(st, 'household', hh.id).find((p) => p.facility === fac.id);
  assert(plan && plan.steps.length === 2 && fac.owner.type === 'household');
  assert.match(Gift.millWhy(st, next, st.farmsteads[next.farmstead], kind), /being given/, 'one at a time');
  assert(!Mill.ownMill(st, v), 'not the village’s while it is raised');
  Mill.meeting(st, v.id);
  assert.strictEqual(v.mill, undefined, 'the meeting waits for the gift');
  for (let k = 0; k < 2; k++)
    KINDS.raisestage.done(st, {
      kind: 'raisestage',
      site: tile,
      owner: { type: 'household', id: hh.id },
      project: plan.id,
    });
  assert(fac.built !== null && fac.kind === kind && Mill.ownMill(st, v) === fac, 'it stands, the village’s own');
  assert(v.millstones && v.mill.site === tile, 'with its millstones');
  st.t += 24; // a mill in reach is looked for once a game day
  st.tick = Math.round(st.t * 10);
  assert(Mill.millFor(st, next, st.farmsteads[next.farmstead]) === fac, 'its neighbours grind there');
  const cond = () => Records.soundness(st, fac);
  near(standing(st, hh.holder), Works.WORKS.term[kind] * cond());
  assert.strictEqual(standing(st, next.holder), 0);
  // the walls of stone, by another farm
  const g = st.farmsteads[next.farmstead];
  assert.strictEqual(Gift.wallsWhy(st, next, g, tile), null);
  assert(Works.worksAt(st, next, tile).includes('millwalls'));
  assert.strictEqual(begin(next, { what: 'millwalls' }), true);
  assert.match(Gift.wallsWhy(st, hh, f), /already/, 'one farm lays them');
  const walls = Projects.projectsOf(st, 'household', next.id).find((p) => p.what === 'millwalls');
  KINDS.givewalls.done(st, {
    kind: 'givewalls',
    site: tile,
    owner: { type: 'household', id: next.id },
    project: walls.id,
  });
  assert.strictEqual(fac.walls, 'stone');
  assert(Works.isDone(st, 'millwalls', tile));
  near(standing(st, next.holder), Works.WORKS.term.millwalls);
  near(standing(st, hh.holder), Works.WORKS.term[kind]);
  // an heir on the farm has the name after the giver
  const heir = hh.members.find((id) => st.pawns[id].father === hh.holder || st.pawns[id].mother === hh.holder);
  if (heir !== undefined) {
    const giver = hh.holder;
    hh.holder = heir;
    near(standing(st, heir), Works.WORKS.term[kind]);
    hh.holder = giver;
  }
  const back = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(st))));
  near(standing(back, hh.holder), Works.WORKS.term[kind]);
  assert.deepStrictEqual([...checkState(st), ...checkCaches(st)], []);
  assert(makingOf('millwalls').why(st, hh, f), 'walled once');
  // fallen in, the names go with it
  Records.fallIn(st, fac);
  assert.strictEqual(standing(st, hh.holder) + standing(st, next.holder), 0);
}
console.log('millgift ok: a rich farm gives its village a mill, or walls of stone for it, and has the name of it');
