// @suite integration
// Stores arithmetic, error handling and complete annual food reconciliation, on the small islands (VB-854): founders two years (a household
// dissolves in the second) and populous one (its journeys' provisions); the window of pruning is checked on the constructed state above it.
const assert = require('assert'),
  VB = require('../src/load.js'),
  Sim = VB.sim,
  S = VB['sim/stores'];
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { scenario } = require('./lib/probe.js');
const st = tinyState(tinyWorld(Array(12).fill('.'.repeat(20))), [{ at: [8, 6], farms: 2 }], { seed: 7 });
const a = st.households[0],
  b = st.households[1],
  v = st.villages[0];
S.start(st, a, { barley: 10 });
S.start(st, b, {});
assert.strictEqual(S.move(st, a, b, 'grain', 20, 'gift'), 10);
assert.strictEqual(S.grainOf(a), 0);
assert.strictEqual(S.grainOf(b), 10);
// cooking turns grain into meals at its worth (grain unground, VB-009: 1 / ECON.unground a ration); a harvest comes home as grain
const worth = VB['sim/goods'].FOODS.grain.worth;
S.cook(st, b, 'grain', 4);
assert.strictEqual(S.grainOf(b), 6);
assert(Math.abs(b.goods.meals - 4 * worth) < 1e-12, `meals ${b.goods.meals}`);
S.harvest(st, b, 8, 'barley', true);
assert.strictEqual(S.grainOf(b), 14);
assert(Math.abs(b.goods.meals - 4 * worth) < 1e-12);
for (const n of [-1, NaN, Infinity])
  for (const op of ['put', 'take']) assert.throws(() => S[op](st, b, 'grain', n, 'gift'), /amount/);
assert.throws(() => S.move(st, b, { ...a, dissolved: true }, 'grain', 1, 'gift'), /dissolved/);
assert.strictEqual(S.grainOf(b), 14, 'invalid recipient must not debit sender');
assert.throws(() => S.put(st, v, 'meals', 1, 'gift'), /cannot hold/);
// VB-237: a holder is a household, a village or a pawn; an agent record, a farmstead and {} are refused and left unchanged.
for (const bad of [{ id: 0, x: 1, y: 1 }, { id: 0, tile: 1, household: 0 }, {}]) {
  const before = JSON.stringify(bad);
  for (const op of ['put', 'take']) assert.throws(() => S[op](st, bad, 'grain', 3, 'gift'), /not a holder/);
  assert.throws(() => S.move(st, bad, a, 'grain', 1, 'gift'), /not a holder/);
  assert.throws(() => S.move(st, a, bad, 'grain', 1, 'gift'), /not a holder/);
  assert.strictEqual(JSON.stringify(bad), before, 'a refused holder is unchanged');
}
assert.throws(() => S.put(st, b, 'grain/barley', 1, 'unknown'), /reason/);
// VB-204: a movement adds to a yearly total per holder, kind, good and way (in or out); the kinds the game reads one by one are entries, for their years.
{
  const c = tinyState(tinyWorld(Array(12).fill('.'.repeat(20))), [{ at: [8, 6], farms: 1 }], { seed: 7 }),
    h = c.households[0];
  S.start(c, h, { barley: 50 });
  h.totals = []; // lint-allow: owner the start's own movements
  S.cook(c, h, 'grain', 4);
  S.cook(c, h, 'grain', 6);
  S.spoil(c, h, 1);
  assert.strictEqual(h.ledger.length, 0, 'routine movements write no entry');
  const y = S.yearNow(c),
    grain = h.totals.find((x) => x.kind === 'cooking' && x.good === 'grain');
  assert.deepStrictEqual(grain, { year: y, kind: 'cooking', good: 'grain', n: -10, count: 2 });
  assert(
    Math.abs(S.yearSum(h, 'cooking', y) + 10 * (1 - worth)) < 1e-12,
    'cooking moves grain into meals, at its worth',
  );
  assert.strictEqual(h.totals.length, 3, 'one total per kind and good');
  const { YEAR, TICKS } = VB['sim/rules'],
    { moveClock } = require('./lib/clock.js');
  assert.strictEqual(
    S.yearNow({ tick: YEAR * TICKS }),
    2,
    "midnight at the year's turn belongs to the new year, as cal(hour)",
  );
  assert.strictEqual(S.yearNow({ tick: YEAR * TICKS - 1 }), 1, "the year's last step belongs to it");
  S.put(c, h, 'grain/barley', 1, 'gift');
  S.harvest(c, h, 8, 'barley', true);
  const kinds = () => h.ledger.map((e) => e.kind);
  assert.deepStrictEqual(kinds(), ['gift', 'harvest'], 'a gift and a harvest are entries');
  moveClock(c, 2 * YEAR);
  S.prune(c);
  assert.deepStrictEqual(kinds(), ['harvest'], 'a gift is kept a year, a harvest three');
  moveClock(c, 4 * YEAR);
  S.cook(c, h, 'grain', 1);
  S.prune(c);
  assert(
    h.totals.every((x) => x.year === S.yearNow(c)),
    'totals of years before the last three are pruned',
  );
  assert.throws(() => S.close(c, h), /dissolved/);
  h.dissolved = true;
  S.close(c, h);
  assert(!h.ledger.length && !h.totals.length, "a dissolved household's ledger is emptied");
}
const quantity = (h) => S.grainOf(h) + ((h.goods ? h.goods.meals : h.meals) || 0);
// what lay out and was lost there ('lying': a load lying, stooks and mown hay after the frost; VB-1910, VB-2001) moved no store
const isFood = (e) => !e.stake && e.kind !== 'lying' && ['grain', 'meals', 'sheaves'].includes(e.good);
// What a year changed of every holder's food equals its entries of the year plus what its yearly totals grew by, checked at noon on each new
// year's first day, away from the midnight work at the year's turn (VB-204), which prunes nothing of the year past; a dissolved household's
// ledger is emptied.
const foldedFood = (h) => h.totals.filter(isFood).reduce((n, x) => n + x.n, 0);
let entries = 0,
  totals = 0;
let dissolved = 0;
for (const [name, years] of [
  ['founders', 2],
  ['populous', 1],
]) {
  const state = scenario(name);
  if (name === 'populous') {
    // a household dies out in the year (since field work at its real hours, Kim 8 Dec, none starves out by itself in these runs)
    const gone = [...state.households]
      .filter((h) => !h.dissolved && h.members.length)
      .sort((a, b) => a.members.length - b.members.length)[0];
    for (const id of [...gone.members]) VB['sim/lifecycle'].killPawn(state, id, 'killed');
  }
  for (let year = 1; year <= years; year++) {
    const t = state.t,
      before = new Map([...state.households, ...state.villages].map((h) => [h, [quantity(h), foldedFood(h)]]));
    Sim.advance(state, year * Sim.YEAR + 12 - state.t);
    for (const h of [...state.households, ...state.villages]) {
      if (h.dissolved) {
        assert(!h.ledger.length && !h.totals.length, `${name}: dissolved household ${h.id} keeps a ledger`);
        dissolved++;
        continue;
      }
      const changes = h.ledger.filter((e) => e.t > t && isFood(e)),
        folded = h.totals.filter(isFood),
        [held0, folded0] = before.get(h) || [0, 0];
      const change = quantity(h) - held0,
        sum = changes.reduce((n, e) => n + e.n, 0) + foldedFood(h) - folded0;
      if (year === years) {
        entries += changes.length;
        totals += folded.reduce((n, x) => n + x.count, 0);
      }
      assert(
        Math.abs(change - sum) <= 1e-6 * Math.max(1, changes.length + folded.length),
        `${name} to year ${year + 1} holder ${h.id}: change ${change}, ledger ${sum}`,
      );
    }
  }
}
assert(dissolved > 0, 'a household dissolved, and its ledger was emptied');
// VB-347: grain is held by crop (tests/grain.js takes two crops); with barley alone the sum is the number itself, to the last bit.
{
  const c = tinyState(tinyWorld(Array(12).fill('.'.repeat(20))), [{ at: [8, 6], farms: 2 }], { seed: 7 }),
    h = c.households[0];
  const CROPS = VB['sim/crops'].CROPS; // the rows with seed: fallow is a course, not a crop (VB-348)
  assert.deepStrictEqual(
    S.CROP_LIST,
    Object.keys(CROPS).filter((c) => CROPS[c].seed > 0),
  );
  assert.strictEqual(S.grainGood('barley'), 'grain/barley');
  assert.throws(() => S.grainGood('millet'), /unknown crop/);
  S.start(c, h, { barley: 0.1 + 0.2 });
  assert.strictEqual(S.grainOf(h), 0.1 + 0.2, 'one crop: its number');
  S.take(c, h, 'grain', 0.1, 'meal');
  assert.strictEqual(h.grain.barley, 0.1 + 0.2 - 0.1, 'one crop: the same subtraction as ever');
  S.takeSpare(c, h, 0.05, 'meal');
  assert.strictEqual(h.grain.barley, 0.1 + 0.2 - 0.1 - 0.05, 'and from its spare grain');
  assert.throws(() => S.put(c, h, 'grain', 1, 'gift'), /by its crops/, 'grain is put by its crops');
  assert.throws(() => S.put(c, h, 'grain', 1, 'gift', { barley: 2 }), /by its crops/, 'the crops sum to what is put');
  assert.throws(() => S.start(c, h, 5), /by crop/, 'a start names its crops');
  assert.throws(() => S.start(c, h, { millet: 5 }), /by crop/, 'only crops of the table');
  assert.throws(
    () => S.reserve(c, h, VB['sim/plans'].planOf(c, 'household', h.id), 'grain', 1, 'seed'),
    /by its crop/,
    'a reservation names its crop',
  );
  assert(
    h.ledger.every((e) => e.good !== 'grain/barley'),
    'the ledger counts grain whatever its crop',
  );
}
console.log(
  `stores: errors, capped transfers, conversions, yearly totals, grain by crop; ${entries} food entries and ${totals} movements in totals reconcile`,
);
