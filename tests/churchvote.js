// @suite integration
// Going to the rite, a duty by the village's vote (VB-2179; Kim, 6 and 28 Dec 2026): free until a holder proposes a duty and most heads hold
// holy days strictly; then nearly every adult comes whatever its piety, and only a household that keeps everyone home is thought less of,
// by whoever leads the rite. On a small constructed state of one village.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { DAY, RITE, TICKS } = VB['sim/rules'],
  { churchRule } = VB['sim/customs'],
  { issue } = VB['sim/commands'],
  Holy = VB['sim/holytime'],
  Meetings = VB['sim/meetings'],
  Venues = VB['sim/venues'];
const st = tinyState(
    tinyWorld(
      Array.from({ length: 16 }, () => '.'.repeat(24)),
      { seed: 3 },
    ),
    [{ at: [10, 8], farms: 3, sizes: [5, 5, 5] }],
    { seed: 5 },
  ),
  v = st.villages[0],
  s = { id: 0, name: v.name },
  houses = st.liveHouseholds.map((k) => st.households[k]),
  heads = houses.map((h) => h.holder),
  plan = st.plans.villages.get(0),
  T = VB['sim/traits'].IDX,
  k = VB['sim/faith'].BELIEFS.findIndex((b) => b.key === 'holydays');
v.green = true;
v.riteDays = [0, 6, 7];
const mind = (xs) => {
  v.teaching = undefined;
  heads.forEach((id, i) => {
    st.pawns[id].creed = VB['sim/faith'].BELIEFS.map(() => 0.5);
    st.pawns[id].creed[k] = xs[i];
  });
};
const propose = (id, rule) =>
  issue(st, { actor: id, verb: 'propose', target: 0, args: { what: 'churchgoing', rule }, source: 'player' });
const meet = () => {
  Meetings.weighProposals(st, s, true);
  return churchRule(st, 0);
};

// the vote: a proposal is needed, and most heads for it; it can be undone the same way
assert.strictEqual(churchRule(st, 0), 'free');
assert.match(propose(heads[0], 'free'), /already/);
assert.match(propose(heads[0], 'often'), /no rule/);
mind([0.9, 0.9, 0.9]);
assert.strictEqual(meet(), 'free', 'nobody proposed it');
mind([0.9, 0.1, 0.1]);
assert.strictEqual(propose(heads[0], 'bound'), true);
assert.strictEqual(meet(), 'free', 'one head of three');
mind([0.9, 0.9, 0.9]);
assert.strictEqual(propose(heads[0], 'bound'), true);
assert.strictEqual(meet(), 'bound', 'all three');
assert.ok(plan.churchRule === 'bound');
mind([0.1, 0.1, 0.1]);
propose(heads[1], 'free');
assert.strictEqual(meet(), 'free', 'and free again');

// who comes: by piety while it is free, at one chance for all where it is a duty
const [a, b] = houses[0].members;
st.pawns[a].traits[T.piety] = 0;
st.pawns[b].traits[T.piety] = 1;
assert.ok(Holy.comes(st, a, 'rite', 0) < Holy.comes(st, b, 'rite', 0));
plan.churchRule = 'bound';
assert.strictEqual(Holy.comes(st, a, 'rite', 0), RITE.bound);
assert.strictEqual(Holy.comes(st, b, 'rite', 0), RITE.bound);

// the rite: a household that sends someone owes nothing, one that keeps everyone home is thought less of by whoever leads
const rite = (rule) => {
  plan.churchRule = rule;
  st.t = Math.ceil(st.t / DAY / 48) * 48 * DAY;
  st.tick = Math.round(st.t * TICKS);
  st.occasions.length = 0;
  st.rng.occasions.fix = 0; // every draw won
  Venues.callRites(st);
  delete st.rng.occasions.fix;
  return st.occasions.find((o) => o.kind === 'rite');
};
assert.strictEqual(rite('free').bound, undefined, 'free: nobody is bound');
const o = rite('bound');
assert.deepStrictEqual(
  o.bound,
  houses.map((h) => h.id),
);
const sent = houses.slice(0, 2).map((h) => h.holder);
for (const id of sent) {
  o.come.push(id);
  st.agents[id].occasion = o.id;
  Object.assign(st.agents[id], { x: o.x, y: o.y, path: null, inside: false });
}
o.asked = [];
o.due = o.end;
st.t = o.end;
st.tick = Math.round(st.t * TICKS);
VB['sim/occasions'].occasionsDue(st);
const thinks = heads.map((h) => sent.filter((id) => id !== h && st.pawns[id].rel.get(h)?.mem.missedRite).length);
assert.deepStrictEqual(thinks, [0, 0, 1], 'the leader alone, of the one who sent nobody');
assert.strictEqual(st.record.filter((e) => e && e.kind === 'missedRite').length, 1);
assert.deepStrictEqual(
  checkState(st).filter((x) => /plans|occasions/.test(x)),
  [],
);
console.log('churchvote ok: voted in and out; the household that sent nobody is thought less of');
