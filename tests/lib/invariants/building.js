// State invariants owned by sim/building (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { VBc } = $;
  // the booths (VB-784): ids below st.boothSeq, unique and in order, on a tile with nobody else's booth, for a household, raised (VB-1172:
  // staked is its maker's plan), its condition in 0..1 at a time not after now (a gone one is not here), and a stay under a booth's roof at a standing booth's tile, at most BOOTH.sleeps
  if (st.booths !== undefined) {
    const tiles = new Set(),
      under = new Map();
    for (const s of st.away) if (s.roof === 'booth') under.set(s.bed, (under.get(s.bed) || 0) + 1);
    st.booths.forEach((b, n) => {
      const at = `booths[${n}] (id ${b.id})`;
      if (!Number.isInteger(b.id) || b.id < 0 || b.id >= st.boothSeq || (n > 0 && st.booths[n - 1].id >= b.id))
        bad.push(`${at}: id against boothSeq ${st.boothSeq}`);
      if (tiles.has(b.tile)) bad.push(`${at}: two booths on tile ${b.tile}`);
      tiles.add(b.tile);
      if (!st.households[b.by]) bad.push(`${at}: for no household`);
      if (!(b.built <= st.t) || !(b.cond >= 0 && b.cond <= 1) || b.condAt < b.built || b.condAt > st.t)
        bad.push(`${at}: condition ${b.cond} at ${b.condAt}, built ${b.built}`);
      if (!(b.wood >= 0)) bad.push(`${at}: wood ${b.wood}`);
      // its water (VB-1601): a source found once, a tile of the map or none; the day its water last came in not after today, its marsh day never after that
      if (
        b.water !== undefined &&
        !(
          Number.isInteger(b.water.tile) &&
          b.water.tile >= -1 &&
          b.water.tile < st.w.N &&
          b.water.walk >= 0 &&
          b.water.tile >= 0 === b.water.cls > 0
        )
      )
        bad.push(`${at}: water ${JSON.stringify(b.water)}`);
      if (
        b.waterDay !== undefined &&
        !(Number.isInteger(b.waterDay) && b.waterDay <= Math.floor(st.t / VB['sim/rules'].DAY))
      )
        bad.push(`${at}: waterDay ${b.waterDay}`);
      if (b.marshDay !== undefined && !(b.marshDay <= b.waterDay))
        bad.push(`${at}: marshDay ${b.marshDay} against waterDay ${b.waterDay}`);
      if ((under.get(b.tile) || 0) > VB['sim/rules'].BOOTH.sleeps) bad.push(`${at}: more than it sleeps`);
    });
    for (const t of under.keys())
      if (!tiles.has(t)) bad.push(`a stay under a booth's roof at tile ${t}, where none stands`);
    // a booth staked and not raised (VB-1172): its maker's plan, its id below boothSeq and none other's, on a tile where none stands or is
    // staked, its wood brought not below none
    const ids = new Set(st.booths.map((b) => b.id));
    for (const list of st.plans && st.plans.projects ? st.plans.projects.pawn.values() : [])
      for (const plan of list) {
        if (plan.what !== 'booth') continue;
        const at = `the staked booth ${plan.booth} (plan ${plan.id})`;
        if (!Number.isInteger(plan.booth) || plan.booth >= st.boothSeq || ids.has(plan.booth))
          bad.push(`${at}: id against boothSeq ${st.boothSeq}`);
        if (tiles.has(plan.tile)) bad.push(`${at}: on tile ${plan.tile}, where a booth stands or is staked`);
        // its steps: the ground cleared, the wood, the raising (Kim, 15 Dec 2026: the clearing first)
        const wood = plan.steps.find((x) => x.kind === 'timber');
        if (plan.steps[0].kind !== 'clearsite' || !wood || !(wood.wood >= 0) || !Array.isArray(plan.guests))
          bad.push(`${at}: steps ${plan.steps.map((x) => x.kind)}, wood ${wood && wood.wood}, guests ${plan.guests}`);
        ids.add(plan.booth);
        tiles.add(plan.tile);
      }
  }
  if (VBc && VBc.giftUncarried) bad.push(`gifts: ${VBc.giftUncarried} grain settled at once between two places`);
};
