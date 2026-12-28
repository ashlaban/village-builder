// @suite integration
// VB-302: the fair. At a gathering, each household's dealer carries its margin as a load (packed from the store through sim/stores, a back
// load less room for what it takes) and swaps it in whole quanta with the dealers it meets there: an offer on the basis `swap`, weighed by
// need and a deal's allowance (goodwill and opinion: near zero between strangers), settled by the verb `swap`, the residual in customary
// worth booked between the two who dealt. The fair's log line counts the deals, what changed hands, those that failed for want of change
// and the hard bargains; the dealers carry what they hold home, and the goods are conserved.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const Gt = VB['sim/gathering'],
  F = VB['sim/fair'],
  Stores = VB['sim/stores'],
  Rules = VB['sim/registry'],
  { issue } = VB['sim/commands'];
const { DAY, WORK, TRAVEL } = VB['sim/rules'],
  { balance } = VB['sim/relations'];
VB['sim/foodbuy'].FOODBUY.least = Infinity; // a still world: nobody fetches grain from a neighbour before the fair (tests/foodbuy.js)
const issues = (st) => checkState(st).filter((x) => /fair|gathering|away/.test(x));

// four villages of two farms in a row, as tests/going.js: the grain villages (0 and 2) hold far beyond two years' need, the others little
// grain and tar and hides to spare
const XS = [4, 30, 56, 82];
const st = tinyState(
  tinyWorld(Array(12).fill('.'.repeat(110)), { seed: 7 }),
  XS.map((x) => ({ at: [x, 5], farms: 2, sizes: [6, 5] })),
  { seed: 9 },
);
const start = Gt.whenHeld(st, 0, 1)[0],
  end = start + 3 * DAY;
Sim.advance(st, start - 2 * DAY - st.t);
const hhOf = (v) => st.villages[v].farmsteads.map((f) => st.households[st.farmsteads[f].household]);
for (let v = 0; v < 4; v++)
  for (const hh of hhOf(v)) {
    // a harvest still standing in stooks would come in before the fair, and a tar village would have grain to bring
    for (const fd of st.farmsteads[hh.farmstead].fields) if (fd.stage === 'stooks') fd.stage = 'stubble'; // lint-allow: owner a test's write
    if (v % 2) hh.grain = { barley: 180 }; // a tar village short of grain: 240 in all, as before ECON.startGrain 270
    Stores.put(st, hh, 'grain', v % 2 ? 60 : 900, { kind: 'harvest' }, { barley: v % 2 ? 60 : 900 });
    if (v % 2) {
      Stores.put(st, hh, 'tar', 3, { kind: 'harvest' });
      Stores.put(st, hh, 'hide', 2, { kind: 'harvest' });
    }
  }
const before = new Map(st.households.map((hh) => [hh.id, [Stores.grainOf(hh), hh.goods.tar || 0, hh.goods.hide || 0]]));

// the day before: each household's dealer has packed its margin, within a back load less a sack's room, through the stores
Sim.advance(st, start - DAY + WORK[0] + 13 - st.t);
assert.ok(st.fair && st.fair.loads.length >= 6, `${st.fair && st.fair.loads.length} dealers loaded`);
const dealers = st.fair.loads.slice();
const eve = JSON.stringify(Sim.save(st)); // VB-1776's twins, below
for (const id of dealers) {
  const l = st.pawns[id].load,
    hh = st.households[l.household];
  assert.strictEqual(st.pawns[id].household, hh.id, "a dealer carries its own household's goods");
  // the first of its goers to take its pack (the head most often; another of age when the head sets out later)
  assert.ok(hh.gathering.go.includes(id) && VB['sim/ages'].ofAge(st, st.pawns[id]), 'a goer of age deals');
  assert.ok(F.weight(l) <= TRAVEL.load - F.FAIR.room + 1e-9, `load ${F.weight(l)}`);
  const v = st.farmsteads[hh.farmstead].village;
  if (v % 2 === 0) assert.ok(F.held(l, 'grain') > 0 && !F.held(l, 'tar'), 'a grain village brings grain');
  else assert.ok(F.held(l, 'tar') > 0 && !F.held(l, 'grain'), 'a tar village brings tar, not the grain it needs');
  assert.ok(
    (hh.ledger || []).some((e) => e.kind === 'fair' && e.n < 0),
    'packed through the stores',
  );
}
assert.deepStrictEqual(issues(st), []);

// the refusals: the verb settles only an offer; one's own household, one far away, a load beyond a back load
const [g0, t0] = [
  dealers.find((id) => F.held(st.pawns[id].load, 'grain') > 0),
  dealers.find((id) => F.held(st.pawns[id].load, 'tar') > 0),
];
assert.match(
  String(
    issue(st, {
      actor: g0,
      verb: 'swap',
      target: t0,
      args: { gives: { good: 'grain', n: 1 }, wants: { good: 'tar', n: 1 } },
      source: 'pawn',
    }),
  ),
  /settled from an offer/,
);
const far =
  st.agents[g0].occasion === null && st.agents[t0].occasion === null
    ? F.swapWhy(st, g0, t0, { good: 'grain', n: 1 }, { good: 'tar', n: 1 })
    : null;
if (far !== null) assert.match(far, /not in one place|back load/);
// between strangers a deal's allowance is near zero; a gift's is the giver's grain above its floor
const ctx = {
  giver: g0,
  receiver: t0,
  from: st.households[st.pawns[g0].load.household],
  to: st.households[st.pawns[t0].load.household],
};
const S1 = VB['sim/ties'].SOCIAL.standing,
  was = [st.pawns[g0].standing, st.pawns[t0].standing];
st.pawns[t0].standing = S1.base; // a stranger of a member's standing; above it, standing makes an opinion (VB-706)
assert.ok(
  Math.abs(Rules.value(st, 'dealAllowance', ctx)) < 1,
  `a deal's allowance between strangers: ${Rules.value(st, 'dealAllowance', ctx)}`,
);
assert.ok(Rules.value(st, 'allowance', ctx) > 100, "a gift's allowance is larger");
st.pawns[t0].standing = S1.base + 1; // a stranger of standing is thought well of, a swap with it is allowed more (VB-706)
assert.ok(
  Rules.value(st, 'dealAllowance', ctx) > 1,
  `standing allows a stranger more: ${Rules.value(st, 'dealAllowance', ctx)}`,
);
st.pawns[t0].standing = was[1];

// the first day at noon: the dealers stand on the green together and some have dealt
Sim.advance(st, start + 12 - st.t);
const day = st.occasions.find((o) => o.kind === 'gathering');
const here = dealers.filter((id) => st.agents[id].occasion === day.id);
assert.ok(here.length >= dealers.length * 0.6, `${here.length} of ${dealers.length} dealers on the green`);
assert.strictEqual(F.swapWhy(st, here[0], here[0], { good: 'grain', n: 1 }, { good: 'tar', n: 1 }) !== null, true);
assert.deepStrictEqual(issues(st), []);

// a swap offered to a played pawn that has not answered when the fair ends (VB-1598), on a copy of the run at the last day's close of
// dealing: when the host's dealer unpacks its load at home that night the offer lapses with it, and no deal is counted
{
  const c = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(st))));
  Sim.advance(c, start + 2 * DAY + F.FAIR.hours[1] - c.t);
  const villageOf = (id) => c.farmsteads[c.households[c.pawns[id].load.household].farmstead].village;
  const on = dealers.filter((id) => c.pawns[id].load && c.agents[id].occasion != null),
    swaps = () => c.offers.filter((o) => o.basis === 'swap');
  const hhOf = (id) => c.pawns[id].load.household,
    to = on.find(
      (id) =>
        villageOf(id) === day.village &&
        on.some((o) => hhOf(o) !== hhOf(id) && c.agents[o].occasion === c.agents[id].occasion),
    );
  assert.ok(to !== undefined && swaps().length === 0, 'a dealer of the host is on the green, and no swap is open');
  Sim.inhabit(c, to);
  Sim.setAuto(c, to, false); // the player answers for it (VB-1776: on automatic, its pawn's judgement answers at once)
  // the offerers' households are short of grain, so a swap for grain is one they gain by (whatever the run's harvest left them)
  for (const id of on) if (hhOf(id) !== hhOf(to)) c.households[hhOf(id)].grain = {};
  // and the played pawn carries grain to swap (whatever the run gave it to bring: a host's dealer may bring hides only)
  const lots = c.pawns[to].load.lots;
  if (!lots.some((l) => l.good === 'grain')) {
    const G = c.fair.goods; // packed as though from its stores, so the fair's tally still balances
    G[lots[0].good].packed -= lots[0].n;
    (G.grain || (G.grain = { packed: 0, home: 0, laid: 0, lost: 0 })).packed += 10;
    lots[0] = { good: 'grain', n: 10, parts: { barley: 10 }, got: true };
  }
  // with room in its load for what it would get for it (whatever the run had it bring: a full load of grain takes nothing in)
  if (lots.length > 1) c.fair.goods[lots[lots.length - 1].good].packed -= lots.pop().n;
  // and the offerers have room in their loads for what they would get (whatever the run had them bring: a full load swaps nothing in)
  for (const id of on)
    if (hhOf(id) !== hhOf(to)) {
      const ls = c.pawns[id].load.lots,
        x = ls.pop();
      c.fair.goods[x.good].packed -= x.n;
      // and something other than grain to give for it (whatever the run had them bring: with grain alone nothing swaps for grain)
      if (ls.length && ls.every((l) => l.good === 'grain')) {
        const G = c.fair.goods;
        G[ls[0].good].packed -= ls[0].n;
        (G.tar || (G.tar = { packed: 0, home: 0, laid: 0, lost: 0 })).packed += 1;
        ls[0] = { good: 'tar', n: 1, got: true };
      }
    }
  let terms = null;
  for (const from of on)
    for (const g of F.FAIR.goods)
      for (const t of F.FAIR.goods) {
        const args = { basis: 'swap', gives: { good: g, n: 1 }, wants: { good: t, n: 1 } };
        if (!terms && issue(c, { actor: from, verb: 'offer', target: to, args, source: 'pawn' }) === true) terms = args;
      }
  const deals = c.fair.fairs[0].deals;
  assert.ok(terms && swaps().length === 1 && swaps()[0].to === to, 'the swap waits for the played pawn');
  assert.deepStrictEqual(
    checkState(c).filter((x) => /fair|offers\[/.test(x)),
    [],
  );
  Sim.setAuto(c, to, true); // its own logic takes it home; the swap stays open, unanswered
  Sim.advance(c, end + 2 - c.t);
  assert.strictEqual(c.pawns[to].load, null, 'the fair is over: the dealer has unpacked');
  assert.deepStrictEqual(swaps(), [], 'no swap outlives its load');
  assert.strictEqual(c.fair.fairs[0].deals, deals, 'a lapsed swap is no deal');
  assert.ok(
    c.record.some((e) => e && e.kind === 'offerLapsed' && /^A swap of .* lapsed: the fair is over\.$/.test(e.text)),
    'the lapse is told',
  );
  assert.deepStrictEqual(
    checkState(c).filter((x) => /fair|offers\[/.test(x)),
    [],
  );
}

// the played pawn proposes through the same verb, and its allowance does not bind it: it offers more than it gains, and the other
// takes it by its own need
const a = here.find((id) => F.held(st.pawns[id].load, 'grain') >= 20),
  b = here.find((id) => a !== undefined && st.pawns[id].load.household !== st.pawns[a].load.household);
assert.ok(a !== undefined && b !== undefined, 'two dealers of two households, one with grain');
// goods for the swaps below, and room for them, whatever the run packed
for (const [id, good, n] of [
  [a, 'tar', 2],
  [a, 'hide', 1],
  [b, 'hide', 3],
]) {
  st.pawns[id].load.lots.push({ good, n }); // lint-allow: owner the test fills the loads
  st.pawns[id].load.cap += 60; // lint-allow: owner room for them
  st.fair.goods[good].packed += n; // lint-allow: owner and counts them packed, so that the goods add up
}
{
  Sim.inhabit(st, a);
  // VB-303: what its swap dialog reads: both sides' goods in whole quanta at their customary worth, and the residual that would be booked
  const sides = Sim.fairSides(st, a),
    other = sides && sides.dealers.find((d) => d.id === b);
  assert.ok(
    sides &&
      other &&
      sides.mine.some((x) => x.good === 'grain' && x.n >= 2) &&
      other.goods.some((x) => x.good === 'hide'),
    'both sides shown',
  );
  assert.ok(
    sides.dealers.every((d) => d.household !== st.pawns[a].load.household),
    'not its own household',
  );
  const lot = (good, n) => ({ good, n }),
    shown = Sim.swapTable(st, a, b, [lot('grain', 2)], [lot('hide', 1)]);
  assert.strictEqual(shown.why, null);
  // the table (Kim, 26 Dec 2026): what the other weighs is what it answers by, and adds up lot by lot
  assert.ok(shown.yes && shown.asked > 0 && shown.parts.length === 1, JSON.stringify(shown));
  assert.ok(shown.parts[0].n + shown.bond >= shown.asked, 'the bar stands past the line of a yes');
  assert.strictEqual(Sim.swapTable(st, a, b, [], [lot('hide', 1)]).yes, false, 'nothing for something is no swap');
  assert.match(Sim.swapTable(st, a, b, [lot('grain', 1e6)], [lot('hide', 1)]).why, /carries no/);
  assert.strictEqual(Sim.swapTable(st, a, a, [], []), null, 'no table with oneself');
  // several goods a side: weighed as one deal, each good once, and none for itself
  const mine2 = { lots: [lot('grain', 1), lot('tar', 1)] };
  assert.match(
    String(F.swapWhy(st, a, b, { lots: [lot('grain', 1), lot('grain', 1)] }, lot('hide', 1))),
    /cannot swap/,
  );
  assert.match(String(F.swapWhy(st, a, b, mine2, { lots: [lot('hide', 1), lot('tar', 1)] })), /cannot swap/);
  assert.match(String(F.swapWhy(st, a, b, { lots: [] }, lot('hide', 1))), /cannot swap/);
  const owedBefore = balance(st, a, b);
  assert.strictEqual(Sim.fairSides(st, st.pawns.find((q) => q.alive && !q.load).id), null, 'no load, no dialog');
  const terms = { basis: 'swap', gives: { good: 'grain', n: 2 }, wants: { good: 'hide', n: 1 } };
  const deals = (id) => VB['sim/yields'].of(st.households[st.pawns[id].load.household]).tally.deals,
    [da, db] = [deals(a), deals(b)];
  assert.strictEqual(issue(st, { actor: a, verb: 'offer', target: b, args: terms, source: 'player' }), true);
  // VB-2218: the grain is earned by the one's household, and off the other's
  assert.ok(Math.abs(deals(a) - da + 20) < 1e-9 && Math.abs(deals(b) - db - 20) < 1e-9, 'the swap is booked as deals');
  assert.ok(F.held(st.pawns[b].load, 'grain') >= 20, 'the other took the grain');
  // (the balance before may be the other way from an earlier deal of the run: what is booked is the change)
  assert.ok(balance(st, a, b) - owedBefore > 0, 'the residual is booked: the other owes the player');
  // F4 (review): the residual the dialog showed is what was booked, sign and all
  assert.ok(
    // (within the balance a pair forgets, sim/relations GW.forget: a residual that settles an old debt to near nothing books it to 0)
    Math.abs(balance(st, a, b) - owedBefore - shown.residual) < Math.max(1e-6, VB['sim/rules'].GOODWILL.forget),
    `booked ${balance(st, a, b) - owedBefore}, shown ${shown.residual}`,
  );
  // two goods for one: the loads change by both, and the bargain is told in one line (VB-2266)
  {
    const A = st.pawns[a].load,
      B = st.pawns[b].load,
      has = (l, g) => F.held(l, g),
      spare = Sim.fairSides(st, a)
        .mine.filter((x) => x.good !== 'hide')
        .slice(0, 2),
      both = spare.map((x) => lot(x.good, 1)),
      was2 = both.map((x) => [has(A, x.good), has(B, x.good)]);
    assert.strictEqual(both.length, 2, 'the player holds two goods to give');
    const T2 = Sim.swapTable(st, a, b, both, [lot('hide', 1)]);
    assert.ok(T2.yes && T2.parts.length === 2, JSON.stringify(T2));
    const args = { basis: 'swap', gives: { lots: both }, wants: { lots: [lot('hide', 1)] } };
    assert.strictEqual(issue(st, { actor: a, verb: 'offer', target: b, args, source: 'player' }), true);
    both.forEach((x, i) => {
      assert.ok(has(A, x.good) < was2[i][0] && has(B, x.good) > was2[i][1], `${x.good} changed hands`);
    });
    assert.match(st.record.filter((e) => e && e.kind === 'swap').at(-1).text, / and .* with /);
  }
  // far above its floor by construction (VB-329: with the fields passable the run's walks moved, and this household fell near its floor)
  st.households[st.pawns[a].load.household].grain.barley += 1000; // lint-allow: owner the test fills the household's store
  assert.strictEqual(
    F.swapWarning(st, a, { good: 'grain', n: 1 }),
    null,
    'a household far above its floor is not warned',
  );
  Sim.uninhabit(st);
}

// after the last day: the fair is told, with its counts; two days on every dealer is home and its load in the store
Sim.advance(st, end + WORK[0] - st.t);
// the fair is told in the gathering's report (VB-303): it has no line of its own
assert.ok(!st.record.some((e) => e && e.kind === 'fair'), 'the fair is told once');
const line = st.record.find((e) => e && e.kind === 'gatheringHeld');
assert.ok(line, 'the fair is told');
const fair = st.fair.fairs.find((r) => r.year === 1);
// VB-2162: dealers haggle, so their offers are taken; proposals count the dealers' offers, deals the player's swaps as well
assert.ok(
  fair.deals >= 3 && fair.proposals >= 1 && fair.proposals <= fair.deals,
  `deals ${fair.deals} of ${fair.proposals} proposals`,
);
assert.ok(fair.worth.grain > 0 && fair.worth.tar > 0, 'grain and tar changed hands');
assert.match(line.text, /deals? made.*failed for want of change.*hard/);
// VB-303: the gathering's report, in the log and the host's chronicle: who hosted, which villages came, cases and matches, the fair's deals
const told = st.record.find((e) => e && e.kind === 'gatheringHeld');
assert.ok(told, 'the gathering is reported');
assert.match(
  told.text,
  /^The gathering at .+ ends: hosted by .+, with .+; \d+ were there on its last day; at the fair \d+ came to deal, \d+ deals? made \(rations' worth: .*grain \d+.*\), \d+ failed for want of change, \d+ hard bargains?/,
);
assert.ok(
  !/border case|match/.test(told.text),
  'no case or match is told until the gathering hears one (VB-297, VB-298)',
);
assert.ok(
  Sim.chronicle(st, { village: told.village }).some((r) => /hosted by/.test(r.text)),
  "in the host's chronicle",
);
assert.ok(st.record.filter((e) => e && e.kind === 'swap').length >= 2 * fair.deals - 2, 'each side records its deal');
assert.deepStrictEqual(issues(st), []);
Sim.advance(st, 2 * DAY);
assert.deepStrictEqual(st.fair.loads, [], 'every load is home');
for (const g in st.fair.goods) {
  const t = st.fair.goods[g];
  assert.ok(Math.abs(t.packed - t.home) < 1e-6 && t.lost === 0, `${g}: ${JSON.stringify(t)}`);
}
// the grain villages hold tar and hides now, which they had none of
let wares = 0;
for (const v of [0, 2])
  for (const hh of hhOf(v))
    wares += (hh.goods.tar || 0) + (hh.goods.hide || 0) - before.get(hh.id)[1] - before.get(hh.id)[2];
assert.ok(wares > 0, 'tar and hides went to the grain villages');
assert.deepStrictEqual(issues(st), []);
const { twins } = require('./lib/twins.js');
// VB-1776: on automatic with nothing queued, a played dealer deals through the fair's first day as the same dealer unplayed (its own
// proposals, and its answers at once: sim/fair dealHour, sim/offers make)
{
  const [a] = twins(
    () => Sim.load(st.w, JSON.parse(eve)),
    dealers[0],
    (c) => Sim.advance(c, start + F.FAIR.hours[1] - c.t),
    'a fair day',
  );
  assert.ok(a.fair.fairs[0].deals > 0, 'they dealt');
}
console.log(
  `fair: ok (${dealers.length} dealers, ${fair.deals} deals of ${fair.proposals} proposals, ${fair.noChange} for want of change, ${fair.hard} hard)`,
);

// VB-1478: animals and carts. Each household of the tar villages (1, 3) has two cows, two heifers and its hay, the second of them an ox
// cart with its team: a dealer leads the heifer to the gathering, the household with the cart loads more than a back's load, and what
// comes home is counted by head; nothing that is not walked changes herd, and the cart is out until its dealer is home.
{
  const { makeHerd } = VB['sim/herds'],
    Carts = VB['sim/carts'];
  const s2 = tinyState(
    tinyWorld(Array(12).fill('.'.repeat(110)), { seed: 7 }),
    XS.map((x) => ({ at: [x, 5], farms: 2, sizes: [6, 5] })),
    { seed: 9 },
  );
  const h2 = (v) => s2.villages[v].farmsteads.map((f) => s2.households[s2.farmsteads[f].household]);
  const t0 = Gt.whenHeld(s2, 0, 1)[0];
  Sim.advance(s2, t0 - 2 * DAY - s2.t);
  const head = (hh, kind) => ({
    id: s2.headSeq++,
    name: kind,
    sex: kind === 'ox' ? 'm' : 'f',
    born: s2.t - 24 * 365 * 3,
    kind,
  });
  const herdOfHh = (hh) => hh.herds.map((id) => s2.herds[id]).find((hd) => hd.species === 'cattle');
  const heads = () => s2.herds.reduce((n, hd) => n + (hd.head ? hd.head.length : 0), 0);
  for (let v = 0; v < 4; v++)
    h2(v).forEach((hh, i) => {
      Stores.put(s2, hh, 'grain', v % 2 ? 60 : 900, { kind: 'harvest' }, { barley: v % 2 ? 60 : 900 });
      if (v % 2) {
        Stores.put(s2, hh, 'tar', 3, { kind: 'harvest' });
        const hd = herdOfHh(hh) || makeHerd(s2, hh, 'cattle');
        hd.head.push(head(hh, 'cow'), head(hh, 'cow'), head(hh, 'heifer'), head(hh, 'heifer'));
        if (i === 1) {
          hd.head.push(head(hh, 'ox'), head(hh, 'ox'));
          hh.carts.push({ kind: 'ox', cond: 1, built: 0, by: null });
          // its woodpile full and its harvest in: the cart is home for the fair, not on a wood trip or hauling sheaves
          Stores.put(s2, hh, 'wood', 200, 'cutting');
          for (const fd of s2.farmsteads[hh.farmstead].fields)
            if (fd.stage === 'ripe' || fd.stage === 'stooks') Object.assign(fd, { stage: 'stubble', held: 0 });
        }
        hh.goods.hay = 100000;
      }
    });
  const total = heads();
  Sim.advance(s2, t0 - DAY + WORK[0] + 13 - s2.t);
  const ds = s2.fair.loads.map((id) => s2.pawns[id]);
  const withHeifer = ds.filter((p) => F.held(p.load, 'cattle/heifer') > 0);
  assert.ok(withHeifer.length >= 2, `${withHeifer.length} dealers lead a heifer`);
  assert.strictEqual(
    heads(),
    total - ds.reduce((n, p) => n + p.load.lots.filter((x) => x.head).length, 0),
    'the beasts left the herds',
  );
  assert.ok(ds.every((p) => F.weight(p.load) <= p.load.cap - F.FAIR.room + 1e-9));
  const carted = ds.filter((p) => p.load.cap === TRAVEL.cart);
  assert.ok(carted.length >= 1, 'an ox cart carries 300');
  assert.ok(ds.filter((p) => p.load.cap === TRAVEL.load).length >= 1, 'a household without carries a back load');
  for (const p of carted)
    assert.ok(Carts.cartOf(s2, s2.households[p.load.household], p.id), 'the cart is out with its dealer');
  assert.deepStrictEqual(
    checkState(s2).filter((x) => /fair|cart|herd/.test(x)),
    [],
  );
  // a heifer is swapped from load to load on the green, and goes home with the dealer who got it
  Sim.advance(s2, t0 + 12 - s2.t);
  let swapped = null;
  for (const a of s2.fair.loads)
    for (const b of s2.fair.loads) {
      if (swapped || !s2.pawns[a].load || !F.held(s2.pawns[a].load, 'cattle/heifer') || a === b) continue;
      for (const n of [1, 2, 3]) {
        const terms = { basis: 'swap', gives: { good: 'cattle/heifer', n: 1 }, wants: { good: 'grain', n } };
        const why = F.swapWhy(s2, a, b, terms.gives, terms.wants);
        if (why !== null || swapped) continue;
        Sim.inhabit(s2, a); // the played pawn's allowance does not bind it
        if (
          issue(s2, { actor: a, verb: 'offer', target: b, args: terms, source: 'player' }) === true &&
          F.held(s2.pawns[b].load, 'cattle/heifer') > 0
        )
          swapped = [a, b];
        Sim.uninhabit(s2);
      }
    }
  assert.ok(swapped, 'a heifer changed loads');
  const nHeifers = (hh) =>
    hh.herds.reduce((n, id) => n + (s2.herds[id].head || []).filter((h) => h.kind === 'heifer').length, 0);
  assert.deepStrictEqual(
    checkState(s2).filter((x) => /fair|cart|herd/.test(x)),
    [],
  );
  // the dealers may deal it on again: each heifer goes home with the load that last held it, to that load's household
  const herdsAt = () => s2.households.map((hh) => (hh && hh.herds ? nHeifers(hh) : 0)),
    before = herdsAt(),
    held = new Map(); // dealer -> [household, heifers its load held last]
  while (s2.t < t0 + 3 * DAY + WORK[0] + 2 * DAY - 1e-9) {
    for (const id of s2.fair.loads) {
      const L = s2.pawns[id].load;
      if (L) held.set(id, [L.household, F.held(L, 'cattle/heifer')]);
    }
    Sim.advance(s2, Math.min(0.5, t0 + 3 * DAY + WORK[0] + 2 * DAY - s2.t));
  }
  assert.deepStrictEqual(s2.fair.loads, [], 'every dealer is home');
  assert.strictEqual(heads(), total, 'every beast is back in some herd');
  const owed = before.map(() => 0);
  for (const [hh, n] of held.values()) owed[hh] += n;
  assert.ok(
    owed.every((n, hh) => herdsAt()[hh] >= before[hh] + n),
    `led home to the households that got them: ${JSON.stringify(before)} + ${JSON.stringify(owed)} -> ${JSON.stringify(herdsAt())}`,
  );
  for (const g of ['cattle/heifer'])
    assert.ok(
      s2.fair.goods[g].packed > 0 && s2.fair.goods[g].packed === s2.fair.goods[g].home,
      JSON.stringify(s2.fair.goods[g]),
    );
  for (let v = 0; v < 4; v++)
    for (const hh of h2(v))
      assert.ok(
        hh.carts.every((c) => !c.fair),
        'the carts are home',
      );
  assert.deepStrictEqual(
    checkState(s2).filter((x) => /fair|cart|herd/.test(x)),
    [],
  );
  console.log(
    `fair animals: ok (${withHeifer.length} led a heifer, ${carted.length} carts out, ${s2.fair.fairs[0].deals} deals, worth ${JSON.stringify(s2.fair.fairs[0].worth)})`,
  );
}
