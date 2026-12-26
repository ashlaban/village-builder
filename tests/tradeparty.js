// @suite fast
// The Decision "Send a trading party" (Kim, 20 Dec 2026; sim/tradeparty): a head whose household wants iron and finds none to buy within
// the door's reach sends a member to a household farther off that spares some; the blooms are set aside at the seller's house and fetched
// home, the price carried out as grain by the member who fetches them (Kim, 22 Dec 2026), and the next party waits PARTY.wait from the return. On the populous small island the door's reach
// is scaled down to the island (PARTY.near), as the island is smaller than a day's walk.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  P = VB['sim/tradeparty'],
  D = VB['sim/decisions'],
  Stores = VB['sim/stores'],
  { hexSteps } = VB['sim/hex'],
  { scenario } = require('./lib/probe.js');
const { setTools, setHours } = require('./lib/tools.js');
const assert = require('assert');
const st = scenario('populous', 7),
  hs = st.liveHouseholds.map((id) => st.households[id]).filter((h) => h.farmstead !== null && h.holder !== null),
  house = (h) => st.farmsteads[h.farmstead].house;
// the farthest pair of farms: a buyer and a seller
let A = null,
  B = null,
  far = 0;
for (const a of hs)
  for (const b of hs)
    if (hexSteps(st.w, house(a), house(b)) > far) [far, A, B] = [hexSteps(st.w, house(a), house(b)), a, b];
P.PARTY.near = Math.floor(far / 2);
P.PARTY.hours = 1000; // the island is small: any seller reached over land
for (const h of hs) h.metal.iron = 0; // nobody spares iron but the seller
B.metal.iron = 6;
setTools(B, 1);
setTools(A, 0.6);
setHours(A, 300);
VB['sim/forsale'].countAll(st); // the seller counts its iron, as the night's planning begins
const head = A.holder,
  mine = () => D.decisionsOf(st, head).filter((d) => d.key === 'tradeparty');
assert(VB['sim/targets'].need(st, A, 'metal/iron') > 0, 'the buyer wants iron');
const offered = mine();
assert.deepStrictEqual(
  offered.map((d) => d.args.from),
  [B.id],
  'the one seller beyond the door and within reach is offered',
);
const d = offered[0];
assert(d.band === 'ready', `every prerequisite met: ${JSON.stringify(d.prereqs)}`);
const n = P.blooms(st, A, B);
assert(n >= 1 && n <= 6, `the party buys whole blooms, at most what the seller spares: ${n}`);
assert.deepStrictEqual(d.preview[0], { k: 'given', pawn: head, good: 'metal/iron', n }, 'the preview: the blooms');
// and what the journey costs, seen before it is taken (VB-2262)
const trip = d.preview[1];
assert(trip.k === 'trip' && trip.hours > 0 && trip.food > 0 && trip.pay > 0, `its cost: ${JSON.stringify(trip)}`);
assert(P.profit(st, A, B) > 0, `the head expects a profit: ${P.profit(st, A, B)}`);
assert(VB['sim/kinds'] && D.KINDS.tradeparty.weigh(st, head, d.args) >= D.DECIDE.take, 'a head not played takes it');
// a seller within the door's reach: no party (the door is nearer)
const near = hs.find((h) => h !== A && h !== B && hexSteps(st.w, house(A), house(h)) <= P.PARTY.near);
if (near) {
  near.metal.iron = 6;
  setTools(near, 1);
  VB['sim/forsale'].countAll(st);
  assert.strictEqual(mine().length, 0, 'none while a seller within the door spares iron');
  near.metal.iron = 0;
}
// taken: the blooms set aside at the seller's, a member on its way to fetch them, the wait from its return
const ironB = Stores.heldOf(B, 'metal/iron');
assert.strictEqual(
  VB['sim/commands'].issue(st, {
    actor: head,
    verb: 'choose',
    args: { key: 'tradeparty', args: d.args },
    source: 'player',
  }),
  true,
);
// planned: a task of the household's plan for the next morning, its carrier named, no blooms bought yet (Kim, 25 Dec 2026)
const J = VB['sim/journeyplan'],
  Steps = VB['sim/steps'],
  taskOf = (h) => J.journeyOf(st, h.id, 'party'),
  { checkState } = require('./lib/invariants.js');
const planned = taskOf(A);
assert(planned && planned.what.goal.n === n, `the party stands in the plan: ${JSON.stringify(planned)}`);
assert(planned.who.length === 1 && J.heldForJourney(st, planned.who[0]), 'its carrier is named and kept free');
assert(!mine()[0] || mine()[0].band !== 'ready', 'no second party while one is planned');
assert.deepStrictEqual(checkState(st), [], 'invariants with a party planned');
for (let i = 0; i < 30 && taskOf(A); i++) Sim.advance(st, 1);
assert(!taskOf(A), 'it leaves the plan as it sets out');
// one hold from the party's setting out until it is bought (Kim, 23 Dec 2026): the blooms stay in the seller's store, held for the buyer
assert(Math.abs(Stores.heldOf(B, 'metal/iron') - ironB) < 1e-9, "the blooms stay in the seller's store");
assert(Math.abs(VB['sim/targets'].heldFor(st, B, 'metal/iron') - n) < 1e-9, 'held for the buyer');
const stay = st.away.find((j) => j.why === 'fetch' && j.gift && j.gift.to === A.id);
assert(
  stay && stay.gift.stops[0].good === 'metal/iron' && stay.gift.stops[0].as === 'sale',
  'a member fetches them, as a sale',
);
assert.strictEqual(stay.pawn, planned.who[0], 'the one the plan named');
assert(A.partyBack > st.t, 'the wait counts from the reckoned return');
// the price goes out with the member as grain, a back load at most, and nothing is set down at the buyer's door
const pay = stay.gift.stops[0].pay;
assert(
  pay && pay.to === B.id && pay.n > 0 && pay.n <= VB['sim/rules'].TRAVEL.load + 1e-9,
  `the price carried: ${JSON.stringify(pay)}`,
);
assert(
  A.ledger.some((e) => e.kind === 'sale' && e.good === 'grain' && Math.abs(-e.n - pay.n) < 1e-6),
  'taken from the buyer as it sets out',
);
assert(
  !(st.lying || []).some((l) => l.kind === 'leftGrain' && l.for && l.for.id === B.id),
  'none left lying at the door for the seller',
);
assert(!mine()[0] || mine()[0].band !== 'ready', 'no second party before the wait is out');
// between their villages (sim/traffic): the price is booked once, as it is paid; the blooms, still the seller's, not yet
const home = (h) => st.farmsteads[h.farmstead].village,
  between = (x, y, good) => {
    const row = VB['sim/traffic'].trafficOf(st).find(([a, b]) => a === home(x) && b === home(y));
    return (row && row[2][good]) || 0;
  };
assert(home(A) !== home(B), 'two villages');
assert(Math.abs(between(A, B, 'grain') - pay.n) < 1e-6, `the price booked once: ${between(A, B, 'grain')} of ${pay.n}`);
assert.strictEqual(between(B, A, 'metal/iron'), 0, 'the blooms not before they are taken up');
// the blooms never taken up (the fetch cut off as its member dies on the way; none left at the seller's as he comes): the price is the
// buyer's again, at its house, and nothing is the seller's
{
  const { emit } = VB['sim/events'];
  const cases = {
    'cut off': (s) => emit(s, 'stillAway', s.agents[stay.pawn]),
    'nothing left': (s) => {
      s.households[B.id].metal.iron = 0;
      for (let i = 0; i < 12 && s.away.some((j) => j.id === stay.id); i++) Sim.advance(s, Sim.DAY);
    },
  };
  for (const [how, act] of Object.entries(cases)) {
    const s = structuredClone(st),
      took = (h) =>
        s.households[h.id].ledger.filter(
          (e) => e.kind === 'sale' && e.good === 'grain' && Math.abs(e.n - pay.n) < 1e-6,
        );
    act(s);
    assert(!s.away.some((j) => j.id === stay.id), `${how}: the fetch is over`);
    assert.strictEqual(took(A).length, 1, `${how}: the price is back at the buyer's`);
    assert.strictEqual(took(B).length, 0, `${how}: the seller is not paid`);
    assert(
      !(s.lying || []).some((l) => l.kind === 'leftGrain' && l.owner.id === B.id && Math.abs(l.n - pay.n) < 1e-6),
      `${how}: nor does its price lie for it`,
    );
  }
}
// fetched home within the days of the walk
const was = Stores.heldOf(A, 'metal/iron');
for (let i = 0; i < 12 && Stores.heldOf(A, 'metal/iron') < was + n - 1e-9; i++) Sim.advance(st, Sim.DAY);
assert(
  Math.abs(Stores.heldOf(A, 'metal/iron') - (was + n)) < 1e-9,
  `the blooms are home: ${Stores.heldOf(A, 'metal/iron')} of ${was + n}`,
);
assert(
  B.ledger.some((e) => e.kind === 'sale' && e.good === 'grain' && Math.abs(e.n - pay.n) < 1e-6),
  'the seller is paid at its house, as the blooms are taken up',
);
assert(
  Math.abs(Stores.heldOf(B, 'metal/iron') - (ironB - n)) < 1e-9,
  'bought: taken from the seller as they are taken up',
);
assert(!(VB['sim/targets'].heldFor(st, B, 'metal/iron') > 1e-9), 'the hold let go');
assert(Math.abs(between(B, A, 'metal/iron') - n) < 1e-9, 'and booked between the villages');
// copper bars (Kim, 22 Dec 2026): a household with no kettle need is offered no copper party; a bar is worth a kettle's share to it
assert(
  !mine().some((x) => x.args.good === 'metal/copper') || VB['sim/targets'].need(st, A, 'metal/copper') > 0,
  'copper only where it lacks',
);
B.metal.copper = 6;
{
  const C = VB['sim/copper'],
    bar = Math.max(C.kettleWorth(st, A), VB['sim/norms'].norm('worth', 'kettle')) / C.KETTLE.copper,
    k = P.blooms(st, A, B, 'metal/copper'),
    walked = P.profit(st, A, B, 'metal/copper') - k * (bar - VB['sim/woodsale'].unitPrice(st, 'metal/copper'));
  assert(k >= 1 && k <= 6, `whole bars, at most what the seller spares: ${k}`);
  assert(walked < 0, `the walk is reckoned against the bars: ${walked}`);
}
// one party, with invitations (Kim, 23 Dec 2026): a head that sends a party invites the households of its village that want the same good
// from the seller; one not played joins by its own reckoning, and the party sets out once they have answered
const villageOf = (h) => st.farmsteads[h.farmstead].village;
const kin = hs.filter((h) => h !== A && h !== B && villageOf(h) === villageOf(A));
if (kin.length >= 2) {
  const [C, E] = kin;
  for (const h of hs) if (h !== C && h !== E) setTools(h, 1); // none else wants iron
  for (const h of hs) if (h !== B) h.metal.iron = 0; // none spares it within the door's reach
  for (const h of [C, E]) {
    setTools(h, 0.6);
    setHours(h, 300);
    st.pawns[h.holder].control = false;
  }
  B.metal.iron = 10;
  const offer = D.decisionsOf(st, C.holder).find((d) => d.key === 'tradeparty' && d.args.from === B.id);
  assert(offer && offer.band === 'ready', 'the second household may send a party');
  const was = new Map([C, E].map((h) => [h.id, Stores.heldOf(h, 'metal/iron')]));
  assert.strictEqual(
    VB['sim/commands'].issue(st, {
      actor: C.holder,
      verb: 'choose',
      args: { key: 'tradeparty', args: offer.args },
      source: 'player',
    }),
    true,
  );
  const x = (st.tradeParties || []).find((p) => p.by === C.id);
  const joined = P.joinedOf(st, x);
  assert(x && x.due === undefined && x.departs > st.t, 'with one to invite, the party waits for the answers');
  assert(
    joined.some((j) => j.hh === E.id),
    `the invited household joined: ${JSON.stringify(joined)}`,
  );
  assert.strictEqual(P.sellers(st, E).length, 0, 'and sends no party of its own');
  for (let i = 0; i < 20 && st.tradeParties.includes(x); i++) Sim.advance(st, Sim.DAY);
  for (const h of [C, E]) {
    const n = joined.find((j) => j.hh === h.id).n;
    assert(
      Math.abs(Stores.heldOf(h, 'metal/iron') - was.get(h.id) - n) < 1e-6,
      `household ${h.id} holds its share: ${Stores.heldOf(h, 'metal/iron') - was.get(h.id)} of ${n}`,
    );
  }
}
// a back carries a bloom by its weight (sim/goods), not 70 of them: a party for more than a load sends a second carrier
if (kin.length >= 2) {
  const [C, E] = kin,
    back = Math.floor(VB['sim/rules'].TRAVEL.load / VB['sim/goods'].goodOf('metal/iron').weight);
  for (const h of [C, E]) {
    h.metal.iron = 0;
    h.partyBack = undefined;
    setTools(h, 0.6);
    setHours(h, 9000, 0, Math.floor(st.t / Sim.YEAR));
    st.pawns[h.holder].control = false;
    Stores.put(st, h, 'grain', 500, 'harvest', { barley: 500 });
  }
  B.metal.iron = 100;
  const offer = D.decisionsOf(st, C.holder).find((d) => d.key === 'tradeparty' && d.args.from === B.id);
  assert.strictEqual(P.blooms(st, C, B), back, 'a household buys at most what its one carrier bears');
  VB['sim/commands'].issue(st, {
    actor: C.holder,
    verb: 'choose',
    args: { key: 'tradeparty', args: offer.args },
    source: 'player',
  });
  const x = st.tradeParties.find((p) => p.by === C.id);
  const total = P.joinedOf(st, x).reduce((m, j) => m + j.n, 0);
  assert(total >= 2 * back, `more than one can carry: ${total}`);
  for (let i = 0; i < 24 * 12 && x.due === undefined; i++) Sim.advance(st, 1);
  const loads = st.away.filter((j) => j.gift?.stops?.some((s) => s.party === x.id)).map((j) => j.gift.stops[0].left);
  assert(
    loads.every((m) => m <= back) && loads.reduce((m, k) => m + k, 0) === total,
    `a carrier a back load: ${loads} of ${total}`,
  );
}
console.log(
  `tradeparty ok: ${n} blooms fetched over ${far} steps, the wait until day ${Math.floor(A.partyBack / Sim.DAY)}`,
);
