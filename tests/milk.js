// @suite integration
// Milk and butter (VB-135): a cow that calved this spring is in milk from turn-out to the byre; a day's milking gives
// 0.5 rations a cow, less for the winter's lean days; 40% is churned to butter that keeps a year, the rest is drunk within the day; no milk in the byre.
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  H = VB['sim/herds'],
  Y = VB['sim/byre'],
  L = { larderOf: VB['sim/stores'].larderFood }; // the larder's lots and counted foods (salted butter)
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
// household h's milking on day c, however lately its herds were milked
const milk = (st, h, c) => {
  for (const herd of H.herdsOf(st, h)) herd.milked = -1;
  Y.milkDone(st, h, c);
};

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

// --- milking: 0.5 a cow, 40% as butter; the lean days of the winter cut it
const cows = H.milkCows(st, hh, cal(10)),
  ewesNow = Y.milkEwes(st, hh, cal(10));
// herded yesterday and today (VB-136): the full milk
const herded = (day) => {
  for (const herd of H.herdsOf(st, hh)) herd.herded = day;
};
herded(10);
hh.larder = [];
hh.goods['dried fish'] = 0; // its other counted food aside (a household by a river has dried fish), so the larder is the milk's
hh.goods.salt = 0; // unsalted first (the founders' island boils salt: Kim, 6 Dec); salted below
hh.goods.butter = 0;
milk(st, hh, cal(10));
const all = cows * HD.milk + ewesNow * HD.eweMilk,
  butter = all * HD.butter;
// without salt no butter is stored (Kim, 14 Dec 2026): the milk is drunk fresh, and keeps a day
check(
  Math.abs(L.larderOf(hh, 'milk') - all) < 1e-9 && L.larderOf(hh, 'butter') === 0,
  `unsalted: milk ${L.larderOf(hh, 'milk')} of ${all}, butter ${L.larderOf(hh, 'butter')}`,
);
Y.milkDone(st, hh, cal(10));
check(Math.abs(L.larderOf(hh, 'milk') - all) < 1e-9, 'milked twice in a day');
check(hh.larder.length === 1 && Math.abs((hh.larder[0].until - st.t) / Sim.DAY - 1) < 1e-9, 'fresh milk keeps a day');
// butter keeps only salted (Kim, 6 Dec), churned as far as the salt goes, one count in the stores with no date (Kim, 14 Dec 2026)
{
  herded(10);
  hh.larder = [];
  hh.goods.salt = (butter / 2) * HD.saltPerButter;
  milk(st, hh, cal(10));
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
milk(st, hh, cal(11));
check(
  Math.abs(L.larderOf(hh) - (cows * HD.milk + ewesNow * HD.eweMilk) * (1 - 10 * HD.leanPer)) < 1e-9,
  `10 lean days: ${L.larderOf(hh)} rations`,
);
for (const herd of H.herdsOf(st, hh)) herd.lean = 100;
herded(11);
hh.larder = [];
milk(st, hh, cal(12));
check(
  Math.abs(L.larderOf(hh) - (cows * HD.milk + ewesNow * HD.eweMilk) * (1 - HD.leanMax)) < 1e-9,
  `100 lean days: ${L.larderOf(hh)} rations, wanted at most ${HD.leanMax} less`,
);
// VB-136: after a grazing day by the farm with no herder, half the milk; not after a day in the byre (the turn-out)
for (const herd of H.herdsOf(st, hh)) herd.lean = 0;
herded(5);
hh.larder = [];
milk(st, hh, cal(13));
check(
  Math.abs(L.larderOf(hh) - (cows * HD.milk + ewesNow * HD.eweMilk) * HD.herding.milk) < 1e-9,
  `unherded yesterday: ${L.larderOf(hh)} rations, wanted ${HD.herding.milk} of ${cows * HD.milk}`,
);
hh.larder = [];
milk(st, hh, cal(HD.stall[1]));
check(
  Math.abs(L.larderOf(hh) - (cows * HD.milk + ewesNow * HD.eweMilk)) < 1e-9,
  `at the turn-out: ${L.larderOf(hh)} rations, wanted the full ${cows * HD.milk}`,
);

// --- a whole year: every day out of the byre is milked, and the milk of the herds on their pastures carried home once a game week by who tends
// them (Kim, 30 Dec 2026, sim/grazing); fresh milk does not spoil (it is drunk), butter is in the larder in autumn
st = Sim.seed(world(4), 4, 'founders', null, { spring: true });
Sim.advance(st, 10 * Sim.DAY);
// the animals in milk in early summer, the ewes as the cows they give as much as (the farms' herds change by the autumn)
const giving = st.households.reduce(
  (n, h) => n + H.milkCows(st, h, cal(10)) + (Y.milkEwes(st, h, cal(10)) * HD.eweMilk) / HD.milk,
  0,
);
Sim.advance(st, 23 * Sim.DAY);
// milk and butter are yearly totals (VB-204): one movement of each a milking, so a total's count is its days of milk come in
const WEEK = VB['sim/rules'].WEEK_DAYS;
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
      if (x.count >= (HD.stall[0] - HD.stall[1]) / WEEK / 2) {
        milkings += x.count;
        herds++;
      }
    }
    if (x.kind === 'butter') churned += x.n;
  }
for (const h of st.households) if (H.milkCows(st, h, cal(10)) > 0) inMilk += H.milkCows(st, h, cal(10));
const outDays = HD.stall[0] - HD.stall[1],
  milked = milkings / Math.max(1, herds);
// fetched by the week, not the day: no more milkings than half as many again as there are game weeks (daily it would be four times)
check(milked <= (1.5 * outDays) / WEEK, `milk came home ${milked} times in ${outDays} days on the pasture`);
// an outcome of the whole village's year, so a target, not a gate (docs/testing.md, rule 3): what else the heads do that year moves it
require('./lib/targets.js').target('milk/milk-home', {
  where: 'tests/milk.js: founders seed 4, year 1, a household with cows in milk',
  unit: 'days',
  dir: 'min',
  target: Math.floor(outDays / WEEK) - 1, // once a game week, but one missed
  measured: milked,
});
// churned as far as the salt goes (Kim, 14 Dec 2026: unsalted, the milk is drunk fresh): at most the butter share
check(churned / (fresh + churned) <= HD.butter + 1e-6, `butter share ${churned / (fresh + churned)}`);
// the milk carried home is drunk with the next meals, and what no meal takes keeps a day: over a summer's days little of it spoils
{
  const s2 = Sim.seed(world(4), 4, 'founders', null, { spring: true });
  Sim.advance(s2, 15 * Sim.DAY + 22 - s2.t); // day 15 (summer), 22:00
  const sum = (h, kind) => h.totals.filter((x) => x.good === 'milk' && x.kind === kind).reduce((s, x) => s + x.n, 0),
    all = (kind) => s2.households.reduce((n, h) => n + sum(h, kind), 0),
    was = [all('milk'), all('meal')];
  Sim.advance(s2, 6 * Sim.DAY);
  const come = all('milk') - was[0],
    drunk = was[1] - all('meal') + s2.households.reduce((n, h) => n + L.larderOf(h, 'milk'), 0); // or still to drink
  check(come > 0, 'no milk carried home over six summer days');
  check(drunk > 0.9 * come, `${drunk} rations of the ${come} of milk come home drunk with the meals or in the larder`);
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
    hd.lean = 0; // nor a lean day the run left it
    if (hd.species === 'cattle') hd.head = [];
  }
  h3.goods.salt = 0; // the clone's stores cannot book a salting; the butter's salt is tested above
  h3.pasture = null; // the rate itself: no crowded pasture's milk factor (VB-709; VB-351's run left this one grazed down)
  h3.larder = [];
  h3.goods.butter = 0;
  h3.goods['salt meat'] = 0;
  h3.goods['smoked meat'] = 0;
  milk(s3, h3, cal(10));
  eweRations = L.larderOf(h3, 'milk'); // no salt: no butter
  check(Math.abs(eweRations - 4 * HD.eweMilk) < 1e-9, `4 ewes gave ${eweRations} rations, wanted ${4 * HD.eweMilk}`);
  h3.larder = [];
  milk(s3, h3, cal(HD.eweEnd + 1));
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
const perCow = (fresh + churned) / Math.max(1, giving);
check(
  perCow > 0.8 * HD.milk * HD.herding.milk * outDays && perCow <= HD.milk * outDays + 1e-6,
  `${perCow.toFixed(1)} rations a cow in milk, wanted from ${0.8 * HD.milk * HD.herding.milk * outDays} to ${HD.milk * outDays}`,
);

console.log(
  `milk ok: founders 4, year 1: ${inMilk} cows in milk, milk come home ${milked.toFixed(0)} times in ${outDays} days, ${(fresh + churned).toFixed(1)} rations ` +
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
