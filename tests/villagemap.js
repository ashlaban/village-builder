// @suite fast
// The archipelago at a glance (VB-2238; Kim, 23 Dec 2026). What passes between two villages is booked with its amount, from whom and to
// whom (sim/traffic), within one it is not, and it is dropped after a year more; the villages are grouped by family within one culture
// (sim/villagemap groupsOf), the same whether the ties are few or many. What is lent is a debt, not goods passed; food, gatherings and
// what holds a village to its culture are read as the game's rules have them.
const assert = require('assert');
const VB = require('./lib/load.js').loadModules();
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { YEAR } = VB['sim/rules'];
const { trafficOf } = VB['sim/traffic'],
  { villageMap, groupsOf } = VB['sim/villagemap'],
  { norm } = VB['sim/norms'],
  Stores = VB['sim/stores'],
  Credit = VB['sim/credit'],
  Gifts = VB['sim/gifts'],
  Obligations = VB['sim/obligations'],
  { DIMS } = VB['sim/customs'],
  Droving = VB['sim/droving'],
  { makeHerd } = VB['sim/herds'];
const rows = Array.from({ length: 12 }, () => 'FFFF' + '.'.repeat(36));
const st = tinyState(
  tinyWorld(rows),
  [
    { at: [8, 6], farms: 2 },
    { at: [30, 6], farms: 1 },
  ],
  { seed: 4 },
);
const home = (hh) => st.farmsteads[hh.farmstead].village;
const [a, near, b] = [...st.households].sort((x, y) => home(x) - home(y));
const [A, B] = [home(a), home(b)];
assert(A === home(near) && A !== B, 'two farms in one village, one in the other');
assert.deepStrictEqual([trafficOf(st), st.traffic], [[], undefined], 'nothing has passed');

// a sale at the door: ewes one way, the grain that pays for them the other
const flock = makeHerd(st, a, 'sheep');
flock.ewes = 6;
assert.strictEqual(Droving.sellEwes(st, a, b, 3), 3);
Stores.put(st, b, 'grain/barley', 5000, 'away');
const { paid } = Credit.settle(st, a, b, 18);
assert.strictEqual(paid, 18, 'paid at the door');
assert.deepStrictEqual(
  trafficOf(st),
  [
    [A, B, { sheep: 3 }],
    [B, A, { grain: 18 }],
  ],
  'both ways, in their own units',
);
Droving.sellEwes(st, a, near, 1);
assert.strictEqual(trafficOf(st).length, 2, 'within a village nothing is booked');

const M = villageMap(st),
  link = M.goods[0];
assert.deepStrictEqual([link.a, link.b, M.goods.length], [Math.min(A, B), Math.max(A, B), 1]);
assert.strictEqual(link.n, 3 * norm('worth', 'sheep') + 18, 'the worth of all that passed');
assert.strictEqual(new Map(link.net).get('sheep') > 0, A < B, 'the sheep went to the second village');
assert.strictEqual(
  M.villages.reduce((n, v) => n + v.people, 0),
  (st.living || []).length,
  'everyone lives in a village',
);
assert.deepStrictEqual(
  M.groups.flatMap((g) => g.villages).sort((x, y) => x - y),
  M.villages.map((v) => v.id),
  'every village is in one group',
);
// what is lent stands among the debts until it is paid, not among the goods: the nearer household owes the far one 40, which owes 10 back
Gifts.setAside(st, b, near, 30, 'loan');
assert.strictEqual(trafficOf(st).length, 2, 'a loan is no goods passed');
const lend = (from, to, rations) =>
  Obligations.create(st, {
    kind: 'loan',
    debtor: { type: 'household', id: to.id },
    creditor: { type: 'household', id: from.id },
    owes: { rations },
    enforcer: { type: 'village', id: home(to) },
    lent: rations,
  });
lend(b, near, 40);
lend(a, b, 10);
lend(a, near, 7);
const L = villageMap(st);
assert.deepStrictEqual(
  L.debts,
  [{ a: Math.min(A, B), b: Math.max(A, B), n: 50, net: A < B ? 30 : -30 }],
  'what each owes the other, and the balance; none within a village',
);
// food: the days the stores last, and short when that is not to the next harvest
const food = (m, id) => m.villages.find((v) => v.id === id).food;
assert(food(L, B).days > 0 && food(L, B).short === food(L, B).days < VB['sim/foodneed'].toHarvest(st.t));
Stores.put(st, b, 'grain/barley', 1e5, 'away');
const F = villageMap(st);
assert(food(F, B).plenty && !food(F, B).short && food(F, B).days > food(L, B).days, 'a full barn lasts');
assert.strictEqual(food(F, A).days, food(L, A).days, "and is not the other village's");
// what holds each to its culture: the centre itself wholly, a custom of its own named
const { settlements, cultures } = st.cenv,
  far = settlements[B];
far.practice[0] = (cultures[far.culture].customs[0] + 1) % DIMS[0].opts.length;
far.tie = 0.1;
const hold = villageMap(st).villages.find((v) => v.id === B).hold;
assert.deepStrictEqual(
  [hold.weak, hold.parting, hold.differs],
  [true, false, [DIMS[0].label]],
  'a thin tie, one custom',
);
far.divergence = 1;
assert(villageMap(st).villages.find((v) => v.id === B).hold.parting, 'thin and far apart: it is parting');
// one gathering for both
for (const v of st.villages)
  v.gathering = { chosen: 'asLastYear', hosting: v.id === A, prefs: [A], year: 1, host: A, by: null };
assert.deepStrictEqual(
  villageMap(st).gatherings.map((g) => [g.host, [...g.villages].sort((x, y) => x - y)]),
  [[A, [A, B].sort((x, y) => x - y)]],
  'who gathers where',
);

st.t += YEAR;
assert.strictEqual(trafficOf(st).length, 2, 'last year still shows');
Droving.sellEwes(st, a, b, 1);
assert.deepStrictEqual(trafficOf(st)[0], [A, B, { sheep: 4 }], 'with this year');
st.t += 2 * YEAR;
assert.deepStrictEqual(trafficOf(st), [], 'older goods are dropped');

// groups: two knots of three villages with a thin tie between them; no more ties change them, another culture does
const villages = [0, 1, 2, 3, 4, 5, 6].map((id) => ({ id, culture: 0 }));
const ties = (k) => [
  { a: 0, b: 1, n: 3 * k },
  { a: 1, b: 2, n: 3 * k },
  { a: 0, b: 2, n: 2 * k },
  { a: 3, b: 4, n: 3 * k },
  { a: 4, b: 5, n: 3 * k },
  { a: 2, b: 3, n: k },
];
const sets = (vs, k) => groupsOf(vs, ties(k)).map((g) => g.villages);
const two = [[0, 1, 2], [3, 4, 5], [6]];
assert.deepStrictEqual(sets(villages, 1), two, 'by family, the one with no kin elsewhere alone');
assert.deepStrictEqual(sets(villages, 40), two, 'however many ties there are');
const split = villages.map((v) => ({ ...v, culture: v.id === 1 ? 1 : 0 }));
const groups = groupsOf(split, ties(1));
assert.deepStrictEqual(
  groups.find((g) => g.villages.includes(1)),
  { culture: 1, villages: [1] },
  'family does not join two cultures',
);
console.log('villagemap: ok');
