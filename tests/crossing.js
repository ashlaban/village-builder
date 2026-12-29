// @suite integration
// A boat between islands (Kim, 25 Dec 2026; sim/sea, sim/boating): one of a household takes its boat over the open sea with grain for kin, or
// to fetch what kin give, and home again; the boat is out meanwhile and not fished from; none goes while the sea is shut by its ice, nor
// is anyone out on it at night; a boat whose rower dies on the other island is lost.
const holdWeddings = require('./lib/wed.js');
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const { passage } = VB['sim/boating'],
  { BOATS, landingOf, seaWay, rowHours, islandOf } = VB['sim/sea'],
  { fishingPlace } = VB['sim/drying'],
  { tileAt, placeOf } = VB['sim/pose'],
  { killPawn } = VB['sim/lifecycle'],
  Stores = VB['sim/stores'];
const { DAY, SPEED } = VB['sim/rules'];
const LAND = 14;
// two villages on islands `sea` tiles of water apart, the first one's household with a boat (`owner`: whose)
function islands(sea, owner = 0) {
  const row = '~~~' + '.'.repeat(LAND) + '~'.repeat(sea) + '.'.repeat(LAND) + '~~~',
    open = Array(3).fill('~'.repeat(row.length)),
    w = tinyWorld([...open, ...Array(9).fill(row), ...open], { seed: 7 }),
    st = tinyState(
      w,
      [
        { at: [4 + LAND / 2, 7], farms: 1, sizes: [5] },
        { at: [2 + LAND + sea + LAND / 2, 7], farms: 1, sizes: [5] },
      ],
      { seed: 7 },
    ),
    [a, b] = st.households;
  for (const hh of [a, b]) VB['sim/projectplans'].dropAll(st, 'household', hh.id);
  const hh = st.households[owner],
    f = st.farmsteads[hh.farmstead],
    tile = landingOf(w, st.villages[f.village].center),
    water = [0, 1, 2, 3, 4, 5].map((k) => w.nb[tile * 6 + k]).find((j) => j >= 0 && w.ocean[j]);
  hh.boat = { tile, water, house: f.house, built: st.t, tarred: st.t };
  return { st, w, a, b };
}
const to = (st, h) => Sim.advance(st, (((h - (st.t % DAY)) % DAY) + DAY) % DAY || DAY); // to the next h:00
const summer = (st) => {
  while (VB['sim/rules'].cal(st.t).season !== 1) Sim.advance(st, DAY);
  to(st, 7);
};
const give = (st, a, b, n) => {
  Stores.put(st, a, 'grain', 2000, 'harvest', { barley: 2000 });
  const carrier = VB['sim/exchange'].carrierOf(st, a);
  assert(carrier >= 0, 'one of the household is free to go');
  const r = VB['sim/commands'].issue(st, {
    actor: a.holder,
    verb: 'give',
    target: b.id,
    args: { good: 'grain', n, carrier },
    source: 'help',
  });
  assert.strictEqual(r, true, 'the gift is given: ' + r);
  return carrier;
};

// ---- the way: shore to shore over the sea, straight, bounded by a day's rowing ----
{
  const { st, w, a, b } = islands(20),
    [u, v] = st.villages.map((x) => landingOf(w, x.center)),
    p = seaWay(w, u, v);
  assert(p && p[0] === u && p[p.length - 1] === v, 'a way from landing to landing');
  assert(
    p.slice(1, -1).every((t) => w.ocean[t]),
    'over the sea alone',
  );
  assert(islandOf(w, u) !== islandOf(w, v), 'on two islands');
  assert.deepStrictEqual(seaWay(w, v, u), p.slice().reverse(), 'the same way back');
  assert.strictEqual(rowHours(p), (BOATS.put + BOATS.pace * (p.length - 1)) / SPEED);
  summer(st);
  const go = passage(st, a, b.farmstead);
  assert(
    go && go.hours > rowHours(p) && go.hours < rowHours(p) + 4,
    `the walks and the rowing: ${go && go.hours} hours`,
  );
  assert.strictEqual(passage(st, b, a.farmstead), null, 'none for a household with no boat');
  const wide = islands(170);
  summer(wide.st);
  assert.strictEqual(passage(wide.st, wide.a, wide.b.farmstead), null, 'none over a sea wider than a day at the oars');
}

// ---- there and back with a gift ----
{
  const { st, w, a, b } = islands(20);
  summer(st);
  const f = st.farmsteads[a.farmstead],
    id = give(st, a, b, 40),
    j = st.away.find((x) => x.pawn === id),
    home = a.boat.tile;
  assert(j && j.why === 'carry' && j.boat && j.boat.hh === a.id && j.boat.home === home, 'he goes by the boat');
  const place = fishingPlace(st, a, f);
  assert(!place || !place.boat, 'nobody fishes from a boat that is out');
  assert.strictEqual(passage(st, a, b.farmstead), null, 'nor does another go by it');
  let rowed = 0,
    landed = false;
  const t0 = st.t;
  while (st.away.includes(j) && st.t < t0 + 3 * DAY) {
    Sim.advance(st, 0.2);
    const at = tileAt(st, ...placeOf(st, st.agents[id]));
    if (w.ocean[at]) rowed++;
    if (islandOf(w, at) === islandOf(w, st.farmsteads[b.farmstead].house)) landed = true;
    assert.deepStrictEqual(checkState(st), [], 'invariants on the way');
  }
  assert(landed && rowed > 2, `he rows over and lands (${rowed} looks, five an hour)`);
  assert(!st.away.includes(j), 'and is home again');
  assert(a.boat && a.boat.tile === home, 'the boat with him, at its shore');
  assert.strictEqual(st.routeFallbacks, 0, 'no walk was a line drawn over the sea');
}

// ---- asked of kin over the sea: the asker's household fetches it by its own boat ----
{
  const { st, a, b } = islands(20);
  summer(st);
  const { farOf } = VB['sim/exchange'];
  assert.strictEqual(farOf(st, b, a), false, 'fetched by the asker, whose boat it is');
  assert.strictEqual(farOf(st, a, b), true, 'carried by the giver, whose boat it is');
  a.boat = null;
  assert.strictEqual(farOf(st, a, b), null, 'with no boat, beyond reach');
}

// ---- grain bought over the sea: the buyer's own boat takes the goods out and the grain home ----
{
  const { st, w, a, b } = islands(20),
    Food = VB['sim/foodbuy'];
  summer(st);
  Stores.take(st, a, 'grain', Stores.grainOf(a) * 0.9, 'away');
  Stores.put(st, a, 'tar', 6, 'away');
  Stores.put(st, b, 'grain', 5000, 'harvest', { barley: 5000 });
  VB['sim/board'].countAll(st);
  const buy = Food.bestBuy(st, a, Food.shortOf(st, a));
  assert(buy && buy.from === b, 'the other island sells');
  assert.strictEqual(buy.price.days, 0, 'for goods alone: too far to work there');
  const had = [Stores.grainOf(a), Stores.heldOf(b, 'tar')],
    args = { basis: 'food', wants: { good: 'grain', n: buy.n }, gives: buy.price };
  Food.buyFood(st, a);
  if (!st.away.some((j) => j.boat))
    VB['sim/commands'].issue(st, { actor: a.holder, verb: 'offer', target: b.holder, args, source: 'player' });
  const j = st.away.find((x) => x.boat);
  assert(j && j.why === 'fetch', 'one of the buyer sets out by the boat');
  for (let k = 0; k < 3 * DAY && st.away.includes(j); k++) Sim.advance(st, 1);
  assert(!st.away.includes(j) && a.boat, 'home, and the boat');
  assert(Stores.heldOf(b, 'tar') > had[1], "the tar is the seller's");
  assert(Stores.grainOf(a) > had[0], "the grain the buyer's");
  a.boat = null;
  assert.strictEqual(Food.bestBuy(st, a, 500), null, 'without a boat nobody there is asked');
  assert.deepStrictEqual(checkState(st), [], 'invariants after it');
  assert(!w.ocean[tileAt(st, ...placeOf(st, st.agents[j.pawn]))]);
}

// ---- nobody is out at sea at night: too late in the day, he waits by the boat ----
{
  const { st, w, a, b } = islands(60);
  summer(st);
  to(st, 14);
  const id = give(st, a, b, 40);
  for (let k = 0; k < 4 * DAY; k++) {
    Sim.advance(st, 1);
    const h = st.t % DAY;
    if (h >= 19 || h < 6) assert(!w.ocean[tileAt(st, ...placeOf(st, st.agents[id]))], `at ${h}:00 he is on land`);
  }
  assert.strictEqual(st.agents[id].away, undefined, 'home within four days');
}

// ---- given in the evening, he rows over from 6:00; the sea shut or the boat gone by then, he stays and what he was to bring goes back ----
for (const lost of [false, true]) {
  const { st, w, a, b } = islands(20);
  summer(st);
  to(st, 18);
  const id = give(st, a, b, 40),
    e = st.consignments[0];
  assert(e && e.pawn === id && e.sea, 'the gift waits for the morning');
  if (lost) a.boat = null;
  while (st.t % DAY > 7 || st.t % DAY < 5.85) {
    Sim.advance(st, 0.1);
    assert.strictEqual(st.agents[id].away, undefined, 'at home until 6:00');
  }
  Sim.advance(st, 0.1);
  const j = st.away.find((x) => x.gift === e.gift);
  assert.strictEqual(!!j, !lost, 'sets out by the boat, if there is one');
  if (j) assert(j.boat && j.boat.hh === a.id, 'the boat goes with him');
  let back = 0;
  for (let k = 0; k < 6 * DAY; k++) {
    const waits = st.consignments.length,
      had = Stores.grainOf(a);
    Sim.advance(st, 1);
    if (waits && !st.consignments.length) back = Stores.grainOf(a) - had;
    assert.deepStrictEqual(checkState(st), [], 'invariants all along');
  }
  assert(st.consignments.length === 0 && !st.away.some((x) => x.gift === e.gift), 'over and home, or let go');
  const got = b.ledger.some((x) => x.kind === 'gift' && x.n > 0);
  assert.strictEqual(got, !lost, `the grain ${lost ? 'never came' : 'came'}`);
  if (lost) assert(back > 30, `and is in its own store again (${back})`);
  assert(!w.ocean[tileAt(st, ...placeOf(st, st.agents[id]))]);
}

// ---- shut by its ice the sea is not crossed ----
{
  const { st, w, a, b } = islands(20);
  summer(st);
  const td = VB['sim/climate'].tileDates(w, st.climate.warmth),
    p = seaWay(w, a.boat.tile, landingOf(w, st.villages[1].center)),
    was = td.dates.slice(),
    D = VB['sim/climate'].DATES;
  assert(passage(st, a, b.farmstead), 'open in summer');
  td.dates[6 * p[5] + D.indexOf('soundShut')] = 0;
  td.dates[6 * p[5] + D.indexOf('open')] = 1000;
  assert.strictEqual(passage(st, a, b.farmstead), null, 'shut by one tile of ice on the way');
  td.dates.set(was);
}

// ---- a rower who dies on the other island leaves the boat there ----
{
  const { st, w, a, b } = islands(20);
  summer(st);
  const id = give(st, a, b, 40),
    over = islandOf(w, st.farmsteads[b.farmstead].house);
  for (let k = 0; k < 60 && islandOf(w, tileAt(st, ...placeOf(st, st.agents[id]))) !== over; k++) Sim.advance(st, 0.2);
  killPawn(st, id, 'illness');
  assert.strictEqual(a.boat, null, 'the boat is lost');
  assert.deepStrictEqual(checkState(st), [], 'invariants after it');
}

// ---- a suitor's visit over the sea, and the one who moves rowed over: by one of its old home's, or fetched by the new home's ----
for (const owner of [0, 1]) {
  const { st, w, a, b } = islands(20, owner);
  summer(st);
  to(st, 5); // the two come of age on the day, so that neither has gone courting before
  const { YEAR } = VB['sim/rules'],
    grown = (hh, sex, years) => {
      const id = hh.members.find((k) => k !== hh.holder && VB['sim/records'].spouseOf(st, k) === null),
        p = st.pawns[id];
      Object.assign(p, { sex, born: st.t - (years + 0.5) * YEAR, age: years });
      return id;
    },
    man = grown(a, 'm', 25),
    woman = grown(b, 'f', 22);
  VB['sim/wishes'].seedAsking(st);
  VB['sim/heirs'].refreshRoles(st);
  for (const hh of [a, b]) Stores.put(st, hh, 'grain', 5000, 'harvest', { barley: 5000 });
  const [guest, village] = owner ? [woman, 0] : [man, 1],
    home = owner ? b : a,
    r = VB['sim/commands'].issue(st, { actor: guest, verb: 'visit', target: village, source: 'player' });
  assert.strictEqual(r, true, 'a visit over the sea is planned: ' + r);
  const M = VB['sim/matching'];
  assert(!M.poolFor(st, 0).includes(owner ? woman : man) || !owner, 'before it nobody there may be asked');
  Sim.advance(st, 1.2);
  const j = st.away.find((x) => x.pawn === guest);
  assert(j && j.why === 'visit' && j.boat && j.boat.hh === home.id, 'the guest goes by the boat');
  for (let k = 0; k < 8 * 24 && st.away.includes(j); k++) {
    Sim.advance(st, 1);
    assert.deepStrictEqual(checkState(st), [], 'invariants on the visit');
  }
  assert(!st.away.includes(j) && st.pawns[guest].visited && home.boat, 'there and home again, and the boat');
  // home again, the guest's side soon asks there of itself
  const asked = () => st.offers.some((o) => o.basis === 'match' && o.gives.man === man && o.wants.woman === woman);
  for (let k = 0; k < 2 * 24 && !asked(); k++) Sim.advance(st, 1);
  assert(asked(), 'a match is asked over the sea');
  // the two betrothed, to live with him: she is fetched by his household's boat, or rowed over by one of her own
  for (const id of [man, woman]) assert.strictEqual(VB['sim/unwed'].notFreeWhy(st, st.pawns[id]), null);
  assert.strictEqual(M.boatBetween(st, st.pawns[man], st.pawns[woman], 0, 1), true, 'a boat joins the two houses');
  to(st, 7);
  st.betrothals = [
    { man, woman, home: a.id, terms: VB['sim/terms'].defaults(st, man, woman, a.id), courted: true, since: st.t },
  ];
  VB['sim/events'].emit(st, 'betrothed', { man, woman });
  holdWeddings(st);
  const f = st.away.find((x) => x.why === 'ferry');
  assert(f && f.boat.hh === home.id, 'one of the household with the boat rows');
  assert.strictEqual(f.brings, owner ? undefined : woman, 'to fetch her, or with her');
  assert.strictEqual(VB['sim/records'].spouseOf(st, man) === woman, !!owner, 'fetched, she marries when he is there');
  let atSea = 0;
  for (let k = 0; k < 5 * 24 * 5 && (st.away.length || VB['sim/records'].spouseOf(st, man) !== woman); k++) {
    Sim.advance(st, 0.2);
    const s = st.agents[woman];
    if (w.ocean[tileAt(st, ...placeOf(st, s))]) atSea++;
    assert.deepStrictEqual(checkState(st), [], 'invariants on the way to the wedding');
  }
  assert.strictEqual(VB['sim/records'].spouseOf(st, man), woman, 'they are married');
  assert(atSea > 2, 'she is rowed over: ' + atSea);
  assert(!st.away.length, 'all are home');
  assert.strictEqual(st.pawns[woman].household, a.id, 'she lives with him');
  assert.strictEqual(
    islandOf(w, tileAt(st, ...placeOf(st, st.agents[woman]))),
    islandOf(w, st.farmsteads[a.farmstead].house),
    'on his island',
  );
  assert(home.boat, 'and the boat is home');
  assert.strictEqual(st.routeFallbacks, 0, 'no walk was a line drawn over the sea');
}
// ---- a reason for a boat: one of the household has nobody to marry on foot and somebody over the sea (sim/drying boatUse, sim/visits) ----
{
  const { st, w, a, b } = islands(20);
  a.boat = null;
  const { YEAR, FISH } = VB['sim/rules'],
    f = st.farmsteads[a.farmstead],
    v = st.villages[f.village],
    [m, s] = a.members.filter((k) => k !== a.holder && VB['sim/records'].spouseOf(st, k) === null),
    q = b.members.find((k) => k !== b.holder && VB['sim/records'].spouseOf(st, k) === null),
    be = (id, sex, years) => {
      Object.assign(st.pawns[id], { sex, born: st.t - (years + 0.5) * YEAR, age: years });
      VB['sim/wishes'].seedAsking(st);
      VB['sim/heirs'].refreshRoles(st);
    },
    { boatShore } = VB['sim/drying'],
    want = () => !!VB['sim/makings'].makingOf('boat').look.want(st, a, f, VB['sim/rules'].cal(st.t));
  assert(boatShore(st, f.house) && w.ocean[boatShore(st, f.house).water], `the sea within ${FISH.reach} steps`);
  // ice that bears, and no bank to be had: a boat lies on no ice (a populous game, seed 7, year 30)
  {
    const { ground } = w,
      river = w.river.slice();
    w.ground = { cost: new Float64Array(w.N).fill(1) }; // lint-allow: owner a constructed state
    for (let t = 0; t < w.N; t++) {
      if (!w.water[t] && t !== f.house && w.nb.slice(t * 6, t * 6 + 6).some((j) => j >= 0 && w.water[j]))
        w.river[t] = 1;
    }
    assert.strictEqual(boatShore(st, f.house), null, 'no boat on the ice');
    w.ground = ground; // lint-allow: owner a constructed state
    w.river.set(river);
  }
  if (!v.wood.length) v.wood.push(v.center);
  for (const id of [m, s, q]) be(id, 'm', 8);
  Stores.put(st, a, 'grain', 1500 - Stores.grainOf(a), 'harvest', { barley: 1500 - Stores.grainOf(a) });
  assert(!want(), 'no use for a boat, with no one of an age to marry');
  be(m, 'm', 25);
  assert(!want(), 'nor with nobody over the sea to marry');
  be(q, 'f', 22);
  assert(want(), 'a boat is wanted to court over the sea');
  const held = Stores.grainOf(a);
  Stores.take(st, a, 'grain', held, 'gift');
  assert(!want(), 'not by a household short of food');
}
// ---- a made good bought over the sea: ordered, fetched and paid in the boat; without a boat, a reason to build one (sim/seabuy) ----
{
  const { st, a, b } = islands(20),
    plan = st.plans.households.get(a.id),
    f = st.farmsteads[a.farmstead],
    tar = (hh) => Stores.heldOf(hh, 'tar');
  summer(st);
  Stores.put(st, a, 'grain', 3000, 'harvest', { barley: 3000 });
  Stores.put(st, b, 'tar', 6, 'away');
  VB['sim/board'].countAll(st);
  const { goodShort } = VB['sim/woodsale'],
    { orderOver, fetchOver } = VB['sim/seabuy'];
  assert(goodShort(st, a, 'tar') > 0, 'it lacks tar and cannot make it');
  const [had, sold, grain] = [tar(a), tar(b), Stores.grainOf(b)];
  plan.buy = null;
  orderOver(st, a);
  assert(plan.buy && plan.buy.from === b.id && plan.buy.good === 'tar', 'ordered on the other island');
  fetchOver(st, a);
  const j = st.away.find((x) => x.boat);
  assert(j && j.why === 'fetch' && plan.buy === null, 'fetched by its boat');
  for (let k = 0; k < 3 * DAY && st.away.includes(j); k++) Sim.advance(st, 1);
  assert(!st.away.includes(j) && a.boat, 'home, and the boat');
  assert(tar(a) > had && tar(b) < sold, 'the tar changed hands');
  assert(Stores.grainOf(b) > grain - 40, 'for grain brought over');
  assert(!VB['sim/obligations'].due(st, { type: 'household', id: a.id }, 'debtor', 'loan').length, 'nothing is owed');
  assert.deepStrictEqual(checkState(st), [], 'invariants after it');
  a.boat = null;
  const want = () => !!VB['sim/makings'].makingOf('boat').look.want(st, a, f, VB['sim/rules'].cal(st.t));
  for (const id of [...a.members, ...b.members]) st.pawns[id].sex = 'm'; // no match over the sea
  if (!st.villages[0].wood.length) st.villages[0].wood.push(st.villages[0].center);
  Stores.take(st, a, 'grain', Stores.grainOf(a) - 1500, 'gift');
  Stores.take(st, a, 'tar', tar(a), 'gift');
  assert(want(), 'a boat is wanted to buy tar');
  Stores.take(st, b, 'tar', tar(b), 'gift');
  assert(!want(), 'not with none to be had there');
}

// ---- with no way over nobody sets out, and what was set aside goes back ----
{
  const { st, a, b } = islands(20);
  summer(st);
  a.boat = null;
  Stores.put(st, b, 'salt', 40, 'away');
  const had = Stores.heldOf(b, 'salt');
  VB['sim/gifts'].setAside(st, b, a, 20, { kind: 'sale', good: 'salt' });
  assert(!st.away.length && !st.consignments.length, 'nobody goes');
  assert.strictEqual(Stores.heldOf(b, 'salt'), had, "the salt is its seller's still");
}
console.log('crossing ok');
