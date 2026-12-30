// State invariants owned by sim/parts (tests/lib/invariants.js).
// VB-2451: the parts a field is cut into (sim/parts: goal.part, n, got of a household's plant and harvest tasks): told apart, each of a whole
// number of patches with 0 to all of them done, and together no more than the field's left; a cut step (step.cut) is a task of a crop's work;
// who is to leave a field, their part of it done (job.parted), is a hand of it
module.exports = function check(st, bad) {
  const Parts = globalThis.VB['sim/parts'];
  for (const [hid, pp] of st.plans?.households ?? []) {
    const seen = new Set();
    for (const { what, cut } of pp.ahead ?? []) {
      const g = what.goal,
        at = `plans.households<${hid}>: the ${g?.kind} at ${g?.site}`;
      if (cut !== undefined && !(cut === true && ['plant', 'harvest', 'hay'].includes(g?.kind)))
        bad.push(`${at}: cut ${cut}`);
      if (g?.part === undefined) continue;
      if (seen.has(g.part)) bad.push(`${at}: two parts are ${g.part}`);
      seen.add(g.part);
      if (!(Number.isInteger(g.n) && g.n >= 1 && g.got >= 0 && g.got <= g.n))
        bad.push(`${at}: ${g.got} of ${g.n} patches done`);
      // (a part's end is met within a step of 6 minutes, the work beyond it the job's alone)
      const free = Parts.freeAt(st, hid, g.kind, g.site);
      if (free < -0.5) bad.push(`${at}: its parts have ${-free} patches more to do than the field`);
    }
  }
  for (const j of st.jobs.values())
    if (j.parted && !(j.parted.length && j.parted.every((id) => st.pawns[id])))
      bad.push(`jobs<${j.key}>: parted ${j.parted}`);
};
