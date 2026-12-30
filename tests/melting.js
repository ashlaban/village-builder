// @suite integration
// Melting down as a task of the plan (VB-2446; Kim, 30 Dec 2026: goods nobody ordered can be melted down): the head of a household with a
// smithy of its own has n spare pieces of a ware worked back into metal; the poorest go first, most of the metal comes back, the charcoal
// is burnt and the hours are practice. The last pot stays for the cooking, and it waits while the charcoal is short.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Iron = VB['sim/ironwork'],
  { MELT, meltingView } = VB['sim/melting'],
  Workmanship = VB['sim/workmanship'],
  Stores = VB['sim/stores'];
const { island } = require('./lib/probe.js');
const { checkState } = require('./lib/invariants.js');
const assert = require('assert');
const st = Sim.seed(island(7), 7, 'solo', null, {});
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const hh = st.households[st.pawns[id].household],
  f = st.farmsteads[hh.farmstead];
Sim.advance(st, Sim.DAY);
assert.strictEqual(meltingView(st, hh.id), null, 'no smithy, no melting');
VB['sim/facilityrecords'].seedOn(st, f, 'smithy');
const add = (what, n) => Sim.plan(st, id, 'add', { melting: f.house, what, n }),
  tasks = () => Sim.planView(st, id).tasks.filter((t) => t.kind === 'melting'),
  held = (g) => Stores.heldOf(hh, g),
  spare = (what) => meltingView(st, hh.id).find((x) => x.what === what)?.spare ?? 0,
  play = (days, until) => {
    for (let h = 0; h < 24 * days && !until(); h++) Sim.advance(st, 1);
    return until();
  };
assert.match(String(add('sword', 1)), /name what to melt down/);
assert.match(String(add('axe', MELT.most + 1)), /1 to 100/);
for (const good of ['tool/axe', 'cookpot/iron', 'metal/iron', 'charcoal'])
  Stores.take(st, hh, good, held(good), 'start');
Stores.put(st, hh, 'tool/axe', 12, { kind: 'start', grade: 0 });
Stores.put(st, hh, 'tool/axe', 3, { kind: 'start', grade: 4 });
Stores.put(st, hh, 'cookpot/iron', 1, { kind: 'start', grade: 2 });
assert.strictEqual(spare('axe'), 15);
assert.strictEqual(spare('ironpot'), 0, 'the only pot stays');
// no charcoal: it waits, and says so
assert.strictEqual(add('axe', 12), true);
Sim.advance(st, 24);
assert.match(JSON.stringify(tasks()[0].waits), /waits for charcoal/);
assert.strictEqual(spare('axe'), 15);
Stores.put(st, hh, 'charcoal', 10, 'start');
const skill = Workmanship.skillFor(st, id, 'smithing'),
  coal = held('charcoal');
assert(
  play(8, () => !tasks().length),
  'melted within 8 days',
);
assert.strictEqual(Sim.planView(st, id).last.which, 'melted');
assert.strictEqual(Stores.gradeHeld(hh, 'tool/axe', 0), 0, 'the poorest first');
assert.strictEqual(Stores.gradeHeld(hh, 'tool/axe', 4), 3, 'the good ones left');
assert(Math.abs(held('metal/iron') - 12 * Iron.takesOf('axe') * MELT.back) < 0.15, `iron back: ${held('metal/iron')}`);
assert(held('charcoal') < coal, 'charcoal burnt');
assert(Workmanship.skillFor(st, id, 'smithing') > skill, 'and practice');
// more asked than there is: it ends with the last of them
assert.strictEqual(add('axe', 10), true);
assert(play(8, () => !tasks().length));
assert.strictEqual(spare('axe'), 0);
assert.deepStrictEqual(checkState(st), []);
console.log('melting ok');
