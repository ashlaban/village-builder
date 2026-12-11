// State invariants owned by sim/visits (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // the visits planned (VB-289; sim/visits): in the order of their due, each due at a 6:00, one a pawn, to a village, from a household; and
  // a pawn's last visit, {village, year}, null on the dead and the married
  if (st.visits !== undefined) {
    const R = globalThis.VB['sim/rules'],
      Rec = globalThis.VB['sim/records'],
      once = new Set();
    if (!Array.isArray(st.visits)) bad.push(`visits: ${typeof st.visits}`);
    else
      st.visits.forEach((e, n) => {
        const at = `visits[${n}] (pawn ${e.pawn})`;
        if (n > 0 && st.visits[n - 1].due > e.due) bad.push(`${at}: due ${e.due} before the one ahead of it`);
        if (!st.pawns[e.pawn] || once.has(e.pawn)) bad.push(`${at}: no such pawn, or two plans`);
        once.add(e.pawn);
        if (!st.villages[e.village] || !st.households[e.household])
          bad.push(`${at}: village ${e.village}, household ${e.household}`);
        if (!Number.isFinite(e.due) || Math.abs(e.due - Math.floor(e.due / R.DAY) * R.DAY - R.WORK[0]) > 1e-6)
          bad.push(`${at}: due ${e.due}, not at ${R.WORK[0]}:00`);
      });
    for (const p of st.pawns) {
      const gd = p.gathered; // VB-298: the last gathering, {host, year}
      if (
        gd !== undefined &&
        gd !== null &&
        (!st.villages[gd.host] || !Number.isInteger(gd.year) || gd.year < 1 || gd.year * R.YEAR - R.YEAR > st.t)
      )
        bad.push(`pawns[${p.id}]: gathered ${JSON.stringify(gd)}`);
      const v = p.visited;
      if (v === undefined || v === null) continue;
      if (!st.villages[v.village] || !Number.isInteger(v.year))
        bad.push(`pawns[${p.id}]: visited ${JSON.stringify(v)}`);
      if (!p.alive || Rec.spouseOf(st, p.id) !== null) bad.push(`pawns[${p.id}]: visited kept by one dead or married`);
    }
  }
  // the stays away (VB-783; the journeys, VB-287, among them): in the order they began (by id; VB-473: a journey's legs are its pawn's), ids below
  // st.awaySeq and unique, one stay a pawn, each pawn living, the food it carries never below 0, agent.away its index (the stay's id on its
  // pawn's agent, absent on every other). A journey (bed null, roof 'none'): `to` its household's house, and its pawn's agent.journey 'walk' or
  // 'rest' exactly when it is on one. A lodger: its bed a tile and its walk there, `to` its bed, roof 'none' or 'house', a guest's bed the
  // house of its host, another household (roof 'house', or 'barn' at a gathering, VB-295); its pawn never on the road; one for an occasion
  // (until) has a bed and no tasks.
  // VB-1175: a pawn walking home to pack for a stay (agent.packing) is not away yet: no stay of its own, a tile to lodge at and the verb's args
  (st.agents || []).forEach((a, id) => {
    if (!a || a.packing === undefined) return;
    const t = a.packing;
    if (
      a.away !== undefined ||
      !t ||
      !Number.isInteger(t.at) ||
      t.at < 0 ||
      t.at >= st.w.N ||
      !t.args ||
      typeof t.args.why !== 'string'
    )
      bad.push(`agent ${id}: packing ${JSON.stringify(t)} while away ${a.away}`);
  });
  // VB-1240: a small child fetched to its new home: agent.awaits -1 or a pawn (of its household when the fetch was made: one broken off
  // is let go at the day's end); agent.fetching {at (a tile), led}, its pawn on no journey
  (st.agents || []).forEach((a, id) => {
    if (!a) return;
    if (a.awaits !== undefined) {
      const b = a.awaits,
        hh = st.pawns[id].household;
      if (!Number.isInteger(b) || b < -1 || (b >= 0 && !st.pawns[b]) || hh === null)
        bad.push(`agent ${id}: awaits ${b}, of household ${hh}`);
    }
    if (a.fetching !== undefined) {
      const f = a.fetching;
      if (
        !f ||
        !Number.isInteger(f.at) ||
        f.at < 0 ||
        f.at >= st.w.N ||
        typeof f.led !== 'boolean' ||
        a.journey === 'walk'
      )
        bad.push(`agent ${id}: fetching ${JSON.stringify(f)} on a journey`);
    }
  });
};
