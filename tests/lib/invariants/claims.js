// State invariants owned by sim/claims (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { projectSteps, tileOk, within } = $;
  // claims on tiles (sim/claims, VB-042): valid tiles and claimants, no claimant twice on a tile, strengths in 0..1, no empty lists
  if (st.claims) {
    const CL = VB['sim/claims'],
      WHY = ['outland', 'field', 'meadow', 'farm', 'birthright', 'site', 'booth'];
    // each claimant exists, and none is a dissolved household: the walk of ids (below)
    for (const [tile, list] of st.claims) {
      if (!tileOk(tile)) bad.push(`claims: tile ${tile} out of range`);
      if (!list.length) bad.push(`claims[${tile}]: empty list kept`);
      const seen = new Set();
      for (const c of list) {
        const k = c.by.type + ':' + c.by.id;
        if (seen.has(k)) bad.push(`claims[${tile}]: ${k} claims twice`);
        seen.add(k);
        if (!['unrealised', 'realised'].includes(c.state) || !WHY.includes(c.why))
          bad.push(`claims[${tile}]: ${k} is ${c.state}, ${c.why}`);
        if (!within(CL.strength(st, c), 0, 1) || !(c.seq > 0 && c.seq <= st.claimSeq))
          bad.push(`claims[${tile}]: ${k} strength or seq ${c.seq}`);
        // only villages claim outland (VB-156); a village claims only outland, and a common field's tile (VB-100)
        if ((c.why === 'outland') !== (c.by.type === 'village') && !(c.why === 'field' && c.by.type === 'village'))
          bad.push(`claims[${tile}]: ${k} claims ${c.why}`);
        if (c.why === 'birthright') {
          // the old family's claim on the house of its empty farm, for a while (VB-033)
          const f = st.farmsteads.find((x) => x.house === tile);
          if (c.by.type !== 'pawn' || c.state !== 'realised' || c.until === null || !f || f.household !== null)
            bad.push(
              `claims[${tile}]: ${k} birthright is ${c.state} on ${f ? `a farm held by ${f.household}` : 'no farm'}`,
            );
        }
        if (c.why === 'site') {
          // a leader's stake on its site's tiles (VB-787)
          const site = (st.sites || []).find((x) => x.leader === c.by.id && (x.house === tile || x.field === tile));
          if (c.by.type !== 'pawn' || !site || c.state !== 'unrealised')
            bad.push(`claims[${tile}]: ${k} stakes a site that is not its own`);
        }
        if (c.why === 'booth') {
          // a household's claim on the tile of a booth one of its pawns has staked and not yet raised (Kim, 15 Dec)
          let staked = false;
          for (const list of st.plans.projects.pawn.values())
            for (const pl of list)
              if (pl.what === 'booth' && pl.tile === tile && st.pawns[pl.holder.id].household === c.by.id)
                staked = true;
          if (c.by.type !== 'household' || c.state !== 'unrealised' || !staked)
            bad.push(`claims[${tile}]: ${k} claims a booth not staked by it`);
        }
        if (c.why === 'farm') {
          // a pawn's claim on the house of the empty farm it is restoring (VB-033)
          const f = st.farmsteads.find((x) => x.house === tile);
          if (c.by.type !== 'pawn' || !f || VB['sim/farmclaims'].claimOn(st, f)?.by !== c.by.id)
            bad.push(`claims[${tile}]: ${k} claims a farm with no claim under way`);
        }
        if (c.why === 'field' && c.by.type === 'village') {
          // a common field's tile, while it is cleared and broken (VB-100)
          const pl = (st.plans.projects.village.get(c.by.id) || []).find((x) => x.what === 'commons');
          if (!pl || pl.steps[pl.open].place !== tile || c.state !== 'unrealised')
            bad.push(`claims[${tile}]: ${k} claims it for no common field`);
        } else if (c.why === 'field' || c.why === 'meadow') {
          // a stake is its household's project (VB-158)
          const h = c.by.type === 'household' && st.households[c.by.id],
            f = h && st.farmsteads[h.farmstead];
          const s = f && projectSteps(f.household).find((x) => x.place === tile);
          if (!s || c.state !== 'unrealised') bad.push(`claims[${tile}]: ${k} stakes it with no project there`);
        }
      }
    }
  }
};
