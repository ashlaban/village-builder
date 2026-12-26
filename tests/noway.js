// @suite fast
// No pawn walks where there is no route (VB-329): a walk to another island is refused with its reason and leaves the pawn where it is;
// a walk by land goes ahead; a task whose site is over the sea is refused by the day's reach check, and remembered until the next allotment.
const assert = require('assert');
const VB = require('../src/load.js'),
  { tinyWorld, tinyState } = require('./lib/tiny.js');
const { issue } = VB['sim/commands'];
const row = '.'.repeat(16) + '~~~' + '.'.repeat(13);
const st = tinyState(
  tinyWorld(Array(20).fill(row)),
  [
    { at: [7, 10], farms: 2, sizes: [6, 5] },
    { at: [26, 10], farms: 1, sizes: [5] },
  ],
  { seed: 4 },
);
const vOf = (h) => st.farmsteads[h.farmstead].village;
const W1 = st.households.find((h) => vOf(h) === 0),
  E = st.households.find((h) => vOf(h) === 1);
const id = W1.members.find((m) => st.pawns[m].alive),
  a = st.agents[id];
a.inside = false;
const east = st.farmsteads[E.farmstead].house,
  west = st.farmsteads[W1.farmstead].house;
const f = st.routeFallbacks,
  at = [a.x, a.y];
const why = issue(st, { actor: id, verb: 'walkTo', target: east, source: 'debug' });
assert(typeof why === 'string' && /no way there/.test(why), `walked over the sea: ${why}`);
assert.deepStrictEqual([a.x, a.y], at);
assert.strictEqual(st.routeFallbacks, f, 'a refused verb is a question, not a walk');
// nor a stroll (`near`), but to a tile beside it, which it crosses to with no route asked
assert.match(
  String(issue(st, { actor: id, verb: 'walkTo', target: east, args: { near: true }, source: 'debug' })),
  /no way there/,
  'a stroll over the sea',
);
assert.strictEqual(
  VB['sim/agents'].noWay(st, a, st.w.nb[VB['sim/pose'].tileAt(st, a.x, a.y) * 6], true),
  false,
  'a step beside it',
);
const ok = issue(st, { actor: id, verb: 'walkTo', target: st.farmsteads[W1.farmstead].house, source: 'debug' });
assert(ok === true || (/./.test(String(ok)) && !/no way/.test(ok)), `refused by land: ${ok}`);
// the walk itself (not through the verb): the pawn stays, idle, and it is counted
a.x = st.w.hx[west];
a.y = st.w.hy[west];
const walkTo = VB['sim/agents'].walkTo;
walkTo(st, a, east, st.w.hx[east], st.w.hy[east]);
assert(!a.path && a.anim === 'idle');
assert.strictEqual(st.routeFallbacks, f + 1);
console.log('noway ok');
