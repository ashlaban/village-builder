// @suite fast
// Journeys (VB-287; design.md, Between villages: A journey, Provisions and the season): a pawn whose new home lies in another village walks
// there, a leg a day from 6:00 to 18:00, sleeping where it stops, on food carried from the household it leaves; a move within a village is
// a walk to the new door, with no journey. On tiny states, with the page closed (Rules for cost, 7: the walk is the simulation's).
const { moved } = require('./lib/moved.js');
const assert = require('assert'),
  VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  probe = require('./lib/probe.js');
const { checkState } = require('./lib/invariants.js'),
  { canon, sha, kept } = require('./lib/canon.js');
const hash = (st) => sha(canon(kept(st)));
const { moveTo: move, refreshRoles } = VB['sim/heirs'],
  moveTo = (st, id, hh) => {
    move(st, id, hh);
    refreshRoles(st);
  },
  { killPawn } = VB['sim/lifecycle'],
  { feedHousehold } = VB['sim/hunger'];
const { homeSpot } = VB['sim/agents'],
  { tileAt } = VB['sim/pose'],
  Stores = VB['sim/stores'],
  Road = VB['sim/roadpots'];
const { DAY, WORK, TRAVEL } = VB['sim/rules'];
const hourOf = (st) => st.t - Math.floor(st.t / DAY) * DAY;
const to = (st, h) => Sim.advance(st, (((h - hourOf(st)) % DAY) + DAY) % DAY || DAY); // to the next h:00
const adultOf = (st, hh) =>
  hh.members.find((id) => id !== hh.holder && st.pawns[id].age >= 14 && st.pawns[id].age < 60);
const villageOf = (st, hh) => st.farmsteads[hh.farmstead].village;

// ---- within a village: the pawn walks to the new door, and no journey is opened ----
{
  const st = probe.state();
  to(st, 10);
  const [h0, h1] = st.households.filter((h) => villageOf(st, h) === 0);
  const id = adultOf(st, h0),
    a = st.agents[id],
    [x0, y0] = [a.x, a.y];
  moveTo(st, id, h1.id);
  assert.strictEqual(st.away.length, 0, 'a move within a village opens no journey');
  assert.strictEqual(st.pawns[id].household, h1.id, 'the household changes at the act');
  assert.ok(a.x === x0 && a.y === y0 && !!a.homeward && a.path, 'the pawn is where it was, and walks home');
  Sim.advance(st, 3);
  const [x, y] = homeSpot(st, a);
  assert.ok(Math.hypot(a.x - x, a.y - y) < 1e-6 || !a.homeward, 'it has reached the new door, or gone on to work');
  assert.deepStrictEqual(checkState(st), [], 'invariants after a move within a village');
}

// ---- between two villages a long day's walk apart (166 tiles of meadow, about 21 hours at 8 tiles an hour): a bride walks, the evening she
// sets out, a day and the next morning ----
const W = 180,
  far = () =>
    tinyState(
      tinyWorld(Array(9).fill('.'.repeat(W)), { seed: 7 }),
      [
        { at: [6, 4], farms: 1, sizes: [5] },
        { at: [W - 8, 4], farms: 1, sizes: [5] },
      ],
      { seed: 7 },
    );
const st = far(),
  home = st.households[0],
  left = st.households[1];
const bride = left.members.find((id) => id !== left.holder && st.pawns[id].sex === 'f' && st.pawns[id].age >= 14);
assert.ok(bride !== undefined, 'a bride in the far village');
to(st, 15);
Stores.put(st, left, 'grain', 50, 'harvest', { barley: 50 });
const a = st.agents[bride];
VB['sim/agents'].release(st, a); // what she has sown so far is reckoned first
const grain0 = Stores.grainOf(left);
moveTo(st, bride, home.id);
const j = st.away[0],
  hours = VB['sim/villagehours'].hoursBetween(st, 1, 0),
  days = Math.ceil(hours / TRAVEL.dayWalk);
assert.ok(hours > TRAVEL.dayWalk && Number.isFinite(hours), `the villages lie ${hours} hours apart`);
assert.ok(
  j && j.pawn === bride && j.to === st.farmsteads[home.farmstead].house && st.away.length === 1,
  'one journey to her new home',
);
assert.strictEqual(a.journey, 'walk', 'at 15:00 she sets out at once');
assert.ok(Math.abs(j.food - days - TRAVEL.spare) < 1e-9, `provisions for ${days} days and the spare: ${j.food}`);
assert.ok(
  Math.abs(grain0 - Stores.grainOf(left) - (days + TRAVEL.spare) / Road.packRate(st, j)) < 1e-9,
  'taken from the household she leaves, cooked on the road (a rough meal on the fire with no pot)',
);
assert.ok(moved(left, 'away', 'grain') < 0, "a store movement with the reason 'away'");
assert.ok(
  st.pawns[bride].events.some((k) => st.record[k].kind === 'setOut'),
  'setOut in her record',
);
const route = new Set(a.path.map((p) => tileAt(st, p[0], p[1]))); // where in the tiles, and those beside them, her way goes (sim/smallhex)
let stops = 0;
const save = { at: null };
for (let d = 0; d <= days + 1 && st.away.length; d++) {
  to(st, WORK[1]);
  if (!st.away.length) break;
  stops++;
  assert.strictEqual(a.journey, 'rest', `at 18:00 on day ${d} she has stopped`);
  assert.ok(!a.inside && route.has(tileAt(st, a.x, a.y)), `at 18:00 on day ${d} she is on the route, outdoors`);
  const x = a.x,
    y = a.y;
  Sim.advance(st, 1);
  assert.ok(a.x === x && a.y === y, 'she sleeps where she stopped');
  if (save.at === null) save.at = JSON.parse(JSON.stringify(Sim.save(st)));
  // at midnight she eats from what she carries, and her new household's meal leaves her out
  to(st, 0);
  home.goods.meals = 0;
  Stores.put(st, home, 'meals', 40, 'cooking');
  const others = home.members.filter((id) => id !== bride).reduce((s, id) => s + (st.pawns[id].age >= 14 ? 1 : 0.5), 0);
  feedHousehold(st, home);
  assert.ok(
    Math.abs(40 - home.goods.meals - others) < 1e-9,
    `the household's meal is the others' (${40 - home.goods.meals} of ${others})`,
  );
  assert.strictEqual(
    st.pawns[bride].hungerLog[st.pawns[bride].hungerLog.length - 1],
    0,
    'she ate her ration from her provisions',
  );
  to(st, WORK[0]);
  Sim.advance(st, 0.2);
  if (st.away.length) assert.strictEqual(a.journey, 'walk', 'at 6:00 her next leg starts');
}
assert.ok(stops >= 1 && stops <= days, `${stops} nights on the road, at most ${days}`);
to(st, WORK[1]);
assert.strictEqual(st.away.length, 0, 'she has arrived');
assert.ok(
  st.pawns[bride].events.some((k) => st.record[k].kind === 'arrived'),
  'arrived in her record',
);
assert.deepStrictEqual(checkState(st), [], 'invariants after the journey');

// ---- a save made with a pawn on the road loads and plays as the unbroken run ----
{
  const a1 = Sim.load(st.w, JSON.parse(JSON.stringify(save.at))),
    b1 = Sim.load(st.w, JSON.parse(JSON.stringify(save.at)));
  const back = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(b1))));
  assert.strictEqual(a1.away.length, 1, 'the save holds the open journey');
  for (const s of [a1, back]) Sim.advance(s, 2 * DAY); // from the first night's stop: a day's walk, a night and the last leg
  for (const k of ['away', 'agents', 'pawns', 'households'])
    assert.strictEqual(canon(a1[k]), canon(back[k]), `continued ${k}`);
  assert.strictEqual(a1.away.length, 0, 'the loaded run arrives too');
}

// ---- a death on the road drops the journey; nothing to give: she walks unprovisioned, and hungry ----
{
  const s = far(),
    hh = s.households[0],
    from = s.households[1];
  const id = adultOf(s, from);
  to(s, 20);
  for (const h of [hh, from]) Stores.take(s, h, 'grain', Stores.grainOf(h), 'spoilage');
  moveTo(s, id, hh.id);
  assert.ok(
    s.away.length === 1 && s.away[0].food === 0 && s.agents[id].journey === 'rest',
    'at 20:00 she waits for 6:00, unprovisioned',
  );
  to(s, 0);
  assert.strictEqual(
    s.pawns[id].hungerLog[s.pawns[id].hungerLog.length - 1],
    1,
    'with nothing carried, she goes hungry',
  );
  to(s, 10);
  assert.strictEqual(s.agents[id].journey, 'walk', 'she walks from 6:00');
  killPawn(s, id, 'killed');
  assert.strictEqual(s.away.length, 0, 'the journey is dropped at her death');
  const died = s.record.find((e) => e && e.kind === 'died' && e.pawn === id);
  assert.ok(died && Number.isInteger(died.tile), 'the died event names where she fell');
  assert.deepStrictEqual(checkState(s), [], 'invariants after a death on the road');
}
// ---- the household a pawn joins gives nothing until she is there (VB-676; no teleporting) ----
{
  const s = far(),
    hh = s.households[0],
    from = s.households[1];
  const id = adultOf(s, from);
  to(s, 10);
  Stores.take(s, from, 'grain', Stores.grainOf(from), 'spoilage');
  Stores.put(s, hh, 'grain', 80, 'harvest', { barley: 80 });
  VB['sim/work'].reckonAll(s); // the seed its hands have sown so far
  const g0 = Stores.grainOf(hh);
  moveTo(s, id, hh.id);
  assert.strictEqual(s.away[0].food, 0, 'nothing carried: the old store was empty');
  assert.strictEqual(Stores.grainOf(hh), g0, 'the store she joins gave nothing');
}
// ---- a child born to a mother on the road is born where she is, and walks on to the same home (VB-425; no teleporting) ----
{
  const s = far(),
    hh = s.households[0],
    from = s.households[1];
  const mid = from.members.find((id) => id !== from.holder && s.pawns[id].sex === 'f' && s.pawns[id].age >= 14);
  const dad = hh.members.find((id) => s.pawns[id].sex === 'm' && s.pawns[id].age >= 14);
  to(s, 10);
  moveTo(s, mid, hh.id);
  Sim.advance(s, 2);
  const m = s.agents[mid],
    [mx, my] = VB['sim/pose'].placeOf(s, m); // a walker's place, from its leg (VB-473)
  assert.ok(
    m.journey === 'walk' && Math.hypot(mx - homeSpot(s, m)[0], my - homeSpot(s, m)[1]) > 200,
    'the mother is far from home',
  );
  const p = s.pawns[mid],
    n = s.pawns.length;
  p.pregnantUntil = s.t;
  p.pregnantBy = dad;
  s.rng.births.fix = 0.99;
  VB['sim/births'].dailyBirths(s);
  delete s.rng.births.fix;
  assert.strictEqual(s.pawns.length, n + 1, 'a child is born');
  const c = s.agents[n];
  assert.ok(
    Math.hypot(c.x - mx, c.y - my) < 1e-6 && !c.inside,
    "the child is at the mother's tile, outdoors, not at home",
  );
  assert.ok(
    s.away.some((j) => j.pawn === n && j.to === s.farmsteads[hh.farmstead].house),
    'it travels to the home',
  );
  assert.deepStrictEqual(checkState(s), [], 'invariants after a birth on the road');
  for (let d = 0; d < 3 && s.away.length; d++) Sim.advance(s, DAY);
  assert.ok(!s.away.some((j) => j.pawn === n), 'the child arrives too');
  assert.ok(Math.hypot(c.x - homeSpot(s, c)[0], c.y - homeSpot(s, c)[1]) < 60, 'and is at its home village');
}

// ---- the player's command to a pawn on the road is refused with the reason (decided: refused, not held) ----
{
  const s = far(),
    hh = s.households[0],
    id = adultOf(s, s.households[1]);
  to(s, 10);
  moveTo(s, id, hh.id);
  for (const verb of ['walkTo', 'work', 'goHome', 'idle']) {
    const r = VB['sim/commands'].issue(s, { actor: id, verb, target: null, args: {}, source: 'player' });
    assert.ok(r && !r.ok && /on the road/.test(JSON.stringify(r)), `${verb} is refused: on the road`);
  }
}

// ---- a gift from kin further than a day's walk is carried (VB-291): taken at the start, booked at arrival, the carrier home ----
{
  const s = far(),
    rec = s.households[0],
    giv = s.households[1],
    id = adultOf(s, giv);
  to(s, 8);
  Stores.put(s, giv, 'grain', 200, 'harvest', { barley: 200 });
  const g0 = Stores.grainOf(giv),
    r0 = Stores.grainOf(rec);
  const r = VB['sim/commands'].issue(s, {
    actor: giv.holder,
    verb: 'give',
    target: rec.id,
    args: { good: 'grain', n: 25, carrier: id },
    source: 'player',
  });
  assert.strictEqual(r, true, 'the gift is agreed: ' + JSON.stringify(r));
  const j = s.away.find((x) => x.pawn === id);
  assert.ok(
    j && j.why === 'carry' && j.gift.n === 25 && j.to === s.farmsteads[rec.farmstead].house,
    'a carry journey to the receiver',
  );
  assert.ok(g0 - Stores.grainOf(giv) >= 25 - 1e-9, 'the grain left the giver at the start');
  assert.strictEqual(Stores.grainOf(rec), r0, 'the receiver has not got it yet');
  assert.ok(
    Math.abs(j.food - TRAVEL.spare - 2 * Math.ceil(VB['sim/villagehours'].hoursBetween(s, 1, 0) / TRAVEL.dayWalk)) <
      1e-9,
    'provisions for there and back, and the spare',
  );
  assert.strictEqual(s.pawns[id].household, giv.id, "the carrier stays his household's");
  let arrived = false;
  for (let d = 0; d < 8 && s.away.length; d++) {
    Sim.advance(s, DAY / 2);
    assert.deepStrictEqual(checkState(s), [], "invariants on the carrier's way, step " + d);
    if (!arrived && s.away[0] && s.away[0].back) {
      arrived = true;
      assert.ok(
        rec.ledger.some((e) => e.kind === 'gift' && e.from),
        'the receiver books the gift when he arrives',
      );
    }
  }
  assert.ok(arrived && !s.away.length, 'he delivered and walked home');
  assert.ok(
    s.pawns[id].events.some((k) => s.record[k].kind === 'arrived'),
    'arrived in his record',
  );
}
// ---- a carrier whose pack runs out eats from the grain it carries (Kim, 12 Dec 2026): the gift arrives that much lighter, the giver told
{
  const s = far(),
    rec = s.households[0],
    giv = s.households[1],
    id = adultOf(s, giv);
  to(s, 8);
  Stores.put(s, giv, 'grain', 200, 'harvest', { barley: 200 });
  VB['sim/commands'].issue(s, {
    actor: giv.holder,
    verb: 'give',
    target: rec.id,
    args: { good: 'grain', n: 25, carrier: id },
    source: 'player',
  });
  const j = s.away.find((x) => x.pawn === id);
  j.food = 0; // the pack is gone
  const need = VB['sim/ages'].rationOf(s, s.pawns[id]);
  VB['sim/journeys'].feedAway(s);
  const ate = 25 - j.gift.n;
  assert.ok(
    Math.abs(ate - need / Road.packRate(s, j)) < 1e-9,
    `a day's ration cooked from the gift on the road (${ate})`,
  );
  assert.ok(Math.abs(j.gift.parts.barley - j.gift.n) < 1e-9, 'its crops in their mix');
  const log = s.pawns[id].hungerLog;
  assert.strictEqual(log[log.length - 1], 0, 'and the carrier is fed');
  assert.ok(
    giv.holder === id || s.pawns[giv.holder].events.some((k) => s.record[k].kind === 'carrierAte'),
    'the giver is told',
  );
  assert.deepStrictEqual(checkState(s), [], 'invariants after a meal from the load');
  // a load too small for the day's meal: all of it is eaten, and feeds packRate of its weight (cooked on the road)
  j.gift.n = j.gift.parts.barley = need / 2;
  VB['sim/journeys'].feedAway(s);
  assert.ok(j.gift.n < 1e-9, 'the small load is eaten up');
  assert.ok(
    Math.abs(log[log.length - 1] - (1 - Road.packRate(s, j) / 2)) < 1e-9,
    `and the carrier goes short of the rest (${log[log.length - 1]})`,
  );
  // eaten whole, no crop is left below nothing by rounding, whatever the load (4% of loads were: the store refused what arrived)
  const kept = j.gift;
  for (let i = 1; i <= 200; i++) {
    j.gift = { ...kept, n: i / 300, parts: { barley: i / 300 } };
    VB['sim/events'].emit(s, 'packShort', { stay: j, need: 1, give: () => {} });
    assert.strictEqual(j.gift.parts.barley, 0, `a load of ${i / 300} eaten whole`);
  }
  j.gift = kept;
  // a load that is not grain is no meal
  Object.assign(j.gift, { n: 3, parts: {}, good: 'salt' });
  VB['sim/journeys'].feedAway(s);
  assert.strictEqual(j.gift.n, 3, 'salt carried is not eaten');
  assert.strictEqual(log[log.length - 1], 1, 'and the carrier goes hungry');
  // a load eaten whole on the road is no gift when its carrier arrives: nothing received, nothing told of
  j.gift = { ...kept, n: 0, parts: { barley: 0 }, good: undefined };
  j.food = 10;
  const told = () => s.pawns[rec.holder].events.filter((k) => s.record[k].kind === 'gift').length,
    before = told();
  for (let i = 0; i < 5 * 24 && j.gift; i++) Sim.advance(s, 1);
  assert.strictEqual(j.gift, null, 'the empty-handed carrier arrives');
  assert.strictEqual(told(), before, 'and gives nothing');
}
// ---- repayments fetched from a far farm (playtest 21 Dec 2026): fed at home for each trip there and back, given a drink at each house,
// and once worn below FETCH.rest he stays home and what is left lies for his household's hands; before, such a fetcher walked on hungry
// and dry, stop after stop, and died on the road ----
{
  const s = far(),
    rec = s.households[0],
    deb = s.households[1],
    { FETCH } = VB['sim/journeys'];
  Stores.put(s, deb, 'grain', 300, 'harvest', { barley: 300 });
  Stores.put(s, rec, 'grain', 300, 'harvest', { barley: 300 });
  to(s, 8);
  for (let i = 0; i < 4; i++)
    assert.strictEqual(VB['sim/gifts'].setAside(s, deb, rec, 12.5), true, 'a repayment set aside');
  const j = s.away.find((x) => x.why === 'fetch'),
    id = j.pawn,
    trip = 2 * Math.ceil(VB['sim/villagehours'].hoursBetween(s, 0, 1) / TRAVEL.dayWalk);
  assert.strictEqual(j.gift.stops.length, 4, 'one fetch for the four stops');
  let low = 100,
    fedAgain = false,
    was = j.food;
  for (let d = 0; d < 64; d++) {
    Sim.advance(s, DAY / 4);
    const k = s.away.find((x) => x.pawn === id);
    if (k && k.food > was + 1e-9 && k.food >= trip + TRAVEL.spare - 1e-9) fedAgain = true;
    if (k) was = k.food;
    low = Math.min(low, s.pawns[id].health);
  }
  assert.ok(fedAgain, 'at home between trips his pack is filled for the next, there and back');
  assert.ok(
    s.pawns[id].alive && low > 100 * FETCH.rest - 5,
    `never worn far below FETCH.rest (lowest ${low.toFixed(1)})`,
  );
  assert.ok(!s.away.some((x) => x.pawn === id), 'he is home');
  assert.deepStrictEqual(checkState(s), [], 'invariants after the fetch');
}
// ---- the player's gift is carried (VB-1111): the giver's store falls when the load is taken up, the receiver's rises when the carrier
// sets it down at its door, and not a step before; a back-load at most; nothing is carried within a farmstead ----
{
  const s = probe.state(),
    issue = VB['sim/commands'].issue;
  to(s, 8);
  const [giv, rec] = s.households.filter((h) => villageOf(s, h) === 0),
    id = giv.holder;
  Stores.put(s, giv, 'grain', 200, 'harvest', { barley: 200 });
  const gift = (n, carrier, target = rec.id) => ({
    actor: giv.holder,
    verb: 'give',
    target,
    args: { good: 'grain', n, carrier },
    source: 'player',
  });
  assert.strictEqual(
    Sim.giftCarriers(s, giv, rec.id)[0],
    id,
    'the holder, the played pawn, is the first who may carry',
  );
  assert.ok(
    Sim.giftCarriers(s, giv, rec.id).every(
      (c) => s.pawns[c].household === giv.id && s.pawns[c].age >= 14 && s.pawns[c].age < 60,
    ),
    'the carriers are its adults',
  );
  assert.ok(
    /at most/.test(JSON.stringify(issue(s, gift(TRAVEL.load + 1, id)))),
    'more than a back-load is not carried by one pawn',
  );
  const g0 = Stores.grainOf(giv),
    r0 = Stores.grainOf(rec),
    count0 = VB.count.giftUncarried;
  assert.strictEqual(issue(s, gift(25, id)), true, 'the gift is agreed');
  const j = s.away.find((x) => x.pawn === id);
  assert.ok(j && j.why === 'carry' && j.gift.n === 25, 'the holder sets out with it');
  assert.ok(g0 - Stores.grainOf(giv) >= 25 - 1e-9, "the giver's store falls as the load is taken up");
  assert.strictEqual(Stores.grainOf(rec), r0, "and the receiver's has not risen");
  assert.strictEqual(Sim.giftCarriers(s, giv, rec.id).includes(id), false, 'on the road, he carries no second gift');
  const arrivedAt = () => s.pawns[id].events.some((k) => s.record[k].kind === 'arrived');
  let steps = 0;
  while (!arrivedAt() && steps < 20 * 10) {
    assert.strictEqual(Stores.grainOf(rec), r0, 'nothing reaches the receiver before the carrier does, step ' + steps);
    Sim.advance(s, 0.1);
    steps++;
    assert.deepStrictEqual(checkState(s), [], 'invariants on the way, step ' + steps);
  }
  assert.ok(arrivedAt() && steps > 0, 'he arrived, after a walk: ' + steps + ' steps');
  assert.ok(Math.abs(Stores.grainOf(rec) - r0 - 25) < 1e-9, "the receiver's store rises by the load as it is set down");
  assert.strictEqual(VB.count.giftUncarried, count0, 'none moved at once');
  Sim.advance(s, DAY);
  assert.ok(!s.away.some((x) => x.pawn === id), 'and he is home again');
  // within one farmstead nothing is carried, and no one is named to carry
  const same = s.households.find((h) => h !== giv && h.farmstead === giv.farmstead && !h.dissolved);
  if (same) assert.deepStrictEqual(Sim.giftCarriers(s, giv, same.id), [], 'no carrier within a farmstead');
}
// ---- a carrier who dies on the road lays the gift down where he fell, the receiver's (VB-850) ----
{
  const s = far(),
    rec = s.households[0],
    giv = s.households[1],
    id = adultOf(s, giv);
  to(s, 8);
  Stores.put(s, giv, 'grain', 200, 'harvest', { barley: 200 });
  VB['sim/commands'].issue(s, {
    actor: giv.holder,
    verb: 'give',
    target: rec.id,
    args: { good: 'grain', n: 25, carrier: id },
    source: 'player',
  });
  Sim.advance(s, 3);
  killPawn(s, id, 'killed');
  assert.strictEqual(s.away.length, 0, 'the journey ends');
  assert.ok(s.lying && s.lying.length >= 1, "the gift lies where he fell (and his pack with it, VB-962: the giver's)");
  const l = s.lying.find((x) => x.owner.type === 'household' && x.owner.id === rec.id);
  assert.ok(
    l.kind === 'leftGrain' && Math.abs(l.n - 25) < 1e-9 && l.owner.type === 'household' && l.owner.id === rec.id,
    "the receiver's, 25 of it",
  );
  assert.deepStrictEqual(checkState(s), [], "invariants after a carrier's death");
}
// ---- the suitor's visit (VB-289): a man with no woman within a day's walk plans a visit at his village's round, sets out on his winter
// morning for the nearest village beyond it, stays a day as its guest and walks home; then he may choose a woman of that village, and of
// no other beyond a day's walk. Three villages in a row: B 12.7 hours from A, C 15.8 hours ----
{
  const Rec = VB['sim/records'],
    M = VB['sim/matching'],
    { YEAR, SEASON_DAYS, ASK } = VB['sim/rules'],
    { hoursBetween } = VB['sim/villagehours'];
  const world3 = () => tinyWorld(Array(9).fill('.'.repeat(210)), { seed: 7 });
  const three = () => {
    const s = tinyState(
      world3(),
      [
        { at: [6, 4], farms: 1, sizes: [5] },
        { at: [156, 4], farms: 1, sizes: [5] },
        { at: [196, 4], farms: 1, sizes: [5] },
      ],
      { seed: 7 },
    );
    // an unmarried child of each house, made a grown man of A and a grown woman of B and of C
    const grown = (hh, sex, years) => {
      const id = hh.members.find((k) => k !== hh.holder && Rec.spouseOf(s, k) === null),
        p = s.pawns[id];
      p.sex = sex;
      p.born = s.t - (years + 0.5) * YEAR;
      p.age = years;
      return id;
    };
    const ids = [grown(s.households[0], 'm', 25), grown(s.households[1], 'f', 22), grown(s.households[2], 'f', 22)];
    VB['sim/wishes'].seedAsking(s);
    refreshRoles(s);
    return [s, ...ids];
  };
  const fed = (s) => {
    for (const p of s.pawns) {
      p.hunger = 0;
      p.hungerLog = [];
    }
  };
  // a visit may be planned on any day of the year (Kim, 25 Dec 2026): here from the first morning, in spring
  const first = 0,
    planOf = (s, id) => VB['sim/visits'].visitPlanOf(s, id),
    off = (s) => s.record.filter((e) => e && (e.kind === 'visitOff' || e.kind === 'journeyOff'));
  const [s, man, w1, w2] = three(),
    A = s.households[0],
    p = s.pawns[man],
    a = s.agents[man];
  const hAB = hoursBetween(s, 0, 1),
    hAC = hoursBetween(s, 0, 2);
  assert.ok(
    hAB > TRAVEL.dayWalk && hAC > hAB && hAC < Infinity,
    `B ${hAB} and C ${hAC} hours from A: both beyond a day's walk, B the nearer`,
  );
  Stores.put(s, A, 'grain', 3000, 'harvest', { barley: 3000 }); // the means to marry, and the visit's food above them
  const visit = (v) => VB['sim/commands'].issue(s, { actor: man, verb: 'visit', target: v, source: 'player' });
  Sim.advance(s, first + 11 - s.t);
  fed(s);
  assert.ok(
    /day's walk/.test(M.matchBar(s, man, w1).why),
    'before the visit a woman of B is beyond his choosing: ' + M.matchBar(s, man, w1).why,
  );
  assert.ok(!M.poolFor(s, 0).includes(w1), "and not in his village's pool");
  // he plans it once a season, half a season after his own asking day (sim/round matchDay)
  for (let d = 0; d <= SEASON_DAYS && !planOf(s, man); d++) {
    Sim.advance(s, DAY);
    fed(s);
  }
  const due = (Math.floor(s.t / DAY) + 1) * DAY + WORK[0];
  assert.deepStrictEqual(
    planOf(s, man),
    { pawn: man, village: 1, due, household: A.id },
    'in spring he plans a visit to B, the nearest, for the next morning: ' + JSON.stringify(planOf(s, man)),
  );
  assert.strictEqual(off(s).filter((e) => e.pawn === man).length, 0, 'and nothing keeps him home');
  assert.ok(/planned a visit already/.test(visit(2)), 'one visit a year: ' + visit(2));
  assert.deepStrictEqual(checkState(s), [], 'invariants with a visit planned');
  const planned = JSON.parse(JSON.stringify(Sim.save(s)));
  Sim.advance(s, due - 1 - s.t);
  fed(s);
  const g0 = Stores.grainOf(A),
    days = 2 * Math.ceil(hAB / TRAVEL.dayWalk) + TRAVEL.stay;
  Sim.advance(s, 1.2);
  const j = s.away.find((x) => x.pawn === man);
  assert.ok(
    j && j.why === 'visit' && j.village === 1 && j.to === s.villages[1].center && !j.back,
    'at 6:00 of the next day he sets out for the green of B',
  );
  assert.ok(!planOf(s, man), 'the plan is taken from the queue');
  assert.ok(
    Math.abs(j.food - days - TRAVEL.spare) < 1e-9 && days === 5,
    `a ration a day away, ${days} days, and the spare: ${j.food}`,
  );
  assert.ok(
    Math.abs(g0 - Stores.grainOf(A) - (days + TRAVEL.spare) / Road.packRate(s, j)) < 1e-6,
    "from his household's grain",
  );
  assert.strictEqual(a.journey, 'walk', 'he walks');
  let onRoad = null,
    guest = 0,
    t0 = s.t,
    home = null,
    hosted = null;
  for (let k = 0; k < 8 * 4 && s.away.length; k++) {
    Sim.advance(s, DAY / 4);
    assert.deepStrictEqual(checkState(s), [], 'invariants on the visit, step ' + k);
    const x = s.away.find((y) => y.pawn === man);
    if (!x) {
      home = s.t;
      break;
    }
    if (x.host !== undefined && hosted === null) hosted = { ...x };
    if (!x.back && onRoad === null && a.journey === 'rest') onRoad = JSON.parse(JSON.stringify(Sim.save(s)));
    if (
      x.back &&
      a.journey === 'rest' &&
      tileAt(s, a.x, a.y) !== undefined &&
      Math.hypot(a.x - s.w.hx[s.villages[1].center], a.y - s.w.hy[s.villages[1].center]) < 4 * s.w.R
    )
      guest++;
  }
  assert.deepStrictEqual(
    p.visited,
    { village: 1, t: p.visited && p.visited.t },
    'on arrival the visit is his: ' + JSON.stringify(p.visited),
  );
  const kinds = p.events
    .map((k) => s.record[k])
    .filter((e) => e.t >= due)
    .map((e) => e.kind);
  assert.deepStrictEqual(
    kinds.filter((k) => ['setOut', 'visited', 'arrived'].includes(k)),
    ['setOut', 'visited', 'arrived'],
    'setOut, visited and arrived in his record: ' + kinds,
  );
  assert.ok(
    s.record.some((e) => e && e.kind === 'visited' && e.pawn === man && e.village === 1 && !e.self),
    'the visit names the village',
  );
  // VB-1151: at B he asks the house of the woman he came for, whose head says yes: he sleeps under its roof, at its door
  assert.ok(
    hosted &&
      hosted.host === s.pawns[w1].household &&
      hosted.roof === 'house' &&
      hosted.bed === s.farmsteads[s.households[hosted.host].farmstead].house,
    'his bed is the house of the woman he came for: ' + JSON.stringify(hosted),
  );
  assert.ok(!s.away.some((x) => x.pawn === man && x.host !== undefined), 'and the bed is his no more when he is home');
  assert.ok(guest >= 4, `he stays a day at the green of B, its guest (${guest} quarter days there)`);
  // a day more once snow lies on the way home (since the days' spread, 20 Dec 2026, this mild winter's snow falls on winter day 4)
  const snowed = (s.climate.told & 1) !== 0,
    within = days + (snowed ? 1 : 0);
  assert.ok(
    home !== null && home - t0 > (days - 2) * DAY && home - t0 < within * DAY,
    `home again within ${within} days${snowed ? ', snow lying' : ''}: ${(home - t0) / DAY}`,
  );
  const pm = s.pawns[man];
  assert.ok(M.courts(s, pm, s.pawns[w1], 0, 1), 'now he may choose a woman of B');
  // the rule's case: she has not visited A this year (a woman of C may make her own visit in the living world)
  s.pawns[w2].visited = null;
  assert.ok(!M.courts(s, pm, s.pawns[w2], 0, 2), "and none of C, beyond a day's walk and not visited");
  assert.ok(
    M.poolFor(s, 0).includes(w1) && !M.poolFor(s, 0).includes(w2),
    "his village's pool holds B's people, not C's",
  );
  assert.ok(/visit already|this year's visit/.test(visit(2)), 'no second visit this year: ' + visit(2));
  // a save during the visit plays as the unbroken run
  assert.ok(onRoad, 'a save was made on the road');
  // each load gets a world of its own: they share none, as a plot's `fresh` mark reads the ground's `dev` the run before it changes it (VB-1150)
  const one = Sim.load(world3(), JSON.parse(JSON.stringify(onRoad))),
    two = Sim.load(
      world3(),
      JSON.parse(JSON.stringify(Sim.save(Sim.load(world3(), JSON.parse(JSON.stringify(onRoad)))))),
    );
  assert.ok(
    one.away.some((x) => x.why === 'visit' && !x.back),
    'the save holds the visit',
  );
  for (const x of [one, two]) Sim.advance(x, 6 * DAY);
  for (const k of ['away', 'pawns', 'households', 'visits', 'agents'])
    assert.strictEqual(canon(one[k]), canon(two[k]), `continued ${k}`);
  assert.strictEqual(canon(one.agents[man]), canon(two.agents[man]), 'continued: the visitor');
  assert.deepStrictEqual(one.pawns[man].visited, p.visited, 'the loaded run makes the same visit');
  assert.ok(!one.away.some((x) => x.pawn === man), 'and comes home');
  // he asks where a woman is he could marry, not where the only girl of the house is a child
  {
    const [q, m, w] = three(),
      { askBed } = VB['sim/hosting'];
    assert.strictEqual(askBed(q, m, 1), q.households[1], 'a woman free to marry: her house has him');
    for (const id of q.households[1].members)
      if (id === w || Rec.spouseOf(q, id) === null) q.pawns[id].born = q.t - 2 * YEAR;
    q.pawns[w].age = 2;
    assert.ok(
      VB['sim/wishes'].askingIn(q, 1).some((e) => e.pawn === w),
      'a girl waits in the asking queue from birth',
    );
    assert.strictEqual(askBed(q, m, 1), null, 'a house with a girl alone is not asked for a bed');
  }
  // VB-1151: a head who thinks ill of him will not have him: he sleeps at the green, as before
  {
    const q = Sim.load(s.w, planned),
      R = VB['sim/relations'],
      head = q.households[1].holder;
    for (const k of ['claim', 'border', 'refusedMatch', 'claim', 'border', 'refusedMatch']) R.remember(q, head, man, k);
    assert.ok(R.opinionOf(q, head, man) < 0, 'the head of B thinks ill of him: ' + R.opinionOf(q, head, man));
    let arrived = false,
      hostSeen = false;
    for (let k = 0; k < 8 * 4 && (!arrived || q.away.some((x) => x.pawn === man)); k++) {
      Sim.advance(q, DAY / 4);
      if (!planned || q.t < due) continue;
      const x = q.away.find((y) => y.pawn === man);
      if (x && x.guest) {
        arrived = true;
        if (x.host !== undefined || x.roof !== 'none' || x.bed !== null) hostSeen = true;
      }
      assert.deepStrictEqual(checkState(q), [], 'invariants on the refused visit, step ' + k);
    }
    assert.ok(arrived && !hostSeen, 'refused, he sleeps at the green: guest ' + arrived + ', hosted ' + hostSeen);
  }
  // a household that can no longer spare the food on his morning keeps him home, and the log says so
  {
    const q = Sim.load(s.w, planned),
      hh = q.households[0];
    assert.strictEqual(!!planOf(q, man), true, 'the save holds the plan');
    Stores.take(q, hh, 'grain', Stores.grainOf(hh) - 150, 'spoilage'); // fed for now, and short of its means
    // it has asked, and asked to borrow (grain and seed, VB-1973), this season already (VB-691: its head would ask at once, and be
    // given), and the season before its morning too, where that is another (a loan taken then is repaid at its reviews, which sends him
    // out hauling the grain, and away he does not set out at all)
    const asked = (t) => (hh.askedIn = hh.borrowedIn = hh.seedAskedIn = Math.floor(t / (SEASON_DAYS * DAY)));
    const turn = (asked(q.t) + 1) * SEASON_DAYS * DAY;
    if (turn < due + 1) Sim.advance(q, turn - q.t);
    asked(due + 1);
    Sim.advance(q, due + 1 - q.t);
    assert.ok(
      !q.away.some((x) => x.why === 'visit') && !planOf(q, man) && !q.pawns[man].visited,
      'short of its means he does not set out',
    );
    assert.ok(
      off(q).filter((e) => e.pawn === man).length === 1 &&
        /cannot spare the food for a visit/.test(off(q).find((e) => e.pawn === man).text),
      'and his life says why',
    );
  }
  // a household short of its means plans none, and his life says so
  {
    const [q, m2] = three(),
      h2 = q.households[q.pawns[m2].household];
    // short by the test's own hand (flour counts as food: Kim, 11 Dec 2026): its grain down to 150 and no flour, as above
    const short = () => {
      Stores.take(q, h2, 'grain', Math.max(0, Stores.grainOf(h2) - 150), 'spoilage');
      Stores.take(q, h2, 'flour', Stores.heldOf(h2, 'flour'), 'spoilage');
      fed(q);
    };
    short();
    for (let d = 0; d <= SEASON_DAYS && !off(q).some((e) => e.pawn === m2); d++) {
      Sim.advance(q, DAY);
      short();
      assert.ok(!planOf(q, m2), 'he plans no visit');
    }
    assert.strictEqual(
      off(q).filter((e) => e.pawn === m2).length,
      1,
      'short of the means, he stays home: ' + JSON.stringify(off(q)),
    );
  }
  // ---- the player's journey (VB-292): the played pawn plans a visit by the same verb, at the same cost and season; its opportunities
  // list the villages it might visit, nearest first; a head may plan one for a son or daughter it speaks for ----
  const visitsOf = (q, id) => Sim.opportunities(q, id).filter((o) => o.verb === 'visit');
  const walked = (q, id, dueAt) => {
    // to its morning, and on until it is home again: its visit as it sets out, and the grain packed for it
    Sim.advance(q, dueAt - 1 - q.t);
    fed(q);
    const home = q.households[q.pawns[id].household],
      before = moved(home, 'away', 'grain');
    Sim.advance(q, 1.2);
    const state = Sim.visitState(q, id),
      pack = before - moved(home, 'away', 'grain');
    for (let k = 0; k < 12 * 4 && q.away.some((x) => x.pawn === id); k++) {
      Sim.advance(q, DAY / 4);
      assert.deepStrictEqual(checkState(q), [], 'invariants on the played visit, step ' + k);
    }
    return { ...state, pack };
  };
  {
    // a played man: he chooses C, the farther village, before his village's round would have sent him to B
    const [q, m2, v1, v2] = three(),
      hh = q.households[0];
    Stores.put(q, hh, 'grain', 3000, 'harvest', { barley: 3000 });
    assert.strictEqual(Sim.inhabit(q, m2), true);
    Sim.advance(q, first + 11 - q.t);
    fed(q);
    const spring = visitsOf(q, m2);
    assert.deepStrictEqual(
      spring.map((o) => o.target),
      [1, 2],
      'his opportunities list B and C, the nearest first: ' + JSON.stringify(spring),
    );
    assert.ok(
      spring.every((o) => o.when === 'spare' && o.visit.who === m2 && o.visit.name === null && o.why === null),
      'he may plan either in spring: ' + JSON.stringify(spring),
    );
    assert.ok(
      spring[0].visit.days === 5 && spring[0].visit.rations === 5 && spring[0].visit.place === q.villages[1].name,
      'B: 5 days, 5 rations: ' + JSON.stringify(spring[0].visit),
    );
    assert.ok(
      /does not speak for/.test(Sim.orderVisit(q, q.player.pawn, v1, 0)),
      'the player orders no visit for one its pawn does not speak for',
    );
    assert.strictEqual(Sim.visitState(q, m2), null, 'no visit yet');
    const n0 = hash(q);
    visitsOf(q, m2);
    Sim.visitState(q, m2);
    assert.strictEqual(hash(q), n0, 'asking changes nothing');
    assert.strictEqual(Sim.orderVisit(q, q.player.pawn, m2, 1), true, 'the played man plans a visit to B');
    assert.strictEqual(Sim.orderVisit(q, q.player.pawn, m2, null), true, 'and calls it off');
    assert.match(String(Sim.orderVisit(q, q.player.pawn, m2, null)), /planned no visit/, 'nothing left to call off');
    assert.strictEqual(Sim.orderVisit(q, q.player.pawn, m2, 2), true, 'the played man plans a visit to C');
    const plan = Sim.visitState(q, m2);
    assert.ok(
      plan.state === 'planned' && plan.village === 2 && planOf(q, m2),
      'planned, as the round would store it: ' + JSON.stringify(planOf(q, m2)),
    );
    assert.ok(
      visitsOf(q, m2).every((o) => /planned a visit already/.test(o.why)),
      'and no second',
    );
    Sim.advance(q, 10); // his head's own choices: they plan no other
    assert.deepStrictEqual(planOf(q, m2).village, 2, 'his plan is left as it is');
    const out = walked(q, m2, plan.due),
      days = 2 * Math.ceil(hAC / TRAVEL.dayWalk) + TRAVEL.stay;
    assert.ok(
      out.state === 'away' && out.village === 2 && out.daysLeft === days,
      `under way, ${days} days left by his pack: ` + JSON.stringify(out),
    );
    // his pack, taken from the household's grain as he sets out (VB-1951: the store's level is no measure, a harvest brought in meanwhile)
    assert.ok(
      out.pack >= days / Road.packRate(q, null) - 1e-6,
      `at the same cost: a ration a day from his household's grain (${out.pack})`,
    );
    assert.deepStrictEqual(
      q.pawns[m2].visited,
      { village: 2, t: q.pawns[m2].visited && q.pawns[m2].visited.t },
      'the visit is his',
    );
    assert.strictEqual(Sim.visitState(q, m2), null, 'and he is home');
    assert.ok(M.poolFor(q, 0).includes(v2), "his village's pool holds C's women, not B's");
    assert.ok(M.courts(q, q.pawns[m2], q.pawns[v2], 0, 2), 'and he may choose a woman of C');
  }
  {
    // a played woman of B visits A: the round's men choose, so she is in the pool of A's men, and no other woman of her village is
    const [q, m2, v1, v2] = three(),
      hh = q.households[1];
    Stores.put(q, hh, 'grain', 3000, 'harvest', { barley: 3000 });
    assert.strictEqual(Sim.inhabit(q, v1), true);
    Sim.advance(q, first + 11 - q.t);
    fed(q);
    const opps = visitsOf(q, v1);
    assert.ok(
      opps.length === 1 && opps[0].target === 0 && opps[0].why === null,
      'her opportunities list A, where a man she could marry lives: ' + JSON.stringify(opps),
    );
    assert.ok(!M.poolFor(q, 0).includes(v1), "before her visit she is not in the pool of A's men");
    assert.strictEqual(Sim.orderVisit(q, q.player.pawn, v1, 0), true, 'the played woman plans a visit to A');
    walked(q, v1, Sim.visitState(q, v1).due);
    assert.deepStrictEqual(
      q.pawns[v1].visited,
      { village: 0, t: q.pawns[v1].visited && q.pawns[v1].visited.t },
      'the visit is hers',
    );
    // the rule's case: the woman of C has made no visit of her own to A (she may, in the living world, as her household's grain allows)
    q.pawns[v2].visited = null;
    const pool = M.poolFor(q, 0);
    assert.ok(
      pool.includes(v1) && pool.filter((id) => id === v1).length === 1,
      "after it she is in the pool of A's men, once",
    );
    assert.ok(!pool.includes(v2), 'a woman of C is not there');
    assert.ok(M.courts(q, q.pawns[m2], q.pawns[v1], 0, 1), 'and a man of A may choose her');
    assert.strictEqual(
      M.matchBar(q, m2, v1).why === null || !/day's walk/.test(M.matchBar(q, m2, v1).why),
      true,
      "the day's walk no longer bars the match",
    );
  }
  {
    // a played head plans the visit of a daughter of the house, whom it speaks for: her own act, listed under her name
    const [q, , v1] = three(),
      hh = q.households[1],
      head = hh.holder;
    Stores.put(q, hh, 'grain', 3000, 'harvest', { barley: 3000 });
    Sim.inhabit(q, head);
    Sim.advance(q, first + 11 - q.t);
    fed(q);
    assert.strictEqual(Rec.spokesmanOf(q, v1), head, 'the head speaks for her');
    const hers = visitsOf(q, head).filter((o) => o.visit.who === v1);
    assert.ok(
      hers.length === 1 &&
        hers[0].target === 0 &&
        hers[0].visit.name === Rec.fullName(q.pawns[v1]) &&
        hers[0].why === null,
      "the head's opportunities list her visit, by her name: " + JSON.stringify(hers),
    );
    assert.strictEqual(Sim.orderVisit(q, q.player.pawn, v1, 0), true, 'the head plans it');
    // (her own plan: the other houses' sons may plan theirs, now that a house that has milled its grain can spare the food)
    assert.deepStrictEqual(planOf(q, v1).village, 0, 'the plan is hers');
  }
  {
    // an unplayed head sends a daughter of the house, by the verb `sendVisit`, as a man would go himself; one who speaks for no one is refused
    const [q, , v1] = three(),
      hh = q.households[1],
      head = hh.holder;
    Stores.put(q, hh, 'grain', 3000, 'harvest', { barley: 3000 });
    assert.ok(
      /does not speak for/.test(
        VB['sim/commands'].issue(q, {
          actor: v1,
          verb: 'sendVisit',
          target: head,
          args: { village: 0 },
          source: 'pawn',
        }),
      ),
      'a daughter sends no one',
    );
    assert.ok(q.player === null || q.player === undefined || q.player.pawn !== head, 'no player');
    Sim.advance(q, first + 11 - q.t);
    fed(q);
    for (let d = 0; d <= SEASON_DAYS && !planOf(q, v1); d++) {
      // once a season (sim/round matchDay)
      Sim.advance(q, DAY);
      fed(q);
    }
    assert.ok(planOf(q, v1)?.village === 0, 'the head sent the daughter, unplayed: ' + JSON.stringify(planOf(q, v1)));
  }
}
console.log(
  `journeys: a walk home within a village; a bride across ${Math.round(hours)} hours in ${stops + 1} legs, provisioned for ${days} days; save, death and hunger on the road; a suitor's visit, there and back; the played pawn's visit, a man's, a woman's and a daughter's by the head`,
);
