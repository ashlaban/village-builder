// @suite fast
// The steps the route search keeps (sim/walking stepsOf, sim/routes findByGround): a search over them finds the route a search asking the
// rules at every step finds, for each load, as the ground changes under it (a wood felled, ways worn, a crop standing, a field laid) and
// over ice. The search that asks the rules is findRoute with a step of the caller's own.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { B } = VB['world/biomes'],
  { findRoute, costChanged } = VB['sim/routes'],
  { stepCost, compileGround, through, iced, GROUND } = VB['sim/walking'];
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
same('as seeded');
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
change(way, () => (w.worn[way] = 2));
same('a way worn');
if (!w.shut) w.shut = new Uint8Array(w.N);
change(field, () => (w.shut[field] = 1));
same('a crop standing');
change(field, () => (w.shut[field] = 0));
same('the crop reaped');

compileGround(w, new Uint8Array(w.N).fill(GROUND.lake | GROUND.sea | GROUND.snow | GROUND.marsh));
const lake = tileAt(w, 7, 3);
assert(iced(w, lake) && through(w, lake), 'the lake bears');
same('over ice and snow');
console.log(`steps: ${compared} routes the same by the steps kept and by the rules`);
