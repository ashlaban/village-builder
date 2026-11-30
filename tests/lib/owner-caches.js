// Derive roles from the family records and member lists, independently of pawn.household and the spouse index.
function checkRoles(st, VB) {
  const households = new Map(),
    spouses = new Map(),
    errors = [],
    YEAR = VB['sim/rules'].YEAR;
  for (const hh of st.households) if (!hh.dissolved) for (const id of hh.members) households.set(id, hh);
  for (const u of st.unions)
    if (u.end === null) {
      spouses.set(u.a, u.b);
      spouses.set(u.b, u.a);
    }
  for (const p of st.pawns) {
    if (p.died !== null) continue;
    const hh = households.get(p.id),
      age = Math.max(0, Math.floor((st.t - p.born) / YEAR));
    const holds = hh?.holder === p.id,
      marriedToHolder = hh && spouses.get(p.id) === hh.holder;
    const expected = holds
      ? 'farmer'
      : marriedToHolder
        ? p.sex === 'f'
          ? 'wife'
          : 'farmer'
        : hh && p.retired
          ? 'retired'
          : age < 14
            ? 'child'
            : !hh || p.servant
              ? p.sex === 'f' && hh
                ? 'maid'
                : 'farmhand'
              : p.sex === 'f'
                ? 'daughter'
                : 'son';
    if (p.role !== expected) errors.push(`pawns[${p.id}]: role cache ${p.role}, expected ${expected}`);
  }
  return errors;
}
// Load before any source modules: every importer then receives the checked refreshRoles operation.
function loadWithRoleChecks() {
  return require('./load.js').loadModules({
    wrap: {
      'sim/heirs': {
        refreshRoles:
          (refresh) =>
          (st, ...args) => {
            const result = refresh(st, ...args),
              errors = checkRoles(st, globalThis.VB);
            if (errors.length) throw new Error('role cache after refreshRoles:\n' + errors.join('\n'));
            return result;
          },
      },
    },
  });
}
module.exports = { checkRoles, loadWithRoleChecks };
