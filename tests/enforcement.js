// @suite fast
// A loan defaulted ends somewhere (VB-315; design.md, Loans, obligations and cases): its creditor's holder presses it, a case on the agenda
// of the debtor's village's meeting; heard and upheld, the debtor household owes a day of work for each 3 rations left (a levy of
// source `debt`), each day given booked against the loan; not upheld, the loan is extended a year and the creditor's holder remembers
// it; forgiven, its worth is booked as goodwill. On a tiny state: one village of three farms, a loan made by hand and run to default.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js'),
  { setClock } = require('./lib/clock.js');
const Obligations = VB['sim/obligations'],
  Enforcement = VB['sim/enforcement'];
const { issue } = VB['sim/commands'],
  { harvestAfter } = VB['sim/loans'],
  { membersOf } = VB['sim/records'],
  { balance } = VB['sim/relations'];
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));

// A state with a loan of 40 grain (50 owed) from household b to household a, defaulted
function defaulted(owes = 50) {
  const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
  st.makeFields = false;
  Sim.advance(st, 0.5); // planned, and none yet at work whose task the leaps of the clock would work on
  const [a, b] = st.households.filter((h) => !h.dissolved && h.holder !== null);
  const id = Obligations.create(st, {
    kind: 'loan',
    debtor: { type: 'household', id: a.id },
    creditor: { type: 'household', id: b.id },
    enforcer: { type: 'village', id: st.farmsteads[a.farmstead].village },
    owes: { rations: owes },
    lent: 40,
    due: harvestAfter(st.t),
  });
  const o = st.obligations[id];
  for (let k = 0; k < 2; k++) {
    setClock(st, o.due);
    a.grain = { barley: 0 };
    Obligations.step(st);
  }
  assert.strictEqual(o.status, 'defaulted', 'setup: the loan defaulted at its second harvest unpaid');
  return { st, a, b, o, v: st.farmsteads[a.farmstead].village };
}
const press = (st, by, o) => issue(st, { actor: by, verb: 'press', target: o.id, args: {}, source: 'planner' });
const levyOf = (st, o) =>
  Object.values(st.obligations).find((x) => x.kind === 'days' && x.debt === o.id && Obligations.isLive(x));
// hear the village's cases with CASE.base set to `base` (high: every voice upholds; low: none does)
function hearWith(st, v, base) {
  const was = Enforcement.CASE.base;
  Enforcement.CASE.base = base;
  try {
    return Enforcement.hear(st, st.cenv.settlements[v], membersOf(st, v));
  } finally {
    Enforcement.CASE.base = was;
  }
}

{
  // pressed, heard, upheld: a levy of days laid, each day booked against the loan
  const { st, a, b, o, v } = defaulted();
  assert.notStrictEqual(press(st, a.holder, o), true, "only the creditor's holder presses");
  assert.strictEqual(press(st, b.holder, o), true, "the creditor's holder presses");
  assert.deepStrictEqual(
    st.cases.map((c) => c.loan),
    [o.id],
    'a case on the agenda',
  );
  assert.notStrictEqual(press(st, b.holder, o), true, 'one case a loan');
  assert.deepStrictEqual(checkState(st), [], 'invariants pressed');
  const lines = hearWith(st, v, 5);
  assert.strictEqual(lines.length, 1, 'one case heard');
  assert(/upheld/.test(lines[0]) && !/not upheld/.test(lines[0]), lines[0]);
  assert.deepStrictEqual(st.cases, [], 'heard and off the agenda');
  const x = levyOf(st, o);
  assert(x, 'a levy of days laid for the debt');
  assert.deepStrictEqual(
    [x.source, x.owes.days, x.debtor, x.creditor],
    ['debt', Enforcement.daysFor(50), o.debtor, o.creditor],
  );
  assert.deepStrictEqual(checkState(st), [], 'invariants upheld');
  assert.strictEqual(Obligations.fulfil(st, x.id, 2, 'days worked'), null);
  assert.strictEqual(o.delivered, 6, 'two days worked: six rations off the loan');
  assert.deepStrictEqual(checkState(st), [], 'invariants with days worked');
  assert.strictEqual(Obligations.fulfil(st, o.id, Obligations.left(o), 'paid'), null, 'the rest paid in grain');
  assert.strictEqual(o.status, 'met');
  assert(!levyOf(st, o), 'the loan met: its days owed lapse');
  assert.deepStrictEqual(checkState(st), [], 'invariants paid');
}
{
  // not upheld: extended a year, remembered
  const { st, a, b, o, v } = defaulted();
  assert.strictEqual(press(st, b.holder, o), true);
  const lines = hearWith(st, v, -5);
  assert(/not upheld/.test(lines[0]), lines[0]);
  assert.strictEqual(o.status, 'overdue', 'extended');
  assert(o.due > st.t, 'due again later');
  assert(!levyOf(st, o), 'no days laid');
  const r = st.pawns[b.holder].rel.get(a.holder);
  assert(r && r.mem.debtUnpaid, "the creditor's holder remembers the debt left unpaid");
  assert.deepStrictEqual(checkState(st), [], 'invariants not upheld');
}
{
  // forgiven: goodwill to the creditor's holder's credit
  const { st, a, b, o } = defaulted();
  const g0 = balance(st, b.holder, a.holder);
  assert.strictEqual(issue(st, { actor: b.holder, verb: 'forgive', target: o.id, args: {}, source: 'planner' }), true);
  assert.strictEqual(o.status, 'forgiven');
  assert(balance(st, b.holder, a.holder) > g0, 'its worth booked as goodwill');
  assert.deepStrictEqual(checkState(st), [], 'invariants forgiven');
}
{
  // a debt of goods is told in its own good when forgiven and when written off, as when pressed
  for (const how of ['forgive', 'writeOff']) {
    const { st, b, o, v } = defaulted(50);
    Object.assign(o, { good: 'butter', each: 5, owes: { goods: 10 }, delivered: 0 });
    if (how === 'forgive')
      assert.strictEqual(
        issue(st, { actor: b.holder, verb: 'forgive', target: o.id, args: {}, source: 'planner' }),
        true,
      );
    else {
      o.extensions = Enforcement.CASE.writeOff;
      (st.cases || (st.cases = [])).push({ loan: o.id, by: b.holder, since: st.t });
      hearWith(st, v, -5);
    }
    const e = st.record.findLast((x) => x.kind === 'debtForgiven');
    assert(e && /a debt of 10 butter/.test(e.text) && e.n === 10, `${how}: ${e && e.text}`);
  }
}
{
  // extended by the creditor: a year more
  const { st, b, o } = defaulted();
  assert.strictEqual(issue(st, { actor: b.holder, verb: 'extend', target: o.id, args: {}, source: 'planner' }), true);
  assert.strictEqual(o.status, 'overdue');
  assert.notStrictEqual(press(st, b.holder, o), true, 'no longer defaulted: nothing to press');
}
// the debtor household dies out with none to take it on: the loan lapses, with its case (pressed, not yet heard) or its days owed (upheld),
// and the creditor's holder remembers the last holder's eldest living near kin, if any (design.md, A dissolved debtor)
for (const upheld of [false, true]) {
  const { st, a, b, o, v } = defaulted();
  assert.strictEqual(press(st, b.holder, o), true);
  if (upheld) hearWith(st, v, 5);
  const x = levyOf(st, o);
  assert(upheld ? x && st.cases.length === 0 : !x && st.cases.length === 1, 'setup: days owed, or a case standing');
  const kin = VB['sim/records'].kinNear(st, a.holder).filter((q) => q !== b.holder && !a.members.includes(q));
  for (const m of [...a.members]) VB['sim/lifecycle'].killPawn(st, m);
  Sim.advance(st, 0.1);
  assert(a.dissolved, 'setup: the household dissolved');
  assert.strictEqual(o.status, 'lapsed', 'the loan lapsed, none to take it on');
  if (x) assert.strictEqual(x.status, 'lapsed', 'its days owed lapse with it');
  assert.deepStrictEqual(st.cases, [], 'no case stands for it');
  const alive = kin.filter((q) => st.pawns[q].alive);
  if (alive.length) {
    const eldest = alive.reduce((m, q) => (st.pawns[q].born < st.pawns[m].born ? q : m));
    const r = st.pawns[b.holder].rel.get(eldest);
    assert(r && r.mem.debtUnpaid, "the creditor's holder remembers the last holder's eldest living kin");
  }
  assert.deepStrictEqual(checkState(st), [], 'invariants lapsed');
  assert.deepStrictEqual(alive, [], 'the tiny founders have no kin between farms');
  assert(
    !st.pawns[b.holder].rel.get(a.holder) || !st.pawns[b.holder].rel.get(a.holder).mem.debtUnpaid,
    'none for the dead',
  );
  // the rule's own case of a kin outside, called as the lapse calls it: the dead holder's father taken as the third household's holder
  const c = st.households.find((h) => h !== a && h !== b && !h.dissolved && h.holder !== null);
  st.pawns[a.holder].father = c.holder;
  Obligations.kind('loan').lapsed(st, o);
  const r = st.pawns[b.holder].rel.get(c.holder);
  assert(r && r.mem.debtUnpaid, "the creditor's holder remembers the last holder's living kin");
}
// ---- foreclosure (VB-316; design.md, Land and rights: Foreclosure; Remedies: Land) ----
const Own = VB['sim/ownership'],
  C = VB['sim/customs'];
const { emit } = VB['sim/events'];
const setPaid = (st, v, how) => (st.cenv.settlements[v].practice[C.IDX.debtsPaid] = C.optIndex('debtsPaid', how));
// another loan of `owes` from b to a, defaulted
function another(st, a, b, owes) {
  const id = Obligations.create(st, {
    kind: 'loan',
    debtor: { type: 'household', id: a.id },
    creditor: { type: 'household', id: b.id },
    enforcer: { type: 'village', id: st.farmsteads[a.farmstead].village },
    owes: { rations: owes },
    lent: owes,
    due: harvestAfter(st.t),
  });
  const o = st.obligations[id];
  for (let k = 0; k < 2; k++) {
    setClock(st, o.due);
    a.grain = { barley: 0 };
    Obligations.step(st);
  }
  assert.strictEqual(o.status, 'defaulted', 'setup: defaulted');
  return o;
}
{
  // under "land": a debt of 100 takes the field of least worth; its own to the creditor, its use kept; the rest of its worth goodwill
  const { st, a, b, o, v } = defaulted(100);
  setPaid(st, v, 'land');
  const f = st.farmsteads[a.farmstead],
    want = [...f.fields].sort((x, y) => x.nutrients - y.nutrients || x.id - y.id)[0],
    g0 = balance(st, a.holder, b.holder),
    n0 = VB.count.fieldsForeclosed;
  assert.strictEqual(press(st, b.holder, o), true);
  const lines = hearWith(st, v, 5);
  assert(/a field passes to/.test(lines[0]) && /farms it as tenants/.test(lines[0]), lines[0]);
  assert.strictEqual(VB.count.fieldsForeclosed, n0 + 1, 'one field');
  const t = st.titles.get(want.tile);
  assert(t && t.kind === 'field' && t.basis === 'foreclosed', 'the field of least worth split off, foreclosed');
  assert.deepStrictEqual(
    [t.owner, t.user],
    [
      { type: 'household', id: b.id },
      { type: 'household', id: a.id },
    ],
  );
  assert.strictEqual(t.rent, VB['sim/soil'].avradOf(st, [want]), 'its avrad, a fixed rent a year');
  assert.strictEqual(st.owner[want.tile], a.id + 1, 'its use, and so its work, stays with the debtor');
  assert.strictEqual(o.status, 'met', 'the debt is met');
  assert(!levyOf(st, o), 'no days laid');
  const worth = VB['sim/rules'].SHARES.perField - 100;
  assert(Math.abs(balance(st, a.holder, b.holder) - g0 - worth) < 1e-6, 'the worth above the debt, to the debtor');
  const r = st.pawns[a.holder].rel.get(b.holder);
  assert(r && r.mem.tookField, "the debtor's holder remembers: Took our field");
  assert.deepStrictEqual(checkState(st), [], 'invariants foreclosed');
  // the sheaves of the field come in: no rent on them; the rent day lays its avrad, one obligation a year (Kim, 13 Dec 2026)
  const k0 = st.obligationSeq;
  emit(st, 'sheavesIn', { hh: a, field: want, n: 8 });
  assert.strictEqual(st.obligationSeq, k0, 'nothing owed by the load');
  VB['sim/heirland'].layRents(st);
  const rent = Object.values(st.obligations).find((x) => x.id >= k0 && x.kind === 'rent');
  assert(
    rent && rent.owes.rations === t.rent && rent.creditor.id === b.id && rent.debtor.id === a.id,
    'its avrad as rent',
  );
  a.grain = { barley: 500 };
  // paid in a day's walking, so the creditor's fetcher sets out (sim/rules setsOut): after 16:00 it would lie at the debtor's house, and
  // the clock's leaps below (another) would leave it lying past two frosts unworn
  const { DAY } = VB['sim/rules'];
  setClock(st, Math.ceil((st.t - 8) / DAY) * DAY + 8); // the next 8:00
  VB['sim/paying'].payDues(st);
  assert.strictEqual(rent.status, 'met', 'paid at the moving round from the grain above the reserve');
  assert.deepStrictEqual(checkState(st), [], 'invariants rent paid');
  // the other fields, a hearing each: the last passes with the house and yard
  for (let k = 0; k < f.fields.length - 1; k++) {
    const q = another(st, a, b, 80);
    assert.strictEqual(press(st, b.holder, q), true);
    const l = hearWith(st, v, 5);
    assert.strictEqual(q.status, 'met', l[0]);
  }
  const farm = st.titles.get(f.house);
  assert(farm && farm.basis === 'foreclosed', 'the farm passed with its last field');
  assert.deepStrictEqual(
    [farm.owner, farm.user],
    [
      { type: 'household', id: b.id },
      { type: 'household', id: a.id },
    ],
  );
  assert.strictEqual(Own.fieldsOwned(st, a.id), 0, 'the old family owns no field');
  assert.strictEqual(Own.fieldsOwned(st, b.id), 6, 'the creditor two farms of fields');
  assert(
    f.fields.every((fd) => st.owner[fd.tile] === a.id + 1),
    'the old family works all of it',
  );
  const q = another(st, a, b, 80);
  assert.strictEqual(press(st, b.holder, q), true);
  hearWith(st, v, 5);
  assert(levyOf(st, q), 'no field left to take: days of work');
  assert.deepStrictEqual(checkState(st), [], 'invariants farm foreclosed');
}
{
  // under "land", a debt below half a field's worth is labour
  const { st, b, o, v } = defaulted(50);
  setPaid(st, v, 'land');
  press(st, b.holder, o);
  hearWith(st, v, 5);
  assert(levyOf(st, o) && !st.titles, 'labour, no field');
}
{
  // under "labour, then land": days first; their year out unworked, the next meeting takes a field
  const { st, b, o, v } = defaulted(100);
  press(st, b.holder, o);
  hearWith(st, v, 5);
  const x = levyOf(st, o);
  assert(x && !st.titles, 'labour first');
  const d = { levy: x, heard: false };
  emit(st, 'debtUnworked', d);
  assert(d.heard && st.cases.length === 1 && st.cases[0].unworked, 'the days unworked: a case at the next meeting');
  const l = hearWith(st, v, 5);
  assert(/a field passes/.test(l[0]), l[0]);
  assert.strictEqual(o.status, 'met');
  assert.strictEqual([...st.titles.values()].filter((t) => t.basis === 'foreclosed').length, 1);
  assert.deepStrictEqual(checkState(st), [], 'invariants labour then land');
}
for (const behind of [false, true]) {
  // a voice leans to the debtor only when its own household is behind on a debt: a loan still running does not count (Kim, 24 Dec 2026)
  const { st, a, b, o, v } = defaulted(50),
    c = st.households.find((h) => h !== a && h !== b && !h.dissolved && h.holder !== null),
    was = Enforcement.CASE.owing;
  if (behind) another(st, c, b, 30);
  else
    Obligations.create(st, {
      kind: 'loan',
      debtor: { type: 'household', id: c.id },
      creditor: { type: 'household', id: b.id },
      owes: { rations: 30 },
      lent: 30,
      due: harvestAfter(st.t),
    });
  assert.strictEqual(press(st, b.holder, o), true);
  Enforcement.CASE.owing = 100; // outweighs all else, as the base of 5 does without it
  const l = hearWith(st, v, 5);
  Enforcement.CASE.owing = was;
  assert((behind ? /was not upheld, by 0 to [1-9]/ : /was upheld, by [1-9]\d* to 0/).test(l[0]), l[0]);
}
{
  // a debtor's debts to one creditor are judged together (Kim, 22 and 24 Dec 2026): three of 30, none half a field's worth alone, are
  // one case, one ballot and, their days unworked, one field; one whose days still run, and one owed to another, are left out
  const { DAY, SHARES } = VB['sim/rules'],
    { st, a, b, o, v } = defaulted(30),
    c = st.households.find((h) => h !== a && h !== b && !h.dissolved && h.holder !== null),
    two = another(st, a, b, 30),
    three = another(st, a, b, 30),
    other = another(st, a, c, 30),
    running = another(st, a, b, 30);
  for (const q of [o, two, three]) assert.strictEqual(press(st, b.holder, q), true);
  assert.strictEqual(press(st, c.holder, other), true);
  const heard0 = VB.count.casesHeard,
    first = hearWith(st, v, 5);
  assert.strictEqual(VB.count.casesHeard - heard0, 2, 'a case a creditor');
  assert(/owes 30 days of work for the 90 grain/.test(first[0]), first[0]);
  const xs = [o, two, three].map((q) => levyOf(st, q));
  assert(xs.every(Boolean), 'days for each debt');
  assert.strictEqual(press(st, b.holder, running), true);
  hearWith(st, v, 5);
  // the three end on one day, the fourth's ten days later
  levyOf(st, running).due += 10 * DAY;
  st.obligationsDue.sort((x, y) => st.obligations[x].due - st.obligations[y].due || x - y);
  setClock(st, Math.floor(xs[0].due / DAY) * DAY + 0.1);
  const g0 = balance(st, a.holder, b.holder),
    left = () => [o, two, three].reduce((n, q) => n + Obligations.left(q), 0);
  VB['sim/levies'].step(st); // the day's first step alone: a leap of a year would hold the meeting too
  assert.strictEqual(
    st.cases.filter((k) => k.unworked).length,
    3,
    `all three go to the meeting (${JSON.stringify(st.cases)})`,
  );
  const owed = left(),
    n0 = VB.count.fieldsForeclosed,
    l = hearWith(st, v, 5);
  assert.strictEqual(VB.count.fieldsForeclosed - n0, 1, `one field (${l})`);
  assert.deepStrictEqual(
    [o, two, three].map((q) => q.status),
    ['met', 'met', 'met'],
  );
  assert(
    Math.abs(balance(st, a.holder, b.holder) - g0 - (SHARES.perField - owed)) < 1,
    'the worth above them, to the debtor',
  );
  assert(Obligations.isLive(running) && levyOf(st, running), 'the debt whose days still run stands');
  assert(Obligations.isLive(other), "another creditor's stands");
  assert.deepStrictEqual(checkState(st), [], 'invariants joined');
}
{
  // under "land", debts of 80, 80 and 30: a field each for the two of 80 (together they pass a field's worth, and the creditor loses
  // nothing by the joining), the third met with the first
  const { st, a, b, o, v } = defaulted(80);
  setPaid(st, v, 'land');
  const qs = [o, another(st, a, b, 80), another(st, a, b, 30)];
  for (const q of qs) assert.strictEqual(press(st, b.holder, q), true);
  const n0 = VB.count.fieldsForeclosed;
  hearWith(st, v, 5);
  assert.strictEqual(VB.count.fieldsForeclosed - n0, 2, 'two fields');
  assert(qs.every((q) => q.status === 'met'));
  assert.deepStrictEqual(checkState(st), [], 'invariants two fields');
}
for (const pressed of [false, true]) {
  // a day named for the levy's last day: it is worked, and what is left goes to the meeting the next morning, as it does with none
  // named; a case its creditor pressed in between is heard as days unworked
  const { DAY } = VB['sim/rules'],
    { st, a, b, o, v } = defaulted(100);
  press(st, b.holder, o);
  hearWith(st, v, 5);
  const x = levyOf(st, o),
    last = Math.floor(x.due / DAY);
  setClock(st, last * DAY - 1);
  Obligations.setLevy(st, x.id, { named: [{ day: last, pawn: a.holder }] });
  while (st.t <= x.due) Sim.advance(st, 1);
  assert.strictEqual(x.status, 'overdue', 'setup: its year ended with a day named for the last');
  if (pressed) (st.cases || (st.cases = [])).push({ loan: o.id, by: b.holder, since: st.t });
  while (st.t < (last + 1) * DAY + 1) Sim.advance(st, 1);
  assert.strictEqual(x.status, 'lapsed', 'the days left do not stand past the morning after');
  assert(st.cases.length === 1 && st.cases[0].unworked, `one case, for days unworked (${JSON.stringify(st.cases)})`);
  const l = hearWith(st, v, 5);
  assert(/a field passes/.test(l[0]), l[0]);
}
{
  // the owner household dies out: the land it took is its village's, the tenants stay on it
  const { st, a, b, o, v } = defaulted(100);
  setPaid(st, v, 'land');
  press(st, b.holder, o);
  hearWith(st, v, 5);
  for (const m of [...b.members]) VB['sim/lifecycle'].killPawn(st, m);
  Sim.advance(st, 0.1);
  assert(b.dissolved, 'setup: the owner dissolved');
  const t = [...st.titles.values()].find((x) => x.basis === 'vacant');
  assert(t && t.owner.type === 'village' && t.user.id === a.id, 'the village owns it, the tenant works it');
  assert.deepStrictEqual(checkState(st), [], 'invariants owner gone');
}
{
  // a village store's debt is paid in days of work only (Kim, 13 Dec 2026): under "land" no field is taken, days are laid
  const { st, a, b, v } = defaulted(100);
  setPaid(st, v, 'land');
  st.villages[v].alderman = b.holder; // the store's agent, who calls the days
  const id = Obligations.create(st, {
    kind: 'loan',
    debtor: { type: 'household', id: a.id },
    creditor: { type: 'village', id: v },
    enforcer: { type: 'village', id: v },
    owes: { rations: 100 },
    lent: 80,
    due: harvestAfter(st.t),
  });
  const o = st.obligations[id];
  for (let k = 0; k < 2; k++) {
    setClock(st, o.due);
    a.grain = { barley: 0 };
    Obligations.step(st);
  }
  assert.strictEqual(o.status, 'defaulted', 'setup: the store loan defaulted');
  (st.cases || (st.cases = [])).push({ loan: o.id, by: b.holder, since: st.t });
  const n0 = VB.count.fieldsForeclosed || 0;
  hearWith(st, v, 5);
  assert.strictEqual(VB.count.fieldsForeclosed || 0, n0, 'no field taken for a village store');
  assert(![...(st.titles ? st.titles.values() : [])].some((t) => t.basis === 'foreclosed'), 'no foreclosed title');
  assert(levyOf(st, o), 'days of work laid instead');
}
{
  // a debt a meeting refused CASE.writeOff times is written off at the next refusal, booked as goodwill as a debt forgiven (Kim, 13 Dec
  // 2026); the creditor's own year more does not count
  const { st, a, b, o, v } = defaulted(50);
  const ext = () => issue(st, { actor: b.holder, verb: 'extend', target: o.id, args: {}, source: 'planner' });
  assert.strictEqual(ext(), true);
  assert.strictEqual(o.extensions ?? 0, 0, "the creditor's year more is not counted");
  assert(Obligations.isLive(o), 'still owed');
  o.extensions = Enforcement.CASE.writeOff;
  o.status = 'defaulted';
  const g0 = balance(st, b.holder, a.holder),
    w0 = VB.count.debtsWrittenOff;
  (st.cases || (st.cases = [])).push({ loan: o.id, by: b.holder, since: st.t });
  const lines = hearWith(st, v, -5);
  assert(/written off/.test(lines[0]), lines[0]);
  assert(!Obligations.isLive(o), 'written off');
  assert.strictEqual(VB.count.debtsWrittenOff, w0 + 1);
  assert.strictEqual(o.status, 'forgiven', 'given up, as a debt forgiven');
  assert(
    balance(st, b.holder, a.holder) > g0,
    "its worth booked as goodwill, to the creditor's credit with the debtor",
  );
  assert.deepStrictEqual(checkState(st), [], 'invariants written off');
}
console.log('enforcement: ok');
