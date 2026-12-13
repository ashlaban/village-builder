// @suite fast
// One owner of land (sim/land; Kim, 13 Dec 2026): what a holder holds, read where the records lie; why a tile may not be taken, one answer
// for a head's search and the player's verb; a tile taken and released. On the probe's small state.
const assert = require('assert'),
  VB = require('../src/load.js');
const probe = require('./lib/probe.js');
const Land = VB['sim/land'];

const st = probe.state();
const hh = st.households.find(
  (h) => !h.dissolved && h.farmstead !== null && st.farmsteads[h.farmstead].fields.length > 0,
);
const f = st.farmsteads[hh.farmstead];
const H = Land.held(st, { kind: 'household', id: hh.id });
assert.strictEqual(H.house, f.house, "a household holds its farm's house");
assert.deepStrictEqual(
  H.fields,
  f.fields.map((fd) => fd.tile),
  'and its fields',
);
assert.deepStrictEqual(
  H.meadows,
  f.meadows.map((m) => m.tile),
  'and its meadows',
);
const v = st.villages[f.village];
const V = Land.held(st, { kind: 'village', id: v.id });
assert.strictEqual(V.green, v.green ? v.center : null, 'a village holds its green');
assert.deepStrictEqual(Land.held(st, { kind: 'pawn', id: hh.holder }).fields, [], 'a pawn holds no land of its own');

const all = () => true,
  none = new Set();
const field = f.fields[0].tile;
assert.strictEqual(Land.bar(st, field, 'field', all, none, all), 'the land there is in use', 'a field is in use');
assert.strictEqual(
  Land.bar(st, field, 'field', () => false, none, all),
  'the land there is claimed',
  'claimed comes first',
);
assert.strictEqual(Land.bar(st, field, 'field', all, new Set([field]), all), 'a house or the green is there');
Land.release(st, field);
assert.strictEqual(Land.bar(st, field, 'field', all, none, all), null, 'released, it may be taken');
assert.strictEqual(
  Land.bar(st, field, 'field', all, none, () => false),
  "the land there is outside the farm's block",
);
Land.take(st, field);
assert.ok(st.used.has(field), 'taken again');
assert.throws(() => Land.use('field', { ground: () => null }), /declared twice/, 'a use is declared once');
console.log('land ok');
