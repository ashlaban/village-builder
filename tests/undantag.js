// @suite fast
// The retired's keep (undantag; VB-1315; design.md, The retired; docs/plans/VB-1122.md, section 3), on a constructed state: a holder who
// hands on in life has a keep booked for it and its wife, of the new holder's household; met at the table, nothing moves; a short meal
// the workers eat first leaves the retired hungry while the store held their ration, a day short; KEEP.shortDays of them press the keep,
// the memory "Kept me short" of the holder and the case on the agenda of the village's meeting; upheld, the keep is ordered given (the
// retired eat with the first); pressed KEEP.reclaim years running and upheld, the farm goes back to its old holder; a death ends a keep.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { DAY, YEAR, KEEP } = VB['sim/rules'];
const Obligations = VB['sim/obligations'],
  Enforcement = VB['sim/enforcement'];
const { feedHousehold } = VB['sim/hunger'];
const { issue } = VB['sim/commands'];
const { membersOf } = VB['sim/records'];
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
const map = [
  '..............',
  '...FF.........',
  '...FF.........',
  '..............',
  '..............',
  '..............',
];
// Village 0, household 0: holder 0 of 62, his wife 1 of 60, their daughters 2 to 5 (30, 27, 24, 21); household 1 beside it
const st = tinyState(tinyWorld(map), [{ at: [3, 4], farms: 2, sizes: [6, 4] }], {
  seed: 982,
  customs: { feedOrder: 'workers' },
});
[62, 60, 30, 27, 24, 21].forEach((y, id) => {
  st.pawns[id].born = st.t - y * YEAR - DAY;
  st.pawns[id].age = y;
});
const hh = st.households[0],
  v = st.farmsteads[hh.farmstead].village;
assert.strictEqual(hh.holder, 0, 'setup: pawn 0 holds household 0');
const keepOf = (id) => Obligations.due(st, { type: 'pawn', id }, 'creditor', 'keep')[0];

// the handover books a keep for the old holder and his wife, of the new holder's household
// its grain its seed and no more, so that the handover hands no share of a surplus to the daughters (a new household's grain, 270, is above it)
hh.grain.barley = VB['sim/stores'].reserved(st, hh, 'grain');
const grain = hh.grain.barley;
let r = issue(st, {
  actor: 0,
  verb: 'handOn',
  target: 2,
  args: { household: 0, reason: 'retirement' },
  source: 'round',
});
assert.strictEqual(r, true, `handed on: ${r}`);
assert.strictEqual(hh.holder, 2, 'the daughter holds');
assert(st.pawns[0].retired && st.pawns[1].retired, 'the old holder and his wife are retired');
for (const id of [0, 1]) {
  const o = keepOf(id);
  assert(o, `a keep for pawn ${id}`);
  assert.deepStrictEqual(o.debtor, { type: 'household', id: 0 }, 'owed by the new holder household');
  assert.strictEqual(o.owes.rations, st.ECON.ration.adult * VB['sim/rules'].YEAR_DAYS, "one adult's rations a year");
  assert.strictEqual(o.owes.wood, KEEP.wood, 'KEEP.wood loads of firewood');
  assert.strictEqual(o.held, id === 0, 'the old holder keep is marked his own');
}
assert.strictEqual(hh.grain.barley, grain, 'met at the table: nothing moved');
sound(st, 'the keep booked');

// a short meal: the workers eat first, the retired go hungry while the store held their ration
const o = keepOf(0);
const shortMeal = () => {
  hh.goods.meals = 0;
  hh.goods.flour = 0;
  hh.larder = [];
  hh.fresh = [];
  hh.grain = { barley: 0 };
  hh.goods.meals = 4; // four workers' rations: the retired are served last, and the store held a ration for each
  feedHousehold(st, hh);
};
for (let d = 0; d < KEEP.shortDays - 1; d++) shortMeal();
assert.strictEqual(o.short.days, KEEP.shortDays - 1, 'a day short each such meal');
assert(!st.cases || !st.cases.some((c) => c.loan === o.id), 'not pressed before KEEP.shortDays');
shortMeal();
assert(
  st.cases.some((c) => c.loan === o.id),
  'KEEP.shortDays press the keep: the case is on the agenda',
);
assert.strictEqual(
  st.pawns[0].rel.get(2).mem.keptShort.v,
  -0.2,
  'the retired remembers the holder: Kept me short, -0.2',
);
assert.strictEqual(o.pressed, 1, 'pressed one year');
sound(st, 'the keep pressed');

// hear the village's cases with CASE.base set high: every voice upholds
function hear() {
  const was = Enforcement.CASE.base;
  Enforcement.CASE.base = 5;
  try {
    return Enforcement.hear(st, st.cenv.settlements[v], membersOf(st, v));
  } finally {
    Enforcement.CASE.base = was;
  }
}
let lines = hear();
assert(
  lines.some((t) => /keep kept short/.test(t) && /upheld/.test(t)),
  `the case heard: ${lines}`,
);
assert(!st.cases.some((c) => c.loan === o.id), 'heard, off the agenda');
assert(o.ordered > st.t, 'upheld: the keep ordered given');
assert(Obligations.keepOrdered(st, 0), 'the retired eat with the first');
assert.strictEqual(hh.holder, 2, 'pressed one year, the farm stays');
sound(st, 'the case heard');

// pressed KEEP.reclaim years running and upheld: the farm goes back to its old holder
Obligations.setKeep(st, o.id, {
  pressed: KEEP.reclaim - 1,
  pressedIn: Math.floor(st.t / YEAR) - 1,
  short: { year: 0, days: 0 },
});
Obligations.setKeep(st, o.id, { ordered: null });
for (let d = 0; d < KEEP.shortDays; d++) shortMeal();
assert.strictEqual(o.pressed, KEEP.reclaim, 'pressed KEEP.reclaim years running');
lines = hear();
assert(
  lines.some((t) => /given back/.test(t)),
  `the farm given back: ${lines}`,
);
assert.strictEqual(hh.holder, 0, 'the old holder holds again');
assert(!st.pawns[0].retired && !st.pawns[1].retired, 'retired no longer');
assert(!keepOf(0) && !keepOf(1), 'their keeps end with the farm given back');
assert(!st.pawns[2].retired, 'the daughter it displaces is not retired');
sound(st, 'the farm given back');

// a death ends a keep: hand on again, and the old holder dies
r = issue(st, { actor: 0, verb: 'handOn', target: 2, args: { household: 0, reason: 'retirement' }, source: 'round' });
assert.strictEqual(r, true, `handed on again: ${r}`);
const k = keepOf(0);
assert(k, 'a keep booked again');
Sim.killPawn(st, 0);
assert.strictEqual(st.obligations[k.id].status, 'lapsed', 'ended at the pawn death');
assert(keepOf(1), 'the widow keeps hers');
sound(st, 'the keep ended at a death');
console.log(
  'undantag: the keep booked at a handover, short days pressed, heard, the farm given back, ended at a death',
);
