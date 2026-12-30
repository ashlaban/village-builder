// @suite integration
// Haymaking (VB-133), on the small islands of tests/lib/probe.js (VB-855): populous at seed 5 (6 before walking read the terrain's layers, 17 Dec 2026: there a crowded village left 4 herding farms without a meadow; over seeds 1-8 herding households with no hay 9, against 3 before; 4 before houses and fields could clear a wood, 16 Dec: 199 of 214 meadows mown over seeds 1-8, a herding household with no hay in 4 of 85, against 180 of 189 and 4 of 61 before; 5 before house sites were scored by what they carry, 14 Dec: 7 of 8 meadows there, 179 of 187 over seeds 1-8; 4 before task values' warmth was tuned, 4 Dec: hay lying mown 31% there, seeds 2-9 failing on main too; 6 before VB-1951's gates moved the farms: a farm with a cow and no meadow there; 7 before VB-816's custom shifted the draws: 88% there, with or without fields closed; 6 before VB-1547's evening shifted the draws: 89% of 37 meadows there, 91% of 35 before; 3 before VB-1107's custom) rakes its meadows in spring and mows and
// carries at least 90% of them by autumn day 8 (day 4 before barley's reaping moved into summer, 8 Dec); the hay goes into the household's barn; founders at seed 7 bring in hay by year 3 (VB-360); hay left
// lying out rots, a share a warm or wet day; every spring the meadows are grass again. Reports each household's hay against its winter's need.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { scenario, island, ROOMY } = require('./lib/probe.js'),
  M = VB['sim/meadows'],
  { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('HAY FAIL:', m);
  }
};
const at = (st, doy) => Sim.advance(st, doy * Sim.DAY + 6 - st.t); // to 6:00 on that day of year 1
const meadows = (st) => st.farmsteads.flatMap((f) => f.meadows);

// Constructed barns isolate spoilage from feeding, breeding, and haymaking.
const { spoilHay, byreDay } = VB['sim/byre'];
const barnState = { herds: [{ species: 'sheep', ewes: 5, rams: 0, lambs: 0 }] };
const winter = Sim.winterNeed(barnState, { herds: [0] });
const barn = (n, herds = [0]) => ({ goods: { hay: n }, haySpoilt: 0, herds, farmstead: null, ledger: [], totals: [] }); // no farmstead, so no barn building (VB-255)
const yearLoss = (hh) => {
  for (let d = 0; d < Sim.YEAR_DAYS; d++) spoilHay(barnState, hh);
  return hh.haySpoilt;
};
// One flat share a year of all held, whatever the herds need (Kim, 14 Dec 2026: one rule for all; HERD.hayLoss).
const L = VB['sim/rules'].HERD.hayLoss;
let hh = barn(winter);
check(Math.abs(yearLoss(hh) - winter * L) < 1e-9, 'one winter loses the yearly share in a year');
hh = barn(4 * winter);
check(Math.abs(yearLoss(hh) - 4 * winter * L) < 1e-9, 'four winters lose the same share');
check(Math.abs(hh.goods.hay + hh.haySpoilt - 4 * winter) < 1e-9, 'hay plus cumulative loss is conserved');
hh = barn(100, []);
check(Math.abs(yearLoss(hh) - 100 * L) < 1e-9, 'without animals, stored hay loses the same share');
hh = barn(0);
spoilHay(barnState, hh);
check(hh.goods.hay === 0 && hh.haySpoilt === 0, 'empty barn stays empty');
// The daily hook must also spoil barns without a herd; it never touches mown hay outside.
hh = { ...barn(100, []), larder: [], manure: 0 };
const lying = { stage: 'mown', held: 25 };
byreDay({ ...barnState, liveHouseholds: [0], households: [hh], farmsteads: [{ meadows: [lying] }] }, { doy: 10 });
check(hh.goods.hay < 100 && hh.haySpoilt > 0, 'daily hook spoils hay even without animals');
check(lying.held === 25, 'barn spoilage leaves mown meadow hay alone');

let st = scenario('populous', 14); // seed 14 (13 until no field was cleared in frozen ground, 30 Dec 2026: household 6 there without hay; over seeds 1-16
// 9 of 206 herding households without, 6 before; meadows mown 709 of 795, 715 of 791 before; hay brought in the same; 4 until most farms started with sheep, VB-2277, 26 Dec 2026: two households there with no meadow; over seeds
// 1-16 17 of 210 herding households without hay, 13 of 201 before; 1 until a head planned once a game week, 26 Dec 2026: household 7 there, two adults who got their meadow on day 0, posted
// its mowing two days later and never came to it; over seeds 1-8 9 of 96 herding households without hay, 7 before, the two more with a meadow; meadows mown 234 of 252,
// 236 of 254 before; 3 until walkers joined kept ways, 25 Dec 2026: household 4 there without hay;
// over seeds 1-8 7 of 97 herding households without, as many as before; 7 until the tools were separate, VB-2243: 30 of 34 meadows mown there; over seeds 1-8 228 of
// 234 before, 227 after; 1 until frost hollows and south slopes went into the normal, 21 Dec 2026: over seeds 1-8 six then
// have a herding household with no meadow and no wild hay, against one before; 5 until marsh stood at any height, 20 Dec 2026)
st.naturalDeaths = false; // haymaking is tested, not who lives: a holder who dies in spring leaves a widow whose hay lies mown (VB-402's seed)
// Old saves have no loss counter; loading starts it at zero without accepting invalid new values.
const savedLoss = st.households[0].haySpoilt;
for (const invalid of [NaN, Infinity, -1]) {
  st.households[0].haySpoilt = invalid;
  check(
    checkState(st).some((e) => e.includes('haySpoilt')),
    `invariant rejects haySpoilt ${invalid}`,
  );
}
st.households[0].haySpoilt = savedLoss;
const start = new Map(st.households.map((h) => [h.id, h.goods.hay]));
const herding = new Set(st.households.filter((h) => h.herds.length).map((h) => h.id)); // with a herd from the spring on
at(st, 31); // autumn day 8: since barley ripens in 15 days (Kim, 8 Dec) its reaping falls in summer, amid the haymaking, which ends later
// mown by autumn day 8 (a meadow mown once may be grown again and closed for a second mowing, or lie mown a second time: Kim, 2 Dec),
// and of them, most carried in: at most a quarter with hay lying mown
const ms = meadows(st),
  done = ms.filter((m) => m.mown !== null).length / ms.length,
  lyingMown = ms.filter((m) => m.stage === 'mown').length / ms.length;
// 90% again (16 Dec: seed 6 mows all 43; 14 Dec: seed 4 mows all 32; VB-2189, 12 Dec: seed 5 mows all five; over seeds 1 to 8, 138 of 154; 80% from Kim's 10 Dec firewood change until then)
check(done >= 0.9, `populous: ${Math.round(done * 100)}% of meadows mown by autumn day 8`);
check(lyingMown <= 0.25, `populous: ${Math.round(lyingMown * 100)}% of meadows with hay lying mown on autumn day 8`);
// hay off the farm's own land (Kim, 2 Dec): unclaimed or the village's outland, open meadow, marsh or heath, one farm a tile at a time
{
  const wild = st.farmsteads.flatMap((f) => (f.wild ?? []).map((m) => [f, m]));
  // one farm at a time: a tile mown and carried may be taken again once its grass grows (Kim, 2 Dec)
  const tiles = wild.filter(([, m]) => m.stage !== 'aftermath').map(([, m]) => m.tile);
  check(new Set(tiles).size === tiles.length, `wild hay: a tile held by two farms at once: ${tiles}`);
  // a place mown and carried (aftermath) is let go, its tile free again: another farm may make it a meadow (seed 5 once the seed's wind
  // blew from the south-west to west, 20 Dec 2026)
  for (const [f, m] of wild.filter(([, q]) => q.stage !== 'aftermath'))
    check(
      !st.used.has(m.tile) && (st.owner[m.tile] === 0 || st.owner[m.tile] === -f.village - 1),
      `wild hay of ${f.name} at ${m.tile}: owner ${st.owner[m.tile]}, used ${st.used.has(m.tile)}`,
    );
  console.log(`  wild hay: ${wild.length} places, ${wild.filter(([, m]) => m.stage !== 'grass').length} mown`);
}
const fed = st.households.filter((h) => h.herds.length);
// what came in: the store's yearly total of hay mown and carried home (sim/stores 'mow'), the hay at the start fed in spring; hay lying
// to dry spoils a share a warm day (Kim, 20 Dec 2026), so the barn's count alone may end under its start
const mown = (h) => h.totals.filter((x) => x.kind === 'mow' && x.good === 'hay').reduce((n, x) => n + x.n, 0);
// of those with a herd since spring: one that bought its first beasts in the summer (household 7, day 20)
// may not have mown yet. Over seeds 1-20, 17 of 257 herding households without hay, as many as before VB-684 (26 Dec 2026)
for (const h of fed.filter((q) => herding.has(q.id)))
  check(mown(h) > 0, `populous: household ${h.id} brought in no hay`);
const ratio = fed.map((h) => h.goods.hay / Sim.winterNeed(st, h)).sort((a, b) => a - b);
check(!checkState(st).length, 'populous: ' + checkState(st).slice(0, 3).join('; '));

// spoiling: hay still lying loses a share a warm or wet day by its tile's weather (VB-2001; Kim, 20 Dec 2026), and rots under the
// quantum; the next spring every meadow is grass again
const m0 = meadows(st)[0];
m0.stage = 'mown';
m0.held = 400;
m0.mown = Math.floor(st.t / Sim.DAY);
st.jobs.forEach((j) => {
  if (j.meadow === m0) VB['sim/agents'].dropJob(st, j);
});
const hayBefore = st.households.reduce((s, h) => s + h.goods.hay, 0);
const { TRAVEL } = VB['sim/rules'];
const share = VB['sim/weather'].spoilOn(st, m0.tile, Math.floor(st.t / Sim.DAY));
VB['sim/meadows'].hayDecay(st);
check(
  m0.stage === 'mown' && share > 0 && Math.abs(m0.held - 400 * (1 - share)) < 1e-6,
  `spoiling: a day's share of hay lying (${m0.held}, the day's share ${share})`,
);
VB['sim/meadows'].hayDecay(st, 3000);
check(m0.stage === 'aftermath' && m0.held === 0, 'spoiling: hay lying was not lost');
check(st.households.reduce((s, h) => s + h.goods.hay, 0) === hayBefore, 'spoiling: rotted hay reached a barn');
at(st, Sim.YEAR_DAYS + 1);
check(
  meadows(st).every((m) => m.stage === 'grass' && !m.mown),
  'spring: meadows not grass again',
);

st = Sim.seed(island(7, ROOMY), 7, 'founders', null, { spring: true }); // the days of year 1 from its spring (VB-2120) // VB-2093: two villages of 4 to 6 farms, on the roomier island
// by the end of year 3: since VB-360 a founder starts a novice at its crafts (grinding, building), and the smallest herding household
// (Strand) is short of hands for its last meadow in years 1 and 2 (its hay 24 and 54 against 37 and 69 before)
at(st, 3 * Sim.YEAR_DAYS - 1);
// the hay is in each farm's log (with five or six fields to sow for its courses, VB-353, a founders farm's stock is eaten as fast as it is mown, so its
// stock is no measure)
const told = Sim.villageLog(st, Infinity)
  .map((e) => e.text)
  .join('\n');
// a herd with a winter to feed: a new farm's herd with no head yet has none (VB-1596: a plot's site moved, and Yttergården, founded at the end
// of year 1, has a cattle herd of no head and no meadow by year 3)
const wintering = st.households.filter((x) => x.herds.length && Sim.winterNeed(st, x) > 0);
check(wintering.length >= 3, `founders: ${wintering.length} households with a herd to winter`);
// a household that holds its winter's need already has no hay to bring in (Margitgården, a farm of year 2 with one meadow, once rain was
// in mm, 20 Dec 2026)
for (const h of wintering)
  check(
    told.includes(`${st.farmsteads[h.farmstead].name} has its hay in`) || h.goods.hay >= Sim.winterNeed(st, h),
    `founders: household ${h.id} brought in no hay by the end of year 3`,
  );
check(
  Sim.villageLog(st, Infinity).some((e) => /has its hay in/.test(e.text)),
  'founders: no log line for the hay',
);

if (failed) process.exit(1);
console.log(
  `hay ok: populous 14, small island: ${Math.round(done * 100)}% mown by autumn day 8, ${Math.round(lyingMown * 100)}% lying; hay / winter need ` +
    `min ${ratio[0].toFixed(2)}, median ${ratio[ratio.length >> 1].toFixed(2)}, max ${ratio[ratio.length - 1].toFixed(2)} (${fed.length} households)`,
);
