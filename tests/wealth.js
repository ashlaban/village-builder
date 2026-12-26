// @suite fast
// What a household is worth (VB-2262, sim/wealth; Kim, 26 Dec 2026): its parts add up, a debt owed to it counts until it is past due and
// one it owes counts whole, a new day of the year marks what it began with, and its place among the farms is by worth.
const assert = require('assert');
const VB = require('../src/load.js'),
  { scenario } = require('./lib/probe.js');
const W = VB['sim/wealth'],
  Stores = VB['sim/stores'],
  Obligations = VB['sim/obligations'],
  { YEAR } = VB['sim/rules'];
const st = scenario('populous', 7),
  hs = st.liveHouseholds.map((id) => st.households[id]).filter((h) => h.farmstead !== null && h.holder !== null),
  [a, b] = hs,
  of = (h) => W.wealthOf(st, h.holder),
  part = (h, k) => of(h).from.find((x) => x.k === k).v,
  near = (x, y, say) => assert(Math.abs(x - y) < 1e-6, `${say}: ${x} for ${y}`);

W.markWorth(st);
const start = of(a);
near(
  start.from.reduce((n, x) => n + x.v, 0),
  start.total,
  'the parts add up',
);
near(start.year.change, 0, 'no change on the day it is marked');
const other = Object.values(st.pawns).find((p) => p.household === a.id && p.id !== a.holder);
assert.strictEqual(W.wealthOf(st, other.id), null, 'one who heads no household has none');

Stores.put(st, a, 'grain', 100, { kind: 'plot' }, { barley: 100 });
near(of(a).total, start.total + 100, 'grain counts at its rations');
near(of(a).year.change, 100, 'the change since the mark');
W.markWorth(st);
near(of(a).year.change, 100, 'one mark a year');

// b owes a 80
const lent = part(a, 'lent'),
  owes = part(b, 'owes');
Obligations.create(st, {
    kind: 'loan',
    debtor: { type: 'household', id: b.id },
    creditor: { type: 'household', id: a.id },
    owes: { rations: 80 },
    lent: 80,
  });
near(part(a, 'lent'), lent + 80, 'owed to it, not yet due');
near(part(b, 'owes'), owes - 80, 'and owed by the other');
Obligations.due(st, { type: 'household', id: b.id }, 'debtor', 'loan').at(-1).status = 'overdue';
near(part(a, 'lent'), lent, 'past due, it counts no longer');
near(of(a).late, start.late + 80, 'and is told apart');
near(part(b, 'owes'), owes - 80, 'the debtor owes it still');

// the place: more worth, a better one
const [place, n] = W.wealthPlace(st, b.holder).all;
assert.strictEqual(n, hs.length, 'among all the farms');
Stores.put(st, b, 'grain', 1e5, { kind: 'plot' }, { barley: 1e5 });
assert(place > 1, 'setup: not the richest');
assert.deepStrictEqual([W.wealthPlace(st, b.holder).all[0], W.wealthPlace(st, b.holder).village[0]], [1, 1], 'first');

st.t += YEAR; // lint-allow: owner a test sets the clock
W.markWorth(st);
near(of(b).year.change, 0, 'the next year begins anew');
console.log('wealth ok');
