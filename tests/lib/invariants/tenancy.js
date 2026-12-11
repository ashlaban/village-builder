// State invariants owned by sim/tenancy (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // VB-317: a tenancy's end to come names a title, 'refused' at a handover or 'vacant' (a farm its tenants left)
  for (const [key, how] of st.tenancyEnds || []) {
    const t = st.titles && st.titles.get(key);
    if (!t) bad.push(`tenancyEnds[${key}]: no title`);
    else if (!(how === 'refused' || (how === 'vacant' && t.kind === 'farm')))
      bad.push(`tenancyEnds[${key}]: ${how} on a ${t.kind}`);
  }
};
