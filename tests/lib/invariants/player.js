// State invariants owned by sim/player (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // the player (VB-169): null, or a pawn that exists, with a controller while it lives (its switch and queue are the controller's)
  if (st.player !== null && st.player !== undefined) {
    const pl = st.player;
    if (!st.pawns[pl.pawn] || !st.agents[pl.pawn]) bad.push(`player: pawn ${pl.pawn} does not exist`);
    // the frame only (VB-1746): which pawn, and the played line's record for the page; nothing a pawn could hold
    const FRAME = ['pawn', 'left', 'ended', 'last', 'days']; // each with its reason in sim/player's @state st.player
    for (const k of Object.keys(pl))
      if (!FRAME.includes(k)) bad.push(`player.${k}: not a field of the frame (${FRAME.join(', ')})`);
    if ('auto' in pl || 'queue' in pl || 'refused' in pl)
      bad.push("player: its switch, queue and refusal are its controller's (VB-1745)");
    if (st.pawns[pl.pawn] && st.pawns[pl.pawn].alive && !st.pawns[pl.pawn].control)
      bad.push(`player: its pawn ${pl.pawn} has no controller`);
    // what its death left (VB-213): null while the played pawn lives, and from its death the farm, spouse and friends noted then, no queue
    const lf = pl.left,
      dead = !!st.pawns[pl.pawn] && st.pawns[pl.pawn].died !== null,
      TIES_MAX = globalThis.VB['sim/player'].TIES_MAX;
    if (!(pl.ended === null || (dead && pl.ended <= st.t)))
      bad.push(`player.ended: ${pl.ended} for a pawn ${dead ? 'dead' : 'alive'}`);
    if (dead !== (lf !== null && lf !== undefined))
      bad.push(`player.left: ${JSON.stringify(lf)} for a pawn ${dead ? 'dead' : 'alive'}`);
    else if (dead) {
      if (
        st.pawns[pl.pawn].control ||
        !(lf.t <= st.t) ||
        !(lf.held === null || st.households[lf.held]) ||
        !(lf.spouse === null || st.pawns[lf.spouse]) ||
        !Array.isArray(lf.ties) ||
        lf.ties.length > TIES_MAX ||
        lf.ties.some((x) => !st.pawns[x.id] || typeof x.why !== 'string')
      ) {
        bad.push(`player.left: ${JSON.stringify(lf)}, controller ${JSON.stringify(st.pawns[pl.pawn].control)}`);
      }
    }
    // its wishes are its pawn's (pawn.wish, VB-680): a wished partner is living while the played pawn lives
    const pw = st.pawns[pl.pawn] && st.pawns[pl.pawn].wish,
      mw = pw ? pw.partner : null;
    if (!(mw === null || (st.pawns[mw].alive && st.pawns[pl.pawn].alive))) bad.push(`player's pawn's partner: ${mw}`);
    if ('wishes' in pl) bad.push("player.wishes: the wishes are the pawn's (VB-680)");
    // what its acts brought and what moved its levels (VB-1118): the last act at or before now; at most DAYS_KEPT days, in order of time
    const L = pl.last,
      D = pl.days,
      DAYS_KEPT = globalThis.VB['sim/player'].DAYS_KEPT;
    if (!(L === null || L === undefined || (typeof L.kind === 'string' && L.t <= st.t && L.n >= 0)))
      bad.push(`player.last: ${JSON.stringify(L)}`);
    if (
      D !== undefined &&
      (!Array.isArray(D) ||
        D.length > DAYS_KEPT ||
        D.some(
          (d, k) =>
            !(d.t <= st.t && (k === 0 || D[k - 1].t <= d.t)) ||
            !(d.health >= 0 && d.health <= 100) ||
            Object.values(d.why).some((x) => !(x >= 0)),
        ))
    )
      bad.push(`player.days: ${JSON.stringify(D)}`);
  }
};
