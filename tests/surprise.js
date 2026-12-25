// @suite fast
// When a head thinks its household's year over again (sim/surprise), on the probe's small village with its balance and thought set by
// hand: a plan whose year goes as thought stands; a new season, a new head, a player's edit, a window some days on, a store short now and
// a balance moved too far have it thought over; a poor head lets more pass than a good one; the review's year stages run then only.
const assert = require('assert');
const VB = require('../src/load.js');
const { DAY, YEAR, SEASON_DAYS, TICKS, cal } = VB['sim/rules'],
  { SURPRISE, tolerance, balanceOf, whyRethink } = VB['sim/surprise'],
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
const held = (days) => (hh.grain = { barley: Stores.reserved(st, hh, 'grain') + dailyNeed(st, hh) * days });
hh.goods.wood = 5000; // fuel for years
held(SEASON_DAYS * 6);
let c = at(T0);
assert.strictEqual(whyRethink(st, plan, c, 'day'), 'first', 'no thought yet: the first');
const thinks = () => {
  const before = VB.count.planRethink;
  P.reviewed(st, plan, cal(st.t), 'day');
  return VB.count.planRethink - before;
};
assert.strictEqual(thinks(), 1, 'the first review thinks the year over');
const thought = plan.thought;
assert(thought && thought.head === hh.holder && thought.day === c.day && thought.balance.length === 3, 'and holds it');
c = at(T0 + DAY);
// the balance as it is now, held as the thought: nothing the head did not expect
const now = () => balanceOf(st, hh, reckon(st, hh, plan, c));
const expects = () => (plan.thought = { ...thought, balance: now() });
expects();
for (const why of ['day', 'store', 'window'])
  assert.strictEqual(whyRethink(st, plan, c, why), null, `${why}: it stands`);
assert.strictEqual(thinks(), 0, 'a review with no surprise holds the plan');
expects();
assert.strictEqual(plan.thought.day, thought.day);
assert.strictEqual(whyRethink(st, plan, c, 'edit'), 'hand', "a player's edit");
assert.strictEqual(whyRethink(st, plan, at(T0 + SURPRISE.window * DAY), 'window'), 'window', 'a window some days on');
assert.strictEqual(whyRethink(st, plan, at(T0 + SEASON_DAYS * DAY), 'day'), 'season', 'a new season');
c = at(T0 + DAY);
plan.thought.head = -1;
assert.strictEqual(whyRethink(st, plan, c, 'day'), 'head', 'a new head');
// a surprise: more, or less, than the head lets pass
const skill = VB['sim/seasonal'].headSkill(st, hh.id),
  far = tolerance(skill);
for (const sign of [1, -1]) {
  expects();
  plan.thought.balance[0] += sign * (far - 0.1);
  assert.strictEqual(whyRethink(st, plan, c, 'day'), null, 'within what it lets pass');
  plan.thought.balance[0] += sign * 0.2;
  assert.strictEqual(whyRethink(st, plan, c, 'day'), 'surprise', 'further than it lets pass');
}
assert(tolerance(0.2) > tolerance(0.5) && tolerance(0.5) > tolerance(1), 'a poor head lets more pass');
assert.strictEqual(tolerance(1), SURPRISE.least);
// a store short in this season: at once, whatever the head expected
held(2);
expects();
assert.strictEqual(whyRethink(st, plan, c, 'store'), 'short', 'short now');
console.log('surprise: ok');
