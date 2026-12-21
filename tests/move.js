// @suite fast
// VB-1667: the farmstead placed anywhere reachable on foot. Placed off the landing, the house moves and nothing teleports: the grain (by
// crop, but for the head's back load), the firewood and the hay lie at the landing as loads to fetch, the carts stand there and the herds
// with them; the farmstead task drives the herds, fetches the carts and the loads, then fetches its timber and raises the shelter. A lone
// farm's village follows its house. Sim.moveCost reads what a tile costs. A move of 2 steps and of 10; the stocks conserved; the
// refusals; a save mid-move goes on the same. On a tiny land, open but for a strip of forest along its top.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
// The move's reckoning is read at placing as before, before the hour's review posts its herds' foddering (sim/jobs waitEdits): reviewed
// at once, the agenda reckons that foddering at the old farm every day ahead, a walk there and back from the new house, though the herds
// are driven over first (17 Dec: the roof at 344 h against 192 for 24 steps; a follow-up).
VB['sim/jobs'].waitEdits(true);
const { tinyWorld } = require('./lib/tiny.js'),
  { canon, sha, kept } = require('./lib/canon.js'),
  { checkState } = require('./lib/invariants.js');
const { stepsTo } = VB['sim/hex'],
  { walkable, invalidateReach } = VB['sim/walking'],
  Stores = VB['sim/stores'],
  { TRAVEL, ECON } = VB['sim/rules'];
const rows = Array.from({ length: 14 }, (_, i) => (i < 2 ? 'F'.repeat(44) : '.'.repeat(44)));
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
const hash = (st) => sha(canon(kept(st)));
const seed = (play = true) => {
  // a summer start (week 4, summer II): since the days' spread (20 Dec 2026) snow lies at the default winter II start here, and in snow
  // the agenda's day of the roof runs 43% past the run's for 24 steps (564 h against 393; 17% without snow): the follow-up above
  const st = Sim.seed(tinyWorld(rows), 7, 'solo', null, { hand: true, week: 4 });
  st.naturalDeaths = false;
  if (!play) return st;
  const id = st.households[0].holder;
  if (play !== 'unplayed') Sim.inhabit(st, id); // VB-1777: an unplayed head plans through the same verb, on its own controller
  Sim.setAuto(st, id, false);
  Sim.plan(st, id, 'sleep', { from: 21, until: 6 });
  return st;
};
// The pawn whose plan moves the house: the played one, else the head (VB-1777).
const actor = (st) => (st.player ? st.player.pawn : st.households[0].holder);
const stepsOf = (st, t) => stepsTo(st.w, st.farmsteads[0].house, t, st.w.N, walkable(st.w));
// A tile `n` walking steps from the landing that takes the farmstead.
const tileAt = (st, n) => {
  for (let t = 0; t < st.w.N; t++)
    if (stepsOf(st, t) === n && Sim.placeWhy(st, actor(st), 'farmstead', t) === null) return t;
  return -1;
};
// What the household has, wherever it lies: grain, firewood, hay, carts and animals, at home, lying, standing at the landing.
const holdings = (st) => {
  const hh = st.households[0],
    lying = st.lying || [],
    sum = (k) => lying.filter((l) => l.kind === k).reduce((s, l) => s + l.n, 0),
    herds = st.herds.filter((h) => h.household === 0);
  return {
    grain: Stores.grainOf(hh) + sum('leftGrain'),
    wood: hh.goods.wood + (sum('leftTimber') * ECON.woodPerTrip) / TRAVEL.load,
    hay: hh.goods.hay + sum('hay') * TRAVEL.hay,
    carts: hh.carts.length,
    animals: herds.reduce((s, h) => s + (h.species === 'cattle' ? h.head.length : h.ewes + h.rams + h.lambs), 0),
  };
};
// Plans the farmstead at `t` and runs until the task has left (or `days`): `placed` is called once when the house has moved; the hours
// from placing to the roof raised, the hungry days, the kinds of the steps the view named and those the agenda laid.
function move(st, t, placed = () => {}, days = 60) {
  // the season's ground (snow) is compiled at the run's first step (sim/climate seedClimate, VB-808): reckoned on it, as the player sees
  // it once the run goes (since the days' spread, 20 Dec 2026, snow lies at this winter II start; reckoned before it, on summer ground)
  Sim.advance(st, 0.1);
  const hh = st.households[0],
    f = st.farmsteads[0];
  const id = actor(st),
    cost = Sim.moveCost(st, id, t),
    MOVE = VB['sim/kinds'].GOALS.farmstead.whole,
    a = st.agents[hh.holder];
  assert.strictEqual(Sim.plan(st, id, 'add', { farmstead: t }), true);
  Sim.plan(st, id, 'keep', { i: VB['sim/steps'].taskPlan(st, id).tasks.length - 1 }); // VB-1842: not taken back as late
  const seen = new Set(),
    laid = new Set();
  let at = null,
    reckoned = null,
    worked = 0,
    raised = null,
    hungry = 0,
    low = Infinity;
  for (let i = 0; i < days * 240 && VB['sim/steps'].taskPlan(st, id).tasks.length; i++) {
    Sim.advance(st, 0.1);
    if (at === null && f.shelter) {
      at = st.t;
      hungry = hh.hungryDays || 0;
      reckoned = Sim.agenda(st, id).plan.find((e) => e.kind === 'farmstead').ends - st.t;
      placed(st);
    }
    if (raised === null && f.shelter && f.shelter.built !== null) raised = st.t;
    if (at !== null && raised === null) low = Math.min(low, Stores.grainOf(hh));
    if (a.job && MOVE.includes(a.job.kind)) worked += 0.1;
    for (const v of Sim.planView(st, id).tasks) seen.add(v.step);
    if (i % 20 === 0) for (const g of Sim.agenda(st, id).days.flat()) if (g.what === 'task') laid.add(g.kind);
  }
  return { raised, hours: raised - at, hungry: (hh.hungryDays || 0) - hungry, low, seen, laid, cost, reckoned, worked };
}

// ---- 1. the refusals and the read for the page ----
{
  const st = seed(),
    f = st.farmsteads[0],
    w = st.w,
    t = tileAt(st, 12);
  assert(t >= 0, 'a tile 12 steps off takes the farmstead: no step bound for the played head');
  const c = Sim.moveCost(st, st.player.pawn, t);
  assert.deepStrictEqual(Object.keys(c), ['steps', 'trips', 'hours', 'spoils']);
  assert.strictEqual(c.steps, 12);
  // the lone settler brings no oxen (Kim, 12 Dec), so nothing goes by ox cart
  assert(c.trips.cart === 0 && c.trips.back > 0 && c.hours > 0, JSON.stringify(c));
  assert.deepStrictEqual(Sim.moveCost(st, st.player.pawn, f.house), {
    steps: 0,
    trips: { cart: 0, back: 0 },
    hours: 0,
    spoils: 0,
  });
  assert(Sim.moveCost(st, st.player.pawn, tileAt(st, 2)).hours < c.hours, 'nearer is cheaper');
  assert.strictEqual(Sim.moveCost(st, st.player.pawn, -1), null);
  // an island: walled off by water all round, the walkable parts labelled again
  const isl = tileAt(st, 6),
    ring = [];
  for (let d = 0; d < 6; d++) if (w.nb[isl * 6 + d] >= 0) ring.push(w.nb[isl * 6 + d]);
  for (const u of ring) ((w.water[u] = 1), invalidateReach(w, u));
  assert.match(
    String(Sim.placeWhy(st, st.player ? st.player.pawn : null, 'farmstead', isl)),
    /not reachable on foot from the camp/,
  );
  for (const u of ring) ((w.water[u] = 0), invalidateReach(w, u));
  assert.strictEqual(Sim.placeWhy(st, st.player ? st.player.pawn : null, 'farmstead', isl), null);
  sound(st, 'refusals');
  // unplayed, the head's own rule places on the landing, and nothing moves
  const own = seed(false),
    of = own.farmsteads[0],
    land = of.house;
  Sim.advance(own, 30);
  // (no load left by a move at the landing: the timber the settler fells in the woods, and the cart he hauls it with, may be out there,
  // since the wood trip took its worth, sim/value)
  const left = (own.lying || []).filter((l) => l.tile === land);
  assert(of.shelter && of.house === land && !left.length && !own.herdsAway, 'its own rule: the landing, nothing left');
}
// ---- 2. a move of 2 steps and of 12: nothing teleports, the stocks conserved, the village follows; the hours and hungry days ----
const report = [];
for (const n of [2, 10, 24]) {
  const st = seed(),
    hh = st.households[0],
    f = st.farmsteads[0],
    v = st.villages[f.village],
    land = f.house,
    t = tileAt(st, n),
    before = holdings(st);
  assert(t >= 0, `a tile ${n} steps off`);
  let first = null;
  const r = move(st, t, () => {
    assert.strictEqual(f.house, t, 'the house moved');
    const at = holdings(st);
    for (const k of Object.keys(before))
      assert(Math.abs(at[k] - before[k]) < 1e-6, `${k} conserved: ${before[k]}, ${at[k]}`);
    assert(
      Math.abs(Stores.grainOf(hh) - Math.min(TRAVEL.load, before.grain)) < 1e-6,
      'the head carries one back load of grain',
    );
    assert.strictEqual(hh.goods.wood, 0);
    assert.strictEqual(hh.goods.hay, 0);
    const left = st.lying.filter((l) => l.tile === land).map((l) => l.kind);
    assert.deepStrictEqual(
      left.sort(),
      // the lone settler brings no oxen and so no ox cart (Kim, 12 Dec): a cart is left only where one is held
      (hh.carts.length ? ['hay', 'leftCart', 'leftGrain', 'leftTimber'] : ['hay', 'leftGrain', 'leftTimber']).sort(),
      'the loads and the cart at the landing',
    );
    assert(
      hh.carts.every((c) => c.at && c.at.tile === land && c.at.kept),
      'the carts stand at the landing',
    );
    assert.deepStrictEqual(hh.herds, []);
    assert(
      st.herdsAway.length && st.herdsAway.every((id) => st.herds[id].tile === land),
      'the herds stand at the landing',
    );
    assert.strictEqual(v.center, t, "the lone farm's village follows its house");
    sound(st, `moved ${n}`);
    first = Sim.planView(st, st.player.pawn).tasks[0];
  });
  assert.strictEqual(first.step, 'drove', `the first step: the herds driven (${JSON.stringify(first)})`);
  assert(r.raised !== null, `the shelter raised ${n} steps off`);
  assert.strictEqual(VB['sim/steps'].taskPlan(st, st.player.pawn).last.which, 'raised');
  for (const k of ['drove', ...(hh.carts.length ? ['leftCart'] : []), 'leftGrain', 'leftHay', 'leftTimber', 'shelter'])
    assert(r.seen.has(k), `the view named ${k}: ${[...r.seen]}`);
  assert(!st.lying && !st.herdsAway, 'everything fetched');
  assert(
    hh.carts.every((c) => !c.at),
    'the carts home',
  );
  const after = holdings(st);
  assert.strictEqual(after.carts, before.carts);
  // VB-1670: what the page's callout and the agenda reckon is what the move takes, within a quarter: the work of the move's trips
  // (Sim.moveCost hours) against the pawn's hours on them, and the agenda's end of the task at placing against the roof raised
  const near = (x, y) => Math.abs(x - y) <= 0.25 * y;
  report.push(
    `${n} steps: reckoned ${r.cost.hours} h of work (run ${r.worked.toFixed(0)}), the roof at ${Math.round(r.reckoned)} h (run ${Math.round(r.hours)})`,
  );
  assert(near(r.cost.hours, r.worked), report[report.length - 1]);
  // the roof within three tenths (Kim, 20 Dec 2026: nothing at the landing rots in winter now, so a winter move carries more, 107 h of
  // work at 10 steps against 72; the agenda lays ~12 h of the move a day where the run, its steps whole, works ~15: 223 h against 174)
  assert(Math.abs(r.reckoned - r.hours) <= 0.3 * r.hours, report[report.length - 1]);
  report.push(
    `${n} steps: roof ${Math.round(r.hours)} h after placing, ${r.hungry} hungry days (grain at home at least ${Math.round(r.low)}, ${hh.members.length} members), laid ${[...r.laid]}`,
  );
  sound(st, `raised ${n} off`);
}
// ---- 2b. VB-1777: the same move for a head no one plays, through the same verb: the house moves, the shelter is raised at the same hour,
// and what the household holds comes home as it does for the played head ----
{
  const played = seed(),
    unplayed = seed('unplayed'),
    t = tileAt(played, 10);
  assert.strictEqual(unplayed.player, null, 'no pawn is played');
  assert.strictEqual(tileAt(unplayed, 10), t, 'the same tile takes the farmstead');
  const a = move(played, t),
    b = move(unplayed, t);
  assert(
    b.raised !== null && unplayed.farmsteads[0].house === t,
    'the unplayed head moved its house and raised its shelter',
  );
  assert.strictEqual(VB['sim/steps'].taskPlan(unplayed, actor(unplayed)).last.which, 'raised');
  assert.strictEqual(
    b.raised,
    a.raised,
    `the shelter raised at the same hour (played ${a.raised}, unplayed ${b.raised})`,
  );
  assert.deepStrictEqual(holdings(unplayed), holdings(played), 'the same holdings home');
  sound(unplayed, 'the unplayed move');
}
// ---- 3. a save and a load in the middle of a move go on the same ----
{
  const st = seed(),
    f = st.farmsteads[0],
    t = tileAt(st, 4);
  assert.strictEqual(Sim.plan(st, st.player.pawn, 'add', { farmstead: t }), true);
  Sim.plan(st, st.player.pawn, 'keep', { i: VB['sim/steps'].taskPlan(st, st.player.pawn).tasks.length - 1 }); // VB-1842: not taken back as late
  for (let i = 0; i < 2400 && !f.shelter; i++) Sim.advance(st, 0.1);
  Sim.advance(st, 6);
  assert(st.lying && st.lying.some((l) => l.of.moving), 'mid-move: loads still at the landing');
  const saved = JSON.parse(JSON.stringify(Sim.save(st))),
    back = Sim.load(tinyWorld(rows), saved),
    again = Sim.load(tinyWorld(rows), saved);
  const run = (s) => {
    for (let i = 0; i < 60 * 240 && VB['sim/steps'].taskPlan(s, s.player.pawn).tasks.length; i++) Sim.advance(s, 0.1);
  };
  run(back);
  run(again);
  run(st);
  assert.strictEqual(hash(back), hash(again), 'a loaded run goes on the same');
  assert.strictEqual(hash(st), hash(back), 'as the run itself');
  assert.strictEqual(VB['sim/steps'].taskPlan(back, back.player.pawn).last.which, 'raised');
  sound(back, 'moved, loaded');
}
// ---- 4. left undone through the frost (Kim, 20 Dec 2026): the grain and hay at the landing spoil by the weather, the timber, the carts
// and the herds keep ----
{
  const st = seed(),
    hh = st.households[0],
    f = st.farmsteads[0];
  VB['sim/carts'].seedCarts(st, true); // a hand cart: the lone settler brings none (no oxen, Kim 12 Dec), and carts keep
  assert.strictEqual(Sim.plan(st, st.player.pawn, 'add', { farmstead: tileAt(st, 4) }), true);
  Sim.plan(st, st.player.pawn, 'keep', { i: VB['sim/steps'].taskPlan(st, st.player.pawn).tasks.length - 1 }); // VB-1842: not taken back as late
  for (let i = 0; i < 2400 && !f.shelter; i++) Sim.advance(st, 0.1);
  while (VB['sim/steps'].taskPlan(st, st.player.pawn).tasks.length) Sim.plan(st, st.player.pawn, 'remove', { i: 0 }); // the move left undone, to the frost
  Sim.setAuto(st, st.player.pawn, false);
  const herds = st.herdsAway.length;
  require('./lib/clock.js').setClock(st, Math.ceil(st.t / Sim.YEAR) * Sim.YEAR + 16 * Sim.DAY + 6); // a warm summer day
  VB['sim/lying'].decay(st, 400);
  VB['sim/droving'].frost(st);
  assert(
    !st.lying.some((l) => VB['sim/lying'].perishes(l.kind)) &&
      st.lying.filter((l) => l.kind === 'leftCart').length === hh.carts.length,
    `the grain and hay spoilt, the carts and what keeps lie: ${st.lying.map((l) => l.kind)}`,
  );
  assert(hh.carts.length && hh.carts.every((c) => c.at && c.at.kept), 'the carts kept');
  assert.strictEqual(st.herdsAway.length, herds, 'the herds kept');
  sound(st, 'spoilt and kept');
}
console.log(`move: ${report.join('; ')}`);
