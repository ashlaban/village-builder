// State invariants owned by sim/spread (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // lapsed ground (VB-1527): a Set of tiles, each let go on a known day (w.tended); a house or a green never stands on one, but for a tile
  // taken into use again today, which leaves the set at the day's visit (sim/spread revert; VB-1685: a house raised on one, seed 42)
  if (st.lapsed !== undefined) {
    if (!(st.lapsed instanceof Set)) bad.push(`lapsed is ${typeof st.lapsed}`);
    else
      for (const t of st.lapsed)
        if (
          !Number.isInteger(t) ||
          t < 0 ||
          t >= st.w.N ||
          !(st.w.tended[t] > 0) ||
          (st.w.dev[t] > 1 && !st.used.has(t))
        )
          bad.push(`lapsed: tile ${t} (dev ${st.w.dev[t]}, tended ${st.w.tended[t]})`);
  }
};
