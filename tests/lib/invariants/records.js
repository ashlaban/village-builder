// State invariants owned by sim/records (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { TR, Y, checked, hi, lo } = $;
  // VB-323: the households to check for a missing adult: a list (its ids live and distinct: the walk of ids, below)
  if (!Array.isArray(st.peopleCheck)) bad.push('peopleCheck: not a list');
  // VB-766: a household's compiled crowding equals a fresh count of the people within CROWD.steps of its house
  {
    const Cr = globalThis.VB['sim/crowding'];
    for (const id of st.liveHouseholds) {
      const n = Cr.fresh(st, id);
      if (!st.crowdN || st.crowdN[id] !== n || st.crowd[id] !== Cr.factorOf(n)) {
        bad.push(`crowding: household ${id} holds ${st.crowdN && st.crowdN[id]}, a fresh count gives ${n}`);
        break;
      }
    }
  }
  // VB-1481: a pawn holds at most one live household: the walk of ids (below), st.households[].holder unique
  // VB-2130 (Kim, 4 Dec 2026): a household acts through its head, so every live household has one
  for (const id of st.liveHouseholds || [])
    if (st.households[id].holder === null) bad.push(`household ${id}: live with no holder to act for it`);
  // service is dated (VB-634): servedSince is set exactly when the pawn is a servant
  for (const id of st.living) {
    const p = st.pawns[id];
    if (p.servant !== (typeof p.servedSince === 'number'))
      bad.push(`pawn ${id}: servant ${p.servant} with servedSince ${p.servedSince}`);
  }
  // a cause is an agenda: the year it was taken up (culture), null or undefined for none yet, and never in the future
  for (const id of st.living) {
    const cs = st.pawns[id].causeSince;
    if (cs !== null && cs !== undefined && !(cs <= st.t / globalThis.VB['sim/rules'].YEAR + 1e-6))
      bad.push(`pawn ${id}: causeSince ${cs}`);
  }
  // the folded counts (VB-199), those made since the last check: a routine kind, a whole year at least two before now, a village that exists
  // or none, a count of at least one, and one count per kind, village and year; and the fold's positions within the record
  if (st.recordYears) {
    const { keepOf } = globalThis.VB['sim/eventkinds'],
      YEAR = globalThis.VB['sim/rules'].YEAR,
      seen = checked.get(Y) || { n: 0, keys: new Set() };
    for (; seen.n < Y.length; seen.n++) {
      const y = Y[seen.n],
        key = `${y.kind}|${y.village}|${y.year}`;
      if (
        !(keepOf(y.kind) > 0) ||
        !Number.isInteger(y.year) ||
        y.year > Math.floor(st.t / YEAR) - 2 ||
        !(Number.isInteger(y.tally) && y.tally >= 1) ||
        ('village' in y && !(Number.isInteger(y.village) && y.village >= 0 && y.village < st.villages.length)) ||
        seen.keys.has(key)
      ) {
        bad.push(`recordYears[${seen.n}]: ${JSON.stringify(y)}`);
      }
      seen.keys.add(key);
    }
    checked.set(Y, seen);
    const F = st.recordFold,
      P = F && F.pass,
      pos = (x) => Number.isInteger(x) && x >= 0 && x <= st.record.length;
    if (
      !F ||
      !pos(F.shortAt) ||
      !pos(F.longAt) ||
      (P &&
        !(
          pos(P.shortEnd) &&
          pos(P.longEnd) &&
          P.shortEnd >= F.shortAt &&
          P.longEnd >= F.longAt &&
          P.shortNext >= F.shortAt &&
          P.shortNext <= P.shortEnd &&
          P.longNext >= F.longAt &&
          P.longNext <= P.longEnd
        ))
    )
      bad.push(`recordFold: ${JSON.stringify(F)}`);
  }
  for (const p of st.pawns) {
    const t = p.traits;
    if (
      !Array.isArray(t) ||
      t.length !== TR.names.length ||
      !t.every((x) => Number.isFinite(x) && x >= lo && x <= hi) ||
      'diligence' in p
    )
      bad.push(`pawn ${p.id}: traits ${JSON.stringify(t)}`);
    if (!(p.leanDays === null || (Number.isInteger(p.leanDays) && p.leanDays >= 0)))
      bad.push(`pawn ${p.id}: leanDays ${p.leanDays}`);
    // a head's bias on each crop's yield (VB-351): absent, or a multiplier for each crop with seed, within SOWING.bias of 1
    if (p.cropBias !== undefined) {
      const CL = globalThis.VB['sim/stores'].CROP_LIST,
        SB = globalThis.VB['sim/rotations'].SOWING.bias;
      if (!(
        p.cropBias &&
        Object.keys(p.cropBias).length === CL.length &&
        CL.every((k) => Number.isFinite(p.cropBias[k]) && Math.abs(p.cropBias[k] - 1) <= SB + 1e-9)
      ))
        bad.push(`pawn ${p.id}: cropBias ${JSON.stringify(p.cropBias)}`);
    }
  }
  // the feast (VB-458): a feast of the last day left its host at or above its seed and FEAST.above years of need (the entry's keep), and
  // what it served is what those who ate there ate (pawn.feast), each one feast a day
  {
    const DAY = globalThis.VB['sim/rules'].DAY,
      recent = new Map();
    for (const id of st.liveHouseholds) {
      const h = st.households[id];
      for (let i = h.ledger.length - 1; i >= 0 && st.t - h.ledger[i].t < DAY; i--) {
        const e = h.ledger[i];
        if (e.kind !== 'feast') continue;
        if (!(e.n < 0) || !(e.guests > 0) || !(e.booked >= 0))
          bad.push(`households[${h.id}]: invalid feast ${JSON.stringify(e)}`);
        // two occasions at one farm ending in the same hour (two weddings of the house) are two entries: summed (VB-824)
        const key = `${h.id}:${e.t}`,
          was = recent.get(key);
        const both = was && {
          n: was.e.n + e.n,
          guests: was.e.guests + e.guests,
          left: Math.min(was.e.left - was.e.keep, e.left - e.keep),
          keep: 0,
        };
        recent.set(key, { e: both || e, ate: 0, eaters: 0 });
      }
    }
    // an illness running its course (pawn.ill, VB-1118): a living pawn's, of a cause with a course, begun by now and ending after it began
    for (const p of st.pawns) {
      if (p.ill === undefined || !p.alive) continue; // one killed otherwise while ill keeps its last illness
      const I = p.ill,
        ILL = globalThis.VB['sim/rules'].ILLNESS;
      if (
        !(I.cause in ILL.days || I.cause in globalThis.VB['sim/disease'].DISEASE) ||
        !(I.from <= st.t) ||
        !(I.until > I.from) ||
        !(I.passes === undefined || I.passes === true)
      )
        bad.push(`pawns[${p.id}]: invalid illness ${JSON.stringify(I)}`);
    }
    for (const p of st.pawns) {
      if (p.feast === undefined) continue;
      const x = p.feast;
      if (!(x.n > 0) || !(x.t <= st.t) || !st.households[x.host])
        bad.push(`pawns[${p.id}]: invalid feast ${JSON.stringify(x)}`);
      const r = recent.get(`${x.host}:${x.t}`);
      if (r) {
        r.ate += x.n;
        r.eaters++;
      }
    }
    for (const [key, r] of recent) {
      if (Math.abs(r.ate + r.e.n) > 1e-6 || r.eaters !== r.e.guests)
        bad.push(`feast ${key}: served ${-r.e.n} to ${r.e.guests}, eaten ${r.ate} by ${r.eaters}`);
      if (!(r.e.left >= r.e.keep - 1e-6))
        bad.push(`feast ${key}: left its host ${r.e.left}, below its seed and years of need (${r.e.keep})`);
    }
  }
};
