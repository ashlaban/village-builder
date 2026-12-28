// @suite integration
// Digging (VB-359, sim/dig): clay and bog iron, a load a trip of 3 hours, carried home into the household's store through the ledger
// (sim/stores dug, reason 'dig'); only up to 4 loads of each; the nearest tile within 12 walking steps of the household's own land, its
// village's outland or wilderness, searched when the want opens and kept; an endless tile stays endless; bog iron regains a load a year up
// to its first amount, clay nothing; a save keeps the tiles and the stores, and one without them loads with none dug.
// Populous at seed 9 on the small island of tests/lib/probe.js (VB-855), half a year: households dig and the state keeps its invariants.
const { moved } = require('./lib/moved.js');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  D = VB['sim/dig'],
  Stores = VB['sim/stores'];
const { setTools, setHours } = require('./lib/tools.js');
const trip = require('./lib/trip.js');
const { KINDS, ASK } = VB['sim/kinds'],
  { DAY, YEAR } = VB['sim/rules'],
  { MATCH } = VB['sim/roles'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('DIG FAIL:', m);
  }
};
const world = (seed) => island(seed),
  SEED = 9; // at 42 the small island has no bog iron (VB-855); 9 since lakes stood at their own level (20 Dec 2026: at 8 no household had clay in reach)
const { DIG } = D,
  { DEPOSIT, ENDLESS } = VB['world/geology'];

// --- the kind
const K = KINDS.dig;
check(
  K === D.KIND &&
    K.type === 'upkeep' &&
    K.hands === 1 &&
    K.hours === 3 &&
    VB['sim/doing'].lookOf('dig') &&
    VB['sim/doing'].carriesTo('dig') === 'store',
  'dig: upkeep, 1 hand, 3 hours, carried home',
);
check(
  ASK.farmAfterPlans.some((e) => e[0] === 'dig'),
  'dig is asked at the farm',
);
check(
  DIG.reach === 12 && DIG.ore === 20 && DIG.stock === 4 && DIG.regrow === 1,
  'reach 12, ore 20, stock 4, regrowth 1 a year',
);

const w = world(SEED),
  st = Sim.seed(w, SEED, 'populous');
const live = st.liveHouseholds.map((id) => st.households[id]);
check(
  live.every((hh) => hh.goods.clay === 0 && (hh.ore.bog || 0) === 0),
  'a new household holds no clay and no bog iron ore',
);
// a household with clay in reach, and one with bog iron
const posts = (hh) => {
  const f = st.farmsteads[hh.farmstead],
    out = [];
  K.available(st, hh, f, null, (key, site, extra) => out.push({ key, site, ...extra }));
  return out;
};
const withGood = (good) =>
  live.find((hh) => {
    hh.digAt = undefined;
    const p = posts(hh);
    return p.length && p[0].good === good;
  });
const hc = withGood('clay');
check(!!hc, `a household at seed ${SEED} has clay in reach`);
if (hc) {
  const f = st.farmsteads[hc.farmstead],
    [p] = posts(hc),
    t = p.site,
    before = w.depositLeft[t];
  check(w.deposit[t] === DEPOSIT.CLAY && D.mayDig(st, hc, f, t), 'the job is on a clay tile the household may dig');
  check(p.key === `dig:h${hc.id}:${t}` && p.farm === f, 'the key names the household and the tile');
  // the nearest: no clay tile it may dig is fewer steps from the house
  const { dist } = VB['sim/hex'].bfs(w, f.house, DIG.reach, (j) => VB['sim/walking'].passable(w, j));
  check(
    dist.has(t) &&
      [...dist].every(
        ([i, d]) => d >= dist.get(t) || w.deposit[i] !== DEPOSIT.CLAY || !D.mayDig(st, hc, f, i) || !D.left(st, i),
      ),
    'the tile is the nearest clay the household may dig',
  );
  // the search is kept: asked again, it does not search
  VB.count.digGround = 0;
  posts(hc);
  posts(hc);
  check(VB.count.digGround === 0, `asked again, the household searched ${VB.count.digGround} tiles`);
  // a load dug and carried home
  const j = { kind: 'dig', site: t, good: 'clay', farm: f, owner: { type: 'household', id: hc.id } };
  st.t += DAY;
  trip(K, st, j, hc, f);
  check(
    w.depositLeft[t] === before - 1 && hc.goods.clay === 1,
    `a load: the tile ${before} -> ${w.depositLeft[t]}, the store ${hc.goods.clay}`,
  );
  check(moved(hc, 'dig', 'clay') === 1, `booked with its reason: ${moved(hc, 'dig', 'clay')}`);
  check(
    w.depositFull[t] === before && w.dugDay[t] === Math.floor(st.t / DAY) + 1,
    'its first amount and the day are kept',
  );
  // clay does not grow back
  st.t += 3 * YEAR;
  check(D.left(st, t) === before - 1, 'clay grows nothing back');
  // the stock: at 4 loads of each, nothing is posted, and a load carried home then is not taken
  const was = [hc.goods.clay, hc.ore.bog || 0];
  hc.goods.clay = DIG.stock;
  hc.ore.bog = DIG.stock;
  check(posts(hc).length === 0, 'a household with 4 loads of each posts no digging');
  const left = w.depositLeft[t];
  trip(K, st, j, hc, f);
  check(hc.goods.clay === DIG.stock && w.depositLeft[t] === left, 'a load at the stock is not dug');
  hc.goods.clay = was[0];
  hc.ore.bog = was[1];
  // a spent tile keeps its kind, and the ground moves on
  w.depositLeft[t] = 1;
  trip(K, st, j, hc, f);
  check(w.depositLeft[t] === 0 && w.deposit[t] === DEPOSIT.CLAY, 'a spent tile keeps its deposit');
  const next = posts(hc);
  check(!next.some((q) => q.site === t), 'a spent tile is not dug again');
  const got = hc.goods.clay;
  trip(K, st, j, hc, f);
  check(hc.goods.clay === got, 'a load from a spent tile is none');
  // an endless tile stays endless
  w.depositLeft[t] = ENDLESS;
  trip(K, st, j, hc, f);
  check(
    w.depositLeft[t] === ENDLESS && D.left(st, t) === ENDLESS && hc.goods.clay === got + 1,
    'an endless tile gives a load and stays endless',
  );
  w.depositLeft[t] = 0; // back as it was (no dug tile is made endless)
}
// bog iron grows back a load a year up to its first amount
const bog = w.deposit.findIndex((k, i) => k === DEPOSIT.BOG_IRON && w.depositLeft[i] < ENDLESS);
check(bog >= 0, `seed ${SEED} has bog iron`);
if (bog >= 0) {
  const n0 = w.depositLeft[bog];
  for (let k = 0; k < 3; k++) D.digLoad(st, bog);
  check(D.left(st, bog) === n0 - 3, 'three loads dug');
  st.t += YEAR;
  check(D.left(st, bog) === n0 - 2, `a year on: ${D.left(st, bog)}, not ${n0 - 2}`);
  st.t += YEAR / 2;
  check(D.left(st, bog) === n0 - 2, 'no part of a load before the year is out');
  st.t += 5 * YEAR;
  check(D.left(st, bog) === n0, `years on: back to its first amount ${n0}, not ${D.left(st, bog)}`);
  D.digLoad(st, bog);
  check(
    D.left(st, bog) === n0 - 1 && w.depositFull[bog] === n0,
    'dug again from what grew back; its first amount kept',
  );
}
// a household with no deposit in reach posts nothing, and does not search again that year
{
  const hh = live[0],
    deposit = w.deposit;
  w.deposit = new Uint8Array(w.N);
  hh.digAt = undefined;
  check(posts(hh).length === 0 && hh.digAt.clay === -1 && hh.digAt['ore/bog'] === -1, 'no deposit in reach: no job');
  VB.count.digGround = 0;
  posts(hh);
  check(VB.count.digGround === 0, 'nothing in reach is not searched again within the year');
  w.deposit = deposit;
  hh.digAt = undefined;
}
// the stores and the tiles keep their invariants (the clock was moved by hand, so the rest of the state is not asked)
{
  const bad = checkState(st).filter((m) => /clay|ore|digAt|deposit|ledger/.test(m));
  check(bad.length === 0, 'invariants: ' + bad.slice(0, 3).join('; '));
}

// --- a save keeps the tiles and the stores; one without them loads with none dug
if (hc && bog >= 0) {
  const data = JSON.parse(JSON.stringify(Sim.save(st)));
  const st2 = Sim.load(world(SEED), data),
    w2 = st2.w;
  check(
    ['depositLeft', 'depositFull', 'dugDay'].every((k) => w2[k] && w2[k].every((x, i) => x === w[k][i])),
    'a save keeps the dug tiles',
  );
  check(
    st2.households[hc.id].goods.clay === hc.goods.clay && D.left(st2, bog) === D.left(st, bog),
    'and the stores and the bog iron grown back',
  );
  const old = JSON.parse(JSON.stringify(data));
  for (const k of ['depositLeft', 'depositFull', 'dugDay']) delete old.world[k];
  const fresh = world(SEED),
    st3 = Sim.load(world(SEED), old);
  check(!st3.w.dugDay && st3.w.depositLeft.every((x, i) => x === fresh.depositLeft[i]), 'an older save: no tile dug');
}

// --- clay from a day's walk away for a bloomery (VB-2233): fetched by a household with ore and no clay in its digging ground, and kept
// for it: no pot is fired of it
{
  const s = Sim.seed(world(SEED), SEED, 'populous'),
    I = VB['sim/ironwork'],
    P = VB['sim/pottery'];
  const jobs = (hh, f) => {
    const out = [];
    VB['sim/kinds'].KINDS.dig.available(s, hh, f, VB['sim/rules'].cal(s.t), (key, site, x) => out.push({ site, ...x }));
    return out.filter((x) => x.good === 'clay');
  };
  const farmed = s.liveHouseholds
    .map((id) => s.households[id])
    .filter((hh) => hh.farmstead !== null && s.farmsteads[hh.farmstead].household === hh.id);
  // worn tools at much work, no ore, and the digging ground as searched with no clay in it
  const lay = (hh, f) => {
    hh.digAt = {
      ...Object.fromEntries(D.DUG.map((g) => [g, -1])),
      house: f.house,
      year: Math.floor(s.t / YEAR),
      far: false,
    };
    hh.goods.clay = 0;
    hh.ore.bog = 0;
    setTools(hh, 0.3);
    setHours(hh, 300);
    delete hh.workshops;
  };
  for (const hh of farmed) lay(hh, s.farmsteads[hh.farmstead]);
  for (let d = 0; d < 4; d++) Sim.advance(s, DAY); // each head's review: iron wanted
  let seen = 0;
  for (const hh of farmed) {
    if (hh.dissolved || hh.farmstead === null) continue;
    const f = s.farmsteads[hh.farmstead];
    lay(hh, f);
    check(D.clayKept(s, hh) === 0 && jobs(hh, f).length === 0, 'no workshop meant: no clay fetched');
    hh.ore.bog = I.oreLoads('bog');
    hh.workshops = { 'furnace/bloomery': 1 }; // as its head reckons it on its planning day (tests/workshops.js)
    check(D.clayKept(s, hh) === I.BLOOM.clay, 'a bloomery meant: its clay to keep');
    const J = jobs(hh, f);
    if (!J.length) continue;
    seen++;
    check(s.w.deposit[J[0].site] === DEPOSIT.CLAY, 'dug where there is clay');
    hh.goods.wood = 50;
    hh.goods.clay = I.BLOOM.clay;
    check(jobs(hh, f).length === 0, 'the loads home: no more fetched');
    check(!P.canFire(s, hh), 'the clay is kept: no pot fired of it');
    hh.goods.clay = I.BLOOM.clay + 1;
    check(P.canFire(s, hh), 'a load beyond it may be fired');
    // a head's clay target below it (0) does not send the trip home empty
    hh.goods.clay = 0;
    for (const x of s.plans.households.get(hh.id).season)
      if (x.what.target && x.what.target.good === 'clay') x.what.target.level = 0;
    check(VB['sim/targets'].target(s, hh, 'clay') === 0, 'its clay target set to 0');
    const a = {};
    VB['sim/hand'].take(
      a,
      'earth',
      VB['sim/kinds'].KINDS.dig.make(s, a, { ...J[0], owner: { type: 'household', id: hh.id } }, 1, hh),
    );
    check(jobs(hh, f).length > 0 && a.hand?.n === 1, `the clay kept for it is dug whatever the target: ${a.hand?.n}`);
    break;
  }
  check(seen > 0, "a household within a day's walk of clay to check");
}

// --- a rock ore waits for its firewood and holds up no other digging; a woodpile's goal of none weighs peat as upkeep
{
  const s = Sim.seed(world(SEED), SEED, 'populous');
  let seen = false;
  for (const id of s.liveHouseholds) {
    const hh = s.households[id],
      f = hh.farmstead === null ? null : s.farmsteads[hh.farmstead];
    if (!f) continue;
    hh.goods.clay = 1;
    hh.goods.wood = 50;
    hh.ore.bog = 12; // bog ore enough
    const first = D.digSite(s, hh, f);
    if (!first || first.good !== 'clay') continue;
    seen = true;
    // a cart's trip posted for two loads, one of them brought in meanwhile by another: it digs the one still wanted
    hh.goods.clay = DIG.stock - 1;
    const cartful = { kind: 'dig', good: 'clay', site: first.tile, loads: 2, owner: { type: 'household', id: hh.id } };
    check(VB['sim/kinds'].KINDS.dig.make(s, {}, cartful, 1, hh) === 1, 'a cart is not filled past the stock');
    hh.goods.clay = 1;
    const walks = (i) => VB['sim/routes'].canWalk(s, f.house, i); // no way there: not dug (Kim, 28 Dec 2026)
    // a test's write: rock iron ore on a tile it may dig, wanted, of which none is held
    const t = Array.from({ length: s.w.N }, (_, i) => i).find(
      (i) => !s.w.deposit[i] && D.mayDig(s, hh, f, i) && walks(i),
    );
    [s.w.deposit[t], s.w.depositLeft[t]] = [DEPOSIT.IRON, 100];
    hh.digAt['ore/iron'] = t;
    for (const x of s.plans.households.get(hh.id).season)
      if (x.what.target && ['ore/iron', 'metal/iron'].includes(x.what.target.good)) x.what.target.level = 5;
    hh.metal.iron = 0;
    hh.ore.iron = 0;
    check(
      D.digSite(s, hh, f)?.good === 'ore/iron',
      `the ore it holds least of: ${JSON.stringify(D.digSite(s, hh, f))}`,
    );
    // with bog ore in reach too, the ore whose bloom takes fewer hours, never half a bloom of each
    const bog = Array.from({ length: s.w.N }, (_, i) => i).find(
      (i) => i !== t && !s.w.deposit[i] && D.mayDig(s, hh, f, i) && walks(i),
    );
    [s.w.deposit[bog], s.w.depositLeft[bog]] = [DEPOSIT.BOG_IRON, 100];
    hh.goods.clay = 4;
    hh.ore.bog = 3;
    [hh.digAt['ore/bog'], hh.digAt['ore/iron']] = [bog, t];
    check(D.digSite(s, hh, f)?.good === 'ore/bog', 'the bloom one load short is finished');
    hh.ore.bog = 0;
    const hours = (g, i) => D.stockOf(g) * (3 + (2 * VB['sim/hex'].hexSteps(s.w, f.house, i)) / VB['sim/rules'].SPEED);
    check(
      D.digSite(s, hh, f)?.good === (hours('ore/iron', t) <= hours('ore/bog', bog) ? 'ore/iron' : 'ore/bog'),
      'then the ore of fewer hours a bloom',
    );
    // it weighs as the house's upkeep, done in the slack, but for a furnace that stands without it
    const weighs = () => K.urgency(s, { good: 'ore/iron', farm: f });
    check(weighs() === DIG.urgency && DIG.urgency === MATCH.urgency.repair, 'ore no furnace waits for: upkeep');
    VB['sim/facilityrecords'].standsWhole(s, 'furnace/bloomery', f.house, f);
    check(weighs() === DIG.waited, 'ore the bloomery waits for goes first');
    hh.ore.iron = 3;
    check(weighs() === DIG.urgency, 'and no longer once it holds a bloom of it');
    hh.ore.iron = 0;
    hh.goods.clay = 1;
    s.w.deposit[bog] = 0;
    hh.digAt['ore/bog'] = -1;
    hh.goods.wood = 0;
    check(D.digSite(s, hh, f)?.good === 'clay', `no firewood: clay meanwhile ${JSON.stringify(D.digSite(s, hh, f))}`);
    hh.goods.peat = 0;
    for (const x of s.plans.households.get(hh.id).season)
      if (x.what.target && x.what.target.seasons) x.what.target.seasons = [0, 0, 0, 0];
    check(K.urgency(s, { good: 'peat', farm: f }) === DIG.urgency, 'no wood wanted: peat as upkeep');
    break;
  }
  check(seen, 'a household with clay to dig');
}

// --- a year of populous: households dig, nothing beyond the stock, the state keeps its invariants
{
  const s = Sim.seed(world(SEED), SEED, 'populous');
  Sim.advance(s, YEAR / 2);
  const hhs = s.liveHouseholds.map((id) => s.households[id]),
    diggers = hhs.filter((hh) => hh.goods.clay + (hh.ore.bog || 0) > 0);
  check(diggers.length > 0, 'in half a year some household digs');
  check(
    hhs.every((hh) => hh.goods.clay <= DIG.stock && (hh.ore.bog || 0) <= DIG.stock * DIG.blooms),
    'no household holds more than the stock (of ore, that of the blooms it is short of)',
  );
  const bad = checkState(s);
  check(bad.length === 0, 'invariants after half a year: ' + bad.slice(0, 3).join('; '));
  console.log(
    `dig ok: ${diggers.length} of ${hhs.length} households dug in half a year, ${hhs.reduce((n, hh) => n + hh.goods.clay, 0)} loads of clay, ` +
      `${hhs.reduce((n, hh) => n + (hh.ore.bog || 0), 0)} of bog iron ore`,
  );
}
if (failed) {
  console.error(`dig: ${failed} failed`);
  process.exit(1);
}
