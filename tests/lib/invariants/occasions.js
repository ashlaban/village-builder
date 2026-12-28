// State invariants owned by sim/occasions (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { idBreaches, knownOf } = $;
  if (st.occasions !== undefined) {
    const { ALE_EVENING, RITE, EVENING, DAY: D } = globalThis.VB['sim/rules'],
      aleDays = new Set();
    const O = globalThis.VB['sim/occasions'].OCCASIONS,
      live = new Map();
    if (!Array.isArray(st.occasions) || !Number.isInteger(st.occasionSeq) || st.occasionSeq < 0) {
      bad.push(`occasions: ${typeof st.occasions}, seq ${st.occasionSeq}`);
    } else
      st.occasions.forEach((o, n) => {
        const at = `occasions[${n}] (id ${o.id})`;
        if (n > 0 && st.occasions[n - 1].due > o.due) bad.push(`${at}: due ${o.due} before the one ahead of it`);
        if (!Number.isInteger(o.id) || o.id < 0 || o.id >= st.occasionSeq || live.has(o.id))
          bad.push(`${at}: id against occasionSeq ${st.occasionSeq}`);
        live.set(o.id, o);
        // a parish's teaching says whether work stops for its rites and evenings (sim/faith)
        if (!O[o.kind] || (!['rite', 'evening'].includes(o.kind) && o.overrides !== O[o.kind].overrides))
          bad.push(`${at}: kind ${o.kind}, overrides ${o.overrides}`);
        if (!(o.start < o.end && o.due <= o.end)) bad.push(`${at}: start ${o.start}, end ${o.end}, due ${o.due}`);
        if (
          !(o.tile >= 0 && o.tile < st.w.N) ||
          !st.villages[o.village] ||
          (o.farm !== null && !st.farmsteads[o.farm])
        ) {
          bad.push(`${at}: tile ${o.tile}, village ${o.village}, farm ${o.farm}`);
        }
        if (['meeting', 'rite', 'evening', 'gathering'].includes(o.kind) !== (o.farm === null))
          bad.push(`${at}: a ${o.kind} at farm ${o.farm}`);
        if (o.kind === 'ale') {
          const hh = o.farm === null ? null : st.households[st.farmsteads[o.farm].household];
          const day = `${o.village} ${Math.floor(o.start / D)}`,
            own = hh ? hh.members : [];
          if (o.for.length !== 1 || !hh || hh.holder !== o.for[0])
            bad.push(`${at}: an ale evening for ${o.for.join()}, not its farm's holder`);
          if (aleDays.has(day)) bad.push(`${at}: a second ale evening in village ${o.village} that day`);
          aleDays.add(day);
          const guests = [...o.asked.map((g) => g.id), ...o.come].filter((id) => !own.includes(id)).length;
          if (guests > ALE_EVENING.guests) bad.push(`${at}: ${guests} guests asked, over ${ALE_EVENING.guests}`);
        }
        if (o.kind === 'rite' && (o.for.length || ((o.start % D) + D) % D !== RITE.hour))
          bad.push(`${at}: a rite for ${o.for.join()} at ${o.start}`);
        if (
          o.kind === 'evening' &&
          (o.for.length || ((o.start % D) + D) % D !== EVENING.hour - (o.overrides ? EVENING.holy : 0))
        )
          bad.push(`${at}: a village evening for ${o.for.join()} at ${o.start}`);
        const asked = new Set(o.asked.map((g) => g.id));
        if (
          asked.size !== o.asked.length ||
          o.asked.some((g, k) => !st.pawns[g.id] || (k > 0 && o.asked[k - 1].leave > g.leave) || !(g.hours >= 0))
        ) {
          bad.push(`${at}: asked ${JSON.stringify(o.asked)}`);
        }
        if (o.come.some((id) => asked.has(id)) || new Set(o.come).size !== o.come.length)
          bad.push(`${at}: came ${o.come.join()}, asked ${[...asked].join()}`);
      });
    for (const a of st.agents) {
      if (a.occasion === null) continue;
      const o = live.get(a.occasion);
      if (!o || !o.come.includes(a.id))
        bad.push(`agents[${a.id}]: at occasion ${a.occasion}, which ${o ? 'does not list it' : 'is not in the queue'}`);
    }
  }
  for (const e of idBreaches(st)) if (!knownOf(e)) bad.push(e);
};
