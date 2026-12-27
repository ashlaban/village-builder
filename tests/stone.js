// @suite fast
// Stone is used (VB-332): a house on the ground may be raised onto a stone foundation (12 loads from the heap, 40 hours, in the slack of
// early summer or winter), which lifts its standing term (0.20 against 0.15 times the condition) and slows its wear (0.08 a year against 0.1);
// the stone is picked on a stony meadow tile (lowering it as clearing does) or quarried on hills, a load a trip, only while the household's
// plan holds its building step. On a tiny world, through the rules, not a run.
const VB = require('../src/load.js'),
  Bld = VB['sim/building'],
  Plans = VB['sim/plans'],
  K = VB['sim/kinds'].KINDS;
const { BUILD, YEAR, SEASON_DAYS, DAY, cal } = VB['sim/rules'],
  { HOUSE, houseTerm, houseCondition } = VB['sim/house'];
const { tinyWorld, tinyState, tileAt } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { heldOf } = VB['sim/stores'],
  { ROCK } = VB['world/geology'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('STONE FAIL:', m);
  }
};
// meadow, a stony strip of the village's outland to the east, hills beyond
const rows = Array.from({ length: 14 }, (_, r) => [...Array(26)].map((_, c) => (c >= 22 ? '^' : '.')).join(''));
const st = tinyState(tinyWorld(rows, { stones: 40 }), [{ at: [8, 7], farms: 2, sizes: [5, 4] }], { seed: 4 }),
  w = st.w,
  v = st.villages[0];
const hh = st.households[0],
  f = st.farmsteads[hh.farmstead],
  plan = Plans.planOf(st, 'household', hh.id);
check(f.grade === 'ground' && st.farmsteads.every((x) => x.grade === 'ground'), 'generated farms stand on the ground');
// the building step: no stony tile and no hills within reach of the house but those beyond: quarrying, then picking once a tile is stony
VB['sim/projectplans'].dropAll(st, 'household', hh.id);
plan.build = null;
let step = Bld.buildStep(st, plan, hh);
check(
  step && (step.kind === 'quarry' || step.kind === null),
  `with no stony meadow the stone is quarried, if hills are in reach (${JSON.stringify(step)})`,
);
const stony = VB['sim/territory'].outlandOf(st, v).find((t) => w.biome[t] === VB['world/biomes'].B.MEADOW);
w.stones[stony] = 200;
plan.build = null;
step = Bld.buildStep(st, plan, hh);
check(
  step && step.kind === 'pick' && step.tile === stony,
  `a stony meadow of the outland is picked (${JSON.stringify(step)})`,
);
plan.build = step;
check(Bld.buildStep(st, plan, hh) === step, 'the step and its source are kept on the plan');
// the jobs: two trips at a time while the heap lacks the foundation's stone; none without the step
const asked = (c) => {
  const out = [];
  Bld.stoneWork(st, hh, f, c, (key, site, extra, kind) => out.push({ key, site, kind }));
  return out;
};
const summer = cal(YEAR + SEASON_DAYS * DAY + 10),
  autumn = cal(YEAR + 2 * SEASON_DAYS * DAY + 10);
hh.stone = {}; // lint-allow: owner a test empties the heap
let jobs = asked(autumn);
check(
  jobs.length === 2 && jobs.every((j) => j.kind === 'pick' && j.site === stony),
  `two picking trips are posted (${jobs.length})`,
);
plan.build = null;
check(asked(autumn).length === 0, 'no stone is wanted without a building step');
plan.build = step;
// a trip: 25 stones off the tile where the work is done, the basket the pawn's load (VB-1748), and the load on the heap, through the stores
const j = { kind: 'pick', site: stony, farm: f },
  carrier = {},
  Hand = VB['sim/hand'];
Hand.take(carrier, 'stone', K.pick.make(st, carrier, j));
check(
  carrier.hand?.n === 1 && w.stones[stony] === 175 && !hh.stone.granite,
  `the stones leave the tile as the work ends (${w.stones[stony]}), the basket in hand`,
);
VB['sim/doing'].said('pick').deliver(st, j, hh, f, carrier);
check(
  hh.stone.granite === 1 && w.stones[stony] === 175 && hh.ledger.some((e) => e.kind === 'pick' && e.good === 'stone'),
  `a picked load, granite (${JSON.stringify(hh.stone)}, ${w.stones[stony]} stones left)`,
);
// VB-733: a quarried load is of its tile's bedrock; the ledger counts the good whatever its kind
if (!w.rock) w.rock = new Uint8Array(w.N);
w.rock[tileAt(w, 23, 7)] = ROCK.SANDSTONE;
const jq = { kind: 'quarry', site: tileAt(w, 23, 7), farm: f };
Hand.take(carrier, 'stone', K.quarry.make(st, carrier, jq));
VB['sim/doing'].said('quarry').deliver(st, jq, hh, f, carrier);
check(
  heldOf(hh, 'stone') === 2 &&
    hh.stone.sandstone === 1 &&
    heldOf(hh, 'stone/sandstone') === 1 &&
    w.stones[tileAt(w, 23, 7)] === 0,
  `a quarried load of sandstone; the hills are never exhausted (${JSON.stringify(hh.stone)})`,
);
check(
  hh.ledger.filter((e) => e.kind === 'quarry').every((e) => e.good === 'stone'),
  'the ledger books stone, not its rock',
);
w.stones[stony] = BUILD.keepStones;
check(Bld.buildStep(st, plan, hh).tile !== stony, 'a tile picked down to what a meadow keeps is left');
// the raising: only with the stone on the heap and in the slack
hh.stone = { granite: BUILD.foundationStone - 1, sandstone: 1 }; // lint-allow: owner a test's heap
check(asked(autumn).length === 0, 'not raised in autumn');
jobs = asked(summer);
check(
  jobs.length === 1 && jobs[0].kind === 'raise' && jobs[0].site === f.house && K.raise.hours === BUILD.foundationHours,
  'raised in early summer, 40 hours',
);
const before = houseTerm(st, f) / houseCondition(st, f);
K.raise.done(st, { kind: 'raise', farm: f });
check(
  f.grade === 'stone' && heldOf(hh, 'stone') === 0 && hh.ledger.some((e) => e.kind === 'foundation'),
  `raised: grade ${f.grade}, ${JSON.stringify(hh.stone)} left`,
);
// a take of any kind spends the kind of least customary worth first: granite before sandstone (VB-733, D13)
hh.stone = { sandstone: 1, granite: 2 }; // lint-allow: owner a test's heap
VB['sim/stores'].take(st, hh, 'stone', 2, 'well');
check(hh.stone.granite === 0 && hh.stone.sandstone === 1, `granite is spent first (${JSON.stringify(hh.stone)})`);
check(
  VB['sim/stores'].take(st, hh, 'stone/sandstone', 5, 'quern') === 1 && heldOf(hh, 'stone') === 0,
  'a take of a kind takes that kind',
);
let refused = 0;
try {
  VB['sim/stores'].put(st, hh, 'stone', 1, 'pick');
} catch (e) {
  refused = /by its rock/.test(e.message);
}
check(refused, 'stone is put by its rock');
hh.stone = {}; // lint-allow: owner a test's heap
check(
  Math.abs(before - HOUSE.term) < 1e-9 &&
    Math.abs(houseTerm(st, f) / houseCondition(st, f) - (HOUSE.term + HOUSE.gain.stone)) < 1e-9,
  'a stone foundation adds its gain',
);
const c0 = houseCondition(st, f);
st.t += YEAR;
check(
  Math.abs(c0 - houseCondition(st, f) - HOUSE.wearStone) < 1e-6,
  `the house wears ${(c0 - houseCondition(st, f)).toFixed(3)} a year on stone`,
);
st.t -= YEAR;
check(Bld.buildStep(st, plan, hh) === null, 'the step closes once the house is on stone');
const p = st.pawns[hh.holder],
  parts = VB.sim.standingParts(st, p);
check(
  parts.some(([l]) => l === 'A well-kept house on stone'),
  `the standing parts name the grade (${parts.map((x) => x[0])})`,
);
// a save from before VB-733: its heap of no rock is granite, its quern's `rock` the quern's kind
hh.stone = 5;
hh.quern = { rock: 'sandstone', made: 0 }; // lint-allow: owner a test's old save
VB['sim/stores'].heapsLoaded(st);
VB['sim/quern'].quernsLoaded(st);
check(
  hh.stone.granite === 5 &&
    Object.keys(hh.stone).length === 1 &&
    hh.quern.kind === 'sandstone' &&
    hh.quern.made === 0 &&
    !('rock' in hh.quern),
  `an old save's heap and quern (${JSON.stringify(hh.stone)}, ${JSON.stringify(hh.quern)})`,
);
hh.stone = {}; // lint-allow: owner a test's heap
const bad = checkState(st);
check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
// the load of a whetstone, on slate: a stony meadow gives granite, which none is cut of, so the slate is quarried; with no slate in
// reach a house on the ground still picks its foundation's stone, and one on stone fetches nothing
{
  const hills = Array.from({ length: 14 }, () => '.'.repeat(14) + '^'.repeat(12)),
    w3 = tinyWorld(hills);
  w3.rock = new Uint8Array(w3.N).fill(ROCK.SLATE);
  const s3 = tinyState(w3, [{ at: [8, 7], farms: 1, sizes: [5] }], { seed: 4 }),
    h3 = s3.households[0],
    f3 = s3.farmsteads[h3.farmstead],
    p3 = Plans.planOf(s3, 'household', h3.id),
    { B } = VB['world/biomes'];
  VB['sim/projectplans'].dropAll(s3, 'household', h3.id);
  h3.whetstone = null; // lint-allow: owner a test's household with none
  h3.whetstones = {}; // lint-allow: owner a test's household with no spares
  h3.stone = {}; // lint-allow: owner a test's heap
  const near = VB['sim/territory'].outlandOf(s3, s3.villages[0]).find((t) => w3.biome[t] === B.MEADOW);
  w3.stones[near] = 200;
  const old = { tile: near, kind: 'pick' },
    stepOf = (build) => ((p3.build = build), Bld.buildStep(s3, p3, h3));
  f3.grade = 'stone'; // lint-allow: owner a test's house on stone
  for (const [build, m] of [
    [null, 'a new step'],
    [old, 'a step that picked granite'],
  ]) {
    const got = stepOf(build);
    check(
      got && got.kind === 'quarry' && w3.biome[got.tile] === B.HILLS,
      `${m} for a whetstone quarries slate (${JSON.stringify(got)})`,
    );
  }
  w3.rock.fill(ROCK.GRANITE, 0, w3.N);
  w3.rock[s3.villages[0].center] = ROCK.SLATE; // the village's ground is slate, the hills in reach are not
  const nowhere = stepOf(null);
  check(nowhere && nowhere.tile < 0, `with no slate in reach nothing is fetched (${JSON.stringify(nowhere)})`);
  f3.grade = 'ground'; // lint-allow: owner a test's house on the ground
  for (const build of [null, nowhere]) {
    const got = stepOf(build);
    check(got && got.kind === 'pick' && got.tile === near, `the foundation takes any stone (${JSON.stringify(got)})`);
  }
}
if (failed) process.exit(1);
console.log(
  `stone ok: ${BUILD.foundationStone} loads and ${BUILD.foundationHours} hours raise a house onto stone; term +${HOUSE.gain.stone}, wear ${HOUSE.wearStone}; ` +
    'picked and quarried only for a building step',
);
