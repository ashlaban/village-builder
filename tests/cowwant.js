// @suite fast
// A cow for a household with a meadow and none (VB-390): the want of its standing plan, met by a deal with a household of its village that
// spares one (paid in spare grain, on credit or as goodwill: sim/credit) or by a heifer from kin at a marriage (not booked); the animal moves only when a member has walked to the
// giver's byre and led it home (the kind `lead`). On the small deliberate village of tests/lib/probe.js; the state invariants hold.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  H = VB['sim/herds'],
  X = VB['sim/exchange'],
  M = VB['sim/meadows'];
const { targets: TG } = require('./lib/season.js');
const { balance } = VB['sim/relations'],
  { checkState } = require('./lib/invariants.js'),
  { state } = require('./lib/probe.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('COWWANT FAIL:', m);
  }
};
const cowsOf = (st, hh) => H.herdsOf(st, hh).reduce((n, hd) => n + (hd.species === 'cattle' ? hd.head.length : 0), 0);
// a household with no meadow and no cattle, and a neighbour of its village that keeps two cows or more and the bull, as the probe's seeding
// gives them (VB-100: the herds drawn at seeding moved with the customs' draws; household 2 and 3 were the pair before)
function pair(st) {
  const villageOf = (hh) => st.farmsteads[hh.farmstead].village;
  for (const b of st.households) {
    if (st.farmsteads[b.farmstead].meadows.length || cowsOf(st, b)) continue;
    const s = st.households.find(
      (h) =>
        h !== b &&
        villageOf(h) === villageOf(b) &&
        cowsOf(st, h) >= 2 &&
        H.herdOf(st, h, 'cattle').head.some((x) => x.kind === 'bull'),
    );
    if (s) return [b, s, st.households.find((h) => villageOf(h) !== villageOf(b))];
  }
  // none drawn: the village's household without cattle is emptied of its sheep and its meadow, and a neighbour that has them gets the bull
  // and cows added (the herds drawn at seeding move with every custom added: VB-711)
  const pairs = st.households.flatMap((b) =>
    st.households
      .filter((h) => h !== b && villageOf(h) === villageOf(b) && H.herdOf(st, h, 'cattle'))
      .map((s) => [b, s]),
  );
  pairs.sort((x, y) => cowsOf(st, x[1]) - cowsOf(st, y[1]));
  for (const [b, s] of pairs) {
    const away = st.households.find((h) => villageOf(h) !== villageOf(b));
    if (!away) continue;
    st.farmsteads[b.farmstead].meadows.length = 0;
    for (const id of b.herds) {
      const hd = st.herds[id];
      if (hd.species === 'cattle') hd.head = [];
      else hd.ewes = hd.rams = hd.lambs = 0;
      hd.household = null;
    }
    b.herds = [];
    const herd = H.herdOf(st, s, 'cattle');
    for (const kind of ['bull', 'cow', 'cow'])
      if (kind !== 'bull' || !herd.head.some((x) => x.kind === 'bull'))
        H.addHead(st, herd, kind === 'bull' ? 'm' : 'f', st.t - 4 * Sim.YEAR, kind);
    return [b, s, away];
  }
  throw new Error('cowwant: the probe has no household without cattle beside one with a bull');
}
function setUp() {
  const st = state(),
    [buyer, seller, away] = pair(st),
    f = st.farmsteads[buyer.farmstead];
  check(!X.cowWanted(st, buyer), 'no meadow: no cow wanted');
  M.addMeadow(st, f, buyer, M.chooseMeadow(st, f));
  seller.goods.hay = 600; // enough to spare a cow and its winter's hay, and grain for an allowance over a cow's worth
  VB['sim/stores'].put(st, seller, VB['sim/stores'].grainGood('barley'), 300, 'harvest');
  return { st, buyer, seller, away, plan: st.plans.households.get(buyer.id) };
}
// lead the want home: advance past the stall (spring day 5) hour by hour until the buyer has cattle; the lead job is seen claimed first
function leadHome(st, buyer) {
  let claimed = false;
  for (let h = 0; h < 24 * 200 && !cowsOf(st, buyer); h++) {
    for (const j of st.jobs.values())
      if (j.kind === 'lead' && j.owner.id === buyer.id && j.claims.length) claimed = true;
    Sim.advance(st, 0.1);
  }
  return claimed;
}

{
  // a deal: the want, its giver, the cow led home, its worth booked as goodwill, the want met
  const { st, buyer, seller, plan } = setUp();
  check(X.cowWanted(st, buyer), 'two hands and a meadow, no cattle: a cow wanted');
  X.reviewWant(st, plan, buyer, 'store');
  check(
    plan.want && plan.want.from === null,
    `a review out of turn makes the want but seeks no deal: ${JSON.stringify(plan.want)}`,
  );
  X.reviewWant(st, plan, buyer, 'day');
  // the seller spares a cow, or its heifer where it keeps one (the probe's seller keeps one since VB-100's draws)
  const kind = H.herdOf(st, seller, 'cattle').head.some((h) => h.kind === 'heifer') ? 'heifer' : 'cow';
  check(
    plan.want.from === seller.id && plan.want.kind === kind && plan.want.by === 'deal',
    `the deal: ${JSON.stringify(plan.want)}`,
  );
  check(leadHome(st, buyer), 'the lead job was taken before the cow came');
  check(
    H.herdOf(st, buyer, 'cattle')
      .head.map((h) => h.kind)
      .join() === kind,
    `the ${kind} is home`,
  );
  check(
    H.herdOf(st, seller, 'cattle').head.some((h) => h.kind === 'cow'),
    'the seller keeps a cow',
  );
  check(!plan.want, 'the want is met');
  // bought, not given (sim/credit settle pays it: spare grain, a promise, goodwill; tests/credit.js weighs those)
  check(
    st.record.some((e) => e && e.pawn === buyer.holder && new RegExp(`Bought a ${kind} from`).test(e.text || '')),
    `the buyer's head bought the ${kind}`,
  );
  check(!checkState(st).length, 'deal: ' + checkState(st).slice(0, 3).join('; '));
}
{
  // a seller that cannot spare: no deal; a lone hand: no want
  const { st, buyer, seller, plan } = setUp();
  seller.goods.hay = 0;
  X.reviewWant(st, plan, buyer, 'day');
  check(plan.want && plan.want.from === null, `no hay to spare: the want stays open (${JSON.stringify(plan.want)})`);
  seller.goods.hay = 200;
  VB['sim/stores'].take(st, seller, VB['sim/stores'].grainGood('barley'), 300, 'harvest');
  // nor can the buyer pay: no grain above its floor and no credit (sim/credit)
  const Stores = VB['sim/stores'],
    C = VB['sim/credit'].CREDIT,
    share = C.share;
  Stores.take(st, buyer, 'grain', Stores.grainOf(buyer), 'meal');
  C.share = 0;
  X.reviewWant(st, plan, buyer, 'day');
  C.share = share;
  check(
    plan.want && plan.want.from === null,
    `an allowance under a cow's worth, and the buyer cannot pay: no deal (${JSON.stringify(plan.want)})`,
  );
  X.reviewWant(st, plan, buyer, 'day');
  check(
    plan.want && plan.want.from === seller.id && plan.want.by === 'deal',
    `on credit against its fields, a deal: (${JSON.stringify(plan.want)})`,
  );
  plan.want.from = null;
  for (const id of buyer.members) if (id !== buyer.holder) st.pawns[id].retired = true;
  X.reviewWant(st, plan, buyer, 'day');
  check(!plan.want, 'one hand: the want is dropped');
}
{
  // a marriage: kin's heifer as a start in life, not booked
  const { st, buyer, seller, away, plan } = setUp();
  H.addHead(st, H.herdOf(st, seller, 'cattle'), 'f', st.t - 2 * Sim.YEAR, 'heifer');
  check(!X.startInLife(st, buyer, away), 'a household of another village gives no heifer');
  check(X.startInLife(st, buyer, seller), 'the neighbour spares a heifer');
  check(plan.want.kind === 'heifer' && plan.want.by === 'kin', `start in life: ${JSON.stringify(plan.want)}`);
  const lj = leadHome(st, buyer);
  check(lj, 'the lead job was taken before the heifer came');
  check(
    H.herdOf(st, buyer, 'cattle').head.some((h) => h.kind === 'heifer'),
    'the heifer is home',
  );
  check(balance(st, seller.holder, buyer.holder) <= 0, 'a start in life is not booked');
  check(!checkState(st).length, 'start in life: ' + checkState(st).slice(0, 3).join('; '));
}
{
  // a first meadow (VB-428): two hands, no herd, no meadow: the land step starts one; one hand, or a meadow already: none
  const st = state(),
    [hh] = pair(st),
    f = st.farmsteads[hh.farmstead];
  check(!hh.herds.length && !f.meadows.length, 'the probe household has no herd and no meadow');
  // the land step begins it through the head's verb (VB-253); the fields' target is met first, so the meadow is the project begun
  const P = VB['sim/plans'],
    begun = (s, h) => VB['sim/projects'].ownOf(s, h.id);
  const plan = st.plans.households.get(hh.id);
  TG(plan).fields = f.fields.length;
  check(M.wantsCowMeadow(st, f, hh), 'two hands, no herd, no meadow: a first meadow is wanted');
  P.landStep(st, plan, f, hh, VB['sim/fieldplans'].builtTiles(st));
  check(begun(st, hh) && begun(st, hh).what === 'meadow', 'the land step starts the first meadow');
  const lone = state(),
    [lh] = pair(lone),
    lf = lone.farmsteads[lh.farmstead],
    lplan = lone.plans.households.get(lh.id);
  for (const id of lh.members) if (id !== lh.holder) lone.pawns[id].retired = true;
  TG(lplan).fields = lf.fields.length;
  check(!M.wantsCowMeadow(lone, lf, lh), 'one hand: no first meadow is wanted');
  P.landStep(lone, lplan, lf, lh, VB['sim/fieldplans'].builtTiles(lone));
  check(!begun(lone, lh), 'one hand: the land step starts none');
}

{
  // VB-1674: close to the stall a cow is led home only to a barn that holds its winter's hay (its own lies at the giver's to be fetched)
  const { st, buyer, seller, plan } = setUp();
  X.reviewWant(st, plan, buyer, 'day');
  const { HERD } = VB['sim/rules'],
    f = st.farmsteads[buyer.farmstead],
    posted = (doy, hay) => {
      buyer.goods.hay = hay;
      const out = [];
      VB['sim/kinds'].KINDS.lead.available(st, buyer, f, { doy }, (key) => out.push(key));
      return out.length;
    };
  check(
    plan.want && plan.want.from === seller.id && plan.want.kind,
    `setup: a want with a giver: ${JSON.stringify(plan.want)}`,
  );
  const need = HERD.hay[plan.want.kind] * HERD.stallDays,
    late = HERD.stall[0] - 2,
    early = HERD.stall[0] - HERD.want.leadAhead - 1;
  check(posted(early, 0) === 1, 'well before the stall, a barn without hay: led home');
  check(posted(late, 0) === 0, 'two days before the stall, a barn without hay: not led home');
  check(posted(late, need) === 1, "two days before the stall, a barn with its winter's hay: led home");
  check(posted(HERD.stall[0], need) === 0, 'in the stall: not led home');
}

{
  // the goal (Kim, 27 Dec 2026): by the hands and the grain; the meadow before the cow; the next one bought from grain in hand, of a farm
  // with more than it aims for
  const { st, buyer, seller, plan } = setUp(),
    G = VB['sim/cowgoal'],
    Stores = VB['sim/stores'],
    f = st.farmsteads[buyer.farmstead],
    { HERD } = VB['sim/rules'];
  for (const id of seller.members) if (!buyer.members.includes(id)) st.pawns[id].retired = id !== seller.holder; // the seller aims for none
  for (const id of buyer.members) st.pawns[id].retired = false;
  Stores.put(st, buyer, Stores.grainGood('barley'), 900, 'harvest');
  const isHand = (p) => p.alive && VB['sim/ages'].isHand(st, p),
    own = buyer.members.map((id) => st.pawns[id]).filter(isHand),
    others = st.pawns.filter((p) => isHand(p) && !buyer.members.includes(p.id));
  for (const p of own.slice(4)) p.retired = true;
  buyer.members.push(...others.slice(0, Math.max(0, 4 - own.length)).map((p) => p.id)); // four hands, for the reckoning alone
  check(G.cowGoal(st, buyer) === 4, `four hands with grain aim for four cows (${G.cowGoal(st, buyer)})`);
  const grain = Stores.grainOf(buyer);
  Stores.take(st, buyer, 'grain', grain, 'meal');
  check(G.cowGoal(st, buyer) === 1, `short of food to the harvest, one (${G.cowGoal(st, buyer)})`);
  Stores.put(st, buyer, Stores.grainGood('barley'), grain, 'harvest');
  const herd = H.makeHerd(st, buyer, 'cattle');
  H.addHead(st, herd, 'f', st.t - 4 * Sim.YEAR, 'cow');
  f.meadows.length = 1;
  f.meadows[0].inherent = 0.1;
  check(
    M.wantsCowMeadow(st, f, buyer) && !X.cowWanted(st, buyer),
    'a meadow too poor for two: a meadow first, no cow yet',
  );
  f.meadows[0].inherent = 10;
  check(
    !M.wantsCowMeadow(st, f, buyer) && X.cowWanted(st, buyer),
    'meadow enough for two: a second cow wanted, no meadow',
  );
  // a full byre: none, nor a meadow or hay for one
  const five = [1, 2, 3, 4, 5].map(() => H.addHead(st, herd, 'm', st.t - 3 * Sim.YEAR, 'steer'));
  check(!X.cowWanted(st, buyer), 'six in the byre: no other is wanted');
  herd.head.length -= five.length;
  // the hay of the next one is laid in too, beside the target of the one it has
  buyer.goods.hay = 0;
  const more = M.hayShort(st, f, buyer);
  plan.chosen = { hay: null, fields: null, wood: null, cow: 1, project: null };
  check(G.cowGoal(st, buyer) === 1, 'the head may choose one alone');
  check(M.hayShort(st, f, buyer) < more, 'and lays in no hay for another');
  plan.chosen = { hay: 1, fields: null, wood: null, cow: null, project: null };
  check(M.hayShort(st, f, buyer) < more, 'nor where the head has set the hay itself');
  plan.chosen = null;
  // its grain gone, it buys no more, but what it has is not too many
  Stores.take(st, buyer, 'grain', grain, 'meal');
  H.addHead(st, herd, 'f', st.t - 4 * Sim.YEAR, 'cow');
  check(G.cowGoal(st, buyer) === 1 && !G.hasMore(st, buyer), 'short of food, two cows are not too many for four hands');
  herd.head.length--;
  Stores.put(st, buyer, Stores.grainGood('barley'), grain, 'harvest');
  X.reviewWant(st, plan, buyer, 'day');
  check(
    plan.want && plan.want.from === seller.id,
    `the next is bought of one with more than it aims for: ${JSON.stringify(plan.want)}`,
  );
  // close to the stall she is led home only to a barn that holds her hay beside the first's
  const posted = (hay) => {
    buyer.goods.hay = hay;
    const out = [];
    VB['sim/kinds'].KINDS.lead.available(st, buyer, f, { doy: HERD.stall[0] - 2 }, (key) => out.push(key));
    return out.length;
  };
  const winter = H.winterNeed(st, buyer);
  Stores.take(st, buyer, 'grain', Stores.grainOf(buyer), 'meal'); // no grain to feed in the hay's place
  check(posted(winter) === 0, 'hay for the first alone: the second is not led home');
  check(posted(winter + HERD.hay.cow * HERD.stallDays) === 1, 'hay for both: she is');
  Stores.put(st, buyer, Stores.grainGood('barley'), grain, 'harvest');
  // of a farm that aims for all it has, none
  plan.want.from = null;
  for (const id of seller.members) st.pawns[id].retired = false;
  const cows = G.cowGoal(st, seller);
  const sh = H.herdOf(st, seller, 'cattle');
  sh.head = sh.head.filter((h) => h.sex !== 'f' || sh.head.filter((x) => x.sex === 'f').indexOf(h) < Math.max(cows, 1));
  if (cows > 0) {
    X.reviewWant(st, plan, buyer, 'day');
    check(
      plan.want && plan.want.from !== seller.id,
      'a farm that has no more than it aims for sells none to one that has a cow',
    );
  }
}

if (failed) process.exit(1);
console.log('cowwant ok');
