// @suite fast
// Tenancies over time (VB-317; design.md, Land and rights: Tenancy): a tenancy made by foreclosure passes with its household at the
// handover unless the owner's holder thinks ill of the heir; refused, or its household gone, it ends at the moving round, the field going
// back to its owner or let to a household with hands to spare; a farm left vacant is let by its owner as an empty farm is claimed, and
// its first claimant has a home to marry onto. On a tiny state: one village of three farms, a debt foreclosed by hand.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js'),
  { setClock } = require('./lib/clock.js');
const Obligations = VB['sim/obligations'],
  Enforcement = VB['sim/enforcement'],
  Tenancy = VB['sim/tenancy'],
  FC = VB['sim/farmclaims'],
  C = VB['sim/customs'];
const { issue } = VB['sim/commands'],
  { harvestAfter } = VB['sim/loans'],
  { membersOf } = VB['sim/records'],
  { opinionOf, remember } = VB['sim/relations'],
  { killPawn } = VB['sim/lifecycle'];
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));

// A loan of `owes` from household b to a, defaulted, pressed and upheld under "land": a field (or the farm) foreclosed.
function foreclosed(st, a, b, owes = 100) {
  const v = st.farmsteads[a.farmstead].village;
  st.cenv.settlements[v].practice[C.IDX.debtsPaid] = C.optIndex('debtsPaid', 'land');
  const id = Obligations.create(st, {
    kind: 'loan',
    debtor: { type: 'household', id: a.id },
    creditor: { type: 'household', id: b.id },
    enforcer: { type: 'village', id: v },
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
  issue(st, { actor: b.holder, verb: 'press', target: o.id, args: {}, source: 'planner' });
  const was = Enforcement.CASE.base;
  Enforcement.CASE.base = 5;
  try {
    Enforcement.hear(st, st.cenv.settlements[v], membersOf(st, v));
  } finally {
    Enforcement.CASE.base = was;
  }
  assert.strictEqual(o.status, 'met', 'setup: foreclosed');
}
function setup() {
  const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
  st.makeFields = false;
  Sim.advance(st, 1);
  const [a, b] = st.households.filter((h) => !h.dissolved && h.holder !== null);
  return { st, a, b };
}
const fieldTitle = (st) => [...st.titles].find(([, t]) => t.basis === 'foreclosed' && t.kind === 'field');
// a's opinion of b pushed below 0 by grievances
function sour(st, a, b) {
  for (const k of ['claim', 'border', 'tookField']) remember(st, a, b, k);
  assert(opinionOf(st, a, b) < 0, `setup: opinion ${opinionOf(st, a, b)} below 0`);
}
const heirOf = (st, hh) =>
  hh.members.find((id) => id !== hh.holder && st.pawns[id].alive && st.pawns[id].age >= 14) ??
  hh.members.find((id) => id !== hh.holder && st.pawns[id].alive);

{
  // the handover: the owner agrees, and the tenancy passes with the household
  const { st, a, b } = setup();
  foreclosed(st, a, b);
  const [key, t] = fieldTitle(st),
    heir = heirOf(st, a);
  assert(heir !== undefined, 'setup: the tenant household has an heir');
  const n0 = VB.count.tenanciesPassed;
  VB['sim/heirs'].transfer(st, a, heir, 'retirement');
  VB['sim/heirs'].refreshRoles(st); // the role cache, as the day's step reads it
  assert.strictEqual(VB.count.tenanciesPassed, n0 + (opinionOf(st, b.holder, heir) < 0 ? 0 : 1), 'passed on');
  assert(!st.tenancyEnds?.get(key) && st.titles.get(key).user.id === a.id, 'the tenancy runs on');
  assert.deepStrictEqual(checkState(st), [], 'invariants passed');
}
{
  // refused at the handover: the field ends at the moving round, back to its owner or let
  const { st, a, b } = setup();
  foreclosed(st, a, b);
  const [key, t] = fieldTitle(st),
    heir = heirOf(st, a),
    from = st.farmsteads[a.farmstead];
  sour(st, b.holder, heir);
  VB['sim/heirs'].transfer(st, a, heir, 'retirement');
  VB['sim/heirs'].refreshRoles(st); // the role cache, as the day's step reads it
  assert.strictEqual(st.tenancyEnds?.get(key), 'refused', 'refused: to end at the round');
  assert.deepStrictEqual(checkState(st), [], 'invariants refused');
  const e0 = VB.count.tenanciesEnded;
  Tenancy.endTenancies(st);
  assert.strictEqual(VB.count.tenanciesEnded, e0 + 1, 'ended');
  assert(!from.fields.some((fd) => fd.tile === key), 'the field has left the tenant farm');
  const now = st.titles.get(key);
  if (now) {
    assert(now.user.id !== a.id && now.owner.id === b.id && !st.tenancyEnds?.get(key), 'let to another household');
    assert(st.farmsteads[st.households[now.user.id].farmstead].fields.some((fd) => fd.tile === key));
  } else
    assert(
      st.farmsteads[b.farmstead].fields.some((fd) => fd.tile === key),
      "the owner's own field again",
    );
  assert.deepStrictEqual(checkState(st), [], 'invariants field ended');
}
{
  // the tenant household dies out: its farm, foreclosed whole, stands vacant and is let by its owner to a landless adult of its village
  const { st, a, b } = setup();
  const f = st.farmsteads[a.farmstead];
  for (let k = 0; k < f.fields.length; k++) foreclosed(st, a, b, 80);
  const farm = st.titles.get(f.house);
  assert(
    farm && farm.kind === 'farm' && farm.user.id === a.id,
    'setup: the farm foreclosed, the old family its tenant',
  );
  for (const m of [...a.members]) killPawn(st, m);
  Sim.advance(st, 0.1);
  assert(a.dissolved && f.household === null, 'setup: the tenants are gone');
  const n = f.fields.length;
  Tenancy.endTenancies(st);
  assert.strictEqual(st.tenancyEnds?.get(f.house), 'vacant', 'a vacant tenancy');
  assert.strictEqual(f.fields.length, n, 'its fields stay with the vacant farm (review F1)');
  assert.strictEqual(FC.lettorOf(st, f), b, 'its owner lets it');
  assert.deepStrictEqual(checkState(st), [], 'invariants vacant');
  // a landless adult of the village: the first claimant of the vacant farm, and with a home to marry onto
  const id = FC.claimants(
    st,
    f,
    st.pawns.filter((p) => p.alive && FC.barred(st, p.id) === null && p.household !== b.id).map((p) => p.id),
  )[0];
  assert(id !== undefined, 'setup: a landless adult of the village');
  assert(FC.claimable(st, f), 'claimable');
  assert.deepStrictEqual(FC.claimants(st, f, [id]), [id], 'its claimant');
  assert(Tenancy.firstTenants(st).has(id), 'first in line: a home under "with the land"');
  assert.strictEqual(VB['sim/matching'].matchRules(st).place(id), st.pawns[id].household, 'a place to marry');
  // let to whoever moves in: the farm's household is its tenant
  const l0 = VB.count.tenanciesLet;
  FC.startClaim(st, f, id);
  FC.moveIn(st, f);
  assert(f.household !== null, 'moved in');
  assert.strictEqual(f.fields.length, n, 'let with its fields');
  assert(
    f.fields.every((fd) => st.owner[fd.tile] === f.household + 1),
    'the new household works all of them',
  );
  assert.strictEqual(VB.count.tenanciesLet, l0 + 1, 'let again');
  assert(
    farm.user.id === f.household && farm.owner.id === b.id && !st.tenancyEnds?.get(f.house),
    'the new household its tenant',
  );
  assert.deepStrictEqual(checkState(st), [], 'invariants let');
}
{
  // nobody lives on the farm, its people with the kin who hold it in trust (Kim, 25 Dec 2026): no rent is laid, the tenancy ends, the
  // heir keeps no claim on the farm, and the household's debts go with its people
  const emptied = (n) => {
    const s = setup(),
      { st, a, b } = s,
      f = st.farmsteads[a.farmstead],
      c = st.households.find((h) => !h.dissolved && h.holder !== null && h.id !== a.id && h.id !== b.id);
    for (let k = 0; k < (n ?? f.fields.length); k++) foreclosed(st, a, b, 80);
    const laid = () => {
      const was = VB.count.rentsLaid;
      VB['sim/heirland'].layRents(st);
      return VB.count.rentsLaid - was;
    };
    assert(laid() > 0, 'setup: lived on, the holding owes its rent');
    VB['sim/trust'].holdInTrust(st, a, 'cannot keep it alone', null, c.id);
    VB['sim/heirs'].refreshRoles(st);
    assert.strictEqual(laid(), 0, 'empty, it owes none');
    return { ...s, c, f };
  };
  const { st, a, b, c, f } = emptied(),
    rent = Obligations.due(st, { type: 'household', id: a.id }, 'debtor', 'rent')[0],
    n = f.fields.length;
  Tenancy.endTenancies(st);
  assert(a.dissolved && f.household === null, 'the tenant household is over');
  assert.strictEqual(FC.lettorOf(st, f), b, 'its owner may let the farm');
  assert.strictEqual(f.fields.length, n, 'with its fields');
  assert(!FC.birthrightOn(st, f), 'the old family has no claim on it');
  assert.deepStrictEqual([rent.debtor.id, Obligations.isLive(rent)], [c.id, true], 'what it owed goes with its people');
  assert.deepStrictEqual(checkState(st), [], 'invariants emptied farm');
  // one field of its own farm let to it: the field goes back, and the farm stays the heir's, in trust
  const one = emptied(1);
  Tenancy.endTenancies(one.st);
  assert(!one.a.dissolved && one.f.household === one.a.id, 'its own farm stays its own');
  const [t] = [...one.st.titles.values()].filter((x) => x.basis === 'foreclosed');
  assert(!t || t.user.id !== one.a.id, 'the field is its tenant no longer');
  assert.deepStrictEqual(checkState(one.st), [], 'invariants emptied field');
}
{
  // a farm foreclosed whole, refused at the handover: its household leaves it, the farm vacant with all its fields (review F1)
  const { st, a, b } = setup();
  const f = st.farmsteads[a.farmstead];
  for (let k = 0; k < f.fields.length; k++) foreclosed(st, a, b, 80);
  const n = f.fields.length,
    heir = heirOf(st, a);
  sour(st, b.holder, heir);
  VB['sim/heirs'].transfer(st, a, heir, 'retirement');
  VB['sim/heirs'].refreshRoles(st);
  assert.strictEqual(st.tenancyEnds?.get(f.house), 'refused', 'the farm refused');
  Tenancy.endTenancies(st);
  assert.strictEqual(f.fields.length, n, 'no field taken off it');
  if (f.household === null) assert.strictEqual(st.tenancyEnds.get(f.house), 'vacant', 'left vacant');
  else assert(!st.tenancyEnds.get(f.house), 'nobody could take its people in: it stays on');
  assert.deepStrictEqual(checkState(st), [], 'invariants refused farm');
}
{
  // the owner has lost its own farm to a third household: the field that comes back to it is its own, not its landlord's
  const { st, a, b } = setup();
  foreclosed(st, a, b);
  const [key] = fieldTitle(st),
    Own = VB['sim/ownership'],
    c = st.households.find((h) => !h.dissolved && h.id !== a.id && h.id !== b.id),
    g = st.farmsteads[b.farmstead];
  Own.transfer(st, g.house, 'own', { type: 'household', id: c.id }, 'foreclosed', 'a test');
  st.tenancyEnds = new Map([[key, 'refused']]);
  g.fields.length = 0; // a hand to spare
  Tenancy.endTenancies(st);
  assert(
    g.fields.some((x) => x.tile === key),
    'the field is worked by its owner',
  );
  assert.deepStrictEqual(Own.ownerOf(st, key), { type: 'household', id: b.id }, 'and is its own');
  assert.deepStrictEqual(
    Own.ownerOf(st, g.house),
    { type: 'household', id: c.id },
    'its farm the other household still owns',
  );
}
{
  // a foreclosed field gone back to the land while its tenants are gone ends its title (VB-2118: the round's endField threw on it)
  const { st, a, b } = setup();
  foreclosed(st, a, b);
  const [key] = fieldTitle(st),
    from = st.farmsteads[a.farmstead],
    fd = from.fields.find((x) => x.tile === key);
  // letting it go ends its title
  VB['sim/fields'].letGo(st, from, fd, VB['sim/rules'].cal(st.t));
  assert(!from.fields.includes(fd) && !st.titles.has(key), 'let go: the field and its title are gone');
  assert.deepStrictEqual(checkState(st), [], 'invariants let go');
  // an older save that kept such a title: the round ends it, the tile its village's
  from.fields.push(fd);
  foreclosed(st, a, b);
  const [key2, t2] = fieldTitle(st);
  from.fields.splice(
    from.fields.findIndex((x) => x.tile === key2),
    1,
  );
  t2.user = { type: 'household', id: 9999 }; // its tenants gone
  Tenancy.endTenancies(st);
  assert(!st.titles.has(key2), 'the orphan title ended at the round');
  assert.strictEqual(VB['sim/ownership'].ownerOf(st, key2).type, 'village', "the tile its village's");
}
{
  // a rent owed to a village (its store's loan foreclosed) is paid at the round as a household's is: hauled to the green (before, the
  // round paid only households, and such a rent always defaulted and was pressed, year on year)
  const { st, a } = setup();
  const v = st.farmsteads[a.farmstead].village,
    floor = VB['sim/hunger'].floorOf(st, a);
  const id = Obligations.create(st, {
    kind: 'rent',
    debtor: { type: 'household', id: a.id },
    creditor: { type: 'village', id: v },
    owes: { rations: 10 },
  });
  a.grain = { barley: floor + 50 };
  VB['sim/paying'].payDues(st);
  assert.strictEqual(st.obligations[id].status, 'met', `the village's rent paid (${st.obligations[id].status})`);
}
// ---- the lease and the rent forgiven (Kim, 7 Dec 2026: 6-year leases renewed as a Decision; the owner may forgive the avrad) ----
const Decisions = VB['sim/decisions'],
  choose = (st, by, key, args) => issue(st, { actor: by, verb: 'choose', args: { key, args }, source: 'planner' }),
  offered = (st, by, key) => Decisions.decisionsOf(st, by).filter((c) => c.key === key);
{
  // the lease runs 6 years: before, nothing to decide; after, renew (the avrad set anew, 6 years more) or give notice
  const { st, a, b } = setup();
  foreclosed(st, a, b);
  const [key, t] = fieldTitle(st);
  assert.strictEqual(offered(st, b.holder, 'renewLease').length, 0, 'the lease still runs');
  setClock(st, t.since + Tenancy.LEASE.years * Sim.YEAR + 1);
  const [r] = offered(st, b.holder, 'renewLease');
  assert(r && r.args.key === key && r.band === 'ready', 'renew offered as the lease runs out');
  assert.strictEqual(offered(st, b.holder, 'endLease').length, 1, 'notice offered beside it');
  assert.strictEqual(offered(st, a.holder, 'renewLease').length, 0, "not the tenant's to decide");
  assert.strictEqual(choose(st, b.holder, 'renewLease', { key }), true);
  assert.strictEqual(st.titles.get(key).since, st.t, 'renewed from now');
  assert.strictEqual(
    st.titles.get(key).rent,
    VB['sim/soil'].avradOf(
      st,
      st.farmsteads[t.farm].fields.filter((fd) => fd.tile === key),
    ),
  );
  assert.strictEqual(offered(st, b.holder, 'renewLease').length, 0, 'nothing to decide for 6 years more');
  assert.deepStrictEqual(checkState(st), [], 'invariants renewed');
  // 6 years on: notice; the field goes back to its owner at the moving round
  setClock(st, st.t + Tenancy.LEASE.years * Sim.YEAR + 1);
  assert.strictEqual(choose(st, b.holder, 'endLease', { key }), true);
  assert.strictEqual(offered(st, b.holder, 'renewLease').length, 0, 'notice given: nothing more to decide');
  Tenancy.endTenancies(st);
  assert(!st.titles.has(key) || st.titles.get(key).user.id !== a.id, 'the tenancy ended at the round');
  assert.deepStrictEqual(checkState(st), [], 'invariants notice');
}
{
  // the rent unpaid at the rent day: its owner may forgive it, booked as goodwill
  const { st, a, b } = setup();
  foreclosed(st, a, b);
  VB['sim/heirland'].layRents(st);
  a.grain = { barley: 0 };
  VB['sim/paying'].payDues(st);
  const [c] = offered(st, b.holder, 'forgiveRent');
  assert(c && c.band === 'ready', 'forgiving offered: the tenant could not pay');
  const o = st.obligations[c.args.rent],
    g0 = VB['sim/relations'].balance(st, b.holder, a.holder);
  assert.strictEqual(choose(st, b.holder, 'forgiveRent', c.args), true);
  assert.strictEqual(o.status, 'forgiven');
  assert(VB['sim/relations'].balance(st, b.holder, a.holder) > g0, 'booked as goodwill');
  assert.strictEqual(offered(st, b.holder, 'forgiveRent').length, 0, 'nothing more to forgive');
  // a head not played forgives a tenant short of grain whom it thinks well of, at its season review
  VB['sim/heirland'].layRents(st);
  VB['sim/paying'].payDues(st);
  remember(st, b.holder, a.holder, 'worked');
  const w = VB['sim/decisions'].kindOf('forgiveRent').weigh(st, b.holder, offered(st, b.holder, 'forgiveRent')[0].args);
  assert(w > 0.3, `weighed ${w}: the tenant is short`);
  assert.deepStrictEqual(checkState(st), [], 'invariants forgiven');
}
console.log('tenancy: ok');
