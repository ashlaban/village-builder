// @suite integration
// New land over the sea (Kim, 25 Dec 2026; sim/settle siteOver, sim/sites landing, sim/journeys crewOut): with no land left on foot, a waiting
// adult of a household with a boat stakes a site by the shore of another island; its party rows out together in the one boat, lodges there,
// builds and comes home; roofed, it moves over in the boat, which goes with it, and its grain follows. Nobody goes while the sea is shut,
// a household with no boat has a reason to build one, and a save on the way plays on as the unbroken run.
const { moved } = require('./lib/moved.js');
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState, giveStake } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js'),
  { canon } = require('./lib/canon.js');
const { landingOf, islandOf } = VB['sim/sea'],
  { tileAt, placeOf } = VB['sim/pose'],
  Sites = VB['sim/sites'],
  Stores = VB['sim/stores'],
  Climate = VB['sim/climate'],
  { DAY, YEAR, cal } = VB['sim/rules'];
const HOME = 14,
  SEA = 20,
  NEW = 16;
// a village on one island, its land all in use, and an empty wooded island over the sea
const world = () => {
  const row = (land) => '~~~' + '.'.repeat(HOME) + '~'.repeat(SEA) + land + '~~~',
    open = Array(3).fill('~'.repeat(6 + HOME + SEA + NEW));
  return tinyWorld([...open, ...Array(9).fill(row('...FF......FF...')), ...open], { seed: 7 });
};
// the first household has two unmarried adults waiting for land, food for all, and a boat if `boat`
function island({ boat = true } = {}) {
  const w = world(),
    st = tinyState(w, [{ at: [3 + HOME / 2, 7], farms: 2, sizes: [6, 4] }], { seed: 7 }),
    hh = st.households[0],
    v = st.villages[0],
    f = st.farmsteads[hh.farmstead];
  st.naturalDeaths = false;
  const party = hh.members.filter((id) => id !== hh.holder && VB['sim/records'].spouseOf(st, id) === null).slice(0, 2);
  for (let t = 0; t < w.N; t++) if (islandOf(w, t) === islandOf(w, f.house)) st.used.add(t);
  Stores.put(st, hh, 'grain', 6000, 'harvest', { barley: 6000 });
  if (boat) {
    const tile = landingOf(w, v.center),
      water = [0, 1, 2, 3, 4, 5].map((k) => w.nb[tile * 6 + k]).find((j) => j >= 0 && w.ocean[j]);
    hh.boat = { tile, water, house: f.house, built: st.t, tarred: st.t };
  }
  while (cal(st.t).season !== 0) Sim.advance(st, DAY);
  Sim.advance(st, 5 * DAY + 7 - (st.t % DAY));
  st.offers = st.offers.filter((o) => !party.includes(o.from)); // asked for no place elsewhere
  party.forEach((id, i) => {
    Object.assign(st.pawns[id], { sex: 'm', born: st.t - (24.5 - i) * YEAR, age: 24 - i, landWait: 2, ask: undefined });
  });
  VB['sim/wishes'].seedAsking(st);
  VB['sim/heirs'].refreshRoles(st);
  return { st, w, hh, v, f, party };
}
// the two ask for land, their chance certain
function ask({ st, party }) {
  st.demand = party.slice();
  for (const id of party) giveStake(st, st.pawns[id], 300);
  const rs = new Set(Object.values(st.rng));
  for (const r of rs) r.fix = 0;
  VB['sim/settle'].settleRound(st);
  for (const r of rs) delete r.fix;
}
const at = (st, id) => tileAt(st, ...placeOf(st, st.agents[id])),
  ok = (st, when) => assert.deepStrictEqual(checkState(st), [], 'invariants ' + when);

// ---- staked, built, moved to, and lived at ----
{
  const isle = island(),
    { st, w, hh, party } = isle,
    home = islandOf(w, st.farmsteads[hh.farmstead].house);
  ask(isle);
  const s = st.sites[0];
  assert(s && s.landing !== undefined && islandOf(w, s.house) !== home, 'a site is staked over the sea');
  assert(party.includes(s.leader) && s.stage === 'building', 'with no trail to blaze');
  ok(st, 'at the stake');
  let together = 0,
    boats = 0,
    apart = 0,
    saved = false;
  for (let k = 0; k < 2 * YEAR && st.sites.length; k++) {
    Sim.advance(st, 1);
    const out = st.away.filter((x) => x.why === 'site');
    if (out.length > 1) together++;
    if (out.length) boats = Math.max(boats, out.filter((x) => x.boat).length);
    const lands = new Set(out.map((x) => islandOf(w, at(st, x.pawn))).filter((i) => i >= 0));
    if (lands.size > 1) apart++;
    if (k % 6 === 0) ok(st, 'as it is built');
    if (!saved && out.length && w.ocean[at(st, out[0].pawn)]) {
      saved = true;
      const text = JSON.stringify(Sim.save(st)),
        runs = [0, 1].map(() => Sim.load(world(), JSON.parse(text)));
      for (const r of runs) Sim.advance(r, 48);
      assert.strictEqual(canon(runs[0].away), canon(runs[1].away), 'a save at sea plays on');
      assert(runs[0].away.some((x) => x.why === 'site'));
    }
  }
  assert(saved && together > 0, 'they row out and lodge there together');
  assert.strictEqual(boats, 1, 'in one boat');
  assert(!st.sites.length, 'the site is moved to');
  const lead = st.pawns[s.leader],
    farm = st.households[lead.household];
  assert(farm !== hh && st.farmsteads[farm.farmstead].house === s.house, 'the leader heads the new farm');
  assert.strictEqual(st.villages.length, 2, 'a village is founded there');
  assert(!hh.boat && farm.boat && farm.boat.tile === s.landing, 'the boat is the new farm’s');
  // a trade good of theirs left at the old home comes by the boat too, with its grade
  const old = st.farmsteads[hh.farmstead].house,
    mine = { type: 'household', id: farm.id };
  VB['sim/lying'].leaveGoods(st, { good: 'pot', grade: 2 }, 4, old, mine);
  let boatless = 0;
  for (let k = 0; k < 14 * DAY || (st.away.length && k < 18 * DAY); k++) {
    Sim.advance(st, 1);
    if (st.away.some((x) => farm.members.includes(x.pawn) && !x.boat && !x.ferry)) boatless++;
    if (k % 6 === 0) ok(st, 'on the way over');
  }
  for (const id of farm.members) assert.strictEqual(islandOf(w, at(st, id)), islandOf(w, s.house), 'they live there');
  const loads = farm.totals
    .filter((x) => x.kind === 'provisions' && x.good === 'grain' && x.n > 0)
    .reduce((n, x) => n + x.count, 0);
  assert(loads > 3, `their grain follows, a load at a time (${loads})`);
  assert(boatless < 5, `nobody waits on the shore with no boat (${boatless} hours)`);
  assert.strictEqual(moved(farm, 'provisions', 'pot'), 4, 'the pots left at the old home are fetched over');
  assert(!(VB['sim/lying'].ownedPiles(st, mine) ?? []).some((l) => l.kind === 'leftGoods'), 'none is left there');
  assert(farm.boat, 'the boat is by the new farm');
  assert.strictEqual(st.routeFallbacks, 0, 'no walk was a line drawn over the sea');
  assert(
    farm.members.every((id) => st.pawns[id].alive),
    'nobody starved',
  );
  assert(apart < 60, `one ashore on each side only as they walk (${apart})`);
}
// ---- the sea shut: nobody rows out, nor moves ----
{
  const isle = island(),
    { st, w } = isle;
  ask(isle);
  const td = Climate.tileDates(w, st.climate.warmth),
    D = Climate.DATES;
  for (let t = 0; t < w.N; t++)
    if (w.ocean[t]) {
      td.dates[6 * t + D.indexOf('soundShut')] = 0;
      td.dates[6 * t + D.indexOf('open')] = 1000;
    }
  for (let k = 0; k < 3; k++) {
    Sim.advance(st, DAY);
    assert(!st.away.some((x) => x.why === 'site'), 'nobody sets out over ice');
  }
  assert.strictEqual(Sites.crossingWhy(st, st.sites[0]), 'boat', 'nor can they move');
}
// ---- with no boat: no site, and a reason to build one ----
{
  const isle = island({ boat: false }),
    { st, hh, v, f, party } = isle;
  ask(isle);
  assert(!st.sites.length && v.noLandTold, 'no land on foot, and none by a boat they lack');
  st.demand = party.slice();
  if (!v.wood.length) v.wood.push(v.center);
  Stores.take(st, hh, 'grain', Stores.grainOf(hh) - VB['sim/hunger'].floorOf(st, hh) - 50, 'gift'); // too little to build one to fish from
  const want = () => !!VB['sim/makings'].makingOf('boat').look.want(st, hh, f, cal(st.t));
  assert(want(), 'a boat is wanted to settle over the sea');
  st.demand = [];
  assert(!want(), 'not with nobody waiting for land');
}
console.log('settleboat ok');
