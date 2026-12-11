// State invariants owned by sim/saves (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { Y } = $;
  // VB-239: the derived fields a save leaves out (sim/saves DERIVED) agree with their sources, as a load rebuilds them: each owner's open
  // jobs (st.jobsBy, an empty set aside) are st.jobs' of that owner in the order posted; the index of the records (st.idx, when built)
  // holds what one built afresh holds (sim/records)
  {
    const D = globalThis.VB['sim/saves'].DERIVED,
      by = new Map();
    for (const j of st.jobs.values()) {
      const k = `${j.owner.type}:${j.owner.id}`;
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(j.id);
    }
    const held = new Map(
      [...(st.jobsBy || [])].filter(([, s]) => s.size).map(([k, s]) => [k, [...s].map((j) => j.id)]),
    );
    const text = (m) => JSON.stringify([...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
    if (!('jobsBy' in D) || text(by) !== text(held)) bad.push('jobsBy: open jobs by owner differ from st.jobs');
    if (st.idx && st.pawns.length) {
      const was = st.idx;
      st.idx = null;
      globalThis.VB['sim/records'].spouseOf(st, st.pawns[0].id); // builds the index afresh
      const fresh = st.idx;
      st.idx = was;
      // holds and lines keep an entry under every holder and line a household or farm has had, and their readers take those still so:
      // compared as those
      const still = {
        holds: (k, id) => st.households[id].holder === k,
        lines: (k, id) => st.farmsteads[id].line === k,
      };
      const norm = (m, f) =>
        JSON.stringify(
          [...m]
            .map(([k, v]) => [k, Array.isArray(v) ? v.filter((id) => !f || f(k, id)).sort((a, b) => a - b) : v])
            .filter(([, v]) => !Array.isArray(v) || v.length)
            .sort((a, b) => a[0] - b[0]),
        );
      for (const k of ['children', 'spouse', 'union', 'holds', 'lines'])
        if (norm(was[k], still[k]) !== norm(fresh[k], still[k]))
          bad.push(`idx.${k}: differs from the index built afresh`);
      if (
        JSON.stringify([...was.widowed].sort((a, b) => a - b)) !==
        JSON.stringify([...fresh.widowed].sort((a, b) => a - b))
      )
        bad.push('idx.widowed: differs from the index built afresh');
    }
  }
  // VB-239: no movement of nothing is recorded: no ledger entry or yearly total moves 0
  for (const h of [...st.households, ...st.villages]) {
    const zero = (h.ledger || []).find((e) => e.n === 0) || (h.totals || []).find((e) => e.n === 0 && e.count === 1);
    if (zero)
      bad.push(`ledger: ${h.center ? 'village' : 'household'} ${h.id} records a movement of nothing (${zero.kind})`);
  }
  // VB-318: a household's livelihood: its counts whole and within 0..2 years, its parts finite and not negative
  for (const h of st.households) {
    const L = h.livelihood;
    if (!L) continue;
    const Y = globalThis.VB['sim/class'].CLASS.years;
    for (const k of ['elite', 'landed'])
      if (!Number.isInteger(L[k]) || L[k] < 0 || L[k] >= 2 * Y)
        bad.push(`livelihood: household ${h.id} count ${k} is ${L[k]}`);
    for (const k of ['rent', 'keep', 'interest', 'hours', 'wages'])
      if (!(L[k] >= 0) || !Number.isFinite(L[k])) bad.push(`livelihood: household ${h.id} ${k} is ${L[k]}`);
    if (L.last !== null && !Number.isFinite(L.last.m + L.last.ml))
      bad.push(`livelihood: household ${h.id} last measure is not a number`);
  }
};
