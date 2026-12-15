// State invariants owned by sim/sites (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { STAGES } = $;
  // the sites of new farms under way (VB-787): ids below st.siteSeq, in order; a living leader first of its party, every member alive and
  // of one site only; its two tiles used and staked by the leader; its stage as its work; the index (sim/sites siteOf) as the parties
  if (st.given !== undefined)
    for (const g of st.given)
      if (!(g.hours > 0) || st.sites.some((x) => x.house === g.house) || !(g.house >= 0 && g.house < st.w.N))
        bad.push(`given up site at ${g.house}: no hours, a site again, or no tile`);
  if (st.sites !== undefined) {
    const Sites = VB['sim/sites'],
      member = new Map(),
      STAGES = ['trail', 'building', 'roofed'];
    st.sites.forEach((x, n) => {
      const at = `sites[${n}] (id ${x.id})`;
      if (!Number.isInteger(x.id) || x.id >= st.siteSeq || (n > 0 && st.sites[n - 1].id >= x.id))
        bad.push(`${at}: id against siteSeq ${st.siteSeq}`);
      // a farm's own site (VB-1937): its farm at its shelter, no leader, no party, no field, no booth, no stake, being built
      if (x.farm !== undefined) {
        const f = st.farmsteads[x.farm],
          plan = Sites.planOf(st, x);
        if (!plan) {
          bad.push(`${at}: a farm's own site with no cottage plan`);
          return;
        }
        x = { ...x, plot: Sites.plotOf(st, x) }; // its plan as a site's plot
        if (
          !f ||
          f.rung !== 'shelter' ||
          f.house !== x.house ||
          x.leader !== null ||
          x.party.all.length ||
          x.field !== null
        )
          bad.push(`${at}: a farm's own site not of farm ${x.farm} at its shelter`);
        if (
          x.booth !== null ||
          x.stage !== 'building' ||
          x.plot.places.length !== 1 ||
          Sites.ofFarm(st, x.farm) !== st.sites[n]
        )
          bad.push(`${at}: a farm's own site with a booth, stage ${x.stage}, or not in the index`);
        if (
          !(x.plot.open >= 0 && x.plot.open < VB['sim/cottageplan'].COTTAGE.length) ||
          x.plot.places.some((tr) => !(tr.i >= 0 && tr.i <= tr.steps.length))
        )
          bad.push(`${at}: its steps out of range`);
        return;
      }
      if (x.party.all[0] !== x.leader || !st.pawns[x.leader] || !st.villages[x.from])
        bad.push(`${at}: its leader ${x.leader} is not first of its party`);
      if (x.village !== null && !st.villages[x.village]) bad.push(`${at}: no village ${x.village} to join`);
      for (const id of x.party.all) {
        if (member.has(id)) bad.push(`${at}: pawn ${id} is of two sites`);
        member.set(id, x);
        if (Sites.siteOf(st, id) !== x) bad.push(`${at}: the index does not give pawn ${id} its site`);
      }
      if (!x.party.followers.every((id) => x.party.all.includes(id))) bad.push(`${at}: a follower outside its party`);
      for (const t of [x.house, x.field]) if (!st.used.has(t)) bad.push(`${at}: tile ${t} is not marked used`);
      if (st.pawns[x.leader].alive)
        for (const t of [x.house, x.field])
          if (!(st.claims.get(t) || []).some((c) => c.by.type === 'pawn' && c.by.id === x.leader && c.why === 'site'))
            bad.push(`${at}: tile ${t} not staked by its leader`);
      // its plot a plot plan of its leader's household (step 4 of "One way to a new farm")
      const plot = Sites.plotOf(st, x);
      if (!STAGES.includes(x.stage) || (x.stage === 'roofed') !== Sites.roofed(st, x))
        bad.push(`${at}: stage ${x.stage} against its cottage's ${plot.open}`);
      if (
        !(plot.open >= 0 && plot.open <= VB['sim/cottageplan'].COTTAGE.length) ||
        plot.places.some((tr) => !(tr.i >= 0 && tr.i <= tr.steps.length))
      )
        bad.push(`${at}: its steps out of range`);
    });
  }
};
