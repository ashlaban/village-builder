// @suite integration node:--expose-gc
// Goods for the fair (VB-299): the registry of goods (quantum, perishing, class, keeping), Culture's norms worth and proper as rules, and
// need: food against the year ahead, an animal against the household's herd and hay, tar and ale, a keeping good beyond need. Nothing of it
// is in saved state, and needValue allocates nothing.
const assert = require('assert');
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  Rules = VB['sim/registry'],
  Norms = VB['sim/norms'];
const { generated } = require('./lib/worlds.js');
const { bufferOf } = VB['sim/traits']; // VB-520: the floor and the holder's reserve, by its generosity
const Goods = VB['sim/goods'],
  Stores = VB['sim/stores'],
  { propriety } = VB['sim/exchange'],
  { needValue, KEEPING } = VB['sim/deal'];
const { dailyNeed } = VB['sim/hunger'],
  { toHarvest, NEED } = VB['sim/foodneed'];
const { HERD, YEAR_DAYS, DAY, SEASON_DAYS } = VB['sim/rules'];
let checks = 0;
const near = (a, b, what) => {
  assert(Math.abs(a - b) < 1e-6, `${what}: ${a}, wanted ${b}`);
  checks++;
};

// ---- the registry: every good the fair trades, and nothing else; worth as the agreed table ----
const WANT = {
  grain: 10,
  butter: 15,
  'salt meat': 15,
  'dried fish': 15,
  'salt herring': 15,
  tar: 8,
  charcoal: 4.5, // a back load of three sacks (VB-2246; Proposed)
  ale: 14,
  'cattle/cow': 40,
  'cattle/ox': 50,
  'cattle/heifer': 20,
  'cattle/steer': 20,
  sheep: 6,
  quern: 25,
  hide: 6,
  salt: 20,
  'metal/iron': 30,
  'metal/copper': 40, // a bar of copper (VB-738; Proposed)
  'cookpot/iron': 40, // an iron cooking pot (VB-2229; Proposed)
  kettle: 150, // a copper kettle (VB-739; Kim 22 Dec 2026, precious)
  hanging: 270, // an embroidered hanging (VB-2280; Kim 27 Dec 2026, fairly expensive; the number Proposed)
  pot: 3,
  stone: 2,
  wool: 6, // two fleeces (VB-1976; Proposed)
  yarn: 3,
  cloth: 40,
  whetstone: 1,
  'whetstone/slate': 2,
  'whetstone/sandstone': 1,
  grindstone: 8,
  memorial: 10,
  'crockery/clay': 12, // a set of clay crockery (VB-2226; Proposed)
  cookpot: 3, // a clay cooking pot (VB-2216; Proposed)
  rooftile: 10, // a load of roof tiles (VB-368; Proposed)
  timber: 1.5, // a back load, sold at home or where felled (Kim, 11 Dec 2026)
  wood: 2.25, // firewood, likewise
  'tool/ploughshare': 7, // the five tools, finished (VB-2244; Proposed)
  'tool/spade': 5,
  'tool/scythe': 5,
  'tool/axe': 5,
  'tool/sickle': 2.5,
}; // a load of stone, kept in the heap (VB-733; Proposed) // a bloom (VB-701; Proposed) // salt, a sack of 10 measures (VB-700; Proposed) // the hand quern (VB-009; Proposed)
assert.deepStrictEqual(
  Goods.goods()
    .map((g) => g.id)
    .sort(),
  Object.keys(WANT).sort(),
  'the goods of the fair',
);
for (const [id, w] of Object.entries(WANT)) {
  near(Norms.norm('worth', id), w, `worth of ${id}`);
  near(Rules.value(null, 'worth', { good: Goods.goodOf(id) }), w, `the worth rule for ${id}`);
}
assert.deepStrictEqual(
  Goods.goods()
    .filter((g) => g.keeping)
    .map((g) => g.id)
    .sort(),
  [
    'butter',
    'charcoal',
    'cookpot/iron',
    'dried fish',
    'grindstone',
    'hide',
    'kettle',
    'metal/copper',
    'metal/iron',
    'pot',
    'quern',
    'salt',
    'salt herring',
    'salt meat',
    'sheep',
    'tar',
    'tool/axe',
    'tool/ploughshare',
    'tool/scythe',
    'tool/sickle',
    'tool/spade',
    'whetstone',
    'whetstone/sandstone',
    'whetstone/slate',
    'yarn',
  ],
);
for (const id of ['grain', 'butter', 'salt meat', 'dried fish', 'salt herring']) {
  const g = Goods.goodOf(id);
  assert(g.class === 'food' && g.quantum === 10 && g.rations === 1 && g.unit === 'ration', id);
}
for (const id of ['cattle/cow', 'cattle/ox', 'cattle/heifer', 'cattle/steer', 'sheep', 'tar', 'quern'])
  assert.strictEqual(Goods.goodOf(id).class, 'wares', id);
assert(
  Goods.goods().every(
    (g) => (Object.isFrozen(g) && g.perish === null) || g.perish.keepsDays > 0 || g.perish.yearly === true,
  ),
  'perishing',
);
assert.throws(() => Goods.goodOf('cheese'), /unknown good/); // cheese is not a good yet
// wool is dealt by the two fleeces of a length of cloth, bought to be spun and not kept to pass on (VB-1976)
assert.ok(Goods.goodOf('wool').quantum === 2 && !Goods.goodOf('wool').keeping, 'wool by two fleeces, no keeping good');
assert.throws(() => Goods.declareGood({ id: 'grain' }), /invalid or duplicate good grain: declared already/);
assert.throws(
  () => Goods.declareGood({ id: 'cheese', kind: 'food', class: 'food', unit: 'ration', lump: 'cheese' }),
  /invalid or duplicate good cheese: .*no worth row/,
);
checks += 4;

// ---- materials and kinds (VB-733): a good's material, its kinds (at most 8) and the properties its use reads, compiled at load into one
// frozen row a good and kind; worth is custom's row a kind; a kind the material has not, or a property it lacks, is refused ----
assert.strictEqual(Goods.goodOf('stone').material, 'stone');
assert.strictEqual(Goods.goodOf('grain').material, null);
assert.deepStrictEqual(
  [...Goods.kindsOf('stone')],
  ['granite', 'limestone', 'sandstone', 'slate', 'marble', 'soapstone'],
);
assert.deepStrictEqual([...Goods.kindsOf('quern')], ['sandstone', 'granite']);
assert.deepStrictEqual([...Goods.kindsOf('grain')], []);
{
  const { grades, ...row } = Goods.kindRow('quern', 'granite'); // VB-761: and its rows by grade (tests/workmanship.js)
  assert.deepStrictEqual(row, { id: 'quern/granite', good: 'quern', kind: 'granite', worth: 20, grit: 0.8 });
  assert.strictEqual(grades.length, 5);
}
assert.strictEqual(Goods.kindRow('quern', 'sandstone').grit, 1);
assert.strictEqual(Goods.kindRow('quern', 'slate'), undefined);
assert(
  Object.isFrozen(Goods.kindRow('stone', 'marble')) && Goods.kindRow('stone', 'marble').grit === undefined,
  'a row holds the properties read',
);
for (const k of Goods.kindsOf('stone'))
  assert(
    Goods.kindRow('stone', k).worth === Norms.norm('worth', 'stone/' + k) && Goods.kindRow('stone', k).worth > 0,
    k,
  );
assert.strictEqual(Goods.baseOf('stone/slate'), 'stone');
assert.strictEqual(Goods.kindIn('stone/slate'), 'slate');
assert.strictEqual(Goods.baseOf('cattle/cow'), 'cattle/cow');
assert.strictEqual(Goods.kindIn('cattle/cow'), null); // a subtype of its own, not a kind
const spec = (o) => ({
  id: 'test',
  kind: 'test',
  class: 'wares',
  unit: 'u',
  quantum: 1,
  lump: 'l',
  rations: 0,
  perish: null,
  keeping: false,
  ...o,
});
assert.throws(() => Goods.declareGood(spec({ material: 'stone', kinds: ['granite'] })), /invalid/); // no worth row for 'test' or its kinds
assert.throws(() => Goods.declareGood(spec({ id: 'quern', material: 'cloth' })), /invalid/);
checks += 12;
if (global.gc) {
  // kindRow allocates nothing
  let sink = 0;
  for (let i = 0; i < 1000; i++) sink += Goods.kindRow('quern', i & 1 ? 'granite' : 'sandstone').grit;
  global.gc();
  const heap = process.memoryUsage().heapUsed;
  for (let i = 0; i < 1000000; i++) sink += Goods.kindRow('quern', i & 1 ? 'granite' : 'sandstone').grit;
  global.gc();
  const growth = process.memoryUsage().heapUsed - heap;
  assert(growth < 500000 && Number.isFinite(sink), `a million kind rows read retain under 0.5 MB: ${growth}`);
  checks++;
}

// ---- proper: each class rule ----
const P = (a, b, days = 100) => Norms.norm('proper', a, b, days);
assert.strictEqual(P('food', 'food'), 'ordinary');
assert.strictEqual(P('wares', 'wares'), 'ordinary'); // within a class
assert.strictEqual(P('food', 'wares'), 'admired');
assert.strictEqual(P('wares', 'food', 60), 'admired'); // food for an animal
assert.strictEqual(P('wares', 'food', 59.9), 'hard');
assert.strictEqual(P('food', 'wares', 10), 'admired'); // an animal given in dearth
for (const c of Norms.CLASSES) {
  assert.strictEqual(P('land', c), 'none');
  assert.strictEqual(P(c, 'land'), 'none');
} // land in no deal
assert.throws(() => P('silver', 'food'), /Unknown class/);
for (const [a, b, d] of [
  ['food', 'food', 0],
  ['wares', 'food', 10],
  ['wares', 'food', 90],
  ['land', 'food', 90],
]) {
  assert.strictEqual(
    Norms.PROPER[Rules.value(null, 'proper', { from: a, to: b, days: d })],
    P(a, b, d),
    `the proper rule ${a} ${b} ${d}`,
  );
}
checks += 6;

// ---- need, on a seeded founders run ----
const island = generated(3, { cols: 120, rows: 85 });
const st = Sim.seed(island, 3, 'founders');
// the registry is code: no row of it is saved (a plan's target on a made good names the good, VB-698, as a store names its field)
assert(
  !['"lump"', 'keepsDays', '"quantum"', '"keeping"'].some((k) => JSON.stringify(Sim.save(st)).includes(k)),
  'nothing of the goods in saved state',
);
assert.throws(() => Goods.declareGood({ id: 'cloth' }), /load time/, 'goods close with the rules registry');
checks += 2;
// a household whose pot lacks a source below more than a sack of it (10 rations): the fifth of its need to the harvest (the first
// household at this seed is too small for that since the villages were laid out anew, VB-402)
const hh = st.households.find(
  (h) => !h.dissolved && h.holder !== null && NEED.lackingShare * toHarvest(st.t) * dailyNeed(st, h) > 10,
);
const need = dailyNeed(st, hh),
  days = toHarvest(st.t),
  buffer = bufferOf(st, hh.holder);
const reach = Stores.reserved(st, hh, 'grain') + (days + buffer) * need,
  ample = Math.max(reach, 2 * YEAR_DAYS * need);
hh.larder = [{ kind: 'meat', n: 1e-9, until: st.t + DAY }]; // no butter, salt meat or dried fish: those sources the pot lacks
hh.goods.meals = 0; // and nothing cooked or in the barn: the grain is the whole store
hh.unthreshed = [];
const stock = (g) => {
  hh.grain = { barley: g };
};
// food: 1 a ration at the reach; 3 at empty stores; 0.5 beyond two years' need
stock(reach);
near(needValue(st, hh, 'grain', 1), 10, 'a sack at the reach');
stock(ample + 100);
near(needValue(st, hh, 'grain', 1), 5, 'a sack beyond two years');
// at empty stores the pot lacks grain too, so the sack counts NEED.lacking times; the mean of the line over 10 rations
stock(0);
near(needValue(st, hh, 'grain', 1), NEED.lacking * (30 - (2 * 100) / (2 * reach)), 'a sack at empty stores');
assert(reach / 2 > NEED.lackingShare * days * need + 10, 'halfway, the pot has grain');
// sheaves in the barn are grain the pot has; peas are not
{
  const bare = NEED.lacking * needValue(st, hh, 'grain', 1),
    sheaves = hh.unthreshed,
    ofPot = () => {
      const { need, held, reach: r, ample: a } = VB['sim/foodneed'].foodReach(st, hh),
        W = VB['sim/foodneed'].stockWorth;
      return need > 0 && needValue(st, hh, 'grain', 1) / (W(held + 10, r, a) - W(held, r, a));
    };
  assert(bare > 0);
  stock(0);
  hh.unthreshed = [reach / 2];
  near(ofPot(), 1, 'a barn of sheaves: grain is not lacking');
  hh.unthreshed = sheaves;
  hh.grain = { peas: reach / 2 };
  near(ofPot(), NEED.lacking, 'peas alone: grain is lacking');
}
stock(reach / 2);
near(needValue(st, hh, 'grain', 1), 10 * (3 - (2 * (reach / 2 + 5)) / reach), 'halfway down the line');
// with no quern or mill a unit of grain feeds 1 / ECON.unground, held and dealt alike: giving all of it empties the store, no more
{
  const { stockWorth, foodHeld } = VB['sim/foodneed'],
    quern = hh.quern;
  hh.quern = null;
  stock(100);
  const held = foodHeld(hh, st),
    share = NEED.lackingShare * days * need;
  near(held, 100 / st.ECON.unground, 'no way to grind: grain cooked whole');
  const gives = (1 + ((NEED.lacking - 1) * Math.min(share, held)) / held) * stockWorth(held, reach, ample);
  near(needValue(st, hh, 'grain', -10), -gives, 'the ten sacks held are the whole store');
  hh.quern = quern;
}
stock(reach);
near(
  needValue(st, hh, 'grain', -1),
  -(10 * (1 + (2 * 5) / reach)),
  'giving a sack at the reach costs the line below it',
);
// a food the pot lacks: 1.2 times, up to a fifth of the need to the next harvest
const fifth = NEED.lackingShare * days * need;
assert(fifth > 10, `a fifth of the need ${fifth} holds a lot`);
stock(reach);
near(Rules.value(st, 'need', { hh, good: Goods.goodOf('salt meat'), n: 1, kept: 0 }), 12, 'salt meat the pot lacks');
hh.larder.push({ kind: 'salt meat', n: fifth, until: st.t + 40 * DAY });
const held = Sim.grainOf(hh) + hh.larder.reduce((s, l) => s + l.n, 0);
assert(held > reach);
stock(reach - fifth - 1e-9); // stores at the reach again
near(Rules.value(st, 'need', { hh, good: Goods.goodOf('salt meat'), n: 1, kept: 0 }), 10, 'salt meat the pot has');
hh.larder = [];
// a keeping good to a full household: its worth, up to KEEPING.cap rations' worth held at once
stock(ample + 1000);
{
  const fit = Math.floor(KEEPING.cap / 15); // butter lots of 15 rations that fit within the limit
  near(needValue(st, hh, 'butter', 1), 15, 'butter beyond need, as a keeping good');
  near(needValue(st, hh, 'butter', fit), 15 * fit, 'lots up to the limit');
  near(needValue(st, hh, 'butter', fit + 1), 15 * fit, 'a lot past the limit is not taken to keep');
  near(
    needValue(st, hh, 'butter', 1, KEEPING.cap - 10),
    10 * NEED.beyond * NEED.lacking,
    'beyond the limit, need alone (the pot lacks milk)',
  );
}
near(needValue(st, hh, 'grain', 1), 10 * NEED.beyond, 'grain does not keep');
{
  // tar (VB-301, sim/tar): its worth to a household whose house is due and holds no barrel; with the house tarred, only a keeping good's
  const f = st.farmsteads[hh.farmstead],
    was = f.tarredUntil,
    held = hh.goods.tar;
  hh.goods.tar = 0;
  f.tarredUntil = 0;
  near(
    Rules.value(st, 'need', { hh, good: Goods.goodOf('tar'), n: 1, kept: 0 }),
    8,
    'the house due: a barrel is worth its worth',
  );
  near(Rules.value(st, 'need', { hh, good: Goods.goodOf('tar'), n: 2, kept: 0 }), 8, 'a second barrel is not needed');
  near(Rules.value(st, 'need', { hh, good: Goods.goodOf('tar'), n: -1, kept: 0 }), 0, 'none held: nothing to give up');
  hh.goods.tar = 1;
  near(
    Rules.value(st, 'need', { hh, good: Goods.goodOf('tar'), n: -1, kept: 0 }),
    -8,
    'giving up the one barrel for the house',
  );
  hh.goods.tar = 0;
  f.tarredUntil = st.t + Sim.YEAR;
  near(needValue(st, hh, 'tar', 1), 8, 'tar as a keeping good');
  near(needValue(st, hh, 'tar', 1, KEEPING.cap - 7), 0, 'no room for tar');
  near(Rules.value(st, 'need', { hh, good: Goods.goodOf('tar'), n: 1, kept: 0 }), 0, 'no boat or house due');
  f.tarredUntil = was;
  hh.goods.tar = held;
}
near(needValue(st, hh, 'ale', 1), 7, 'ale with no occasion ahead');
// animals: 1.5 times with none of its kind, 1 otherwise, nothing without hay for the winter
const cows = (h) =>
  h.herds
    .map((id) => st.herds[id])
    .filter((hd) => hd.species === 'cattle')
    .reduce((s, hd) => s + hd.head.filter((x) => x.kind === 'cow').length, 0);
const any = st.households.filter((h) => !h.dissolved && h.herds.length);
const withCow = any.find((h) => cows(h) > 0);
assert(withCow, 'a founders household with a cow');
withCow.goods.hay = 1e6;
near(needValue(st, withCow, 'cattle/cow', 1), 40, 'a cow to a household with cows');
near(
  needValue(st, withCow, 'cattle/ox', 1),
  withCow.herds.some((id) => st.herds[id].head && st.herds[id].head.some((x) => x.kind === 'ox')) ? 50 : 75,
  'an ox, by whether it has one',
);
withCow.goods.hay = 0;
near(needValue(st, withCow, 'cattle/cow', 1), 0, 'no hay for the winter');
near(needValue(st, withCow, 'cattle/cow', -1), 0, 'hay short: giving one up costs nothing');
const empty = st.households.find((h) => !h.dissolved && h.holder !== null);
const saveHerds = empty.herds;
empty.herds = [];
empty.goods.hay = 1e6;
near(needValue(st, empty, 'cattle/cow', 1), 60, 'a first cow');
near(needValue(st, empty, 'cattle/cow', 2), 100, 'a first and a second cow');
near(needValue(st, empty, 'sheep', 1), 9, 'a first sheep');
const doy = Math.floor(st.t / DAY) % YEAR_DAYS; // the stall days to come: the rest of this winter's, or a whole stall period
const left =
  doy < HERD.stall[1]
    ? HERD.stall[1] - 1 - doy
    : doy >= HERD.stall[0]
      ? YEAR_DAYS - 1 - doy + HERD.stall[1]
      : HERD.stallDays;
empty.goods.hay = 1.5 * left * HERD.hay.cow;
near(
  needValue(st, empty, 'cattle/cow', 2),
  100,
  'hay for one cow and a half, and grain to spare for the rest (sim/fodder)',
);
const barn = { ...empty.goods };
const Stock = VB['sim/stores'];
Stock.take(st, empty, 'grain', Stock.grainOf(empty), 'meal');
near(needValue(st, empty, 'cattle/cow', 2), 60, 'hay for one cow only');
empty.goods = barn;
empty.herds = saveHerds;
withCow.goods.hay = 1e6;
const n0 = cows(withCow);
near(needValue(st, withCow, 'cattle/cow', -n0), -(40 * (n0 - 1) + 60), 'giving up every cow: the last costs the most');
// propriety from a household's stores
stock(60 * need + 1e-6 - hh.larder.reduce((s, l) => s + l.n, 0));
assert.strictEqual(propriety(st, hh, 'cattle/cow', 'grain'), 'admired');
stock(59 * need);
assert.strictEqual(propriety(st, hh, 'cattle/cow', 'grain'), 'hard');
assert.strictEqual(propriety(st, hh, 'grain', 'cattle/cow'), 'admired');
assert.strictEqual(propriety(st, hh, 'butter', 'grain'), 'ordinary');
checks += 4;
// the harvest's days: a season in autumn, else to the start of autumn
near(toHarvest(0), 2 * SEASON_DAYS, 'spring day 1');
near(toHarvest(2 * SEASON_DAYS * DAY), SEASON_DAYS, 'autumn');
near(toHarvest(3 * SEASON_DAYS * DAY), 3 * SEASON_DAYS, 'winter day 1');

// ---- needValue allocates nothing ----
if (global.gc) {
  stock(reach);
  const goods = ['grain', 'butter', 'cattle/cow', 'sheep', 'tar', 'ale'];
  let sink = 0;
  for (let i = 0; i < 1000; i++) sink += needValue(st, withCow, goods[i % 6], 1 + (i & 1)); // warm up
  global.gc();
  const heap = process.memoryUsage().heapUsed;
  for (let i = 0; i < 300000; i++) sink += needValue(st, withCow, goods[i % 6], 1 + (i & 1));
  global.gc();
  const growth = process.memoryUsage().heapUsed - heap;
  assert(growth < 500000 && Number.isFinite(sink), `300,000 need values retain under 0.5 MB: ${growth}`);
  checks++;
}
console.log(
  `goods: ${Goods.goods().length} goods, worth and proper as rules, need by food, animals, tar and ale; ${checks} checks`,
);
