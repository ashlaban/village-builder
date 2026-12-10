// State invariants owned by sim/passage (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { N } = $;
  // passage on foot (sim/passage, VB-816): 0 open, 1 closed, 2 standing but kept open; only a field's or a meadow's tile (developed ground) is marked
  if (st.w.shut) {
    let off = 0;
    for (let i = 0; i < N; i++) if (st.w.shut[i] > 2 || (st.w.shut[i] && st.w.dev[i] !== 1)) off++;
    if (st.w.shut.length !== N || off) bad.push(`w.shut: ${off} tiles marked out of place, of ${st.w.shut.length}`);
  }
};
