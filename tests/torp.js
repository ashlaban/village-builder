// @suite fast
// The torp (Kim, 4-5 Dec 2026; sim/torp): a head's farm for its heir is cleared on the village's outland, the best farmland within
// TORP.hours' walk of the home farm first; the village's yes is its alderman's, none while the office is vacant. On a small constructed
// state: a village on meadow, a brook to the east whose banks are the better land.
const VB = require('../src/load.js'),
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const T = VB['sim/torp'],
  { TORP } = T,
  { issue } = VB['sim/commands'],
  Projects = VB['sim/projects'],
  { fertility } = VB['sim/crops'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('TORP FAIL:', m);
  }
};
const rows = Array(16).fill('.'.repeat(40)),
  w = tinyWorld(rows, { seed: 7 });
for (let r = 0; r < 16; r++) {
  w.river[r * w.COLS + 30] = 1; // a brook to the east: the land beside it the best
  w.fresh[r * w.COLS + 30] = VB['world/water'].FRESH.BROOK;
}
const st = tinyState(w, [{ at: [8, 8], farms: 3, sizes: [6, 5, 5] }], { seed: 7 });
const v = st.villages[0],
  hh = st.households[0],
  f = st.farmsteads[hh.farmstead];
const heir = hh.members.find((id) => id !== hh.holder && st.pawns[id].age >= 18 && st.pawns[id].alive);
check(heir !== undefined, 'an adult heir at home');

// the site: by the brook, the better land, within the walk
const site = T.torpSite(st, v, f.house);
check(site !== null, 'a site is found');
check(
  site && fertility(st.w, site.land) > 1 && site.hours <= TORP.hours,
  `the best farmland within ${TORP.hours} hours first (${JSON.stringify(site)}, fertility ${site && fertility(st.w, site.land)})`,
);
check(site && st.owner[site.house] === 0 && !st.used.has(site.house), "outside the village's fields");

// no alderman: no leave
const ask = () =>
  issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'heirFarm', heir }, source: 'pawn' });
v.alderman = null;
const r = ask();
check(typeof r === 'string' && /alderman/.test(r), `no leave while the office is vacant (${r})`);
// an alderman: leave given, the plot begun at the site as the household's project
v.alderman = st.households[1].holder;
VB['sim/graph'].single(st, 'alderman', v.id, v.alderman);
check(ask() === true, "begun with the alderman's leave");
const p = Projects.ownOf(st, hh.id);
check(p && p.what === 'plot' && p.by === hh.id && p.intended === heir, "the household's plot for its heir");
check(p && p.steps[0].places[0].tile === site.house, "at the torp's site");
check(
  st.record.some((e) => e.kind === 'plotStarted' && /leave to clear a torp/.test(e.text)),
  "the alderman's leave told",
);
// (VB-2436) its clearing is nobody's by name, yet its own people's work: the hands of the game weeks on the page hold its hours where
// its bars stand (sim/projectview weeksOf)
{
  const view = VB['sim/projectview'].projectsView(st, hh.holder),
    own = view.projects.filter((P) => P.kind === 'torp').flatMap((P) => P.steps),
    held = own.reduce(
      (n, x) => n + (x.hours * (Math.min(x.end, view.yEnd) - Math.min(x.start, view.yEnd))) / (x.end - x.start),
      0,
    ),
    load = view.hands.reduce((n, m) => n + view.load[m].reduce((a, b) => a + b, 0), 0),
    all = view.weeks.reduce((n, x) => n + x.taken, 0) * view.free;
  check(
    own.length > 0 && own.every((x) => !x.crew.length) && held > 10,
    `the torp's steps name nobody (${held} h in the year shown)`,
  );
  check(all >= load + held - 1e-6, `the weeks hold the torp's ${held} h beside the hands' ${load}: ${all}`);
}
// a torp built stands under the home farm: at the year's reckoning its household owes the home farm TORP.days days of work, once
const other = st.households[2],
  Obligations = VB['sim/obligations'];
// its home farm read from the household that built it (by)
v.plots.push({ id: 99, village: v.id, intended: other.holder, holder: other.holder, started: 0, farmstead: other.farmstead, tiles: [], by: hh.id }); // prettier-ignore
const owed = () =>
  Obligations.due(st, { type: 'household', id: hh.id }, 'creditor', 'days').filter(
    (o) => o.source === 'torp' && o.debtor.id === other.id,
  );
T.oweTorpDays(st);
check(
  owed().length === 1 && owed()[0].owes.days === TORP.days,
  `the torp owes ${TORP.days} days (${JSON.stringify(owed())})`,
);
T.oweTorpDays(st);
check(owed().length === 1, 'once while they are owed');
// called and not worked: it carries, owed on with the next year's days; what is left of the carry shrinks to TORP.keep a year
const plot = v.plots[v.plots.length - 1],
  first = owed()[0];
Obligations.setLevy(st, first.id, { asked: 2.5, window: [0, 1] }); // two and a half days called, none worked
Obligations.lapse(st, first.id, "the test's year ended");
check(Math.abs(plot.carry - 2.5) < 1e-9, `the days called and not worked carry (${plot.carry})`);
T.oweTorpDays(st);
check(
  owed().length === 1 && owed()[0].owes.days === TORP.days + 2,
  `owed with the year's days (${owed()[0].owes.days})`,
);
check(Math.abs(plot.carry - 0.5 * TORP.keep) < 1e-9, `the rest shrinks (${plot.carry})`);
// never called: expires, nothing carries
plot.carry = 0;
Obligations.lapse(st, owed()[0].id, "the test's year ended");
check(plot.carry === 0, 'days never called expire');
v.plots.pop();
check(!checkState(st).length, 'invariants: ' + checkState(st).slice(0, 3).join('; '));
// what a torp owes is its culture's practice (step 5 of "One way to a new farm"; Kim, 14-15 Dec 2026): a yearly rent in its days' worth,
// paid and pressed as a tenancy's, or its days with leave to commute any of them at a premium; and a farm the village cleared owes the
// village's store a rent (village.plots' common), unless its culture holds it owes nothing
{
  const culture = st.cenv.cultures[st.cenv.settlements[v.id].culture],
    rents = (cr) =>
      Obligations.due(st, cr, 'creditor', 'rent').filter((o) => o.debtor.id === other.id && Obligations.isLive(o));
  for (const o of owed()) Obligations.lapse(st, o.id, "the test's year ended");
  v.plots.push({ id: 98, village: v.id, intended: other.holder, holder: other.holder, started: 0, farmstead: other.farmstead, tiles: [], by: hh.id }); // prettier-ignore
  culture.practices.torpOwes = 'rent';
  T.oweTorpDays(st);
  T.layFarmRents(st);
  const hr = { type: 'household', id: hh.id };
  check(!owed().length, 'a torp that owes rent owes no days');
  check(
    rents(hr).length === 1 && rents(hr)[0].owes.rations === TORP.rent,
    `the torp owes its home farm ${TORP.rent} rations of rent (${JSON.stringify(rents(hr))})`,
  );
  culture.practices.torpOwes = 'grain';
  T.oweTorpDays(st);
  check(
    owed().length === 1 && Math.abs(owed()[0].terms.commute - 3 * TORP.premium) < 1e-9,
    `its days, each to be bought off for ${3 * TORP.premium} rations (${owed().length && owed()[0].terms.commute})`,
  );
  for (const o of [...owed(), ...rents(hr)]) Obligations.lapse(st, o.id, "the test's year ended");
  v.plots.pop();
  culture.practices.torpOwes = 'days';
  // a village plot: rent to the village's store, none where its culture holds it owes nothing
  const vr = { type: 'village', id: v.id };
  v.plots.push({ id: 97, village: v.id, intended: other.holder, holder: other.holder, started: 0, farmstead: other.farmstead, tiles: [], common: true }); // prettier-ignore
  culture.practices.plotOwes = 'nothing';
  T.layFarmRents(st);
  check(!rents(vr).length, 'a village plot owes nothing where its culture holds so');
  culture.practices.plotOwes = 'rent';
  T.layFarmRents(st);
  check(
    rents(vr).length === 1 && rents(vr)[0].owes.rations === TORP.rent,
    `a village plot owes the village's store ${TORP.rent} rations (${rents(vr).length})`,
  );
  other.grain = { barley: 1000 };
  VB['sim/paying'].payDues(st);
  check(rents(vr).length === 0, "the plot's rent paid from its grain at the rent day");
  v.plots.pop();
  check(!checkState(st).length, 'invariants with the rents: ' + checkState(st).slice(0, 3).join('; '));
}
// some way off (Kim, 13 Dec 2026): with its own village's wood full, the torp goes to the nearest other village whose wood has room and
// whose alderman gives leave
{
  const s2 = tinyState(
    tinyWorld(Array(16).fill('.'.repeat(40)), { seed: 7 }),
    [
      { at: [8, 8], farms: 3, sizes: [6, 5, 5] },
      { at: [28, 8], farms: 2, sizes: [4, 4] },
    ],
    { seed: 7, hearths: true },
  );
  const [a, b] = s2.villages,
    h0 = s2.households[a.farmsteads.map((id) => s2.farmsteads[id].household)[0]];
  for (const u of [a, b]) {
    u.alderman = s2.households[s2.farmsteads[u.farmsteads[1]].household].holder;
    VB['sim/graph'].single(s2, 'alderman', u.id, u.alderman);
  }
  a.hearths = 99;
  b.hearths = 99;
  check(T.torpPlace(s2, h0)?.village === a, 'its own village while its wood has room');
  a.hearths = 3;
  check(T.torpPlace(s2, h0)?.village === b, `its own wood full: the neighbour's (${T.torpPlace(s2, h0)?.village.id})`);
  check(T.torpWhy(s2, h0) === null, 'a torp is open');
  const kid = h0.members.find((id) => id !== h0.holder && s2.pawns[id].age >= 18 && s2.pawns[id].alive);
  const begun = issue(s2, {
    actor: h0.holder,
    verb: 'project',
    target: h0.id,
    args: { what: 'heirFarm', heir: kid },
    source: 'pawn',
  });
  check(begun === true, `begun (${begun})`);
  check(
    s2.record.some((e) => e.kind === 'plotStarted' && e.village === b.id),
    "begun in the neighbour's village, its alderman's leave told",
  );
  b.hearths = 2;
  check(
    T.torpPlace(s2, h0) === null && /can warm no more/.test(T.torpWhy(s2, h0)),
    'both full, no new land in reach: none, and why',
  );
}
// new land (Kim, 13 Dec 2026: "in a new village as well"): its own wood full and no village in reach with room, a torp on wilderness
// far enough from every village's centre founds a new village when it is moved into:
// a torp on new land for a grown child of household 0, begun by its own alderman's leave, its cottage roofed
function newLandTorp() {
  const rows = Array(16).fill('.'.repeat(30) + 'F'.repeat(6) + '.'.repeat(24));
  const s3 = tinyState(tinyWorld(rows, { seed: 7 }), [{ at: [8, 8], farms: 3, sizes: [6, 5, 5] }], {
    seed: 7,
    hearths: true,
  });
  const a = s3.villages[0],
    h0 = s3.households[0];
  a.alderman = s3.households[1].holder;
  VB['sim/graph'].single(s3, 'alderman', a.id, a.alderman);
  a.hearths = 3;
  const at = T.torpPlace(s3, h0);
  check(
    at && at.village === a && at.found,
    `new land, by its own alderman's leave (${JSON.stringify(at && at.found)})`,
  );
  const kid = VB['sim/records']
    .childrenOf(s3, h0.holder)
    .find((id) => s3.pawns[id].age >= 18 && s3.pawns[id].household === h0.id);
  check(
    issue(s3, {
      actor: h0.holder,
      verb: 'project',
      target: h0.id,
      args: { what: 'heirFarm', heir: kid },
      source: 'pawn',
    }) === true,
    'begun',
  );
  const p = Projects.ownOf(s3, h0.id),
    house = p.steps[0].places[0].tile;
  check(
    p.newLand === a.id &&
      s3.villages.every((u) => VB['sim/hex'].hexSteps(s3.w, house, u.center) >= VB['sim/rules'].SETTLE.centreApart),
    'on new land, apart',
  );
  p.open = p.steps.length - 1;
  for (const s of p.steps) if (s.wood !== undefined) s.wood = 99;
  p.steps[p.open].done = p.steps[p.open].hours;
  return { s3, a, h0, kid, p, house };
}
{
  const { s3, a, kid, p, house } = newLandTorp();
  p.to = kid;
  const n = s3.villages.length;
  VB['sim/cottage'].finishCottage(s3, p);
  check(s3.villages.length === n + 1, 'moved into: a village founded');
  const nv = s3.villages[n];
  check(
    nv && nv.center === house && nv.farmsteads.length === 1 && nv.founded.from === a.id,
    `its first farm, from ${a.name}`,
  );
  check(nv && s3.farmsteads[nv.farmsteads[0]].household === s3.pawns[kid].household, 'the child holds it');
  check(!checkState(s3).length, 'invariants: ' + checkState(s3).slice(0, 3).join('; '));
}
{
  // its child dead, the roofed torp passes to the village, whose pick moves in by the Decision "Move to …" as into any plot: not while a
  // provision is short, and its village is founded only then, as the child's would be
  const { s3, a, h0, kid, p, house } = newLandTorp();
  p.to = kid;
  VB['sim/lifecycle'].killPawn(s3, kid, 'killed');
  s3.demand = s3.living.filter((id) => s3.pawns[id].age >= 18 && !VB['sim/holding'].landed(s3, id));
  check(s3.demand.length > 0, 'a landless adult waits');
  const grain = s3.households.map((h) => h.grain),
    n = s3.villages.length,
    farms = s3.farmsteads.length;
  for (const h of s3.households) h.grain = { barley: 0 };
  VB['sim/cottage'].finishCottage(s3, p);
  check(p.by === undefined && p.to !== null && p.to !== kid, `the village's pick is to have it (${p.to})`);
  check(
    s3.villages.length === n && s3.farmsteads.length === farms && s3.pawns[p.to].household !== null,
    'no grain for the winter: the pick does not move, nothing is founded',
  );
  s3.households.forEach((h, i) => (h.grain = { ...grain[i], barley: 5000 }));
  VB['sim/moving'].movingDay(s3);
  const nv = s3.villages[n];
  check(
    nv && nv.center === house && nv.founded.from === a.id && nv.farmsteads.length === 1 && a.farmsteads.length === 3,
    `moved once it could: a village founded on the new land (${JSON.stringify(nv && nv.farmsteads)})`,
  );
  check(nv && s3.farmsteads[nv.farmsteads[0]].household === s3.pawns[p.to].household, 'the pick holds its farm');
  check(s3.pawns[p.to].household !== h0.id, 'a household of its own');
  check(!checkState(s3).length, 'invariants: ' + checkState(s3).slice(0, 3).join('; '));
}
// a head who plans by hand (automatic planning off): the torp's work is its project's, so it is posted for its people as any head's is
{
  const s4 = tinyState(tinyWorld(rows, { seed: 7 }), [{ at: [8, 8], farms: 3, sizes: [6, 5, 5] }], { seed: 7 }),
    h0 = s4.households[0],
    a = s4.villages[0];
  a.alderman = s4.households[1].holder;
  VB['sim/graph'].single(s4, 'alderman', a.id, a.alderman);
  VB.sim.inhabit(s4, h0.holder);
  require('./lib/byhand.js')(VB).setAutoOff(s4, h0.holder);
  const kid = h0.members.find((id) => id !== h0.holder && s4.pawns[id].age >= 18 && s4.pawns[id].alive);
  const begun = issue(s4, {
    actor: h0.holder,
    verb: 'project',
    target: h0.id,
    args: { what: 'heirFarm', heir: kid },
    source: 'player',
  });
  check(begun === true, `begun by a head who plans by hand (${begun})`);
  VB.sim.advance(s4, VB['sim/rules'].DAY);
  const work = [...s4.jobs.values()].filter((j) => j.key.startsWith('plot:'));
  check(work.length > 0, "its first work is posted within a day, with no task of the head's plan for it");
  check(
    work.every((j) => !j.named),
    'open to the household, not a suggestion',
  );
}
// a farm cleared with no one named (Kim, 28 Dec 2026: it may be let as well): cleared and built as any, still its household's once roofed
{
  const wooded = Array(16).fill('.'.repeat(30) + 'F'.repeat(6) + '.'.repeat(24)); // timber for its walls
  const s6 = tinyState(tinyWorld(wooded, { seed: 7 }), [{ at: [8, 8], farms: 3, sizes: [6, 5, 5] }], { seed: 7 }),
    h0 = s6.households[0],
    a = s6.villages[0];
  a.alderman = s6.households[1].holder;
  VB['sim/graph'].single(s6, 'alderman', a.id, a.alderman);
  VB.sim.inhabit(s6, h0.holder);
  const begun = issue(s6, {
    actor: h0.holder,
    verb: 'project',
    target: h0.id,
    args: { what: 'heirFarm' },
    source: 'player',
  });
  check(begun === true, `begun for no one named (${begun})`);
  const p = Projects.ownOf(s6, h0.id),
    X = VB['sim/expansion'];
  check(p && !('intended' in p) && p.to === null, 'no one on its plan');
  for (let d = 0; d < 40 && !X.finished(p); d++) VB.sim.advance(s6, VB['sim/rules'].DAY);
  check(X.finished(p), `built within 40 days (stage ${p.open})`);
  check(Projects.projectsOf(s6, 'household', h0.id).includes(p) && p.to === null, "roofed, still its household's");
  check(!checkState(s6).length, 'invariants: ' + checkState(s6).slice(0, 3).join('; '));
}
// the head names the torp's place (Kim, 27 Dec 2026): the village's outland, or new land that founds a village though the home village has
// room; refused with a reason elsewhere
for (const far of [false, true]) {
  const s5 = tinyState(
      tinyWorld(Array(16).fill('.'.repeat(30) + 'F'.repeat(6) + '.'.repeat(24)), { seed: 7 }),
      [{ at: [8, 8], farms: 3, sizes: [6, 5, 5] }],
      { seed: 7 },
    ),
    h0 = s5.households[0],
    a = s5.villages[0],
    home = s5.farmsteads[h0.farmstead].house;
  a.alderman = s5.households[1].holder;
  VB['sim/graph'].single(s5, 'alderman', a.id, a.alderman);
  const read = T.torpReader(s5, h0),
    places = Array.from({ length: s5.w.N }, (_, h) => read(h)).filter((x) => typeof x !== 'string'),
    at = places.find((x) => x.found === far);
  check(at, `a place ${far ? 'on new land' : 'in the village'}`);
  check(typeof read(home) === 'string', 'none on the home farm itself');
  check(
    places.every(
      (x) =>
        x.found ===
        s5.villages.every((u) => VB['sim/hex'].hexSteps(s5.w, x.house, u.center) >= VB['sim/rules'].SETTLE.centreApart),
    ),
    'new land from the distance that makes a village',
  );
  const kid = VB['sim/records'].childrenOf(s5, h0.holder).find((id) => s5.pawns[id].household === h0.id);
  s5.pawns[kid].born -= 20 * 48 * 24; // grown
  s5.pawns[kid].age += 20;
  const ask = (site, rung) =>
    issue(s5, {
      actor: h0.holder,
      verb: 'project',
      target: h0.id,
      args: { what: 'heirFarm', heir: kid, site, ...(rung ? { rung } : {}) },
      source: 'player',
    });
  check(typeof ask(home) === 'string', 'refused on the home farm');
  check(typeof ask(at.house, 'hall') === 'string', 'no new farm starts as a great house');
  // on the near site a farmhouse from the start (Kim, 28 Dec 2026), on the far one a cottage
  const rung = far ? undefined : 'timber',
    B = VB['sim/rules'].BUILD;
  check(ask(at.house, rung) === true, 'begun at the place named');
  const p = Projects.ownOf(s5, h0.id),
    walls = p.steps.find((x) => x.kind === 'walls');
  check(p.rung === rung && walls.takes === (rung ? B.timberHouse.timber : undefined), 'the size it starts at');
  check(walls.hours === (rung ? B.timberHouse.hours[0] : B.house.cottage.walls), "its walls' hours");
  check(p.steps[0].places[0].tile === at.house && (p.newLand === a.id) === far, 'at that place, on new land or not');
  // among the household's projects, a step a stage one after another, on no hand's load (Kim, 27 Dec 2026)
  const v = VB['sim/projectview'].projectsView(s5, h0.holder),
    row = v.projects.find((x) => x.kind === 'torp');
  check(
    row && row.steps.map((x) => x.label).join() === 'clear,foundation,walls,hearth,roof',
    `its stages in Projects (${row && row.steps.map((x) => x.label)})`,
  );
  check(
    row.steps.every((x, i) => x.end > x.start && !x.crew.length && (!i || x.start === row.steps[i - 1].end)),
    'one after another, no face on them',
  );
}
if (failed) process.exit(1);
console.log(
  `torp ok: site ${site.hours.toFixed(1)} hours out, by the brook; leave refused without an alderman, given with one; ${TORP.days} days owed a year`,
);
