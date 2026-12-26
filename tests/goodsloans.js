// @suite integration
// Loans of goods (Kim, 14 Dec 2026: all kinds of goods can be borrowed or lent, repaid in the same good and custom's extra; lacking it,
// in grain at a premium): a household asks another for a loan of tar; the lender lends what it spares above its own need, fetched by the
// borrower; the obligation is counted in tar. At the harvest the debtor repays the tar it spares, and the rest in grain at tar's worth and
// LEND.premium; a loan of goods defaulted stays a debt of the good, paid down after the harvest the same way. A village's store lends only grain.
// On the small island of tests/lib/probe.js.
const assert = require('assert');
const VB = require('./lib/load.js').loadModules({ patchable: true }),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  { checkState } = require('./lib/invariants.js');
const { setClock } = require('./lib/clock.js');
const { LOAN, LEND, spareIn, lack } = VB['sim/loans'],
  { canPay, canPayGrain } = VB['sim/paying'],
  { seedReserve, floorOf } = VB['sim/hunger'],
  Obligations = VB['sim/obligations'],
  Stores = VB['sim/stores'],
  Targets = VB['sim/targets'],
  Norms = VB['sim/norms'],
  { issue } = VB['sim/commands'];
const fresh = () => {
  const st = Sim.seed(island(7), 7, 'founders');
  for (const hh of st.households) VB['sim/projectplans'].dropAll(st, 'household', hh.id);
  for (const hh of st.households) {
    hh.grain = { barley: seedReserve(st, hh) };
    hh.meals = 0;
  }
  return st;
};
const settle = (st) => {
  for (let s = 0; s < 6 * 48 && st.away.some((j) => j.why === 'fetch' || j.why === 'haul'); s++) Sim.advance(st, 0.5);
};
// every hand off its work, before the clock is set on past it
const letGo = (st) => {
  for (const id of st.living) if (st.agents[id].job) VB['sim/agents'].release(st, st.agents[id]);
};
const loansOf = (st) => Object.values(st.obligations || {}).filter((o) => o.kind === 'loan');
const tarOf = (hh) => Stores.heldOf(hh, 'tar');
const setTar = (st, hh, n) => {
  const have = tarOf(hh);
  if (n > have) Stores.put(st, hh, 'tar', n - have, { kind: 'gift' });
  else if (n < have) Stores.take(st, hh, 'tar', have - n, { kind: 'gift' });
};
const ask = (st, a, b, wants) =>
  issue(st, { actor: a.holder, verb: 'offer', target: b.holder, args: { basis: 'loan', wants }, source: 'player' });

const st = fresh();
const a = st.households.find((h) => !h.dissolved && h.holder !== null),
  v = st.farmsteads[a.farmstead].village,
  b = st.households.find(
    (h) => h !== a && !h.dissolved && h.holder !== null && st.farmsteads[h.farmstead].village === v,
  );
const needB = Targets.need(st, b, 'tar');
assert(Number.isFinite(needB), `setup: a need of tar (${needB})`);
setTar(st, b, needB + 3);
assert(Math.abs(spareIn(st, b, 'tar') - 3) < 1e-9, 'a lender spares the tar above its own need');
assert(LEND.goods.includes('tar') && !LEND.goods.includes('cattle/cow'), 'tar is lent, animals not yet');

// asked of a village's store: only grain
assert.notStrictEqual(ask(st, a, b, { good: 'tar', n: 2, store: v }), true, "a village's store lends only grain");
// asked for more than it spares: it lends what it spares
const tar0 = tarOf(a);
assert.strictEqual(ask(st, a, b, { good: 'tar', n: 5 }), true, 'the ask is made');
const o = loansOf(st)[0];
assert(o, 'a loan is booked');
assert.deepStrictEqual(
  [o.good, o.lent, o.owes.goods, o.owes.rations, o.each],
  ['tar', 3, 3 * (1 + LOAN.adds.quarter), undefined, Norms.norm('worth', 'tar')],
  'counted in tar: what it spares, a quarter more, at tar worth a barrel',
);
assert.strictEqual(Obligations.measureOf(o), 'goods');
assert(Math.abs(spareIn(st, b, 'tar')) < 1e-9, 'the lender keeps its own need');
// the tar on its way is no grain on its way: what it lacks to the harvest is as before
assert(
  Math.abs(
    lack(st, a) -
      (floorOf(st, a) + VB['sim/foodneed'].askDaysAt(st) * VB['sim/hunger'].dailyNeed(st, a) - Stores.grainOf(a)),
  ) < 1e-9,
  'tar on its way counted as grain',
);
settle(st);
assert.strictEqual(tarOf(a) - tar0, 3, 'the tar was fetched home');
assert.deepStrictEqual(checkState(st), [], 'invariants after the loan');

// at the harvest: the tar it spares, then the rest in grain at worth and the premium
setClock(st, o.due);
const needA = Targets.need(st, a, 'tar');
setTar(st, a, (Number.isFinite(needA) ? needA : 0) + 2);
a.grain = { barley: floorOf(st, a) + 200 };
assert.strictEqual(canPay(st, a, o), 2, 'it can pay the 2 tar it spares');
const g0 = Stores.grainOf(a);
Obligations.step(st);
const each = Norms.norm('worth', 'tar') * (1 + LEND.premium),
  rest = 3 * (1 + LOAN.adds.quarter) - 2;
assert(Obligations.left(o) < 1e-9, `paid in full: ${Obligations.left(o)} left`);
assert.strictEqual(g0 - Stores.grainOf(a), Math.ceil(rest * each - 1e-9), 'the rest in grain at the premium');
settle(st);
assert.deepStrictEqual(checkState(st), [], 'invariants after the repayment');

// a loan of goods defaulted: a debt of grain at the same price
{
  const st2 = fresh();
  const a2 = st2.households.find((h) => !h.dissolved && h.holder !== null),
    v2 = st2.farmsteads[a2.farmstead].village,
    b2 = st2.households.find(
      (h) => h !== a2 && !h.dissolved && h.holder !== null && st2.farmsteads[h.farmstead].village === v2,
    );
  setTar(st2, b2, Targets.need(st2, b2, 'tar'));
  ask(st2, a2, b2, { good: 'tar', n: 2 });
  assert.strictEqual(loansOf(st2).length, 0, 'a lender with no tar to spare says no');
  setTar(st2, b2, Targets.need(st2, b2, 'tar') + 2);
  assert.strictEqual(ask(st2, a2, b2, { good: 'tar', n: 2 }), true);
  const o2 = loansOf(st2)[0];
  settle(st2);
  const na = Targets.need(st2, a2, 'tar');
  for (let k = 0; k < LOAN.dues + 1 && o2.status !== 'defaulted'; k++) {
    setTar(st2, a2, 0);
    a2.grain = { barley: floorOf(st2, a2) };
    assert.strictEqual(canPayGrain(st2, a2, o2), 0, 'no grain to spare');
    letGo(st2);
    setClock(st2, o2.due);
    Obligations.step(st2);
  }
  assert.strictEqual(o2.status, 'defaulted', 'unpaid two harvests');
  assert.deepStrictEqual(
    [o2.good, o2.owes.goods, o2.owes.rations],
    ['tar', 2 * (1 + LOAN.adds.quarter), undefined],
    'it stays a debt of tar (Kim, 14 Dec 2026: no difference between a grain debt and a good debt)',
  );
  // paid down after the next harvest: the tar it spares, the rest in grain at the premium
  setTar(st2, a2, Targets.need(st2, a2, 'tar') + 1);
  a2.grain = { barley: floorOf(st2, a2) + 100 };
  letGo(st2);
  setClock(st2, VB['sim/loans'].harvestAfter(st2.t) + 1);
  const g2 = Stores.grainOf(a2);
  assert.strictEqual(VB['sim/paying'].payDefaulted(st2, a2), true, 'it pays down the debt of tar');
  assert(Obligations.left(o2) < 1e-9, `met: ${Obligations.left(o2)} left`);
  assert.strictEqual(
    g2 - Stores.grainOf(a2),
    Math.ceil((2 * (1 + LOAN.adds.quarter) - 1) * each - 1e-9),
    'the rest in grain',
  );
  // days of work reckon a debt of goods by its worth (sim/enforcement)
  const { daysFor } = VB['sim/enforcement'];
  if (daysFor) assert.strictEqual(daysFor(24), daysFor(3 * Norms.norm('worth', 'tar')), 'by worth');
  assert(Number.isFinite(na));
  assert.deepStrictEqual(checkState(st2), [], 'invariants after the default');
}
console.log('goodsloans ok');

// a loan offered (the basis lend): the other head says yes only when its household is short of the good, and takes what it lacks
{
  const st3 = fresh();
  const a3 = st3.households.find((h) => !h.dissolved && h.holder !== null),
    v3 = st3.farmsteads[a3.farmstead].village,
    b3 = st3.households.find(
      (h) => h !== a3 && !h.dissolved && h.holder !== null && st3.farmsteads[h.farmstead].village === v3,
    );
  const { shortIn } = VB['sim/loans'];
  const lend = (gives) =>
    issue(st3, {
      actor: b3.holder,
      verb: 'offer',
      target: a3.holder,
      args: { basis: 'lend', gives },
      source: 'player',
    });
  setTar(st3, b3, Targets.need(st3, b3, 'tar') + 4);
  setTar(st3, a3, Targets.need(st3, a3, 'tar'));
  assert.strictEqual(shortIn(st3, a3, 'tar'), 0, 'setup: a holds its need of tar');
  lend({ good: 'tar', n: 2 });
  assert.strictEqual(loansOf(st3).length, 0, 'not short: it says no');
  setTar(st3, a3, Math.max(0, Targets.need(st3, a3, 'tar') - 1));
  const short = shortIn(st3, a3, 'tar');
  assert(short > 0 && short <= 1, `setup: a lacks ${short} tar`);
  assert.strictEqual(lend({ good: 'tar', n: 3 }), true, 'the offer is made');
  const o3 = loansOf(st3)[0];
  assert(o3, 'short: it said yes');
  assert.deepStrictEqual(
    [o3.good, o3.lent, o3.debtor.id, o3.creditor.id],
    ['tar', 1, a3.id, b3.id],
    'it takes what it lacks, not what was offered',
  );
  assert.notStrictEqual(lend({ good: 'cattle/cow', n: 1 }), true, 'animals are not lent yet');
  settle(st3);
  assert.deepStrictEqual(checkState(st3), [], 'invariants after a loan offered');
}
console.log('lend ok');

// larder loans (Kim, 14 Dec 2026: every larder food, ale too, lent as goods are, salted butter first): a lender spares what it holds
// above its own need, a borrower lacks its need; dried fish and salt herring are one store of fish, their need dried fish's
{
  const { shortIn } = VB['sim/loans'];
  const st4 = fresh();
  const a4 = st4.households.find((h) => !h.dissolved && h.holder !== null),
    v4 = st4.farmsteads[a4.farmstead].village,
    b4 = st4.households.find(
      (h) => h !== a4 && !h.dissolved && h.holder !== null && st4.farmsteads[h.farmstead].village === v4,
    );
  const set = (hh, good, n) => {
    const have = Stores.heldOf(hh, good);
    if (n > have) Stores.put(st4, hh, good, n - have, { kind: 'gift' });
    else if (n < have) Stores.take(st4, hh, good, have - n, { kind: 'gift' });
  };
  for (const good of ['butter', 'salt meat', 'dried fish', 'salt herring', 'ale'])
    assert(LEND.goods.includes(good), `${good} is lent`);
  // ale: whole barrels above BREW.stock (first: a borrower with no field and a loan unpaid is refused, sim/loans refuses)
  set(b4, 'ale', VB['sim/rules'].BREW.stock + 1);
  set(a4, 'ale', 0);
  assert.strictEqual(spareIn(st4, b4, 'ale'), 1, 'a barrel above its stock is spared');
  assert.strictEqual(ask(st4, a4, b4, { good: 'ale', n: 1 }), true, 'a barrel asked');
  settle(st4);
  assert.strictEqual(Stores.aleOf(st4, a4), 1, 'the barrel was fetched home');
  // salted butter: the lender's above its need, counted in butter (asked by another household: one loan unpaid at a time with no field)
  const c4 = st4.households.find(
    (h) => h !== a4 && h !== b4 && !h.dissolved && h.holder !== null && st4.farmsteads[h.farmstead].village === v4,
  );
  set(b4, 'butter', Targets.need(st4, b4, 'butter') + 4);
  set(c4, 'butter', 0);
  assert(Math.abs(spareIn(st4, b4, 'butter') - 4) < 1e-6, 'a lender spares the butter above its need');
  assert(shortIn(st4, c4, 'butter') > 0, 'a borrower with none lacks butter');
  assert.strictEqual(ask(st4, c4, b4, { good: 'butter', n: 6 }), true, 'butter asked');
  const ob = loansOf(st4).find((o) => o.good === 'butter');
  assert(ob && Math.abs(ob.lent - 4) < 1e-6, `it lends what it spares: ${ob && ob.lent}`);
  settle(st4);
  assert(Math.abs(Stores.heldOf(c4, 'butter') - 4) < 1e-6, 'the butter was fetched home');
  // the fish store: herring spared from what is above dried fish's need of the whole, at most the herring held
  const fishNeed = Targets.need(st4, b4, 'dried fish');
  set(b4, 'dried fish', fishNeed);
  set(b4, 'salt herring', 3);
  assert(Math.abs(spareIn(st4, b4, 'salt herring') - 3) < 1e-6, 'herring above the fish need is spared');
  assert(
    Math.abs(spareIn(st4, b4, 'dried fish') - Math.min(fishNeed, 3)) < 1e-6,
    'either kind spared from the same surplus of the store',
  );
  set(a4, 'dried fish', 0);
  set(a4, 'salt herring', 0);
  assert.strictEqual(
    shortIn(st4, a4, 'salt herring'),
    shortIn(st4, a4, 'dried fish'),
    'short of the fish store, whichever kind',
  );
  assert.deepStrictEqual(checkState(st4), [], 'invariants after larder loans');
}
console.log('larder loans ok');
