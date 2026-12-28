// @suite fast
// Clearing by ground (VB-1522): a tile's clearing adds its soil's and vegetation's clearing hours (sim/crops groundClear) to the brush; the breaking is the same on any new ground.
const VB = require('../src/load.js'),
  { B } = VB['world/biomes'];
const FieldPlans = VB['sim/fieldplans'],
  { GROUND } = VB['sim/crops'];
const { tinyWorld, tinyState, tileAt } = require('./lib/tiny.js');
const rows = Array.from({ length: 14 }, (_, i) => (i < 2 ? '..^^hhmm..' : '..........'));
const st = tinyState(tinyWorld(rows), [{ at: [5, 10], farms: 1, sizes: [4] }], { seed: 3 }),
  w = st.w;
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('CLEAR FAIL:', m);
  }
};
const at = (c, r) => {
  const t = tileAt(w, c, r);
  w.stones[t] = 0;
  w.trees[t] = 0;
  return t;
};
const hills = at(2, 0),
  heath = at(4, 0),
  marsh = at(6, 0),
  meadow = at(0, 0);
check(w.biome[hills] === B.HILLS && w.biome[heath] === B.HEATH && w.biome[marsh] === B.MARSH, 'the ground is as drawn');
const B30 = FieldPlans.BREAK_HOURS;
check(FieldPlans.clearHours(st, hills) === 18 && FieldPlans.clearHours(st, hills) + B30 === 48, 'hills: 18 and 30');
check(FieldPlans.clearHours(st, heath) === 13 && FieldPlans.clearHours(st, heath) + B30 === 43, 'heath: 13 and 30');
check(FieldPlans.clearHours(st, meadow) === 10, 'meadow with no stones: 10');
check(
  FieldPlans.clearHours(st, marsh) === 10 && VB['sim/crops'].groundClear(w, marsh) === 0,
  'marsh: 10, left to draining',
);
// ground broken before is not broken again (VB-2382; Kim, 28 Dec 2026): a field there is its clearing alone, a farm's and a new farm's alike,
// and a head weighs it so
{
  const kinds = (t) => FieldPlans.fieldProject(st, st.households[0], t).steps.map((s) => s.kind),
    plot = (t) => VB['sim/expansion'].stepsFor(w, t, 'field'),
    asked = FieldPlans.makingHours(st, meadow);
  check(
    kinds(meadow).join() === 'clear,break' && plot(meadow).join() === 'clear,break',
    'new ground: cleared and broken',
  );
  w.broken[meadow] = 1;
  check(kinds(meadow).join() === 'clear' && plot(meadow).join() === 'clear', 'ground broken before: only cleared');
  check(asked - FieldPlans.makingHours(st, meadow) === B30, 'and reckoned without the breaking');
}
if (failed) process.exit(1);
console.log('clear-ground ok');
