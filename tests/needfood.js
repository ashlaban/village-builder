// @suite fast
// VB-1549 (design.md, Food from the wild): fishing is urgent while the household runs short and low while it has food, now by its
// worth (sim/value; Kim, 4 Dec): its urgency falls as the food in store grows,
// below the ploughing in its window. (Out of food, the ploughing in its window still comes first: the crop is worth more days of food
// at stores that will be empty when it comes, and the 12-seed measure of 4 Dec showed less hunger with it so.)
const VB = require('../src/load.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { MATCH } = VB['sim/roles'];
const Jobs = VB['sim/jobs'],
  Stores = VB['sim/stores'],
  { spareDays } = VB['sim/hunger'];
const { cal } = VB['sim/rules'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('NEEDFOOD FAIL:', m);
  }
};
const U = MATCH.urgency;
const st = tinyState(
  tinyWorld(Array.from({ length: 10 }, () => '.'.repeat(14))),
  [{ at: [6, 5], farms: 4, sizes: [1, 2, 3, 4] }],
  { seed: 7 },
);
const hh = st.households.find((h) => h.members.some((m) => st.pawns[m].role === 'wife')),
  holder = st.pawns[hh.holder],
  f = st.farmsteads[hh.farmstead],
  own = { type: 'household', id: hh.id };
// fishing and ploughing at the house (no walk), each as its worth makes it (sim/value, Kim 4 Dec): fishing at a water whose stock is
// full; ploughing the farm's barley field at its most pressing, early in its window (sowing day 0; at its end the closing window may outrank fishing)
const fish = Jobs.post(st, `fish:h${hh.id}:test`, 'fish', own, f.house, { farm: f, water: f.house });
const fitOf = (j) => VB['sim/fit'].score(st, holder, j, cal(st.t), undefined, 0);
const { KINDS } = VB['sim/kinds'];
const fd = f.fields.find((x) => x.crop === 'barley') || f.fields[0];
fd.crop = 'barley';
const plow = { kind: 'plow', farm: f, field: fd, owner: own },
  plowRank = VB['sim/roles'].ROLES.farmer.ranks[0].plow,
  plowTop = () => plowRank * KINDS.plow.urgency(st, plow, { ...cal(st.t), sday: 0 }, U);
// a test's writes: the household's food emptied (grain, flour, meals, fresh food)
const empty = () => {
  const g = Stores.grainOf(hh);
  if (g > 0) Stores.take(st, hh, 'grain', g, 'meal');
  hh.goods.flour = 0;
  hh.goods.meals = 0;
  hh.fresh = [];
};
empty();
check(spareDays(st, hh) === 0, `no spare food (${spareDays(st, hh)} days)`);
const u0 = VB['sim/value'].urgencyOf(KINDS.fish.worth(st, fish, cal(st.t)));
// food in store: three quarters of the food to the harvest (sim/foodneed foodReach; under that the worth of a day is at its cap, sim/value coverWorth:
// two seasons' need was 19% of it); fishing falls, below the ploughing
const need = VB['sim/hunger'].dailyNeed(st, hh);
Stores.put(st, hh, 'flour', 0.75 * VB['sim/foodneed'].foodReach(st, hh).reach, 'grind');
const u1 = VB['sim/value'].urgencyOf(KINDS.fish.worth(st, fish, cal(st.t)));
check(u1 < u0, `food in store, less urgent fishing: ${u1} against ${u0}`);
check(fitOf(fish) < plowTop(), `with food in store, fishing ${fitOf(fish)} below ploughing ${plowTop()}`);
Stores.put(st, hh, 'flour', 48 * need, 'grind');
check(
  VB['sim/value'].urgencyOf(KINDS.fish.worth(st, fish, cal(st.t))) < u1,
  'more food in store, less urgent fishing still',
);
if (failed) process.exit(1);
console.log('needfood ok: fishing urgent with no food; less so as food is stored, below the ploughing');
