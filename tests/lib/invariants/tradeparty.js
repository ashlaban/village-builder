// State invariants owned by sim/tradeparty (tests/lib/invariants.js joins every owner's checks in its declared order). Each check pushes
// its violations, each naming the record, onto `bad`.
module.exports = function check(st, bad) {
  // the parties joined (sim/tradeparty): tasks of the households' plans, one a household and party, each for whole units of a party called
  // and not yet set out, or done with
  const parties = new Map((st.tradeParties || []).map((x) => [x.id, x]));
  for (const plan of st.plans ? st.plans.households.values() : []) {
    const once = new Set();
    for (const s of plan.ahead) {
      const g = s.what.goal;
      if (!g || g.kind !== 'party') continue;
      const at = `household ${plan.holder.id}'s party ${g.party}`,
        x = parties.get(g.party);
      if (once.has(g.party)) bad.push(`${at}: joined twice`);
      once.add(g.party);
      if (!(g.n >= 1) || !Number.isInteger(g.n)) bad.push(`${at}: staked for ${g.n}`);
      if (!x || x.due !== undefined) bad.push(`${at}: ${x ? 'it has set out' : 'no such party'}`);
    }
  }
};
