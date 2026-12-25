// @suite integration
// Milk and butter (VB-135): a cow that calved this spring is in milk from turn-out to the byre; a daily milking job gives 0.5 rations a cow,
// less for the winter's lean days; 40% is churned to butter that keeps a year, the rest is drunk within the day; no milk in the byre.
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  H = VB['sim/herds'],
  Y = VB['sim/byre'],
  L = { larderOf: VB['sim/stores'].larderFood }, // the larder's lots and counted foods (salted butter)
  { dailyNeed } = VB['sim/hunger'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('MILK FAIL:', m);
  }
};
// the roomy island of tests/lib/probe.js, generated once a seed (VB-862: a 120 by 85 map took half a second each time)
const world = (seed) => require('./lib/probe.js').island(seed, require('./lib/probe.js').ROOMY);
const cal = (doy, hour = 8) => ({ doy, day: doy, season: Math.floor(doy / 12), sday: doy % 12, hour });
const HD = Sim.HERD;

// --- founders seed 4 (1 until the seed's wind blew from the south-west to west (21 Dec 2026): no butter in a larder at the byre; 7 until rivers laid silt, 20 Dec 2026): the first spring's calving puts cows in milk; none in the byre
let st = Sim.seed(world(4), 4, 'founders', null, { spring: true });
Sim.advance(st, 4 * Sim.DAY);
const withCattle = st.households.filter((h) => H.herdOf(st, h, 'cattle'));
const calved = withCattle.flatMap((h) => H.herdOf(st, h, 'cattle').head.filter((x) => x.calved === 1));
check(calved.length > 0, 'no cow calved in the first spring');
check(
  calved.every((x) => x.kind === 'cow'),
  'something other than a cow calved',
);
const hh = withCattle.find((h) => H.milkCows(st, h, cal(10)) > 0);
check(hh, 'no household with a cow in milk in summer');
check(
  H.milkCows(st, hh, cal(40)) === 0 && H.milkCows(st, hh, cal(2)) === 0,
  'cows in milk while the herds are in the byre',
);
check(
  H.milkCows(st, hh, cal(HD.stall[1])) > 0 && H.milkCows(st, hh, cal(HD.stall[0] - 1)) > 0,
  'not in milk from turn-out to the byre',
);

// --- milking: the job is posted from 6:00 while out, gives 0.5 a cow, 40% as butter; the lean days of the winter cut it
const cows = H.milkCows(st, hh, cal(10)),
  ewesNow = Y.milkEwes(st, hh, cal(10));
check(
  Y.byreJobs(st, hh, cal(10, 5)).every((j) => j[1] !== 'milk'),
  'milking posted before 6:00',
);
const job = Y.byreJobs(st, hh, cal(10)).find((j) => j[1] === 'milk');
check(
  job && Math.abs(job[2].hours - (HD.milkHours[0] + HD.milkHours[1] * cows + HD.eweHours * ewesNow)) < 1e-9,
  `milking hours ${job && job[2].hours} for ${cows} cows`,
);
// herded yesterday and today (VB-136): the full milk
const herded = (day) => {
  for (const herd of H.herdsOf(st, hh)) herd.herded = day;
};
herded(10);
hh.larder = [];
hh.goods['dried fish'] = 0; // its other counted food aside (a household by a river has dried fish), so the larder is the milk's
hh.goods.salt = 0; // unsalted first (the founders' island boils salt: Kim, 6 Dec); salted below
hh.goods.butter = 0;
Y.milkDone(st, hh, cal(10));
const all = cows * HD.milk + ewesNow * HD.eweMilk,
  butter = all * HD.butter;
// without salt no butter is stored (Kim, 14 Dec 2026): the milk is drunk fresh, and keeps a day
check(
  Math.abs(L.larderOf(hh, 'milk') - all) < 1e-9 && L.larderOf(hh, 'butter') === 0,
  `unsalted: milk ${L.larderOf(hh, 'milk')} of ${all}, butter ${L.larderOf(hh, 'butter')}`,
);
check(
  Y.byreJobs(st, hh, cal(10)).every((j) => j[1] !== 'milk'),
  'milked twice in a day',
);
check(hh.larder.length === 1 && Math.abs((hh.larder[0].until - st.t) / Sim.DAY - 1) < 1e-9, 'fresh milk keeps a day');
// butter keeps only salted (Kim, 6 Dec), churned as far as the salt goes, one count in the stores with no date (Kim, 14 Dec 2026)
{
  herded(10);
  hh.larder = [];
  hh.milkDay = -1;
  for (const herd of H.herdsOf(st, hh)) herd.milked = -1;
  hh.goods.salt = (butter / 2) * HD.saltPerButter;
  Y.milkDone(st, hh, cal(10));
  check(
    Math.abs(hh.goods.butter - butter / 2) < 1e-9 && hh.larder.every((l) => l.kind !== 'butter'),
    `salted butter ${hh.goods.butter} of ${butter}, as a count`,
  );
  check(Math.abs(L.larderOf(hh) - all) < 1e-9, `milk and butter ${L.larderOf(hh)} of ${all}`);
  check(Math.abs(hh.goods.salt) < 1e-9, `salt left ${hh.goods.salt} after salting the butter`);
  // salted butter in store loses a share a year of all that is held (HERD.butterLoss; Kim, 14 Dec 2026: no tier of need)
  const need = Y.butterNeedOf(st, hh, true),
    q = 1 - Math.pow(1 - HD.butterLoss, 1 / Sim.YEAR_DAYS);
  hh.goods.butter = 3 * need; // three winters' need loses the same share as one would
  Y.spoilStores(st, hh);
  check(
    Math.abs(hh.goods.butter - 3 * need * (1 - q)) < 1e-9,
    `butter after a day's keeping ${hh.goods.butter} of ${3 * need}`,
  );
  hh.goods.salt = 0;
  hh.goods.butter = 0;
}
for (const herd of H.herdsOf(st, hh)) herd.lean = 10;
herded(10);
hh.larder = [];
hh.milkDay = -1;
Y.milkDone(st, hh, cal(11));
check(
  Math.abs(L.larderOf(hh) - (cows * HD.milk + ewesNow * HD.eweMilk) * (1 - 10 * HD.leanPer)) < 1e-9,
  `10 lean days: ${L.larderOf(hh)} rations`,
);
for (const herd of H.herdsOf(st, hh)) herd.lean = 100;
herded(11);
hh.larder = [];
hh.milkDay = -1;
Y.milkDone(st, hh, cal(12));
check(
  Math.abs(L.larderOf(hh) - (cows * HD.milk + ewesNow * HD.eweMilk) * (1 - HD.leanMax)) < 1e-9,
  `100 lean days: ${L.larderOf(hh)} rations, wanted at most ${HD.leanMax} less`,
);
// a day in the shearing days: the cattle out with a herder, a flock in milk waiting at the fold to be shorn; the cows milked at the pasture
// are not milked again, the ewes are, at the farm
{
  const s = JSON.parse(JSON.stringify(st)),
    h = s.households[hh.id],
    [cattle, flock] = ['cattle', 'sheep'].map((k) => H.herdOf(s, h, k)),
    c = cal(HD.shear + 2),
    f = s.farmsteads[h.farmstead],
    jobNow = () => Y.byreJobs(s, h, c).find((j) => j[1] === 'milk');
  cattle.herder = h.holder;
  for (const herd of [cattle, flock]) Object.assign(herd, { herded: c.day, lean: 0 });
  Object.assign(flock, { herder: null, ewes: 4, lambed: 4 });
  h.pasture = { tile: cattle.home, since: c.day };
  const milk = (site) => {
    const at = L.larderOf(h, 'milk');
    Y.milkDone(s, h, c, { site: site ?? f.house, farm: f });
    return L.larderOf(h, 'milk') - at;
  };
  h.goods.salt = 0;
  h.larder = [];
  h.milkDay = -1;
  const first = jobNow();
  check(first && first[3] === cattle.home, 'shearing: the cows are milked at the pasture first');
  check(Math.abs(milk(first[3]) - cows * HD.milk) < 1e-9, "shearing: the cows' milk");
  const next = jobNow();
  check(next && next[3] === null, 'shearing: the ewes are milked next, at the farm');
  check(
    next && Math.abs(next[2].hours - (HD.milkHours[0] + 4 * HD.eweHours)) < 1e-9,
    `shearing: the ewes' milking takes ${next && next[2].hours} hours`,
  );
  check(next && Math.abs(milk(next[3]) - 4 * HD.eweMilk) < 1e-9, "shearing: the ewes' milk alone, no cow milked again");
  check(!jobNow(), 'shearing: all are milked');
}
// VB-136: after a grazing day by the farm with no herder, half the milk; not after a day in the byre (the turn-out)
for (const herd of H.herdsOf(st, hh)) herd.lean = 0;
herded(5);
hh.larder = [];
hh.milkDay = -1;
Y.milkDone(st, hh, cal(13));
check(
  Math.abs(L.larderOf(hh) - (cows * HD.milk + ewesNow * HD.eweMilk) * HD.herding.milk) < 1e-9,
  `unherded yesterday: ${L.larderOf(hh)} rations, wanted ${HD.herding.milk} of ${cows * HD.milk}`,
);
hh.larder = [];
hh.milkDay = -1;
Y.milkDone(st, hh, cal(HD.stall[1]));
check(
  Math.abs(L.larderOf(hh) - (cows * HD.milk + ewesNow * HD.eweMilk)) < 1e-9,
  `at the turn-out: ${L.larderOf(hh)} rations, wanted the full ${cows * HD.milk}`,
);

// --- a whole year: every day out of the byre is milked; fresh milk does not spoil (it is drunk), butter is in the larder in autumn
st = Sim.seed(world(4), 4, 'founders', null, { spring: true });
Sim.advance(st, 33 * Sim.DAY);
// milk and butter are yearly totals (VB-204): one movement of each a milking, so a total's count is its days milked
let fresh = 0,
  churned = 0,
  milkings = 0,
  herds = 0,
  inMilk = 0;
// the households in milk from the season's start (one whose cows calved late, in milk a week, would not say whether days are missed)
for (const h of st.households)
  for (const x of h.totals) {
    if (x.kind === 'milk') {
      fresh += x.n;
      if (x.count >= (HD.stall[0] - HD.stall[1]) / 2) {
        milkings += x.count;
        herds++;
      }
    }
    if (x.kind === 'butter') churned += x.n;
  }
for (const h of st.households) if (H.milkCows(st, h, cal(10)) > 0) inMilk += H.milkCows(st, h, cal(10));
const outDays = HD.stall[0] - HD.stall[1],
  milked = milkings / Math.max(1, herds);
// an outcome of the whole village's year, so a target, not a gate (docs/testing.md, rule 3): what else the heads do that year moves it
require('./lib/targets.js').target('milk/days-milked', {
  where: 'tests/milk.js: founders seed 4, year 1, a household with cows in milk',
  unit: 'days',
  dir: 'min',
  target: outDays - 2,
  measured: milked,
});
// churned as far as the salt goes (Kim, 14 Dec 2026: unsalted, the milk is drunk fresh): at most the butter share
check(churned / (fresh + churned) <= HD.butter + 1e-6, `butter share ${churned / (fresh + churned)}`);
// the meal drinks the day's milk first: across a summer midnight the milk goes and grain and meals fall by the rest of the need
const s2 = Sim.seed(world(4), 4, 'founders', null, { spring: true });
Sim.advance(s2, 15 * Sim.DAY + 22 - s2.t); // day 15 (summer), 22:00: the evening's loads are in (one of 8 rye came at 20:30)
// everyone at home: one on the road eats from its pack, not of the meal (sim/hunger)
const home = (h) => h.members.every((id) => !s2.agents.find((a) => a.id === id).away),
  h2 = s2.households.find((h) => L.larderOf(h, 'milk') > 0 && home(h));
check(h2, 'no household with milk in the larder on a summer evening');
if (h2) {
  const m0 = L.larderOf(h2, 'milk'),
    b0 = VB['sim/larder'].larderOf(h2, 'butter'), // butter in the larder's lots; salted butter, a count, keeps and is not the meal's
    g0 = Sim.grainOf(h2) + h2.goods.meals,
    need = dailyNeed(s2, h2),
    sp0 = h2.spoilt || 0,
    meals0 = h2.goods.meals;
  Sim.advance(s2, 2.5);
  const used = g0 - (Sim.grainOf(h2) + h2.goods.meals) - ((h2.spoilt || 0) - sp0); // grain that spoiled in store overnight is not eaten
  check(L.larderOf(h2, 'milk') < 1e-9, 'fresh milk left after the meal');
  // what meals do not cover is grain eaten uncooked, at 1 / ECON.uncooked a ration (VB-119, VB-327)
  const rest = need - m0 - b0, // the larder's butter is eaten with it
    want = Math.min(meals0, rest) + Math.max(0, rest - meals0) / s2.ECON.uncooked;
  check(
    Math.abs(used - want) < 1e-6,
    `the meal took ${used.toFixed(2)} grain and meals, wanted ${want.toFixed(2)} (need less milk)`,
  );
}
check(
  st.households.some((h) => L.larderOf(h, 'butter') > 1),
  'no butter in any larder at the byre',
);
const bad = checkState(st);
check(!bad.length, bad.slice(0, 3).join('; '));
// a cow gives half on the days after one unherded (VB-136): the founders, with no child of 8, herd on few days
// --- ewes' milk and wool (VB-144): a ewe that lambed this spring is in milk from turn-out to the end of summer; fleeces on summer day 1
const sh = st.households.find((h) => H.herdOf(st, h, 'sheep') && H.herdOf(st, h, 'sheep').lambed > 0);
check(sh, 'no household with a ewe that lambed');
let eweRations = 0,
  eweHouseholds = 0,
  fleeces = 0;
if (sh) {
  const herd = H.herdOf(st, sh, 'sheep'),
    n = Math.min(herd.lambed, herd.ewes);
  check(
    Y.milkEwes(st, sh, cal(HD.stall[1])) === n && Y.milkEwes(st, sh, cal(HD.eweEnd - 1)) === n,
    'ewes not in milk from turn-out to the end of summer',
  );
  check(
    Y.milkEwes(st, sh, cal(HD.eweEnd)) === 0 && Y.milkEwes(st, sh, cal(HD.stall[0] - 1)) === 0,
    'ewes in milk after the end of summer',
  );
  check(Y.milkEwes(st, sh, cal(2)) === 0 && Y.milkEwes(st, sh, cal(HD.stall[0])) === 0, 'ewes in milk in the byre');
  const s3 = JSON.parse(JSON.stringify(st)),
    h3 = s3.households[sh.id],
    g3 = H.herdOf(s3, h3, 'sheep');
  g3.lambed = 4;
  g3.ewes = Math.max(g3.ewes, 4);
  for (const hd of H.herdsOf(s3, h3)) {
    hd.herded = 10;
    if (hd.species === 'cattle') hd.head = [];
  }
  h3.goods.salt = 0; // the clone's stores cannot book a salting; the butter's salt is tested above
  h3.pasture = null; // the rate itself: no crowded pasture's milk factor (VB-709; VB-351's run left this one grazed down)
  h3.larder = [];
  h3.goods.butter = 0;
  h3.goods['salt meat'] = 0;
  h3.goods['smoked meat'] = 0;
  h3.milkDay = -1;
  Y.milkDone(s3, h3, cal(10));
  eweRations = L.larderOf(h3, 'milk'); // no salt: no butter
  check(Math.abs(eweRations - 4 * HD.eweMilk) < 1e-9, `4 ewes gave ${eweRations} rations, wanted ${4 * HD.eweMilk}`);
  h3.larder = [];
  h3.milkDay = -1;
  Y.milkDone(s3, h3, cal(HD.eweEnd + 1));
  check(L.larderOf(h3, 'milk') === 0, 'ewes milked after the end of summer');
  // wool (VB-679): grown by summer day 1, given only when the flock is shorn at the fold; a fleece unshorn at the end of summer is shed
  for (const h of s3.households) h.goods.wool = 0;
  Y.shearing(s3);
  check(
    s3.households.every((h) => h.goods.wool === 0),
    'wool before the shearing',
  );
  const G = VB['sim/grazing'];
  for (const h of s3.households) {
    const g = H.herdOf(s3, h, 'sheep');
    check(!g || (g.fleece || 0) === g.ewes + g.rams, `household ${h.id}: fleeces grown`);
  }
  for (const h of s3.households) {
    for (const g of H.herdsOf(s3, h)) g.herder = null;
    Y.shearDone(s3, h, cal(HD.shear));
  }
  for (const h of s3.households) {
    const g = H.herdOf(s3, h, 'sheep');
    fleeces += h.goods.wool;
    check(h.goods.wool === (g ? g.ewes + g.rams : 0) && !(g && g.fleece), `household ${h.id}: ${h.goods.wool} fleeces`);
  }
  check(fleeces > 0, 'no fleece');
  const g5 = H.herdOf(s3, h3, 'sheep');
  g5.fleece = 3;
  check(
    G.unshorn(g5, cal(HD.shear)) === 3 && G.unshorn(g5, cal(HD.eweEnd)) === 0,
    'an unshorn fleece is shed at the end of summer',
  );
  h3.goods.wool = 0;
  Y.shearDone(s3, h3, cal(HD.eweEnd));
  check(h3.goods.wool === 0, 'a shed fleece gives no wool');
  // VB-1175 (from VB-674): a flock standing at another farm (sim/droving, herd.at) keeps its fleece when the fold at home is shorn
  g5.fleece = 3;
  g5.herder = null;
  g5.at = 0;
  h3.goods.wool = 0;
  Y.shearDone(s3, h3, cal(HD.shear));
  check(h3.goods.wool === 0 && g5.fleece === 3, 'a flock away was shorn at the home fold');
  delete g5.at;
  G.driveOut(s3, h3, 0, cal(HD.shear));
  check(g5.herder === null, 'a flock waiting to be shorn stays in');
}
{
  // a year run: no wool before summer day 1, wool after it; ewes' milk in the totals stops at the end of summer
  const s4 = Sim.seed(world(4), 4, 'founders', null, { spring: true });
  Sim.advance(s4, 11.5 * Sim.DAY);
  check(
    s4.households.every((h) => !h.goods.wool),
    'wool before summer day 1',
  );
  Sim.advance(s4, 3 * Sim.DAY);
  check(
    s4.households.some((h) => h.goods.wool > 0),
    'no wool after the shearing',
  );
  const stillIn = (day) => s4.households.some((h) => Y.milkEwes(s4, h, cal(day)) > 0);
  check(stillIn(HD.eweEnd - 1) && !stillIn(HD.eweEnd), 'ewes in milk across the end of summer');
}
const perCow = (fresh + churned) / Math.max(1, inMilk);
check(
  perCow > 0.8 * HD.milk * HD.herding.milk * outDays && perCow <= HD.milk * outDays + 1e-6,
  `${perCow.toFixed(1)} rations a cow in milk, wanted from ${HD.milk * HD.herding.milk * outDays} to ${HD.milk * outDays}`,
);

console.log(
  `milk ok: founders 4, year 1: ${inMilk} cows in milk, ${milked.toFixed(0)} of ${outDays} days milked, ${(fresh + churned).toFixed(1)} rations ` +
    `(${churned.toFixed(1)} butter), ${perCow.toFixed(1)} a cow; ewes: 4 ewes give ${eweRations.toFixed(2)} a day to the end of summer, ${fleeces} fleeces on summer day 1`,
);
// salted butter, a count since Kim's 14 Dec 2026 keeping rule, still goes to the fair: a dealer packs the butter beyond the winter's need
{
  const s5 = Sim.seed(world(1), 1, 'founders'),
    h5 = s5.households.find((h) => h.members.length > 0);
  VB['sim/stores'].put(s5, h5, 'butter', Y.butterNeedOf(s5, h5, true) + 40, 'butter');
  const dealer = h5.members.find((id) => VB['sim/records'].age(s5, s5.pawns[id]) >= 14);
  VB['sim/events'].emit(s5, 'gatheringSetOut', { pawn: dealer, household: h5.id, until: s5.t + 3 * Sim.DAY });
  const load = s5.pawns[dealer].load;
  check(!!load && VB['sim/fair'].held(load, 'butter') > 0, 'the dealer packs the spare butter for the fair');
}
if (failed) process.exit(1);
