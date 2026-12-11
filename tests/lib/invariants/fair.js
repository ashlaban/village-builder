// State invariants owned by sim/fair (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { LOADED, grainBad } = $;
  // the fair (VB-302): st.fair.loads names each pawn with a load once, alive; a load holds lots of the fair's goods, n > 0, a grain lot's
  // crops summing to it, within a back load; goods are conserved over a fair: of each good, what was packed less what went home, was laid
  // where a dealer fell and was lost with it is what the loads carry; and no load outlasts its gathering by more than four days
  if (st.fair) {
    const R = globalThis.VB['sim/rules'],
      F = globalThis.VB['sim/fair'],
      f = st.fair,
      onLoad = {};
    if (!Array.isArray(f.loads) || new Set(f.loads).size !== f.loads.length)
      bad.push(`fair: loads ${JSON.stringify(f.loads)}`);
    for (const id of f.loads || []) {
      const p = st.pawns[id],
        l = p && p.load;
      if (!p || !p.alive || !l || !st.households[l.household]) {
        bad.push(`fair: pawn ${id} listed with no load`);
        continue;
      }
      if (st.t > l.until + 4 * R.DAY)
        bad.push(`fair: pawn ${id}'s load outlasts its gathering (until ${l.until}, now ${st.t})`);
      if (F.weight(l) > l.cap + 1e-9 || !(l.cap >= R.TRAVEL.load))
        bad.push(`fair: pawn ${id}'s load weighs ${F.weight(l)}`);
      for (const x of l.lots) {
        if (!F.FAIR.goods.includes(x.good) || !(x.n > 0)) bad.push(`fair: pawn ${id}'s lot ${JSON.stringify(x)}`);
        if (
          x.good === 'grain' &&
          (grainBad(x.parts) ||
            Math.abs(LOADED['sim/stores'].grainOf({ grain: x.parts }) - x.n) > 1e-6 * Math.max(1, x.n))
        )
          bad.push(`fair: pawn ${id}'s grain lot ${JSON.stringify(x)} by crop`);
        onLoad[x.good] = (onLoad[x.good] || 0) + x.n;
      }
    }
    for (const p of st.pawns)
      if (p.load && !(f.loads || []).includes(p.id)) bad.push(`fair: pawn ${p.id} carries a load not listed`);
    for (const g in f.goods) {
      const t = f.goods[g],
        left = t.packed - t.home - t.laid - t.lost;
      if (Math.abs(left - (onLoad[g] || 0)) > 1e-6 * Math.max(1, t.packed))
        bad.push(`fair: ${g} not conserved: ${JSON.stringify(t)}, ${onLoad[g] || 0} on loads`);
    }
  }
};
