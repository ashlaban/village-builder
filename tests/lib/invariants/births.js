// State invariants owned by sim/births (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // the child a pawn named to follow it (sim/heirranking pawn.heir; VB-2251) is a child of its own
  for (const p of st.pawns)
    if (
      p.heir !== undefined &&
      !(st.pawns[p.heir] && [st.pawns[p.heir].father, st.pawns[p.heir].mother].includes(p.id))
    )
      bad.push(`pawn ${p.id}: named ${p.heir} its heir, no child of its own`);
  const { TR, checked, hi, lo } = $;
  // a child on the way (VB-555; sim/births, sim/asking): pawn.outside is absent or a boolean, true only of one with a mother, whose
  // parents are not married to each other now; pawn.pregnantCourting only while pregnant; st.courtDue's entries in order of t, each of
  // a woman and a man, known no later than it may be put off to
  {
    const Rec = globalThis.VB['sim/records'];
    for (const p of st.pawns) {
      if (p.outside !== undefined && typeof p.outside !== 'boolean') bad.push(`pawn ${p.id}: outside ${p.outside}`);
      if (p.outside === true && (p.mother === null || (p.father !== null && Rec.spouseOf(st, p.mother) === p.father)))
        bad.push(`pawn ${p.id}: born outside marriage, its parents ${p.mother} and ${p.father} married`);
      if (p.pregnantCourting === true && p.pregnantUntil === null)
        bad.push(`pawn ${p.id}: pregnant while courting, and not pregnant`);
    }
    const q = st.courtDue;
    if (q !== undefined) {
      if (!Array.isArray(q)) bad.push('courtDue is not a list');
      else
        q.forEach((e, i) => {
          const ok =
            e &&
            [e.woman, e.man].every((id) => st.pawns[id]) &&
            st.pawns[e.woman].sex === 'f' &&
            st.pawns[e.man].sex === 'm';
          if (!ok || !(Number.isFinite(e.t) && e.t <= e.until) || (i && q[i - 1].t > e.t))
            bad.push(`courtDue[${i}] ${JSON.stringify(e)}`);
        });
    }
  }
  // a culture's values (VB-519): the four means, each within the bounds
  if (st.cenv)
    for (const c of st.cenv.cultures) {
      const v = c.values;
      if (
        !v ||
        Object.keys(v).join() !== TR.names.slice(0, 4).join() ||
        !Object.values(v).every((x) => Number.isFinite(x) && x >= lo && x <= hi)
      )
        bad.push(`culture ${c.id}: values ${JSON.stringify(v)}`);
    }
  // a pawn's events (VB-199), those added since the last check: positions in the record, each its own event or one folded since
  for (const p of st.pawns) {
    const ev = p.events,
      n0 = checked.get(ev) || 0;
    for (let k = n0; k < ev.length; k++) {
      const at = ev[k],
        e = st.record[at];
      if (!Number.isInteger(at) || at < 0 || at >= st.record.length || (typeof e === 'object' && e.pawn !== p.id)) {
        bad.push(`pawn ${p.id}.events[${k}]: ${JSON.stringify(at)} is not one of its events`);
      }
    }
    checked.set(ev, ev.length);
  }
};
