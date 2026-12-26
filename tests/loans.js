// @suite integration
// Grain loans (VB-312): a household help has gone round for and still short of the harvest borrows, in whole sacks, from the household
// of its village with most to spare; the grain is set aside as the borrower's and fetched, and an obligation is booked (a quarter more by
// default, as lent by the practice), not goodwill; a lender refuses enmity, and a household with no field and a loan unpaid; at the end of
// autumn the debtor repays from its grain above its floor, carried back; unpaid, overdue and due at the next harvest; then defaulted.
// On the small island of tests/lib/probe.js.
const assert = require('assert');
const VB = require('./lib/load.js').loadModules({ patchable: true }),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  { checkState } = require('./lib/invariants.js');
const { setClock } = require('./lib/clock.js'),
  Customs = VB['sim/customs'];
const setPractice = (st, v, c) => {
  for (const [k, o] of Object.entries(c)) st.cenv.settlements[v].practice[Customs.IDX[k]] = Customs.optIndex(k, o);
};
const { borrow, lack, LOAN, harvestAfter } = VB['sim/loans'],
  { payDefaulted } = VB['sim/paying'],
  { seasonOf } = VB['sim/help'];
const { seedReserve, floorOf } = VB['sim/hunger'],
  Obligations = VB['sim/obligations'],
  Stores = VB['sim/stores'];
const { balance } = VB['sim/relations'];
const fresh = () => {
  const st = Sim.seed(island(1), 1, 'founders'); // seed 1 (2 until frost hollows and south slopes went into the normal, 21 Dec 2026: a walker left free with no leg; 3 until frost hollows and south slopes went into the normal, 21 Dec 2026: the repayment was not carried back; 7 until lakes stood at their own level, 20 Dec 2026)
  for (const hh of st.households) VB['sim/projectplans'].dropAll(st, 'household', hh.id);
  for (const hh of st.households) {
    hh.grain = { barley: seedReserve(st, hh) };
    hh.goods.meals = 0;
  }
  for (const v of st.villages) v.grain = { barley: 0 };
  return st;
};
const settle = (st) => {
  for (let s = 0; s < 6 * 48 && st.away.some((j) => j.why === 'fetch' || j.why === 'haul'); s++) Sim.advance(st, 0.5);
};
const loansOf = (st) => Object.values(st.obligations || {}).filter((o) => o.kind === 'loan');
// two households of one village: a borrower and the others, the one with most to spare first
const pair = (st) => {
  const a = st.households.find((h) => !h.dissolved && h.holder !== null);
  const v = st.farmsteads[a.farmstead].village;
  const others = st.households.filter(
    (h) => h !== a && !h.dissolved && h.holder !== null && st.farmsteads[h.farmstead].village === v,
  );
  assert(others.length >= 2, 'setup: two others in the village');
  return { a, b: others[0], c: others[1], v };
};
const rich = (st, hh, n) => {
  hh.grain = { barley: floorOf(st, hh) + spareNeed(st, hh) + n };
};
const spareNeed = (st, hh) => VB['sim/foodneed'].askDaysAt(st) * VB['sim/hunger'].dailyNeed(st, hh);

{
  // the loan: from the one with most to spare, in whole sacks, set aside and fetched; an obligation, no goodwill
  const st = fresh(),
    { a, b, c, v } = pair(st);
  rich(st, b, 37);
  rich(st, c, 500);
  assert(
    Math.abs(VB['sim/spare'].spare(st, c, 'lend') - 500) < 1e-6,
    'a lender spares its grain above its floor and its need to the harvest',
  );
  a.askedIn = seasonOf(st.t); // help has gone round
  const want = lack(st, a),
    c0 = Stores.grainOf(c);
  assert(want >= LOAN.sack && want < 500, `setup: a lacks ${want}`);
  assert.strictEqual(borrow(st, a), true, 'it asks');
  const lent = Math.floor(want / LOAN.sack) * LOAN.sack;
  assert(
    Math.abs(c0 - Stores.grainOf(c) - lent) < 1e-6,
    `the most spare first, in whole sacks: ${c0 - Stores.grainOf(c)} of ${lent}`,
  );
  assert.strictEqual(loansOf(st).length, 1, 'one loan: what is left under a sack is not asked of b');
  const o = loansOf(st)[0];
  assert.deepStrictEqual(
    [o.debtor, o.creditor, o.enforcer, o.lent, o.owes.rations, o.status, o.missed],
    [
      { type: 'household', id: a.id },
      { type: 'household', id: c.id },
      { type: 'village', id: v },
      lent,
      lent * 1.25,
      'open',
      0,
    ],
    'a quarter more, by default',
  );
  assert.strictEqual(o.due, harvestAfter(st.t), 'due when the harvest is threshed');
  assert.strictEqual(balance(st, c.holder, a.holder), 0, 'no goodwill is booked: the debt is explicit');
  assert(
    st.away.some((j) => j.why === 'fetch' && st.pawns[j.pawn].household === a.id),
    "one of the borrower's fetches it",
  );
  settle(st);
  assert(
    a.ledger.some((e) => e.kind === 'loan' && e.n > 0),
    'it came in with the reason loan',
  );
  assert(
    st.record.some((e) => e.kind === 'loan' && e.pawn === a.holder) &&
      st.record.some((e) => e.kind === 'loan' && e.pawn === c.holder),
    "both holders' events",
  );
  assert.strictEqual(borrow(st, a), false, 'once a season');
  assert.deepStrictEqual(checkState(st), [], 'invariants after the loan');

  // the repayment, at the end of autumn: from its grain above its floor, carried back; part, then overdue, then defaulted
  setClock(st, o.due);
  a.grain = { barley: floorOf(st, a) + 20.6 };
  Obligations.step(st);
  assert.deepStrictEqual(
    [o.delivered, o.status, o.missed],
    [20, 'overdue', 1],
    'paid in part from above its floor, and overdue',
  );
  assert(Math.abs(Stores.grainOf(a) - floorOf(st, a) - 0.6) < 1e-6, 'its floor kept');
  assert.strictEqual(o.due, harvestAfter(st.t), 'due again at the next harvest');
  assert(st.obligationsDue.includes(o.id), 'in the due-queue again');
  settle(st);
  assert(
    c.ledger.some((e) => e.kind === 'loan' && e.n > 0),
    'carried back to the lender',
  );
  assert.deepStrictEqual(checkState(st), [], 'invariants overdue');
  setClock(st, o.due - 1); // an hour before it falls due (6:00, the working day's start): the clock's own step at 6:00 takes it
  VB['sim/lying'].decay(st, 48); // the spoiling the jump passed over (Kim, 20 Dec 2026: food and fodder only, by the weather)
  a.grain = { barley: 0 };
  Sim.advance(st, 1);
  assert.strictEqual(o.status, 'defaulted', 'unpaid after the second harvest: defaulted');
  assert(
    st.record.some((e) => e.kind === 'loanDefaulted' && e.pawn === a.holder),
    'the default is told',
  );
  Sim.advance(st, 0.1); // the work due over the days jumped is taken at the next step
  assert.deepStrictEqual(checkState(st), [], 'invariants defaulted');
}
{
  // met at once; as lent under the practice; refusals
  const st = fresh(),
    { a, b, c, v } = pair(st);
  setPractice(st, v, { loans: 'asLent' });
  rich(st, c, 500);
  a.askedIn = seasonOf(st.t);
  borrow(st, a);
  settle(st);
  const o = loansOf(st)[0];
  assert.strictEqual(o.owes.rations, o.lent, 'as lent');
  setClock(st, o.due);
  a.grain = { barley: floorOf(st, a) + 1000 };
  Obligations.step(st);
  settle(st);
  assert.strictEqual(o.status, 'met', 'repaid in full');
  assert(
    st.record.some((e) => e.kind === 'loanRepaid' && e.pawn === a.holder),
    'the repayment is told',
  );
}
{
  // the refusals, weighed directly
  const st = fresh(),
    { a, c } = pair(st),
    { refuses } = VB['sim/loans'];
  assert.strictEqual(refuses(st, c, c.holder, a), null, 'no reason to refuse');
  const f = st.farmsteads[a.farmstead],
    fields = f.fields;
  f.fields = [];
  assert.strictEqual(refuses(st, c, c.holder, a), null, 'no field, but no loan unpaid');
  f.fields = [0];
  Obligations.create(st, {
    kind: 'loan',
    debtor: { type: 'household', id: a.id },
    creditor: { type: 'household', id: c.id },
    owes: { rations: 10 },
    lent: 10,
  });
  assert.strictEqual(refuses(st, c, c.holder, a), null, 'a field, and a loan unpaid');
  f.fields = [];
  assert.strictEqual(refuses(st, c, c.holder, a), 'no field, and a loan unpaid');
  f.fields = fields;
  const { remember, opinionOf } = VB['sim/relations'];
  for (let k = 0; k < 20 && opinionOf(st, c.holder, a.holder) >= LOAN.enmity; k++)
    for (const m of ['hardBargain', 'refusedUs']) remember(st, c.holder, a.holder, m);
  assert(opinionOf(st, c.holder, a.holder) < LOAN.enmity, 'setup: enmity');
  assert.strictEqual(refuses(st, c, c.holder, a), 'enmity', 'enmity refuses');
}
{
  // help has not gone round: no ask this season and above what makes one ask, so no loan (review VB-312, F10)
  const st = fresh(),
    { a, c } = pair(st),
    { HELP } = VB['sim/rules'],
    need = VB['sim/hunger'].dailyNeed(st, a);
  rich(st, c, 500);
  a.grain = { barley: Stores.reserved(st, a, 'grain') + (HELP.askBelow + 2) * need };
  assert(lack(st, a) >= LOAN.sack && a.askedIn === undefined, 'setup: short of the harvest, not asked');
  assert.strictEqual(borrow(st, a), false, 'it does not borrow');
  assert.strictEqual(loansOf(st).length, 0, 'no loan');
}
{
  // a gift carried to it from beyond a day is grain on its way: it lacks less (F2)
  const st = fresh(),
    { a } = pair(st);
  const l0 = lack(st, a);
  st.away.push({ why: 'carry', pawn: -1, gift: { to: a.id, n: 30, parts: {} } });
  assert(Math.abs(l0 - lack(st, a) - 30) < 1e-9, `the carried 30 counted: ${l0} then ${lack(st, a)}`);
  st.away.pop();
}
{
  // the lender is played and answers later: what it lends then is at most what is still lacking (F1)
  const st = fresh(),
    { a, c } = pair(st);
  rich(st, c, 900);
  VB.sim.inhabit(st, c.holder);
  VB.sim.setAuto(st, st.player.pawn, false); // its controller answers (VB-1745; VB-1776: on automatic, its judgement at once)
  a.askedIn = seasonOf(st.t);
  assert.strictEqual(borrow(st, a), true, 'it asks');
  const o = st.offers.find((x) => x.basis === 'loan' && x.to === c.holder);
  assert(o && loansOf(st).length === 0, 'the played lender is asked, and its answer waits');
  a.grain.barley += lack(st, a) - 25; // meanwhile it was given most of what it lacked
  const want = lack(st, a);
  assert.strictEqual(
    VB['sim/commands'].issue(st, {
      actor: c.holder,
      verb: 'answer',
      target: o.id,
      args: { yes: true },
      source: 'player',
    }),
    true,
    'the player says yes',
  );
  const total = loansOf(st).reduce((s, x) => s + x.lent, 0);
  assert(total > 0 && total <= want + 1e-9, `lent ${total} against a lack of ${want}`);
}
{
  // the played debtor, its pawn not planning for it, is not made to repay at the harvest: overdue (F3)
  const st = fresh(),
    { a, c } = pair(st);
  const id = Obligations.create(st, {
      kind: 'loan',
      debtor: { type: 'household', id: a.id },
      creditor: { type: 'household', id: c.id },
      owes: { rations: 20 },
      lent: 16,
      enforcer: { type: 'village', id: st.farmsteads[a.farmstead].village },
    }),
    o = st.obligations[id];
  VB.sim.inhabit(st, a.holder);
  VB.sim.setAuto(st, st.player.pawn, false); // its controller (VB-1745)
  setClock(st, o.due);
  a.grain = { barley: floorOf(st, a) + 100 };
  const g0 = Stores.grainOf(a);
  Obligations.step(st);
  assert.deepStrictEqual(
    [o.delivered, o.status, Stores.grainOf(a)],
    [0, 'overdue', g0],
    'nothing repaid without its choice; overdue',
  );
}
// grain left lying (a loan's or a gift's) taken up and laid down again on the road keeps its crops (sim/lying lay; seed 3 crashed on it)
{
  const st = fresh(),
    a = st.households.find((h) => !h.dissolved && h.holder !== null),
    tile = st.farmsteads[a.farmstead].house;
  const l = VB['sim/lying'].lay(
    st,
    { load: 12 },
    { owner: { type: 'household', id: a.id }, site: tile, parts: { barley: 9, rye: 3 } },
    'leftGrain',
    tile,
    0,
    0,
  );
  assert.deepStrictEqual(l.of.parts, { barley: 9, rye: 3 }, 'laid down with its crops');
}
// a seed loan before sowing (VB-1973; Kim, 28 Nov): a household short of seed for its fields to be sown asks, in the season before the
// window, as a grain loan; what is lent is kept as seed (the meal does not eat it), sown first, freed at the window's close; repaid
// at the end of autumn as a grain loan is
{
  const { borrowSeed, seedShort, windowOf } = VB['sim/loans'],
    H = VB['sim/hunger'],
    { CROPS } = VB['sim/crops'],
    { DAY, YEAR } = VB['sim/rules'];
  const farms = () => {
    // populous: its households hold fields to be sown
    const st = Sim.seed(island(1), 1, 'populous'); // seed 1 (2 until the natural landmarks, 22 Dec 2026: no mate in its village; 1 until frost hollows and south slopes went into the normal, 21 Dec 2026: no household sowed barley alone; 7 until walking read the terrain's layers, 17 Dec 2026)
    for (const hh of st.households) VB['sim/projectplans'].dropAll(st, 'household', hh.id);
    for (const hh of st.households) {
      hh.grain = { barley: seedReserve(st, hh) };
      hh.goods.meals = 0;
    }
    for (const v of st.villages) v.grain = { barley: 0 };
    setClock(st, windowOf(st.t, CROPS.barley.sow).from + YEAR + DAY + 8); // the winter before the next spring sowing, at 8:00 (sim/rules setsOut)
    return st;
  };
  const st = farms(),
    w = windowOf(st.t, CROPS.barley.sow);
  // a household whose fields are all to be sown with barley, and another of its village (since lakes stood at their own level, 20 Dec
  // 2026, the first household also sows peas, which the lender holds none of)
  const fits = (h, s = st) =>
    s.farmsteads[h.farmstead].fields.every((fd) => !VB['sim/landyear'].isOpen(fd) || H.sownNext(fd) === 'barley');
  const live = st.households.filter((h) => !h.dissolved && h.holder !== null),
    mate = (h) =>
      live.find((x) => x !== h && st.farmsteads[x.farmstead].village === st.farmsteads[h.farmstead].village),
    a = live.find((h) => fits(h) && mate(h)),
    c = mate(a);
  rich(st, c, 500);
  c.grain.rye = c.grain.barley;
  const take0 = Stores.take,
    lentOf = {}; // the lender holds as much rye as barley: the seed lent is the crop short (VB-2045)
  a.grain = { barley: 0 }; // it ate its seed in a failed year
  const short = seedShort(st, a);
  assert(
    short.n >= H.seedNeed(st, a, 'barley') - 1e-9 && short.n > 0 && short.until >= w.end,
    `setup: short ${JSON.stringify(short)}`,
  );
  const r0 = Stores.reserved(st, a, 'grain');
  Stores.take = (st_, h, good, n, why, ...r) => {
    // what the lender gave for the loan, by good
    const got = take0(st_, h, good, n, why, ...r);
    if (why && why.kind === 'loan' && h === c) lentOf[good] = (lentOf[good] || 0) + got;
    return got;
  };
  assert.strictEqual(borrowSeed(st, a), true, 'it asks a seed loan');
  Stores.take = take0;
  assert.strictEqual(borrowSeed(st, a), false, 'once a season');
  const o = loansOf(st).find((x) => x.debtor.id === a.id),
    lent = Math.ceil(short.n / LOAN.sack - 1e-9) * LOAN.sack;
  assert(
    o && o.lent === lent && o.due === harvestAfter(st.t),
    `lent ${o && o.lent} of ${lent}, repaid at the end of autumn as a grain loan`,
  );
  assert.deepStrictEqual(a.seedLent, { lent, sown: 0, until: short.until }, 'kept as seed for the sowing');
  settle(st);
  assert(Stores.grainOf(a) >= lent - 1e-6, `it came in: ${Stores.grainOf(a)} of ${lent}`);
  assert(
    // barley for its barley short (a household that also sows peas is short of those too, which the lender, holding none, gives as
    // grain of its own proportion)
    lentOf['grain/barley'] >= Math.ceil(short.by.barley) - 1e-6 && !lentOf['grain/rye'],
    `the lender gave barley, the crop short: ${JSON.stringify(lentOf)}`,
  );
  assert.deepStrictEqual(checkState(st), [], 'invariants with a seed loan held');
  // the meal does not eat it: the household goes hungry, its seed whole
  a.grain = { barley: lent };
  a.goods.meals = 0;
  a.goods.flour = 0;
  a.larder = [];
  a.fresh = []; // what help brought meanwhile eaten
  assert(lent <= Stores.reserved(st, a, 'grain') + 1e-9, 'setup: all of it seed');
  const g0 = Stores.grainOf(a),
    d0 = a.hungryDays;
  H.feedHousehold(st, a);
  assert(
    Stores.grainOf(a) >= Math.min(g0, lent) - 1e-6 && a.hungryDays === d0 + 1,
    `the lent seed is not eaten: ${g0} to ${Stores.grainOf(a)}`,
  );
  assert.strictEqual(VB['sim/pot'].cookable(st, a, 10), Stores.grainOf(a) > lent + 1e-9, 'nor cooked');
  // sown first; at the window's close the rest is freed
  VB['sim/events'].emit(st, 'seedSown', { hh: a, n: CROPS.barley.seed }); // a field sown (sim/fieldwork)
  assert.strictEqual(a.seedLent.sown, Math.min(lent, CROPS.barley.seed), 'sown from the loan');
  setClock(st, a.seedLent.until);
  st.pawns[a.members[0]].health = VB['sim/rules'].HEALTH.seedBelow - 1; // seed is eaten only when someone is starving (Kim, 8 Dec)
  assert.strictEqual(VB['sim/pot'].cookable(st, a, 10), true, 'its window closed, it is grain the cook may reach');
  VB.runReviewStages(st, {
    plan: st.plans.households.get(a.id),
    c: VB['sim/rules'].cal(st.t),
    why: 'day',
  });
  assert.strictEqual(a.seedLent, undefined, 'freed at its review');
  assert(r0 > 0, 'setup: a reserved seed');
  // a household with its seed asks nothing
  const st2 = farms(),
    b2 = st2.households.find((h) => !h.dissolved && h.holder !== null && fits(h, st2));
  b2.grain = { barley: Stores.reserved(st2, b2, 'grain') + 50 };
  assert.strictEqual(seedShort(st2, b2).n, 0, 'nothing short');
  assert.strictEqual(borrowSeed(st2, b2), false, 'no seed loan');
}
{
  // a repayment carried to the village store and cut off on its way lies for the store's hands, not back in the debtor's (VB-1732)
  const Gifts = VB['sim/gifts'],
    { TRAVEL } = VB['sim/rules'],
    lyingFor = (st, type, id) =>
      (st.lying || []).filter((l) => l.owner.type === type && l.owner.id === id).reduce((n, l) => n + l.n, 0);
  for (const when of ['at home', 'with a load']) {
    const st = fresh(),
      { a, v } = pair(st),
      n = TRAVEL.load * 2 + 10;
    a.grain = { barley: n + 100 };
    const g0 = Stores.grainOf(a);
    assert.strictEqual(Gifts.setAside(st, a, st.villages[v], n), true, `setup: set aside (${when})`);
    const j = st.away.find((x) => x.why === 'haul' && x.gift && x.gift.loan);
    assert(j, `setup: a hauler sets out (${when})`);
    if (when === 'with a load') {
      for (let s = 0; s < 6 * 48 && !(j.gift.held > 0); s++) Sim.advance(st, 0.5);
      assert(j.gift && j.gift.held > 0, 'setup: the hauler holds a load');
    }
    // the loads already brought in are the store's to lend at once (a hungry household may ask for them meanwhile), so with a load the
    // test is that the load in hand falls for the village; at home, that all of it is the village's
    const held = j.gift.held,
      left = j.gift.stops.reduce((n, x) => n + x.left, 0), // what it has yet to fetch lies for the village too (seen 20 Dec 2026)
      lay0 = lyingFor(st, 'village', v);
    VB['sim/lifecycle'].killPawn(st, j.pawn, 'killed');
    // what is the debtor's again, in its store or lying for it, is at most what it kept (the hauler's meal pack lies for it too)
    const back = Stores.grainOf(a) + lyingFor(st, 'household', a.id);
    assert(back <= g0 - n + 1e-6, `the debtor is not given it back (${when}): ${back} of ${g0 - n}`);
    if (when === 'with a load')
      assert(
        Math.abs(lyingFor(st, 'village', v) - lay0 - held - left) < 1e-6,
        `the load in hand and the rest lie for the village: ${lyingFor(st, 'village', v) - lay0} of ${held} + ${left}`,
      );
    else
      assert(
        Math.abs(lyingFor(st, 'village', v) + Stores.grainOf(st.villages[v]) - n) < 1e-6,
        `all of it lies for the village or is in its store (${when}): ${lyingFor(st, 'village', v)}`,
      );
    checkState(st);
  }
}
{
  // the village's store lends through its alderman (VB-1364, VB-673): he answers the ask and hands the grain out; the creditor is the
  // village, and no goodwill is booked between him and the borrower (the debt is explicit); with the office vacant the store lends nothing
  for (const vacant of [false, true]) {
    const st = fresh(),
      { b: a, v } = pair(st), // the first household is the alderman's: another borrows
      vil = st.villages[v];
    const al = vil.alderman;
    assert(al !== null && al !== undefined && al !== a.holder, 'setup: the village has an alderman, not the borrower');
    if (vacant) vil.alderman = null; // lint-allow: owner a test's vacancy
    vil.grain = { barley: 500 };
    a.askedIn = seasonOf(st.t);
    const want = lack(st, a);
    assert(want >= LOAN.sack && want < 500, `setup: a lacks ${want}`);
    assert.strictEqual(borrow(st, a), true, 'it asks');
    const L = loansOf(st);
    if (vacant) {
      assert.strictEqual(L.length, 0, 'no alderman: the store lends nothing');
      continue;
    }
    assert.strictEqual(L.length, 1, 'one loan, from the store');
    assert.deepStrictEqual(L[0].creditor, { type: 'village', id: v }, "the village's store is the creditor");
    assert(
      st.record.some((e) => e.kind === 'loan' && e.pawn === al),
      'the alderman lent it (his event)',
    );
    assert.strictEqual(balance(st, al, a.holder), 0, 'no goodwill is booked between him and the borrower');
    assert(Stores.grainOf(vil) < 500, 'the grain left the store');
    assert.deepStrictEqual(checkState(st), [], 'invariants after a store loan');
  }
}
{
  // a debt defaulted is still paid down from spare grain once a year after the harvest, in part, oldest first (Kim, 14 Dec 2026); the
  // played holder is not made to pay; a debt so met ends its case
  for (const played of [false, true]) {
    const st = fresh(),
      { a, c } = pair(st);
    rich(st, c, 500);
    a.askedIn = seasonOf(st.t);
    borrow(st, a);
    settle(st);
    const o = loansOf(st)[0];
    for (let k = 0; k < 2; k++) {
      setClock(st, o.due);
      a.grain = { barley: 0 };
      Obligations.step(st);
    }
    assert.strictEqual(o.status, 'defaulted', 'setup: defaulted');
    st.cases = [{ loan: o.id, by: c.holder, since: st.t }]; // pressed, waiting for the meeting
    if (played) Sim.setAuto(st, a.holder, false);
    const owed = Obligations.left(o);
    a.grain = { barley: floorOf(st, a) + 10.5 };
    if (!played) {
      // owed to the village's store, and nobody free to bring it: tried again at the next review, not next year
      const to = o.creditor;
      o.creditor = { type: 'village', id: st.farmsteads[a.farmstead].village }; // lint-allow: owner a test's write
      const out = a.members.map((id) => st.agents[id]).filter((x) => x.away === undefined);
      for (const x of out) x.away = -1; // lint-allow: owner a test's write: all its people out
      assert.strictEqual(payDefaulted(st, a), false, 'nobody to bring it');
      for (const x of out) x.away = undefined; // lint-allow: owner a test's write
      assert.strictEqual(Obligations.left(o), owed, 'nothing paid yet');
      o.creditor = to; // lint-allow: owner a test's write
    }
    assert.strictEqual(payDefaulted(st, a), !played, 'paid down at the first review after the harvest');
    if (played) {
      assert.strictEqual(Obligations.left(o), owed, 'the played holder repays by the verb, as it chooses');
      assert.strictEqual(o.withheld, true, 'with grain to spare it withheld it');
      const E = VB['sim/enforcement'];
      E.extendLoan(st, o, true);
      assert.strictEqual(
        o.extensions ?? 0,
        0,
        'a refusal at the meeting does not count toward the write-off: it withheld',
      );
      setClock(st, o.due);
      a.grain = { barley: 0 };
      Obligations.step(st);
      assert.strictEqual(o.withheld, undefined, 'unable to pay at the next harvest: not withheld');
      E.extendLoan(st, o, true);
      assert.strictEqual(o.extensions, 1, 'now a refusal counts');
      continue;
    }
    assert.strictEqual(Obligations.left(o), owed - 10, 'in part: what is above its floor, whole rations');
    assert.strictEqual(o.status, 'defaulted', 'still defaulted, still owed');
    assert.strictEqual(payDefaulted(st, a), false, 'once a year');
    setClock(st, harvestAfter(st.t));
    a.grain = { barley: floorOf(st, a) + 1000 };
    assert.strictEqual(payDefaulted(st, a), true, 'the next harvest');
    assert.strictEqual(o.status, 'met', 'met in full');
    assert(!st.cases.some((x) => x.loan === o.id), 'its case dropped');
    Sim.advance(st, 0.1);
    assert.deepStrictEqual(checkState(st), [], 'invariants after a debt paid down');
  }
}
{
  // offered to a household of another village, a loan is repaid by that village's custom: the list says what is booked
  const st = fresh(),
    { loanChances } = VB['sim/loans'],
    a = st.households.find((h) => !h.dissolved && h.holder !== null),
    va = st.farmsteads[a.farmstead].village;
  setPractice(st, va, { loans: 'quarter' });
  for (const v of st.villages) if (v.id !== va) setPractice(st, v.id, { loans: 'asLent' });
  rich(st, a, 500);
  for (const h of st.households) if (h !== a) h.grain = { barley: 0 };
  const there = loanChances(st, a, 'lend', 99).filter((x) => x.good === 'grain'),
    far = there.filter((x) => st.farmsteads[st.households[x.hh].farmstead].village !== va),
    near = there.filter((x) => !far.includes(x));
  assert(far.length && near.length, `both to lend to (${far.length}, ${near.length})`);
  assert(far.every((x) => x.back === x.n) && near.every((x) => x.back === x.n * 1.25), 'each by its own village');
}
console.log('loans ok');
