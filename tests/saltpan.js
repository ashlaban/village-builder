// @suite integration
// Salt (VB-700, sim/saltpan): boiled at a salt spring within 12 walking steps, a boiling of 10 hours by one hand giving 10 measures, its
// wood a tree of the spring's tile or a neighbour's, the salt carried home into the household's store through the ledger (reason
// 'saltboil'); a household with animals keeps a boiling's worth by default (its head's target); the spring does not run out. The salting
// (sim/byre) takes HERD.saltPerRation a ration of meat; the meat it has no salt for is smoked and keeps worse (HERD.smokeLoss).
// Populous at seed 6 (5 until the seed's wind blew from the south-west to west, 21 Dec 2026; 7 until rivers laid silt; 3 before the one drainage and the crops' warmth came together, 19 Dec 2026; 9 before crops answered the summers' warmth, 19 Dec 2026; 8 before the grass of sim/grazing shifted the draws: the household by the spring had no herd) on the small island of
// tests/lib/probe.js, a spring laid by hand beside a household's house.
const { moved } = require('./lib/moved.js');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  Geo = VB['gen/geology'],
  S = VB['sim/saltpan'];
const trip = require('./lib/trip.js');
const { KINDS, ASK } = VB['sim/kinds'],
  { DAY, HERD } = VB['sim/rules'],
  { FOODS } = VB['sim/goods'],
  Byre = VB['sim/byre'],
  L = { ...VB['sim/larder'], larderOf: VB['sim/stores'].larderFood }; // the lots and the counted foods
const Targets = VB['sim/targets'],
  Goods = VB['sim/goods'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('SALT FAIL:', m);
  }
};
// the trips set out, run whole (sim/rests)
const trips = (...args) => VB['sim/rests'].finish(S.saltTrips(...args));
const { SALT } = S,
  { DEPOSIT, ENDLESS } = VB['world/geology'],
  SEED = 6; // 5 until the seed's wind blew from the south-west to west (21 Dec 2026), 7 until rivers laid silt (20 Dec 2026)

// --- the kind, the good and the food
const K = KINDS.boilsalt;
check(
  K &&
    K.type === 'upkeep' &&
    K.hands === 1 &&
    K.hours === SALT.hours &&
    VB['sim/doing'].lookOf('boilsalt') &&
    VB['sim/doing'].carriesTo('boilsalt') === 'store',
  'boilsalt: upkeep, 1 hand, carried home',
);
check(
  ASK.farmAfterPlans.some((e) => e[0] === 'boilsalt'),
  'boilsalt is asked at the farm',
);
const G = Goods.goodOf('salt');
check(
  G.class === 'wares' && G.unit === 'measure' && G.quantum === 10 && G.weight === 1 && G.perish === null && G.keeping,
  'salt: a keeping good of the fair, a sack of 10 measures',
);
check(
  HERD.smokeLoss > HERD.meatLoss && FOODS['smoked meat'].source === 'meat',
  'smoked meat keeps less than salt meat',
);

// --- a spring beside a household's house
// a world of its own for the look and for the run: seeding writes to the world (its wells, gates, wear), and the generator reads it
const live0 = Sim.seed(island(SEED), SEED, 'populous'),
  w = island(SEED);
const hh0 = live0.liveHouseholds.map((id) => live0.households[id]).find((h) => h.herds.length && h.farmstead !== null);
const f0 = live0.farmsteads[hh0.farmstead];
const { dist } = VB['sim/hex'].bfs(w, f0.house, 4, (j) => VB['sim/walking'].passable(w, j));
const spring =
  [...dist].find(([i, d]) => d >= 2 && !w.water[i] && live0.owner[i] === 0 && w.deposit[i] === DEPOSIT.NONE)?.[0] ??
  [...dist].find(([i, d]) => d >= 1 && !w.water[i] && w.deposit[i] === DEPOSIT.NONE)[0];
Geo.setDeposit(w, spring, DEPOSIT.SALT);
check(w.depositLeft[spring] === ENDLESS, 'a spring laid by hand does not run out');
w.trees[spring] = Math.max(w.trees[spring], 3);
const st = Sim.seed(w, SEED, 'populous'),
  hh = st.households[hh0.id],
  f = st.farmsteads[hh.farmstead];
const posts = () => {
  const out = [];
  K.available(st, hh, f, { season: 1 }, (key, site, extra) => out.push({ key, site, ...extra }));
  return out;
};
check(
  Targets.target(st, hh, 'salt') === SALT.stock,
  `a household with animals keeps ${SALT.stock} measures by default`,
);
let p = posts();
check(
  p.length === 1 && p[0].site === spring && p[0].key === `boilsalt:h${hh.id}` && p[0].farm === f,
  `the job is at the spring: ${JSON.stringify(p.map((q) => q.site))}`,
);
check(
  p.length === 1 &&
    (p[0].fuel === spring || w.nb.slice(spring * 6, spring * 6 + 6).includes(p[0].fuel)) &&
    w.trees[p[0].fuel] > 0,
  'its wood is by the spring',
);
const out = [];
K.available(st, hh, f, { season: 3 }, (k) => out.push(k));
check(out.length === 0, 'no boiling in winter');
// the search is kept
VB.count.saltGround = 0;
posts();
posts();
check(VB.count.saltGround === 0, `asked again, the household searched ${VB.count.saltGround} tiles`);
// a boiling carried home: the tree felled, the salt in the store through the ledger, the spring as it was
if (p.length) {
  const trees = w.trees[p[0].fuel],
    j = { kind: 'boilsalt', site: spring, fuel: p[0].fuel, farm: f, owner: { type: 'household', id: hh.id } };
  st.t += DAY;
  const got = trip(K, st, j, hh, f);
  check(got === SALT.yield && hh.goods.salt === SALT.yield, `a boiling gives ${hh.goods.salt} measures`);
  check(w.trees[p[0].fuel] < trees, 'the boiling burnt a tree');
  check(w.depositLeft[spring] === ENDLESS, 'the spring flows on');
  check(moved(hh, 'saltboil', 'salt') === SALT.yield, `booked with its reason: ${moved(hh, 'saltboil', 'salt')}`);
  check(posts().length === 0, 'at its target the household posts no boiling');
  check(
    trip(K, st, j, hh, f) === SALT.yield && hh.goods.salt === 2 * SALT.yield,
    'a boiling carried home at the target is put still: the salt in hand is a good (VB-1748)',
  );
}
// --- the need term: a measure short of the target is worth the good's worth a measure, a measure beyond it nothing
{
  const Rules = VB['sim/registry'],
    need = (n) => Rules.value(st, 'need', { hh, good: G, n, kept: 0 }),
    was = hh.goods.salt;
  hh.goods.salt = SALT.stock - 2;
  check(Math.abs(need(1) - 2) < 1e-9 && Math.abs(need(5) - 4) < 1e-9, `short of the target: ${need(1)}, ${need(5)}`);
  hh.goods.salt = SALT.stock;
  check(need(1) === 0, 'at the target a measure is worth nothing by need');
  check(VB['sim/fair'].FAIR.goods.includes('salt'), 'salt is a good of the fair');
  hh.goods.salt = was;
}
// --- the salting: by the salt held, HERD.saltPerRation a ration; the rest smoked
hh.larder = [];
hh.goods.salt = 3;
L.addFood(st, hh, 'meat', 50);
Byre.saltDone(st, hh);
const salted = L.larderOf(hh, 'salt meat'),
  smoked = L.larderOf(hh, 'smoked meat');
check(
  Math.abs(salted - 3 / HERD.saltPerRation) < 1e-9 &&
    Math.abs(smoked - (50 - salted)) < 1e-9 &&
    L.larderOf(hh, 'meat') === 0,
  `3 measures salt ${salted} of 50 rations, ${smoked} smoked`,
);
check(Math.abs(hh.goods.salt) < 1e-9, `the salt is used up: ${hh.goods.salt} left`);
check(
  hh.larder.every((l) => l.kind !== 'smoked meat' && l.kind !== 'salt meat'),
  'salt and smoked meat are counts, kept like grain (Kim, 14 Dec 2026)',
);
hh.larder = [];
hh.goods['salt meat'] = 0;
hh.goods['smoked meat'] = 0;
delete hh.goods.salt;
L.addFood(st, hh, 'meat', 10);
Byre.saltDone(st, hh);
check(
  L.larderOf(hh, 'smoked meat') === 10 && L.larderOf(hh, 'salt meat') === 0,
  'with no salt, all the meat is smoked',
);
{
  const bad = checkState(st).filter((m) => /salt|smoked|larder|ledger/.test(m));
  check(bad.length === 0, 'invariants: ' + bad.slice(0, 3).join('; '));
}
// a household with no spring in reach (and a herd, so it wants salt): nothing posted, searched once a year
const far = st.liveHouseholds
  .map((id) => st.households[id])
  .find((h) => {
    const g = st.farmsteads[h.farmstead];
    return g && h.herds.length > 0 && VB['sim/hex'].hexSteps(w, g.house, spring) > SALT.reach + 2;
  });
if (far) {
  const g = st.farmsteads[far.farmstead],
    o = [];
  far.saltAt = undefined;
  K.available(st, far, g, { season: 1 }, (k) => o.push(k));
  check(o.length === 0 && far.saltAt && far.saltAt.tile === -1, 'no spring in reach: no job');
}
// --- the salt trip (Kim, 6 Dec): a household with no spring in reach and one within SALT.far walking hours sends a hand to stay there,
// boil, and carry the salt home at the stay's end
if (far) {
  const g = st.farmsteads[far.farmstead],
    F = S.farSpring(st, far, g);
  check(S.isSpring(w, F.tile) && F.walk > 0 && F.walk <= SALT.far, `its far spring: ${JSON.stringify(F)}`);
  far.goods.salt = 0;
  w.trees[F.tile] = Math.max(w.trees[F.tile], 3); // wood for the fire beside the brine
  const hands = far.members.filter((m) => {
    const y = VB['sim/records'].age(st, st.pawns[m]);
    return st.pawns[m].alive && y >= 14 && y < 60;
  });
  check(hands.length >= 2, `household ${far.id} has two working hands or more`);
  const a = st.agents[hands[hands.length - 1]],
    c = { season: 1, sday: 3, doy: 15, day: 15, hour: 6 };
  check(trips(st, [], c).length === 0, 'nobody idle: nobody sets out');
  check(trips(st, [a], { ...c, season: 3 }).length === 1 && !S.tripOf(st, far), 'no salt trip in winter');
  const left = trips(st, [a], c),
    s = S.tripOf(st, far);
  check(
    left.length === 0 && s && s.pawn === a.id && s.why === 'salt',
    `the pawn lodges for salt: ${JSON.stringify(s)}`,
  );
  check(trips(st, [a], c).length === 1, 'weighed once a day');
  if (s) {
    check(
      s.jobs.includes(`boilaway:h${far.id}`) &&
        (s.bed === F.tile || w.nb.slice(F.tile * 6, F.tile * 6 + 6).includes(s.bed)),
      'its bed and its boiling at the spring',
    );
    const o = [];
    KINDS.boilaway.available(st, far, g, c, (key, site, extra) => o.push({ key, site, ...extra }));
    check(o.length === 1 && o[0].site === F.tile, `the boiling is posted at the spring: ${JSON.stringify(o)}`);
    if (o.length)
      KINDS.boilaway.done(st, { ...o[0], kind: 'boilaway', owner: { type: 'household', id: far.id } }, far, c);
    check(
      s.carry && s.carry.salt === SALT.yield && far.goods.salt === 0,
      'a boiling: its salt carried by the pawn, not yet home',
    );
    // dead on the way, its salt lies where it fell; moved to another village, it comes along to the new home
    const { emit } = VB['sim/events'],
      copy = () => {
        const t = Sim.load(w, JSON.parse(JSON.stringify(Sim.save(st))));
        return [t, t.agents[a.id], t.households[far.id]];
      };
    {
      const [t, b, h] = copy();
      emit(t, 'stillAway', b);
      const l = (t.lying || []).find((x) => x.kind === 'leftGoods' && x.of.good === 'salt');
      check(l && l.n === SALT.yield && l.owner.id === h.id, `dead away: its salt lies there ${JSON.stringify(l)}`);
    }
    {
      const [t, b, h] = copy(),
        j = t.away.find((x) => x.pawn === b.id);
      j.why = 'move'; // a test's write: the stay turned to a journey to its new home (sim/journeys setOut)
      emit(t, 'legEnd', b);
      check(h.goods.salt === SALT.yield, `moved: the salt comes into the new home's store (${h.goods.salt})`);
    }
    s.back = true;
    VB['sim/events'].emit(st, 'atBed', a);
    check(!S.tripOf(st, far) && far.goods.salt === SALT.yield, `home: the salt in its store (${far.goods.salt})`);
  }
}
// --- half a year: the state keeps its invariants
Sim.advance(st, 0.5 * Sim.YEAR);
{
  const bad = checkState(st);
  check(bad.length === 0, 'half a year: ' + bad.slice(0, 3).join('; '));
}
if (failed) {
  console.error(`saltpan: ${failed} failed`);
  process.exit(1);
}
console.log(
  `saltpan ok: spring at ${spring}, ${hh.goods.salt ?? 0} measures held after half a year by household ${hh.id}`,
);
