// @suite fast
// Gifts from the keep (VB-2097; design.md, The retired: Gifts from its own; docs/plans/VB-1122.md, section 3), on a constructed state:
// each day KEEP.spare of an adult's ration of the household's free grain is set aside as the retired's own, held back from the household's
// spending (its reserved grain), at most a year's keep; nothing leaves the store. An unplayed retired gives from it, at most once a game
// season, to a child's household below its floor: the receiver's holder says yes, the grain is set aside where it lies (the keeping
// household's house) and fetched; the retired's saving falls by the gift, the household's own grain beyond it is not touched. Only the
// keep's pawn gives from it, and no more than it holds; a played retired is not given for; the keep's end at a death releases it.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { DAY, YEAR, KEEP } = VB['sim/rules'];
const Obligations = VB['sim/obligations'],
  Enforcement = VB['sim/keepown'],
  Stores = VB['sim/stores'];
const { issue } = VB['sim/commands'];
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
const map = [
  '..............',
  '...FF.........',
  '...FF.........',
  '..............',
  '..............',
  '..............',
];
// Village 0: household 0, holder 0 of 62, his wife 1 of 60, their daughters 2 to 5; household 1, its holder (6) a son of pawn 0's
const st = tinyState(tinyWorld(map), [{ at: [3, 4], farms: 2, sizes: [6, 4] }], { seed: 982 });
[62, 60, 30, 27, 24, 21].forEach((y, id) => {
  st.pawns[id].born = st.t - y * YEAR - DAY;
  st.pawns[id].age = y;
});
const hh = st.households[0],
  kin = st.households[1];
const son = kin.holder;
st.pawns[son].father = 0;
st.pawns[son].mother = 1;
st.idx = null; // the records' index is derived: rebuilt with the son's parents
assert.ok(VB['sim/records'].childrenOf(st, 0).includes(son), 'setup: the son of pawn 0 holds household 1');
assert.notStrictEqual(hh.farmstead, kin.farmstead, 'setup: two farmsteads');
Stores.put(st, hh, 'grain', 900, 'harvest', { barley: 900 }); // room for two keeps above the seed (a field's seed 50, Kim, 8 Dec)
let r = issue(st, {
  actor: 0,
  verb: 'handOn',
  target: 2,
  args: { household: 0, reason: 'retirement' },
  source: 'round',
});
assert.strictEqual(r, true, `handed on: ${r}`);
const keep = (id) => Obligations.keepOf(st, id);
const o = keep(0),
  year = o.owes.rations,
  margin = KEEP.spare * st.ECON.ration.adult;
assert.strictEqual(o.saved, 0, 'a keep starts with nothing saved');

// the keep's own grows by KEEP.spare of a ration a day, held back from the household's spending; nothing moves
kin.grain = { barley: 1000 }; // the son's household is not short yet
const grain = Stores.grainOf(hh),
  held0 = Stores.reserved(st, hh, 'grain');
Enforcement.keepDay(st);
assert.ok(Math.abs(o.saved - margin) < 1e-9, `a day's margin saved: ${o.saved}`);
assert.ok(Math.abs(keep(1).saved - margin) < 1e-9, 'his wife saves hers');
assert.ok(
  Math.abs(Stores.reserved(st, hh, 'grain') - held0 - 2 * margin) < 1e-9,
  "both held back in the household's reserved grain",
);
assert.strictEqual(Stores.grainOf(hh), grain, 'nothing left the store');
for (let d = 0; d < 10 * 48; d++) Enforcement.keepDay(st);
assert.ok(Math.abs(o.saved - year) < 1e-9, `at most a year's keep: ${o.saved} of ${year}`);
sound(st, 'the keep saved');

// only the keep's pawn gives from it, and no more than it holds
const gift = (actor, n) =>
  issue(st, { actor, verb: 'give', target: kin.id, args: { good: 'grain', n, fromKeep: true }, source: 'player' });
assert.match(String(gift(2, 5)), /has no keep/, 'the holder has no keep to give from');
assert.match(String(gift(0, year + 1)), /holds \d+ grain of its own/, 'no more than its own');
assert.match(
  String(
    issue(st, {
      actor: 0,
      verb: 'give',
      target: { type: 'village', id: 0 },
      args: { good: 'grain', n: 5, fromKeep: true },
      source: 'player',
    }),
  ),
  /to kin/,
  'not to the village store',
);
st.pawns[son].father = null;
st.pawns[son].mother = null;
st.idx = null;
assert.match(String(gift(0, 5)), /household of its kin/, 'not to a household with no kin of its in it');
st.pawns[son].father = 0;
st.pawns[son].mother = 1;
st.idx = null;

// the son's household falls below its floor: each unplayed retired gives from its keep, once a season, what the household still
// lacks counting what is on its way to it; the son (unplayed) says yes at once, and the gift is set aside where it lies and fetched
kin.grain = { barley: 0 };
kin.goods.meals = 0;
kin.goods.flour = 0;
const lack = VB['sim/hunger'].floorOf(st, kin) - Stores.grainOf(kin);
const g0 = Stores.grainOf(hh),
  free0 = g0 - Stores.reserved(st, hh, 'grain'),
  own0 = keep(0).saved + keep(1).saved;
Enforcement.keepDay(st);
const given = own0 - keep(0).saved - keep(1).saved;
assert.ok(
  Math.abs(given - Math.min(lack, own0)) < 1e-6,
  `the two give what the household lacks, at most their own: ${given} of ${lack}`,
);
assert.ok(keep(0).saved < year && keep(1).saved < year, 'each gave from its own');
assert.ok(Math.abs(g0 - Stores.grainOf(hh) - given) < 1e-6, "out of the keeping household's store");
assert.ok(
  Math.abs(Stores.grainOf(hh) - Stores.reserved(st, hh, 'grain') - free0) < 1e-6,
  "the household's own free grain untouched",
);
assert.strictEqual(Stores.grainOf(kin), 0, "not in the son's store before it is fetched");
const j = st.away.find((x) => x.why === 'fetch');
assert.ok(j && st.pawns[j.pawn].household === kin.id, "one of the son's household goes for it");
assert.strictEqual(j.to, st.farmsteads[hh.farmstead].house, 'to the house where it lies');
sound(st, 'the gift set aside');
const s0 = keep(0).saved;
kin.grain = { barley: 0 };
Enforcement.keepDay(st);
assert.ok(keep(0).saved >= s0, 'no second gift this season');
for (let s = 0; s < 6 * 48 && st.away.some((x) => x.why === 'fetch'); s++) Sim.advance(st, 0.5);
const got = kin.ledger.filter((e) => e.kind === 'gift' && e.n > 0 && e.from !== undefined).reduce((a, e) => a + e.n, 0);
assert.ok(Math.abs(got - given) < 1e-6, `it came in: ${got} of ${given}`);
sound(st, 'the gift fetched');

// a played retired is not given for
const before = st.offers.length;
Obligations.setKeep(st, o.id, { giftIn: null, saved: year });
Obligations.setKeep(st, keep(1).id, { giftIn: null, saved: year });
kin.grain = { barley: 0 };
for (const id of [0, 1])
  assert.strictEqual(issue(st, { actor: id, verb: 'auto', target: null, args: { on: false }, source: 'player' }), true);
assert.ok(
  VB['sim/hunger'].floorOf(st, kin) > Stores.grainOf(kin) + VB['sim/loans'].coming(st, kin),
  'the son is short again',
);
Enforcement.keepDay(st);
assert.strictEqual(st.offers.length, before, 'the player gives, or does not');
for (const id of [0, 1]) issue(st, { actor: id, verb: 'auto', target: null, args: { on: true }, source: 'player' });

// a hungry spell that ate into both keeps: what is left is counted once between them, not once for each
{
  const grain0 = hh.grain;
  kin.grain = { barley: 1000 };
  Obligations.setKeep(st, o.id, { saved: 40 });
  Obligations.setKeep(st, keep(1).id, { saved: 40 });
  hh.grain = { barley: 50 };
  Enforcement.keepDay(st);
  assert.ok(Math.abs(keep(0).saved + keep(1).saved - 50) < 1e-9, `${keep(0).saved} and ${keep(1).saved} of 50`);
  assert.ok(Math.abs(keep(0).saved - 40) < 1e-9, 'the first keep comes first');
  hh.grain = grain0;
}

// the keep's end at a death releases what it held back: the grain is the household's
const held1 = Stores.reserved(st, hh, 'grain'),
  s1 = keep(1).saved;
Sim.killPawn(st, 1);
assert.ok(!keep(1), 'her keep ended at her death');
assert.ok(Math.abs(held1 - Stores.reserved(st, hh, 'grain') - s1) < 1e-6, 'its own released to the household');
sound(st, 'the keep ended');
console.log(
  "keepgift: the keep's own saved and held back, given to a son's household short, fetched, released at a death",
);
