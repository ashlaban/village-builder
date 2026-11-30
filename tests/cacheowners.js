// @suite fast
// Independent cache corruption probes; long-run checks also run after every role refresh in tests/invariants.js.
const assert = require('assert'),
  { checkRoles, loadWithRoleChecks } = require('./lib/owner-caches.js');
const VB = loadWithRoleChecks(),
  { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const st = tinyState(tinyWorld(Array(20).fill('.'.repeat(30))), [{ at: [10, 10], farms: 2, sizes: [6, 5] }], {
  seed: 5,
  herds: true,
});
assert.deepStrictEqual(checkState(st), []);
const hh = st.households[0],
  holder = st.pawns[hh.holder],
  farm = st.farmsteads[hh.farmstead];
holder.role = 'child';
assert(
  checkState(st).some((e) => e.includes('role cache')),
  'wrong holder role must be detected before repair',
);
assert(checkRoles(st, VB).some((e) => e.includes('role cache')));
VB.sim.refreshRoles(st);
assert.deepStrictEqual(checkRoles(st, VB), []);
// A wrong but nonzero owner must fail for houses, fields and meadows.
assert(farm.fields.length > 0 && farm.meadows.length > 0);
for (const tile of [farm.house, farm.fields[0].tile, farm.meadows[0].tile]) {
  const old = st.owner[tile];
  st.owner[tile] = 2;
  assert(
    checkState(st).some((e) => e.includes(`owner cache on tile ${tile}`)),
    'wrong owner must be detected',
  );
  st.owner[tile] = old;
}
holder.household = 1;
assert(
  checkState(st).some((e) => e.includes('household field')),
  'pawn membership must match the member list',
);
holder.household = hh.id;
hh.members.push(st.households[1].holder);
assert(
  checkState(st).some((e) => e.includes('st.households[].members[]: pawn')),
  'member lists must agree in both directions',
);
hh.members.pop();
// No lag (VB-1685): a child turned fourteen and still called a child is reported at once, and the day's life step refreshes its role.
const child = st.pawns.find((p) => p.role === 'daughter'),
  born = child.born;
child.born = st.t - 14 * VB.sim.YEAR;
child.age = 14;
child.role = 'child';
assert(
  checkState(st).some((e) => e.includes('role cache')),
  'a stale role on the fourteenth birthday must be detected',
);
VB['sim/lifecycle'].dailyLife(st);
assert.deepStrictEqual(checkRoles(st, VB), [], 'the day of the birthday refreshes the role');
child.born = st.t - 15 * VB.sim.YEAR;
child.age = 15;
child.role = 'child';
assert(
  checkState(st).some((e) => e.includes('role cache')),
  'a stale role a year on must be detected',
);
child.born = born;
child.age = VB.sim.age(st, child);
VB.sim.refreshRoles(st);
assert.deepStrictEqual(checkState(st), []);
// The index of lines (VB-224): a farm's line written without noteLine must be detected, and noting it repairs the index.
const lineFarm = st.farmsteads[st.households[0].farmstead],
  oldLine = lineFarm.line;
lineFarm.line = st.households[0].members.find((m) => m !== st.households[0].holder);
assert(
  checkState(st).some((e) => e.includes('index of lines')),
  'an unnoted line must be detected',
);
VB['sim/records'].noteLine(st, lineFarm);
assert.deepStrictEqual(checkState(st), []);
lineFarm.line = oldLine;
VB['sim/records'].noteLine(st, lineFarm);
assert.deepStrictEqual(checkState(st), []);
console.log(
  'owner caches ok: roles, exact tile owners, membership and line index corruption detected; no birthday lag',
);
// VB-1836: a farm held under its own title (use granted to another household) and then given to a household (farmTo) keeps its title's user
// in step with the owner cache: before the mend the title kept the old user and the checker expected it on every tile.
{
  const s = tinyState(tinyWorld(Array(20).fill('.'.repeat(30))), [{ at: [10, 10], farms: 2, sizes: [6, 5] }], {
    seed: 5,
    herds: true,
  });
  const g = s.farmsteads[0];
  VB['sim/ownership'].grant(s, g.house, 'use', { type: 'household', id: 1 }, 0, 'tenancy');
  assert.deepStrictEqual(checkState(s), []);
  VB['sim/ownership'].farmTo(s, g, { type: 'household', id: 0 });
  assert.deepStrictEqual(checkState(s), [], "farmTo moves the farm title's user with the owner cache");
}
