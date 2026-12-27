// @suite fast
// The tasks a head has in mind in the morning (sim/inmind), on the probe's small village with tasks laid by hand: a poor head's are the
// nearest of the optional ones, a good head's all; chores, tasks begun and tasks that must be are never overlooked; a player sees all.
const assert = require('assert');
const VB = require('../src/load.js');
const { MIND, inMind, minded } = VB['sim/inmind'],
  { crow } = VB['sim/routes'],
  Traits = VB['sim/traits'];
const st = require('./lib/probe.js').state();
const f = st.farmsteads[st.villages[0].farmsteads[0]],
  hh = st.households[f.household],
  plan = st.plans.households.get(hh.id);
assert(inMind(0.35) === 4 && inMind(0) === MIND.least && inMind(0.8) > inMind(0.5) && inMind(0.5) > inMind(0.35));
// twelve optional tasks on tiles ever farther off, the farthest first, and among them the day's fodder
const tiles = [...st.w.hx.keys()].sort((a, b) => crow(st, f.house, a) - crow(st, f.house, b));
const task = (id, kind, site, more = {}) => ({
  id,
  kind,
  key: `t${id}`,
  site,
  claims: [],
  owner: { type: 'household', id: hh.id },
  ...more,
});
const jobs = [...Array(12).keys()].map((i) => task(i + 1, 'clear', tiles[(12 - i) * 40])),
  far = tiles[tiles.length - 1],
  fodder = task(20, 'fodder', far),
  begun = task(21, 'clear', far, { claims: [hh.holder] }),
  must = task(22, 'clear', far);
const all = [...jobs, fodder, begun, must],
  isMust = (_, j) => j === must;
// a head of skill s: its wits and husbandry, new as head
const { wits, husbandry } = Traits.IDX,
  p = st.pawns[plan.head.pawn];
const ids = (s) => {
  p.traits[wits] = p.traits[husbandry] = s; // lint-allow: owner a test sets the head's skill
  plan.head.since = st.t; // lint-allow: owner a test makes it a new head
  return [...minded(st, hh, all, isMust)].map((j) => j.id);
};
const poor = ids(0.35),
  before = VB.count.taskOverlooked;
assert.deepStrictEqual(
  poor.filter((i) => i <= 12).sort((a, b) => a - b),
  [9, 10, 11, 12],
  'a poor head has the four nearest in mind',
);
for (const i of [20, 21, 22]) assert(poor.includes(i), `never overlooked: ${i}`);
assert.strictEqual(ids(0.8).length, all.length, 'a good head overlooks nothing');
assert.strictEqual(VB.count.taskOverlooked, before, 'and none is counted');
// a household planned by hand is shown them all, whatever its head's skill
assert.strictEqual(require('./lib/byhand.js')(VB).setAutoOff(st, hh.holder), true);
assert.strictEqual(ids(0.2).length, all.length, 'by hand: all');
console.log('inmind: ok');
