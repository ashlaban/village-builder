// @suite fast
// The steps the route search keeps (sim/walking stepsOf, sim/routes findByGround): a search over them finds the route a search asking the
// rules at every step finds, for each load, as the ground changes under it (a wood felled, ways worn, a crop standing, a field laid) and
// over ice; and so do the searches of walking times to many places. The search that asks the rules is findRoute with a step of the caller's own.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { B } = VB['world/biomes'],
  { findRoute, costChanged, reachCosts, trailReach } = VB['sim/routes'],
  { stepCost, choiceCost, trailStep, compileGround, withGround, dropGround, gateMiss, through, iced, GROUND } =
    VB['sim/walking'],
  { cliffSide } = VB['world/cliffs'];
const { tinyWorld, tinyState, tileAt } = require('./lib/tiny.js');
const w = tinyWorld([
    '..FF......hh....',
    '..FFF....h..PP..',
    '...FF..~~...PP..',
    '......~~~~......',
    '..h...~~~~..FF..',
    '.......~~...FF..',
    '...PP.....hh....',
    '...PP...........',
    '.....FF...mm....',
    '.....FFF..mm....',
  ]),
  st = tinyState(w, [
    { at: [2, 5], farms: 2 },
    { at: [13, 7], farms: 1 },
  ]);
Sim.advance(st, Sim.DAY);
const byRules = (x, a, b) => stepCost(x, a, b); // not stepCost itself: the search asks it at every step
let compared = 0;
function same(what) {
  for (let from = 0; from < w.N; from += 7)
    for (let to = 3; to < w.N; to += 11)
      for (const cls of [0, 1, 2]) {
        const kept = findRoute(w, from, to, undefined, cls),
          asked = findRoute(w, from, to, undefined, cls, byRules);
        assert.deepStrictEqual(kept, asked, `${what}: ${from} to ${to}, load ${cls}`);
        if (kept && kept.length > 2) compared++;
      }
}
// ---- the walking times to many places (reachCosts, trailReach) ----
// The same searches by the rules asked at every step: the least key first, ties by the lower tile, in the plainest way.
function byAsking(from, max, reached, step, choice) {
  const g = new Map([[from, 0]]),
    time = new Map([[from, 0]]),
    done = new Map();
  for (;;) {
    let i = -1;
    for (const [t, c] of g) if (!done.has(t) && (i < 0 || c < g.get(i) || (c === g.get(i) && t < i))) i = t;
    if (i < 0) return done;
    done.set(i, time.get(i));
    if (i !== from && !through(w, i)) continue;
    for (let d = 0; d < 6; d++) {
      const j = w.nb[i * 6 + d];
      if (j < 0 || done.has(j) || !(through(w, j) || reached(j)) || gateMiss(w, i, j) || cliffSide(w, i, d)) continue;
      const tj = time.get(i) + step(w, i, j),
        gj = g.get(i) + choice(w, i, j);
      if (tj > max || (g.has(j) && gj >= g.get(j))) continue;
      g.set(j, gj);
      time.set(j, tj);
    }
  }
}
let timed = 0;
function sameReach(what) {
  const all = Array.from({ length: w.N }, (_, i) => i);
  for (let from = 0; from < w.N; from += 13)
    for (const max of [6, 1e9]) {
      const asked = byAsking(from, max, () => true, stepCost, choiceCost),
        at = `${what}: from ${from} within ${max}`;
      assert.deepStrictEqual(
        reachCosts(w, from, max, all),
        all.map((i) => asked.get(i) ?? null),
        at,
      );
      const house = (j) => !!w.dev && w.dev[j] === 3,
        trail = byAsking(from, max, house, trailStep, trailStep);
      assert.deepStrictEqual([...trailReach(w, from, max)], [...trail], `${at}, along a trail`);
      timed += asked.size + trail.size;
    }
}
// From several places at once (the Nearest village overlay): each tile's time is the best of the searches from each, and `by` its place.
{
  const all = Array.from({ length: w.N }, (_, i) => i).filter((i) => through(w, i)),
    greens = st.villages.map((v) => v.center),
    by = new Int32Array(w.N).fill(-1),
    each = greens.map((g) => reachCosts(w, g, Infinity, all)),
    both = reachCosts(w, greens, Infinity, all, [], by);
  assert(greens.length > 1, 'two villages to be near');
  all.forEach((t, k) => {
    const own = greens.indexOf(by[t]);
    assert(own >= 0, `tile ${t} has its nearest village`);
    assert(Math.abs(both[k] - each[own][k]) < 1e-9, `tile ${t}: the time is the walk from the village named`);
  });
  greens.forEach((g) => assert.strictEqual(by[g], g, 'a village is nearest to itself'));
  assert(
    greens.every((g) => all.some((t) => by[t] === g && t !== g)),
    'each village has land nearest to it',
  );
}
same('as seeded');
sameReach('as seeded');
assert(compared > 500, `only ${compared} routes compared`);

const wood = tileAt(w, 3, 1),
  way = tileAt(w, 6, 7),
  field = tileAt(w, 9, 8);
const change = (t, act) => {
  act();
  costChanged(st, t);
};
change(wood, () => {
  w.biome[wood] = B.MEADOW;
  if (w.veg) w.veg[wood] = VB['world/terrain'].VEG.GRASS;
});
same('a wood felled');
sameReach('a wood felled');
change(way, () => (w.worn[way] = 2));
same('a way worn');
sameReach('a way worn');
if (!w.shut) w.shut = new Uint8Array(w.N);
change(field, () => (w.shut[field] = 1));
same('a crop standing');
sameReach('a crop standing');
change(field, () => (w.shut[field] = 0));
same('the crop reaped');
sameReach('the crop reaped');

compileGround(w, new Uint8Array(w.N).fill(GROUND.lake | GROUND.sea | GROUND.snow | GROUND.marsh));
const lake = tileAt(w, 7, 3);
assert(iced(w, lake) && through(w, lake), 'the lake bears');
same('over ice and snow');
sameReach('over ice and snow');
// a winter tried on over the ground as it stands, and a world no run has compiled
compileGround(w, new Uint8Array(w.N));
withGround(w, new Uint8Array(w.N).fill(GROUND.lake | GROUND.snow), () => sameReach('a winter tried on'));
sameReach('the ground put back');
// two lands with the sea between: no way is told at once (sim/lands), until a tile joins them
{
  const was = w.water.slice(),
    strait = Array.from({ length: w.ROWS }, (_, r) => tileAt(w, 8, r)),
    apart = () => VB.count.routeApart;
  for (const t of strait) w.water[t] = 1;
  compileGround(w, new Uint8Array(w.N));
  const before = apart();
  same('land cut in two');
  assert(apart() > before + 50, 'ways over the strait are told at once');
  const ford = strait[5];
  change(ford, () => (w.water[ford] = 0));
  same('the lands joined');
  w.water.set(was);
  compileGround(w, new Uint8Array(w.N));
  same('the sea gone');
}
dropGround(w);
sameReach('before the ground is compiled');
assert.strictEqual(w.ground, null, 'the search leaves no ground behind');
console.log(`steps: ${timed} walking times and ${compared} routes the same by the steps kept and by the rules`);
