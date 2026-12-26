// State invariants owned by sim/agents (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // a load on the road (VB-335): a whole number of rations above 0 only while carrying home; the barn's threshed count is a whole number
  // or while cutting the next load beside a cart with room (sim/agents stepWork, a kind's `stack`: firewood), or out with a cart taken
  // at the house, on the way and at the work (the water's barrel: the job names its cart, VB-1586)
  // a load is in hand for a task, never at its work: a task's state is its leg and its hands (VB-1751: no phases)
  for (const a of st.agents)
    if (a.hand && !(a.hand.n > 0 && a.job && !(a.leg && a.leg.kind === 'work')))
      bad.push(`agents[${a.id}]: a load of ${a.hand.n} ${a.hand.good} ${a.job ? 'at its work' : 'for no task'}`);
  // a full task in hand (agent.job) only on the way to it, at it or bringing its load in: a hand sent home or left free has let it go, and
  // holds no claim a task's pace is reckoned from (VB-1565; sim/agents release, the verb goHome)
  // a task's hand walks for it or works at it, on no journey and no walk home
  for (const a of st.agents)
    if (a.job && (!(a.path || (a.leg && a.leg.kind === 'work')) || a.homeward || a.journey))
      bad.push(
        `agents[${a.id}]: holds job ${a.job.key} ${a.path ? 'walking' : 'standing'} in a leg ${a.leg && a.leg.kind}${a.homeward ? ', homeward' : ''}${a.journey ? ', on a journey' : ''}`,
      );
  for (const h of st.households)
    if (h.threshed !== undefined && !(Number.isInteger(h.threshed) && h.threshed >= 0))
      bad.push(`households[${h.id}]: threshed ${h.threshed}`);
};
