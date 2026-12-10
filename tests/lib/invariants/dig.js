// State invariants owned by sim/dig (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { N, tileOk } = $;
  // deposits (VB-359, sim/dig): loads left only on a deposit tile; a dug tile (dugDay) not after today, its first amount at least what is left
  // and nothing dug but clay, bog iron and peat; an endless tile stays endless
  {
    const { deposit, depositLeft, depositFull, dugDay } = st.w,
      today = Math.floor(st.t / 24),
      E = globalThis.VB['world/geology'];
    let off = 0;
    if (deposit)
      for (let i = 0; i < N; i++) {
        if (!deposit[i] && depositLeft[i]) off++;
        else if (
          dugDay &&
          dugDay[i] &&
          (dugDay[i] > today + 1 ||
            depositFull[i] < depositLeft[i] ||
            depositFull[i] === E.ENDLESS ||
            (deposit[i] !== E.DEPOSIT.CLAY && deposit[i] !== E.DEPOSIT.BOG_IRON && deposit[i] !== E.DEPOSIT.PEAT))
        )
          off++;
      }
    if (off) bad.push(`w.depositLeft: ${off} tiles with loads or a digging out of place`);
  }
  // fishing jobs (VB-117): at a bank (land, not a river) next to the water they fish
  for (const j of st.jobs.values()) {
    if (j.kind !== 'fish') continue;
    const w = st.w,
      F = globalThis.VB['sim/fish'];
    if (
      !tileOk(j.site) ||
      w.water[j.site] ||
      w.river[j.site] ||
      !F.isWater(w, j.water) ||
      !w.nb.slice(j.site * 6, j.site * 6 + 6).includes(j.water)
    ) {
      bad.push(`jobs[${j.key}]: not at a bank next to its water ${j.water}`);
    }
  }
  // jobs (VB-102): each worker of a job has it as its job, no worker twice, no more workers than the kind's hands
  for (const j of st.jobs.values()) {
    // VB-2090: a job named for a hand is its household's, the hand a pawn of the household when named, and nobody else works it
    if (
      j.hand !== undefined &&
      (j.owner.type !== 'household' || !st.pawns[j.hand] || j.claims.some((id) => id !== j.hand))
    )
      bad.push(`jobs[${j.key}]: its hand ${j.hand} is not its household's, or another works it (${j.claims})`);
    if (new Set(j.claims).size !== j.claims.length) bad.push(`jobs[${j.key}]: a worker listed twice in ${j.claims}`);
    if (j.claims.length > globalThis.VB['sim/kinds'].KINDS[j.kind].hands)
      bad.push(`jobs[${j.key}]: ${j.claims.length} workers, more than its hands`);
    for (const id of j.claims) {
      const a = st.agents[id];
      const side = a && a.mind && a.mind.includes(j);
      if (!a || (a.job !== j && !side))
        bad.push(`jobs[${j.key}]: worked by agent ${id}, whose job is ${a && a.job ? a.job.key : 'none'}`);
    }
  }
};
