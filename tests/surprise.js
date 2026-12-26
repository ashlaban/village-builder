// @suite fast
// When a head thinks its household's year over again (sim/surprise), on the probe's small village with its balance and thought set by
// hand: a plan whose year goes as thought stands; a new season, a new head, a player's edit, a window some days on, a store short now and
// a balance moved too far on its planning day have it thought over; a poor head lets more pass than a good one; the review's year stages run then only.
const assert = require('assert');
const VB = require('../src/load.js');
const { TRAVEL, DAY, YEAR, SEASON_DAYS, WEEK_DAYS, TICKS, cal } = VB['sim/rules'],
  { SURPRISE, tolerance, balanceOf, atOnce, surprised } = VB['sim/surprise'],
  { reckon } = VB['sim/outlook'],
  { dailyNeed } = VB['sim/hunger'],
  P = VB['sim/plans'],
  Stores = VB['sim/stores'];
const probe = require('./lib/probe.js');
const st = probe.state();
const at = (t) => {
  st.tick = Math.round(t * TICKS);
  st.t = st.tick / TICKS;
  return cal(st.t);
};
const T0 = YEAR + 8,
  hh = st.households[st.farmsteads[st.villages[0].farmsteads[0]].household],
  plan = st.plans.households.get(hh.id);
const hhTile = () => st.farmsteads[hh.farmstead].house;
const held = (days) => (hh.grain = { barley: Stores.reserved(st, hh, 'grain') + dailyNeed(st, hh) * days });
hh.goods.wood = 5000; // fuel for years
held(SEASON_DAYS * 6);
let c = at(T0);
// why the head thinks the year over at a review for `why`, or null
const whyRethink = (cc, why) => atOnce(st, plan, cc, why) || surprised(st, plan, reckon(st, hh, plan, cc), why);
assert.strictEqual(whyRethink(c, 'day'), 'first', 'no thought yet: the first');
const thinks = () => {
  const before = VB.count.planRethink;
  P.reviewed(st, plan, cal(st.t), 'day');
  return VB.count.planRethink - before;
};
assert.strictEqual(thinks(), 1, 'the first review thinks the year over');
const thought = plan.thought;
assert(thought && thought.head === hh.holder && thought.day === c.day && thought.balance.length === 2, 'and holds it');
c = at(T0 + DAY);
// the balance as it is now, held as the thought: nothing the head did not expect
const now = () => balanceOf(st, hh, reckon(st, hh, plan, c));
const expects = () => (plan.thought = { ...thought, balance: now() });
expects();
for (const why of ['day', 'store', 'window']) assert.strictEqual(whyRethink(c, why), null, `${why}: it stands`);
assert.strictEqual(thinks(), 0, 'a review with no surprise holds the plan');
assert.strictEqual(plan.outlook.day, c.day, 'and its outlook is of this review');
expects();
assert.strictEqual(whyRethink(c, 'edit'), 'hand', "a player's edit");
assert.strictEqual(whyRethink(at(T0 + SURPRISE.window * DAY), 'window'), 'window', 'a window some days on');
assert.strictEqual(whyRethink(at(T0 + SEASON_DAYS * DAY), 'day'), 'season', 'a new season');
c = at(T0 + DAY);
plan.thought.head = -1;
assert.strictEqual(whyRethink(c, 'day'), 'head', 'a new head');
// a surprise: more, or less, than the head lets pass; noticed on its planning day
const far = tolerance(VB['sim/seasonal'].headSkill(st, hh.id));
for (const sign of [1, -1]) {
  expects();
  plan.thought.balance[0] += sign * (far - 0.1);
  assert.strictEqual(whyRethink(c, 'day'), null, 'within what it lets pass');
  plan.thought.balance[0] += sign * 0.2;
  assert.strictEqual(whyRethink(c, 'day'), 'surprise', 'further than it lets pass');
  assert.strictEqual(whyRethink(c, 'store'), null, 'noticed on its planning day only');
}
assert(tolerance(0.2) > tolerance(0.5) && tolerance(0.5) > tolerance(1), 'a poor head lets more pass');
assert.strictEqual(tolerance(1), SURPRISE.least);
// a store short in this season: at once, whatever the head expected
held(2);
expects();
assert.strictEqual(whyRethink(c, 'store'), 'short', 'short now');
// grain agreed on and on its way is promised: in the balance before it is in the store, and no surprise as it comes home
held(SEASON_DAYS * 3);
const before = now()[0],
  load = 5 * dailyNeed(st, hh),
  store = Stores.grainOf(hh);
st.away.push({ id: -1, pawn: hh.holder, why: 'carry', gift: { to: hh.id, n: load } }); // lint-allow: owner a test sets a load on its way
const promised = now()[0];
assert.strictEqual(Stores.grainOf(hh), store, 'not in the store');
assert(
  promised - before > 4 && promised - before <= 5,
  `in the balance, less what spoils of it: ${before} -> ${promised}`,
);
st.away.pop(); // lint-allow: owner a test brings it home
hh.grain.barley += load; // lint-allow: owner a test brings it home
assert(Math.abs(now()[0] - promised) < 0.5, `home, the balance stands: ${promised} -> ${now()[0]}`);
// grain its head lends or sells away is no surprise; the same grain lost to rot is
held(SEASON_DAYS * 6);
c = at(T0 + 2 * DAY);
const thinksNow = () => (plan.thought = { ...thought, t: st.t, balance: now(), promised: [0, 0] });
thinksNow();
c = at(T0 + 2 * DAY + 1);
Stores.take(st, hh, 'grain', (far + 5) * dailyNeed(st, hh), { kind: 'loan', to: 'a neighbour' });
assert.strictEqual(whyRethink(c, 'day'), null, 'lent by its own head: known');
Stores.take(st, hh, 'grain', (far + 5) * dailyNeed(st, hh), 'spoilage');
assert.strictEqual(whyRethink(c, 'day'), 'surprise', 'rotten: not known');
// the timber left lying at a field it cleared is fuel to come, and no surprise when felled or as it comes home
hh.goods.wood = 40; // lint-allow: owner a test sets the pile
thinksNow();
const fuelThen = now()[1];
c = at(T0 + 2 * DAY + 2);
const pile = VB['sim/lying'].leave(st, 'leftTimber', 40 * TRAVEL.load, hhTile(), { type: 'household', id: hh.id });
assert(now()[1] - fuelThen > far, 'the timber lying counts');
assert.strictEqual(whyRethink(c, 'day'), null, 'its own felling: known');
VB['sim/lying'].takeFrom(st, pile, pile.n);
Stores.put(st, hh, 'wood', 40 * st.ECON.woodPerTrip, 'timber');
assert.strictEqual(whyRethink(c, 'day'), null, 'brought home: known');
// the rarer looks: once in the household's own week and season, on days that differ by household
const Surprise = VB['sim/surprise'],
  days = (hold) => {
    const due = { week: [], season: [] };
    hold.looked = null;
    for (let d = 0; d < 2 * SEASON_DAYS; d++) {
      const l = Surprise.looks(st, hold, cal(T0 + d * DAY));
      for (const k of ['week', 'season']) if (l[k] && d > 0) due[k].push(d);
    }
    return due;
  },
  mine = days(plan),
  next = days({ holder: { type: 'household', id: hh.id + 1 }, looked: null });
assert(mine.week.length >= 5 && mine.season.length >= 1, `each week and season begun (${JSON.stringify(mine)})`);
assert(
  mine.week.every((d, i) => i === 0 || d - mine.week[i - 1] === WEEK_DAYS),
  'a week apart',
);
assert(!next.week.some((d) => mine.week.includes(d)), 'the next household looks on another day');
console.log('surprise: ok');
