// State invariants owned by sim/ironwork (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { RUNGS } = $;
  // a fence pole carried to a stretch (VB-121, sim/ironwork): absent, or one in hand
  for (const a of st.agents) if (a.pole !== undefined && a.pole !== 1) bad.push(`agent ${a.id}: pole ${a.pole}`);
  // the tools in use (VB-2243, sim/toolset): of its five kinds, each a condition in [0, 1], a grade of sim/workmanship or none, and the
  // game day it was forged or none; the spare ones five whole counts by grade
  const { KIT } = globalThis.VB['sim/toolset'],
    trips = (st.away || []).filter((j) => j.smith && !j.smith.laid).map((j) => j.smith); // its bearer walks home without what is laid down
  for (const hh of st.households) {
    for (const [t, x] of Object.entries(hh.tools || {}))
      if (
        !KIT.includes(t) ||
        !(Number.isFinite(x.at) && x.at >= 0 && x.at <= 1) ||
        !(x.grade === undefined || (Number.isInteger(x.grade) && x.grade >= 0 && x.grade <= 4)) ||
        !(x.forged === undefined || Number.isInteger(x.forged))
      )
        bad.push(`household ${hh.id}: ${t} ${JSON.stringify(x)}`);
    for (const [t, by] of Object.entries(hh.spareTools || {}))
      if (!KIT.includes(t) || by.length !== 5 || !by.every((n) => Number.isInteger(n) && n >= 0))
        bad.push(`household ${hh.id}: spare ${t} ${JSON.stringify(by)}`);
    // its tools away at a smithy (VB-2247): some of the five, once each; on the road or sent for, with somebody on the way with them
    const m = hh.mending;
    if (m !== undefined) {
      const out = trips.filter((s) => s.household === hh.id && s.forge === m.forge).length;
      if (
        !m.tools.length ||
        new Set(m.tools).size !== m.tools.length ||
        !m.tools.every((t) => KIT.includes(t)) ||
        !st.farmsteads[m.forge] ||
        !(m.iron >= -1e-9 && m.due >= 0) ||
        !(m.lies === null || m.lies <= st.t) ||
        out !== (m.lies === null || m.called ? 1 : 0)
      )
        bad.push(`household ${hh.id}: mending ${JSON.stringify(m)}, ${out} on the way`);
    }
    // the hours of each tool's work, this year's and last's: what orders the smith's work and prices iron
    const T = hh.toolHours;
    if (
      T !== undefined &&
      !(
        T.length === 3 &&
        Number.isInteger(T[0]) &&
        [T[1], T[2]].every((by) =>
          Object.entries(by).every(([t, h]) => KIT.includes(t) && Number.isFinite(h) && h >= 0),
        )
      )
    )
      bad.push(`household ${hh.id}: toolHours ${JSON.stringify(T)}`);
  }
  // the household's goal (sim/goal): absent, or a thing that may be one
  for (const hh of st.households)
    if (hh.goal !== undefined && !VB['sim/goal'].GOALS.has(hh.goal))
      bad.push(`household ${hh.id}: goal ${JSON.stringify(hh.goal)}`);
  // what a neighbour has ordered of it (sim/workshops commission): absent, or whole units of a good for another household, at a price
  for (const hh of st.households) {
    const c = hh.commission;
    if (
      c !== undefined &&
      !(
        c.good === 'metal/iron' &&
        Number.isInteger(c.n) &&
        c.n > 0 &&
        c.to !== hh.id &&
        st.households[c.to] &&
        c.price > 0 &&
        c.made <= st.t &&
        (c.what === null || VB['sim/workshops'].SHOPS.has(c.what))
      )
    )
      bad.push(`household ${hh.id}: commission ${JSON.stringify(c)}`);
  }
  for (const p of st.pawns) {
    const w = p.wish;
    if (w === undefined || w === null) continue;
    if (
      !Array.isArray(w.rank) ||
      w.rank.length !== RUNGS.length ||
      RUNGS.some((r) => !w.rank.includes(r)) ||
      !(w.farm === null || (Number.isInteger(w.farm) && !!st.farmsteads[w.farm])) ||
      !(
        w.partner === null ||
        (Number.isInteger(w.partner) && !!st.pawns[w.partner] && st.pawns[w.partner].sex !== p.sex)
      ) ||
      !(w.by === undefined || w.by === 'pawn') ||
      (p.alive && w.by === undefined && w.farm === null && w.partner === null && w.rank.every((r, i) => r === RUNGS[i]))
    )
      bad.push(`pawn ${p.id}: wish ${JSON.stringify(w)}`);
  }
};
