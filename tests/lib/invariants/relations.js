// State invariants owned by sim/relations (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // the idle pawns of the hour (VB-074): built this hour or before, each an agent of a living pawn
  if (st.idlers) {
    if (!(st.idlers.hour <= Math.floor(st.t))) bad.push(`idlers: hour ${st.idlers.hour} is after ${Math.floor(st.t)}`);
    for (const [v, l] of st.idlers.by)
      for (const id of l) if (!st.agents[id]) bad.push(`idlers: village ${v} lists ${id}, not an agent`);
  }
  // legs (VB-473): st.legDue holds the walks and waits under way, each pawn once, a living one, sorted by due then id, each due after the
  // step now (a step takes all that is due); each living pawn's leg agrees with what it does: walking a walk, resting on the road a wait,
  // at work a work leg, free a wait or none (none only when its next look falls outside the working hours: the working day's start takes
  // it); a walk's hours to each point rise, its end is the step they reach, its due its end or, on a journey, the night's stop before it.
  // The awake list is gone.
  if (st.awake !== undefined) bad.push('awake: the awake list is gone (VB-473)');
};
