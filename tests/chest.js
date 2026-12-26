// @suite fast
// The chest (sim/chest): a house with grain beyond its need means to lay iron by, one short of food lets it go; the chest is counted in the
// estate and in what a daughter is given, and what is given is fetched as iron and kept by the house that has it.
const assert = require('assert');
const VB = require('../src/load.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { YEAR_DAYS } = VB['sim/rules'];
const Stores = VB['sim/stores'],
  Terms = VB['sim/terms'],
  Iron = VB['sim/ironwork'],
  Targets = VB['sim/targets'],
  { CHEST, give } = VB['sim/chest'];
const { dailyNeed } = VB['sim/hunger'];
const IRON = 'metal/iron',
  each = VB['sim/norms'].norm('worth', IRON);
const stage = VB.REVIEW_STAGES.find((s) => s.owner === 'sim/chest');
const map = [
  '..............',
  '...FF.........',
  '...FF.........',
  '..............',
  '..............',
  '..............',
];
const st = tinyState(tinyWorld(map), [{ at: [3, 4], farms: 2, sizes: [5, 4] }], { seed: 7 });
const [a, b] = st.households,
  look = (hh) =>
    stage.run(st, { plan: st.plans.households.get(hh.id) ?? { holder: { type: 'household', id: hh.id } } }),
  year = (hh) => dailyNeed(st, hh) * YEAR_DAYS,
  setGrain = (hh, n) => (hh.grain = { barley: n });

// plenty of grain: at most a step a season, and the iron is part of what the house needs
setGrain(a, 10 * year(a));
const need = Targets.need(st, a, IRON);
look(a);
assert.strictEqual(a.chest, CHEST.step, 'a step laid by');
assert.ok(Math.abs(Targets.need(st, a, IRON) - need - CHEST.step) < 1e-9, 'it is iron the house now lacks');
look(a);
assert.strictEqual(a.chest, CHEST.step, 'what it still waits for is not asked for twice');
Stores.put(st, a, IRON, Iron.mendingKept(st, a) + CHEST.step, 'start');
look(a);
assert.strictEqual(a.chest, 2 * CHEST.step, 'the next step once it has the first');

// counted in the estate, no more than is held
assert.strictEqual(Terms.chestWorth(a), Math.min(a.chest, Math.floor(Stores.heldOf(a, IRON) + 1e-9)) * each);
const estate = Terms.estateWorth(st, a);
Terms.COUNTS.chest = false;
assert.strictEqual(estate - Terms.estateWorth(st, a), CHEST.step * each, 'the estate counts it');
Terms.COUNTS.chest = true;
assert.strictEqual(Terms.inIron(a, each * 1.5), each, 'whole blooms only');
assert.strictEqual(Terms.inIron(a, each * 9, each * CHEST.step), 0, 'none twice');

// given: out of the one store, and the other means to keep it
const held = Stores.heldOf(a, IRON);
assert.strictEqual(give(st, a, b, 2), 2);
assert.ok(Math.abs(Stores.heldOf(a, IRON) - (held - 2)) < 1e-9);
assert.strictEqual(a.chest, 2 * CHEST.step - 2);
assert.strictEqual(b.chest, 2);

// short of food: let go
setGrain(b, 0);
look(b);
assert.strictEqual(b.chest, undefined, 'a hungry house keeps no savings');
console.log('CHEST OK: laid by, counted, given and let go');
