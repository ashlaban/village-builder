// State invariants owned by sim/deer (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // roe deer (VB-139, sim/deer): a region's head from 0, its capacity DEER.perEdge a forest-edge tile it lists, set on a day not after today,
  // the edges tiles of the region (wood at the year's count; a wood felled since stays listed until the next), and no deer without capacity
  if (st.deer) {
    const D = st.deer,
      Dr = globalThis.VB['sim/rules'].DEER,
      R = st.w.regions.length,
      day = Math.floor(st.t / 24);
    let off = 0;
    if (D.head.length !== R || D.since.length !== R || D.cap.length !== R || D.edges.length !== R) off = R;
    else
      for (let r = 0; r < R; r++) {
        if (
          !(D.head[r] >= 0 && D.head[r] < Infinity) ||
          D.since[r] > day ||
          Math.abs(D.cap[r] - D.edges[r].length * Dr.perEdge) > 1e-9 ||
          (D.cap[r] === 0 && D.head[r] !== 0) ||
          D.edges[r].some((t) => st.w.region[t] !== r)
        )
          off++;
      }
    if (off) bad.push(`st.deer: ${off} regions with deer, a day or edges out of place`);
  }
};
