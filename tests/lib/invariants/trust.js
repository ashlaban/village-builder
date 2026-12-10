// State invariants owned by sim/trust (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { open } = $;
  // VB-309: farms held in trust: st.liveTrusts the sorted ids of the open records of st.trusts; a live trust's farm and trustee live, its
  // household empty, its holder living with the trustee; no farm held twice
  if (st.trusts || st.liveTrusts) {
    const T = st.trusts || [],
      L = st.liveTrusts || [],
      open = T.filter((t) => t.end === null).map((t) => t.id);
    if (T.some((t, i) => t.id !== i) || L.length !== open.length || L.some((id, i) => id !== open[i]))
      bad.push('trusts: liveTrusts differs from the open records');
    const held = new Set();
    for (const id of L) {
      const t = T[id],
        hh = st.households[t.household],
        k = st.households[t.trustee];
      if (!hh || hh.dissolved || !k || k.dissolved) {
        bad.push(`trust ${id}: its household or its trustee is gone`);
        continue;
      }
      if (held.has(t.household)) bad.push(`trust ${id}: household ${t.household} held twice`);
      held.add(t.household);
      if (hh.members.length)
        bad.push(`trust ${id}: household ${t.household} held in trust has members ${hh.members.join(', ')}`);
      const p = st.pawns[hh.holder];
      if (!p || !p.alive || p.household !== t.trustee)
        bad.push(`trust ${id}: holder ${hh.holder} does not live with the trustee ${t.trustee}`);
      if (t.ward !== null && t.ward !== hh.holder) bad.push(`trust ${id}: ward ${t.ward} is not the holder`);
    }
  }
};
