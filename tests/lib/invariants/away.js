// State invariants owned by sim/journeys (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // going to the gathering (VB-295): a household's plan names its own members once each, and its beds are of a host household and only
  // until it has packed; a goer lodged at the gathering waits for a day of it, is home or dead two days after it ends, and sleeps under
  // a host's roof (sim/journeys's stays, below); and no household has all its living adults lodged at the gathering
  {
    const R = globalThis.VB['sim/rules'],
      G = R.GATHERING,
      ageOf = (p) => Math.floor((st.t - p.born) / R.YEAR);
    const lodged = new Set();
    for (const s of st.away || []) if (s.why === 'gathering' && s.bed !== null && !s.back) lodged.add(s.pawn);
    for (const hh of st.households) {
      const g = hh.gathering;
      if (g === undefined) continue;
      if (
        !Number.isInteger(g.year) ||
        typeof g.planned !== 'boolean' ||
        typeof g.packed !== 'boolean' ||
        !Array.isArray(g.go) ||
        !Array.isArray(g.beds) ||
        new Set(g.go).size !== g.go.length ||
        g.go.some((id) => !st.pawns[id])
      )
        bad.push(`gathering: household ${hh.id}'s plan ${JSON.stringify(g)}`);
      else if (
        g.beds.some(
          ([id, h, barn]) => !g.go.includes(id) || !st.households[h] || h === hh.id || typeof barn !== 'boolean',
        )
      )
        bad.push(`gathering: household ${hh.id}'s beds ${JSON.stringify(g.beds)}`);
      if (hh.dissolved || !lodged.size) continue;
      const adults = hh.members.filter((m) => st.pawns[m].alive && ageOf(st.pawns[m]) >= VB['sim/ages'].AGES.adult);
      if (adults.length && adults.every((m) => lodged.has(m)))
        bad.push(`gathering: household ${hh.id} has every adult lodged at the gathering`);
    }
    for (const s of st.away || [])
      if (
        s.why === 'gathering' &&
        (s.bed === null || !(s.until > 0) || st.t >= s.until + 2 * R.DAY || (s.roof !== 'house' && s.roof !== 'barn'))
      )
        bad.push(`gathering: a goer's stay ${s.id}: bed ${s.bed}, until ${s.until}, roof ${s.roof}, at ${st.t}`);
  }
  // what is agreed and not yet set out (sim/journeys, @state st.consignments[]): one trip a pawn of a household, its goods still to come
  {
    const going = new Set();
    for (const e of st.consignments) {
      const n = 'stops' in e.gift ? e.gift.stops.reduce((k, s) => k + s.left, 0) : e.gift.n;
      if (
        going.has(`${e.pawn}:${e.from}`) ||
        !(n > 0) ||
        !st.households[e.from] ||
        !st.households[e.to] ||
        e.id >= st.awaySeq
      )
        bad.push(`consignment ${e.id}: ${JSON.stringify(e)}`);
      going.add(`${e.pawn}:${e.from}`);
    }
  }
  if (st.away !== undefined) {
    const seen = new Set(),
      ids = new Set();
    if (!Array.isArray(st.away) || !Number.isInteger(st.awaySeq) || st.awaySeq < 0)
      bad.push(`away: ${typeof st.away}, seq ${st.awaySeq}`);
    else
      st.away.forEach((j, n) => {
        const at = `away[${n}] (id ${j.id})`,
          p = st.pawns[j.pawn];
        if (n > 0 && st.away[n - 1].id >= j.id) bad.push(`${at}: began before the one ahead of it`);
        if (!Number.isInteger(j.id) || j.id < 0 || j.id >= st.awaySeq || ids.has(j.id))
          bad.push(`${at}: id against awaySeq ${st.awaySeq}`);
        ids.add(j.id);
        if (!p || !p.alive || seen.has(j.pawn)) bad.push(`${at}: pawn ${j.pawn} dead, missing or away twice`);
        seen.add(j.pawn);
        if (!st.agents[j.pawn] || st.agents[j.pawn].away !== j.id)
          bad.push(`${at}: its pawn's agent.away is ${st.agents[j.pawn] && st.agents[j.pawn].away}`);
        if (!(j.food >= 0)) bad.push(`${at}: food ${j.food}`);
        if (
          j.noWater !== undefined &&
          !(
            Number.isInteger(j.noWater) &&
            j.noWater <= Math.floor(st.t / VB['sim/rules'].DAY) &&
            j.bed !== null &&
            j.host === undefined
          )
        )
          bad.push(`${at}: noWater ${j.noWater}, bed ${j.bed}, host ${j.host}`); // VB-1601
        if (j.until !== undefined && (j.bed === null || !(j.until > 0) || (j.jobs || []).length))
          bad.push(`${at}: a stay for an occasion until ${j.until}, bed ${j.bed}, jobs ${j.jobs}`);
        if (j.why === 'visit' && j.village !== undefined && j.bed !== null) {
          // VB-1151: a visitor's bed at his host's door: the house of another household of the village visited, under its roof, while he is its guest
          const host = j.host === undefined ? null : st.households[j.host];
          if (
            !host ||
            host.dissolved ||
            j.roof !== 'house' ||
            j.bed !== st.farmsteads[host.farmstead].house ||
            !j.guest ||
            !j.back ||
            (p && p.household === host.id) ||
            st.farmsteads[host.farmstead].village !== j.village
          )
            bad.push(`${at}: a visitor's bed ${j.bed}, roof ${j.roof}, host ${j.host}`);
        } else if (j.bed !== null) {
          const host = j.host === undefined ? null : st.households[j.host];
          if (
            !Number.isInteger(j.bed) ||
            j.bed < 0 ||
            j.bed >= st.w.N ||
            j.to !== j.bed ||
            !(j.walk >= 0) ||
            !Array.isArray(j.jobs)
          )
            bad.push(`${at}: a lodger's bed ${j.bed}, to ${j.to}, walk ${j.walk}`);
          if (
            host
              ? (j.roof !== 'house' && j.roof !== 'barn') ||
                st.farmsteads[host.farmstead].house !== j.bed ||
                (p && p.household === host.id)
              : j.roof !== 'none' && j.roof !== 'booth'
          )
            bad.push(`${at}: roof ${j.roof}, host ${j.host}`);
          const ph = st.agents[j.pawn] && st.agents[j.pawn].journey;
          if (ph) bad.push(`${at}: a lodger on a journey (${ph})`);
          return;
        }
        if (j.roof !== (j.host !== undefined ? 'house' : 'none')) bad.push(`${at}: a journey under roof ${j.roof}`);
        const bearing = j.why === 'carry' && !j.back; // VB-291: a carrier bound for the receiver's house, with his gift
        // VB-461: a fetch with its gift is its pawn's household's (or was, while it holds a load); the grain in transit is on the pawn, bound for that house, and none is on
        // him on his way out to the place its first stop names; each stop holds grain set aside, by crop
        const g = (j.why === 'fetch' || j.why === 'haul') && j.gift ? j.gift : null;
        if (g) {
          const haul = j.why === 'haul',
            house = haul ? st.villages[g.village].center : st.farmsteads[st.households[g.to].farmstead].house,
            home = p && p.household !== null ? st.farmsteads[st.households[p.household].farmstead].house : null, // to be fed first (sim/journeys eatenUp)
            sum = (o) => Object.values(o || {}).reduce((x, y) => x + y, 0);
          // a fetcher whose household changed on the road brings in the load he holds first (sim/journeys, retarget), then walks to his own
          if (!p || (p.household !== g.to && !(g.held > 0)))
            bad.push(`${at}: a fetch for household ${g.to} by pawn ${j.pawn} of ${p && p.household}`);
          if (
            !(g.held >= 0) ||
            (g.good === undefined && Math.abs(sum(g.parts) - g.held) > 1e-6 * Math.max(1, g.held)) ||
            !Array.isArray(g.stops)
          )
            bad.push(`${at}: a fetch holding ${g.held}, parts ${JSON.stringify(g.parts)}`);
          else if (
            g.held > 0 ? j.to !== house : !g.stops.length || (j.to !== g.stops[0].at && j.to !== house && j.to !== home)
          )
            bad.push(`${at}: a fetch holding ${g.held} bound for ${j.to}`);
          for (const s of g.stops || [])
            if (
              !(s.left > 0) ||
              // a stop's crops (parts) are grain's; a good's stop holds none (sim/gifts goodOf)
              (s.good === undefined && Math.abs(sum(s.parts) - s.left) > 1e-6 * Math.max(1, s.left)) ||
              // a stake's stop (VB-1696) names its pawn and the farmstead it lay at, and neither a household nor a store
              (s.stake !== undefined
                ? s.from !== null || s.village !== null || !st.pawns[s.stake] || !st.farmsteads[s.farm]
                : (s.from === null) === (s.village === null))
            )
              bad.push(`${at}: a stop ${JSON.stringify(s)}`);
        } else if (
          bearing
            ? !j.gift || !(j.gift.n > 0) || st.farmsteads[st.households[j.gift.to].farmstead].house !== j.to
            : (j.gift || false) && j.gift !== null
        )
          bad.push(`${at}: a gift ${JSON.stringify(j.gift)} on a journey ${j.why}, back ${j.back}`);
        const visiting = j.why === 'visit' && !j.back; // VB-289: a visitor bound for the green of the village he visits
        if (
          j.why === 'visit' &&
          (!st.villages[j.village] ||
            !(j.stay >= 0) ||
            typeof j.back !== 'boolean' ||
            (visiting && j.to !== st.villages[j.village].center))
        )
          bad.push(`${at}: a visit to village ${j.village}, to ${j.to}, stay ${j.stay}, back ${j.back}`);
        // VB-2224: a maker's round: goods for each buyer still to see, the grain paid in hand by its crops; homeward with none to see
        const S = j.sell;
        if ((j.why === 'sell' && !j.back) !== !!(S && S.stops.length) || (S && j.why !== 'sell'))
          bad.push(`${at}: a round with ${S && S.stops.length} buyers to see, back ${j.back}, why ${j.why}`);
        if (S) {
          const lots = [...S.stops.flatMap((x) => x.lots), ...S.unsold],
            sum = Object.values(S.parts).reduce((x, y) => x + y, 0);
          if (S.stops.some((x) => !x.lots.length) || lots.some((x) => !(x.n > 0)) || !(S.grain >= 0))
            bad.push(`${at}: a round's load ${JSON.stringify(S)}`);
          if (Math.abs(sum - S.grain) > 1e-6 * Math.max(1, S.grain))
            bad.push(`${at}: a round's grain ${S.grain}, by crops ${sum}`);
        }
        // VB-2247: on the way to a smithy, or back: whose tools, and the grain that pays by its crops
        if (j.smith) {
          const m = j.smith,
            sum = Object.values(m.parts).reduce((x, y) => x + y, 0);
          if (j.why !== 'smith' || !st.households[m.household] || !(m.iron >= 0) || Math.abs(sum - m.grain) > 1e-6)
            bad.push(`${at}: a way to the smithy ${JSON.stringify(m)}`);
        }
        const rowing = j.why === 'ferry' && !j.back; // bound for the farm it takes one to, or brings one from (sim/ferrying)
        if (
          !bearing &&
          !rowing &&
          !(j.why === 'rite' && !j.back) && // bound for a church over the sea (sim/journeys outing)
          !visiting &&
          !S &&
          !j.smith &&
          !g &&
          p &&
          p.household !== null &&
          st.farmsteads[st.households[p.household].farmstead].house !== j.to
        )
          bad.push(`${at}: to ${j.to}, not its household's house`);
        if (
          !['move', 'carry', 'fetch', 'haul', 'visit', 'sell', 'ferry', 'smith', 'rite'].includes(j.why) ||
          'due' in j
        )
          bad.push(`${at}: why ${j.why}, due ${j.due}`);
        const ph = st.agents[j.pawn] && st.agents[j.pawn].journey;
        if (ph !== 'walk' && ph !== 'rest') bad.push(`${at}: its pawn is on no journey (${ph})`);
      });
    for (const a of st.agents) {
      if ((a.journey === 'walk' || a.journey === 'rest') && !seen.has(a.id))
        bad.push(`agent ${a.id}: journey ${a.journey} and on no journey of st.away`);
      if (a.away !== undefined && !seen.has(a.id)) bad.push(`agent ${a.id}: away ${a.away}, and in no stay`);
    }
  }
};
