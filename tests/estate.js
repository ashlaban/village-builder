// @suite fast
// A household that dies out leaves its barn and woodpile where they lie (VB-1175, from VB-650; AGENTS.md, the hard rule): its grain and its
// wood in whole trips lie at its house for the household its herds go to, which fetches them with its own hands; with no such household the
// grain is the village's and spoils if nobody fetches it, named; the wood keeps. Every other good of its stores (VB-1697) lies at the house
// as its estate, and passes with the farm to the household founded there, which owns each where it lies; with none, its food and fodder
// spoil by the weather and the rest keeps (Kim, 20 Dec 2026).
// A tiny world: one village of two farms, the second emptied by hand.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  H = VB['sim/heirs'],
  S = VB['sim/stores'],
  L = VB['sim/lying'],
  M = VB['sim/membership'];
const { ECON, TRAVEL, DAY, YEAR, SEASON_DAYS } = VB['sim/rules'],
  { setClock } = require('./lib/clock.js'),
  { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('ESTATE FAIL:', m);
  }
};
const near = (a, b) => Math.abs(a - b) < 1e-6;
// a good of each store (VB-1175's line from VB-650): stone, flour, peat, tar, hides, salt, iron, clay, ore, the rack, hay, and the rest
const GOODS = [
  ['timber', 2],
  ['stone/granite', 3],
  ['flour', 4],
  ['peat', 5],
  ['tar', 2],
  ['hide', 3],
  ['salt', 1.5],
  ['metal/iron', 0.7],
  ['clay', 2],
  ['ore/bog', 1],
  ['rackFish', 8],
  ['wool', 3],
  ['hay', 6], // handed on as the rest (Kim, 13 Dec)
  ['yarn', 2],
  ['cloth', 1],
];
// what a closed record's field holds of a good (the stores refuse a dissolved holder)
const rawOf = (hh, good) =>
  good === 'stone/granite'
    ? hh.stone.granite
    : good === 'ore/bog'
      ? hh.ore.bog
      : good === 'cloth'
        ? (hh.cloth || []).reduce((a, b) => a + b, 0)
        : hh[{ hide: 'hides' }[good] || good];
const scene = () => {
  const st = tinyState(
    tinyWorld(Array.from({ length: 10 }, () => '.'.repeat(20))),
    [{ at: [8, 5], farms: 2, sizes: [8, 8] }],
    { seed: 3 },
  );
  const hh = st.households[st.farmsteads[st.villages[0].farmsteads[1]].household],
    f = st.farmsteads[hh.farmstead];
  const P = ECON.woodPerTrip;
  S.put(st, hh, 'wood', 3 * P + 1 + ((P - ((hh.goods.wood || 0) % P)) % P), 'plot'); // whole trips and a load over, what it had counted
  for (const [good, n] of GOODS) S.put(st, hh, good, n, good === 'cloth' ? { kind: 'plot', grade: 2 } : 'plot');
  hh.larder.push({ kind: 'dried fish', n: 6, until: st.t + 40 * DAY });
  S.put(st, hh, 'ale', 2, 'brew');
  return { st, hh, f, grain: S.grainOf(hh), wood: hh.goods.wood };
};
const out = [];

// ---- its people go to the other farm: the grain and the three trips of wood lie at the house as that household's ----
{
  const { st, hh, f, grain, wood } = scene();
  check(grain > 1, `the scene: a barn with grain (${grain})`);
  H.extinct(st, hh);
  const heir = st.households.find((h) => !h.dissolved && h.members.length && h.id !== hh.id);
  const lying = st.lying || [],
    g = lying.find((l) => l.kind === 'leftGrain'),
    w = lying.find((l) => l.kind === 'leftTimber');
  check(hh.dissolved && S.grainOf(hh) === 0, `the dead household holds no grain (${S.grainOf(hh)})`);
  check(
    g && near(g.n, grain) && g.tile === f.house && g.owner.type === 'household' && g.owner.id === heir.id,
    `its grain lies at its house for the heir: ${JSON.stringify(g)}`,
  );
  check(
    g &&
      near(
        Object.values(g.of.parts).reduce((a, b) => a + b, 0),
        grain,
      ),
    'by crop as it was',
  );
  const trips = Math.floor(wood / ECON.woodPerTrip);
  check(
    w && near(w.n, trips * TRAVEL.load) && w.owner.id === heir.id && hh.goods.wood === 0,
    `its wood lies in whole trips, the load over with the estate: ${JSON.stringify(w)}, ${hh.goods.wood}`,
  );
  // the rest lies at its house as its estate, its own, and is out of its closed record
  const e = lying.find((l) => l.kind === 'estate');
  check(
    e && e.tile === f.house && e.owner.type === 'household' && e.owner.id === hh.id,
    `its estate lies at its house: ${JSON.stringify(e)}`,
  );
  for (const [good, n] of GOODS) {
    check(!(rawOf(hh, good) > 0), `the closed record holds no ${good} (${rawOf(hh, good)})`);
    check(e && near(good === 'cloth' ? e.of.goods.cloth[2] : e.of.goods[good], n), `the estate holds its ${good}`);
  }
  check(
    e &&
      near(e.of.goods.wood, wood % ECON.woodPerTrip) &&
      e.of.goods.larder.length === 1 &&
      e.of.goods.ale === 2 &&
      !hh.larder.length &&
      !hh.goods.ale,
    `and the wood over a trip, the larder and the ale: ${JSON.stringify(e && e.of.goods)}`,
  );
  Sim.refreshRoles(st);
  const bad = checkState(st);
  check(!bad.length, `invariants after: ${bad.slice(0, 2).join('; ')}`);
  // its hands fetch it: the lying loads shrink and the heir's barn and woodpile take them in
  const g0 = S.grainOf(heir),
    w0 = heir.goods.wood;
  Sim.advance(st, 6 * DAY);
  const left = (st.lying || [])
    .filter((l) => l.kind === 'leftGrain' || l.kind === 'leftTimber')
    .reduce((n, l) => n + l.n, 0);
  check(left < grain + trips * TRAVEL.load, `fetched within six days: ${left} still lies`);
  check(heir.goods.wood > w0 - 1e-9 || S.grainOf(heir) > g0, "and taken into the heir's store");
  out.push(
    `${grain.toFixed(1)} rations and ${trips} trips of wood laid for household ${heir.id}, ${left.toFixed(1)} left lying after six days`,
  );
  // a pawn of the heir's founds a household on the empty farm: the estate passes with it, each good where it lies
  const by = heir.members.map((id) => st.pawns[id]).find((p) => p.alive && p.id !== heir.holder),
    was = st.record.length;
  const nh = M.foundHousehold(st, f, [by.id], by.id, { grain: {} });
  check(!(st.lying || []).some((l) => l.kind === 'estate'), 'the estate is taken up');
  // the food and fodder spoil a share a warm or wet day while the estate lies (Kim, 20 Dec 2026); the rest keeps whole
  const FOOD = new Set(['flour', 'rackFish', 'hay']);
  for (const [good, n] of GOODS) {
    const h = S.heldOf(nh, good);
    check(
      FOOD.has(good) ? h <= n + 1e-9 && h > n / 2 : near(h, n),
      `the new household holds the ${good} (${h} of ${n})`,
    );
  }
  check(near(S.heldOf(nh, 'stone/granite'), 3) && nh.cloth[2] === 1, 'stone by its rock, cloth by its grade');
  check(
    nh.larder.some((l) => l.kind === 'dried fish' && l.n <= 6 && l.n > 3) &&
      S.aleOf(st, nh) <= 2 &&
      S.aleOf(st, nh) > 1,
    'the larder and the ale',
  );
  check(
    st.record.slice(was).some((r) => r.kind === 'estate' && r.farm === f.id),
    'told on the record',
  );
  VB['sim/claims'].clearClaims(st, f.house); // the birthright spent, as a restoration's move-in does (sim/farmclaims moveIn)
  Sim.refreshRoles(st);
  const bad2 = checkState(st);
  check(!bad2.length, `invariants after the founding: ${bad2.slice(0, 2).join('; ')}`);
  out.push(`the estate's ${GOODS.length + 3} goods passed to household ${nh.id} with the farm`);
}

// ---- nobody goes anywhere (by hand: the members are taken off first): the grain is the village's and spoils, the wood keeps ----
{
  const { st, hh, f, grain } = scene();
  for (const id of [...hh.members]) {
    const p = st.pawns[id];
    p.alive = false;
    p.died = st.t;
  }
  H.extinct(st, hh);
  const g = (st.lying || []).find((l) => l.kind === 'leftGrain'),
    w = (st.lying || []).find((l) => l.kind === 'leftTimber');
  check(
    g && near(g.n, grain) && g.owner.type === 'village' && g.owner.id === f.village,
    `with no heir the grain is the village's: ${JSON.stringify(g)}`,
  );
  check(
    w && w.owner.type === 'household' && w.owner.id === hh.id,
    `and the wood lies the dead household's: ${JSON.stringify(w)}`,
  );
  check(
    (st.lying || []).some((l) => l.kind === 'estate' && l.owner.id === hh.id),
    'and its estate',
  );
  const was = st.record.length;
  setClock(st, Math.ceil(st.t / YEAR) * YEAR + (SEASON_DAYS + 4) * DAY); // a summer day: warm, food spoils
  L.decay(st, 1);
  const e = (st.lying || []).find((l) => l.kind === 'estate');
  check(
    e &&
      near(e.of.goods.tar, 2) &&
      near(e.of.goods['stone/granite'], 3) &&
      near(e.of.goods['metal/iron'], 0.7) &&
      e.of.goods.flour < 4 &&
      e.of.goods.hay < 6 &&
      near(e.n, L.estateSize(e.of.goods)),
    `a summer day spoils the estate's food and fodder, the rest keeps: ${JSON.stringify(e && e.of.goods)}`,
  );
  L.decay(st, 400);
  const left = (st.lying || []).map((l) => l.kind).sort();
  check(
    left.includes('leftTimber') && left.includes('estate') && !left.includes('leftGrain'),
    `the grain spoils away, the wood and the estate's goods keep: ${left.join(', ')}`,
  );
  const e2 = (st.lying || []).find((l) => l.kind === 'estate');
  check(
    e2 && !('flour' in e2.of.goods) && near(e2.of.goods.tar, 2),
    `the estate's food gone, its tar kept: ${JSON.stringify(e2?.of.goods)}`,
  );
  const said = st.record
    .slice(was)
    .filter((e) => e.kind === 'spoilt')
    .map((e) => e.text);
  check(said.length === 1 && /grain/.test(said[0]), `the grain's spoiling is told: ${said.join(' | ')}`);
  out.push("with no heir: grain the village's and spoilt, wood and the estate's goods kept");
}

// ---- a small estate in unlike units (review VB-1697, F1): 6 blooms of iron and 3 lengths of cloth keep, and 12 rations of flour keep a
// summer day's share, though their sum is under the lying quantum of rations ----
{
  const st = tinyState(
    tinyWorld(Array.from({ length: 10 }, () => '.'.repeat(20))),
    [{ at: [8, 5], farms: 2, sizes: [8, 8] }],
    { seed: 3 },
  );
  const hh = st.households[st.farmsteads[st.villages[0].farmsteads[1]].household];
  for (const id of [...hh.members]) {
    const p = st.pawns[id];
    p.alive = false;
    p.died = st.t;
  }
  for (const k of Object.keys(hh.grain)) hh.grain[k] = 0;
  hh.goods.wood = 0;
  hh.goods.meals = 0;
  hh.goods.flour = 0;
  hh.larder = [];
  S.put(st, hh, 'metal/iron', 6, 'plot');
  S.put(st, hh, 'cloth', 3, { kind: 'plot', grade: 2 });
  S.put(st, hh, 'flour', 12, 'plot');
  H.extinct(st, hh);
  setClock(st, Math.ceil(st.t / YEAR) * YEAR + (SEASON_DAYS + 4) * DAY);
  L.decay(st, 1);
  const e = (st.lying || []).find((l) => l.kind === 'estate');
  check(
    e &&
      near(e.of.goods['metal/iron'], 6) &&
      near(e.of.goods.cloth[2], 3) &&
      e.of.goods.flour < 12 &&
      e.of.goods.flour > 1,
    `a small estate keeps its share: ${JSON.stringify(e && e.of.goods)}`,
  );
  out.push("a small estate worn by its own goods' units");
}

if (failed) process.exit(1);
console.log('estate ok: ' + out.join('; '));
