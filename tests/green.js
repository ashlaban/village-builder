// @suite integration
// VB-058: the village green and well, built by the village. A one-farm village has neither and never starts them, even with the routine
// forced; a village that gains a second occupied farm may choose the work at its meeting (VB-257), and its review makes it a project plan
// of the village (VB-123): the green's tile, free and passable between the farms, nearest their mean position, becomes the village's; the
// green is cleared, six loads of stone are carried to it from the households' heaps, the well is dug and lined, the sweep raised, all as a
// village duty (farmhand and son 6, farmer 5, the women 3); then v.green and v.well are set, the centre is the green, and water is drawn there.
const assert = require('assert');
const routinesOf = (plan) => VB['sim/steps'].routinesOf(plan); // a village's routines, its year's steps
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { templateHeads } = require('./lib/heads.js');
const { checkState } = require('./lib/invariants.js');
const { setClock } = require('./lib/clock.js');
const Plans = VB['sim/plans'],
  Green = VB['sim/green'],
  X = VB['sim/expansion'],
  Stores = VB['sim/stores'],
  S = VB['sim/settle'];
const { hexSteps } = VB['sim/hex'],
  { issue } = VB['sim/commands'],
  { refreshJobs } = VB['sim/jobs'],
  { BUILD, DAY, WORK, YEAR, cal } = VB['sim/rules'],
  { ROLES } = VB['sim/roles'];
const map = [
  '......................',
  '..FFF.............FF..',
  '..FFF.............FF..',
  '......................',
  '......................',
  '......................',
  '......................',
  '......................',
  '..FF..............FF..',
  '..FF..............FF..',
  '......................',
  '......................',
];
const st = templateHeads(
  VB,
  tinyState(
    tinyWorld(map),
    [
      { at: [6, 5], farms: 1 },
      { at: [16, 5], farms: 2, sizes: [7, 7] },
    ],
    { seed: 7 },
  ),
); // heads by the template: the green's tile is not moved by a head's fields (VB-519)
const v = st.villages[0],
  plan = Plans.planOf(st, 'village', v.id);
const greens = () => st.record.filter((e) => typeof e === 'object' && e.kind === 'green' && e.village === v.id);
const review = () => {
  setClock(st, Math.floor(st.t / DAY + 1) * DAY + WORK[0]);
  refreshJobs(st, cal(st.t), true);
};
const bad = () => checkState(st).filter((x) => /villages|plans/.test(x));

// the duty's ranks, as Kim accepted them (30 Oct): below the farm's own work; none for the retired and children
assert.deepStrictEqual(Object.fromEntries(Object.entries(ROLES).map(([r, R]) => [r, R.prio.well])), {
  farmer: 5,
  wife: 3,
  farmhand: 6,
  maid: 3,
  son: 6,
  daughter: 3,
  retired: 0,
  child: 0,
});
assert.ok(
  st.villages[1].well && st.villages[1].green,
  'a village laid out with two farms has its green and well from the start',
);

{
  // a one-farm village: no green, no well, the work not offered to its meeting, and nothing begun even with the routine forced
  assert.ok(!v.green && !v.well && v.farmsteads.length === 1);
  assert.ok(!VB['sim/routinekinds'].VILLAGE_ROUTINES.found.available(st, v), 'not available');
  assert.ok(!(VB['sim/routines'].chooseRoutines(st, v) || []).includes('found'), 'not chosen');
  VB['sim/routines'].setRoutines(st, v.id, ['found'], 'meeting');
  review();
  Sim.advance(st, YEAR / 2);
  assert.ok(!Green.greenOf(st, v) && !greens().length && !v.well, 'a one-farm village never starts the project');
  VB['sim/routines'].setRoutines(st, v.id, [], 'meeting');
}

// a settler of the other village joins it: its second occupied farm
const home = st.villages[1],
  settler = Sim.membersOf(st, home.id).find((p) => p.age >= 18 && !VB['sim/holding'].landed(st, p.id)); // no holder nor its spouse
st.households[settler.household].grain.barley += 2000; // a family that can spare the provisions
const site = X.findSite(st, v);
assert.ok(site, 'room to settle beside the lone farm');
const party = { all: [settler.id], followers: [] };
assert.strictEqual(
  require('./lib/settled.js')(VB, st, settler.id, {
    from: home.id,
    village: v.id,
    party,
    house: site.house,
    field: site.land,
  }),
  true,
);
const joined = st.t,
  oldCentre = v.center;
assert.strictEqual(Green.houses(st, v).length, 2, 'two occupied farms');
assert.ok(
  VB['sim/routinekinds'].VILLAGE_ROUTINES.found.available(st, v) &&
    VB['sim/routines'].chooseRoutines(st, v).includes('found'),
  'the meeting may choose it',
);
assert.ok(!Green.greenOf(st, v), 'nothing is built before the meeting chooses it');
// stone in the heaps, as clearing leaves it (sim/fields): the well's six loads, and more
for (const id of v.farmsteads) Stores.put(st, st.households[st.farmsteads[id].household], 'stone/granite', 4, 'clear');
const heaps = () =>
    v.farmsteads.reduce((n, id) => n + Stores.heldOf(st.households[st.farmsteads[id].household], 'stone'), 0),
  before = heaps();

// the green's tile: free and passable, nearest the farms' mean position among the open tiles near them
let tile = Green.greenSite(st, v);
const hs = Green.houses(st, v),
  w = st.w;
assert.ok(tile >= 0 && !w.water[tile] && !st.used.has(tile));
const mx = (w.hx[hs[0]] + w.hx[hs[1]]) / 2,
  my = (w.hy[hs[0]] + w.hy[hs[1]]) / 2,
  d = (t) => (w.hx[t] - mx) ** 2 + (w.hy[t] - my) ** 2;
const byField = (t) =>
  Array.from(w.nb.slice(t * 6, t * 6 + 6)).some((j) => st.farmsteads.some((f) => f.fields.some((fd) => fd.tile === j)));
for (let t = 0; t < w.N; t++)
  if (t !== tile && d(t) < d(tile) && !hs.includes(t))
    assert.ok(
      w.dev[t] || byField(t) || st.used.has(t) || w.water[t] || st.owner[t] > 0 || st.claims.has(t),
      `tile ${t}, nearer the farms' mean, is taken`,
    );
assert.ok(
  hs.every((h) => hexSteps(w, h, tile) <= 3),
  'between the farms',
);

// no green beside a field (VB-887): a field set on a tile touching the best site moves the site to a tile touching no field
const farm = st.farmsteads[v.farmsteads[0]],
  nbOf = (t) => Array.from(w.nb.slice(t * 6, t * 6 + 6));
const fieldTile = nbOf(tile).find((j) => j >= 0 && !st.used.has(j) && !w.dev[j] && !w.water[j]);
assert.ok(fieldTile !== undefined, 'a tile beside the site to put a field on');
farm.fields.push({ tile: fieldTile });
st.used.add(fieldTile);
const other = Green.greenSite(st, v);
farm.fields.pop();
st.used.delete(fieldTile);
assert.ok(
  other >= 0 && other !== tile && other !== fieldTile,
  'the green lies elsewhere when a field touches the best site',
);
assert.ok(!nbOf(other).includes(fieldTile), 'and touches no field');

// the alderman's own call (Kim, 2 Dec): in a village of two farms he lays out the green at a tile he names, though the meeting has
// not chosen it; another pawn may not, nor at a tile where no green may lie. On a copy: the run below is the meeting's
{
  const c = structuredClone(st),
    cv = c.villages[0],
    head = c.households[c.farmsteads[cv.farmsteads[0]].household].holder,
    A = (VB['sim/membership'].setAlderman(c, cv, head), VB['sim/questions'].agentOf(c, cv.id)),
    lay = (actor, t) =>
      issue(c, { actor, verb: 'layOut', target: cv.id, args: { what: 'found', tile: t }, source: 'player' });
  assert.ok(
    A !== null && !routinesOf(Plans.planOf(c, 'village', cv.id)).includes('found'),
    'an alderman at home; no routine',
  );
  const other = c.households.find((h) => h.holder !== null && h.holder !== A).holder;
  assert.match(String(lay(other, tile)), /not the alderman/);
  assert.match(String(lay(A, hs[0])), /no green to lay out at/);
  assert.strictEqual(VB['sim/routines'].greenWhy(c, A, tile), null, 'the page asks the same');
  assert.match(
    String(VB['sim/routines'].wellWhy(c, A)),
    /no well to dig/,
    'no well ordered before the green is cleared',
  );
  assert.strictEqual(lay(A, tile), true);
  assert.strictEqual(Green.greenOf(c, cv).steps[0].place, tile, 'at the tile named');
  assert.ok(routinesOf(Plans.planOf(c, 'village', cv.id)).includes('found'), 'its work joins the routines');
}

// a year from the farm's joining: the meeting chooses the work and the village builds it
let seen = null;
while (!v.well && st.t < joined + YEAR) {
  Sim.advance(st, DAY);
  const p = Green.greenOf(st, v);
  if (p && !seen) {
    seen = p;
    assert.ok(routinesOf(plan).includes('found'), 'begun as a routine of the meeting');
    const site = p.steps[0].place; // fields made meanwhile may have moved the site (VB-887)
    assert.ok(site === tile || !byField(site), 'on the tile chosen, or one beside no field');
    tile = site;
    assert.strictEqual(st.owner[tile], -v.id - 1, "the green is the village's");
    assert.deepStrictEqual(bad(), [], 'invariants while under way');
  }
}
assert.ok(
  v.well && v.green,
  `the green and well built within a year of the second farm (${((st.t - joined) / DAY).toFixed(0)} days)`,
);
assert.ok(seen, 'as a project plan of the village');
assert.strictEqual(v.center, tile, "the green is the village's centre");
assert.notStrictEqual(v.center, oldCentre);
assert.strictEqual(st.owner[tile], -v.id - 1);
assert.strictEqual(w.dev[tile], 2, 'open ground that the ways cross');
assert.ok(!Green.greenOf(st, v), 'the plan is finished');
const wellStone = VB['world/water'].wellStone(w.waterDepth[tile]); // VB-1584: by the depth of the green's tile
assert.strictEqual(before - heaps() >= wellStone, true, 'the well took its stone from the heaps');
const taken = v.farmsteads
  .flatMap((id) => st.households[st.farmsteads[id].household].ledger)
  .filter((x) => x.kind === 'well');
assert.strictEqual(
  taken.reduce((n, x) => n - x.n, 0),
  wellStone,
  'its loads, each through the stores with its own reason',
);
assert.strictEqual(v.well, tile, 'the well is its tile');
assert.strictEqual(
  greens().length,
  4,
  "the green and then its well (the alderman's order, Kim 2 Dec), each begun and finished, in the village's log",
);
assert.ok(
  Sim.chronicle(st, { village: v.id }, 'land').some((x) => greens().includes(x.ev)),
  "in the village's history",
);
assert.ok(
  !VB['sim/routinekinds'].VILLAGE_ROUTINES.found.available(st, v),
  'no more founding once the green is laid out',
);
// the well is a source on the map from now (VB-1582): the village's farms have found their sources again, and each draws at the
// green unless a source of its own (a well by its door, water nearer by) is the shorter walk
review();
const { FRESH } = VB['world/water'];
assert.strictEqual(st.w.fresh[tile], FRESH.WELL, 'the well is a source on the map');
const water = [...st.jobs.values()].filter((j) => j.kind === 'water' && st.farmsteads[j.farm.id].village === v.id);
assert.ok(water.length && water.every((j) => j.site === j.farm.water.tile), "water is drawn at each farm's source");
const walkTo = (f) => VB['sim/routes'].reachCosts(st.w, f.house, 1e9, [tile])[0] / VB['sim/rules'].SPEED;
for (const id of v.farmsteads) {
  const f = st.farmsteads[id];
  if (!f.water) continue;
  assert.ok(
    f.water.tile === tile || f.water.walk <= walkTo(f) + 1e-3,
    `farm ${id} draws at the well or nearer (${JSON.stringify(f.water)}, the green ${walkTo(f)})`,
  );
}
assert.deepStrictEqual(bad(), [], 'invariants');
// a save keeps it
const back = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(st))));
assert.ok(back.villages[v.id].well && back.villages[v.id].center === tile);
console.log(
  `green ok: a one-farm village starts nothing; with a second farm its meeting chose the work and the green and well stood ${((st.t - joined) / DAY).toFixed(0)} days after it joined, taking ${wellStone} loads of stone`,
);
