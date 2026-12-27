// State invariants owned by sim/obligations (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { B, keys } = $;
  // VB-310: obligations: ids under the sequence; a live one's parties exist; delivered at most what is owed, and all of it only when met; the
  // due-queue holds exactly the running ones (open, part), by due then id, none past due by a year; the parties' lists exactly the live ones
  if (st.obligations || st.obligationsDue || st.obligationsBy) {
    const O = globalThis.VB['sim/obligations'],
      byId = st.obligations || {}, // keyed by id: closed ones are dropped, so an id is no index into the values
      all = Object.values(byId),
      STATUS = ['open', 'part', 'overdue', 'met', 'forgiven', 'lapsed', 'defaulted'];
    const exists = (x) =>
      !!x &&
      (x.type === 'pawn'
        ? !!st.pawns[x.id]
        : x.type === 'household'
          ? !!st.households[x.id]
          : x.type === 'village'
            ? !!st.villages[x.id]
            : false);
    all.forEach((o) => {
      const i = o.id,
        at = `obligation ${i}`,
        n = o.owes && o.owes[O.measureOf(o)];
      if (!(Number.isInteger(i) && i >= 0 && i < st.obligationSeq))
        bad.push(`${at}: id ${o.id} of ${st.obligationSeq}`);
      if (!O.kind(o.kind) || !STATUS.includes(o.status)) bad.push(`${at}: kind ${o.kind}, status ${o.status}`);
      if (!(n > 0) || !(o.delivered >= 0) || o.delivered > n + 1e-9)
        bad.push(`${at}: delivered ${o.delivered} of ${n}`);
      if ((o.status === 'met') !== o.delivered >= n - 1e-9)
        bad.push(`${at}: ${o.status} with ${o.delivered} of ${n} delivered`);
      if ((o.owes && o.owes.goods !== undefined) !== (typeof o.good === 'string'))
        bad.push(`${at}: owes goods without its good, or a good without goods owed`); // a loan of goods (sim/loans)
      if (o.kind === 'days') {
        // VB-462: days owed: a source
        if (!['debt', 'keep', 'patron', 'torp', 'routine', 'due'].includes(o.source))
          bad.push(`${at}: source ${o.source}`);
        // VB-1767: an outer levy's terms, window, days asked and named (by day, distinct, within the window; a together lot's adults on
        // its one day, VB-1768), days worked; VB-1768: its `why`, a step's link
        if (o.why !== undefined && !(Number.isInteger(o.why.step) && typeof o.why.of === 'string'))
          bad.push(`${at}: why ${JSON.stringify(o.why)}`);
        if (!o.terms || !['levied', 'levier', 'together'].includes(o.terms.names) || !(o.terms.notice >= 0))
          bad.push(`${at}: terms ${JSON.stringify(o.terms)}`);
        if (o.window !== null && !(Array.isArray(o.window) && o.window[0] <= o.window[1]))
          bad.push(`${at}: window ${JSON.stringify(o.window)}`);
        if (!(o.asked >= 0) || !(o.worked >= 0) || o.worked > o.delivered + 1e-9)
          bad.push(`${at}: asked ${o.asked}, worked ${o.worked} of ${o.delivered}`);
        if (
          !Array.isArray(o.named) ||
          o.named.some(
            (e, i) =>
              !Number.isInteger(e.day) ||
              (i &&
                (o.terms && o.terms.names === 'together' ? o.named[i - 1].day > e.day : o.named[i - 1].day >= e.day)) ||
              (e.pawn !== null && !st.pawns[e.pawn]),
          )
        )
          bad.push(`${at}: named ${JSON.stringify(o.named)}`);
        if (!['open', 'part', 'overdue'].includes(o.status) && o.named.length)
          bad.push(`${at}: closed with days named`);
        // VB-1769: the breaches its levier's agent has still to answer, none once it closes
        if (
          !Array.isArray(o.breaches) ||
          o.breaches.some((b) => !Number.isInteger(b.day) || !(b.K >= 0) || !st.pawns[b.by]) ||
          (!['open', 'part', 'overdue'].includes(o.status) && o.breaches.length)
        )
          bad.push(`${at}: breaches ${JSON.stringify(o.breaches)}`);
      }
      if (o.status === 'open' && o.delivered > 0 && o.kind !== 'days')
        bad.push(`${at}: open with ${o.delivered} delivered`);
      // VB-637: a servant's wage is owed by a household to a pawn, in rations, its master's village the enforcer
      if (
        o.kind === 'wage' &&
        (o.debtor.type !== 'household' ||
          o.creditor.type !== 'pawn' ||
          o.owes.rations === undefined ||
          !o.enforcer ||
          o.enforcer.type !== 'village')
      )
        bad.push(`${at}: a wage of ${JSON.stringify([o.debtor, o.creditor, o.owes, o.enforcer])}`);
      if (!(o.since <= st.t) || !Number.isFinite(o.due)) bad.push(`${at}: since ${o.since}, due ${o.due}`);
      if (
        ['open', 'part', 'overdue'].includes(o.status) &&
        !(exists(o.debtor) && exists(o.creditor) && (o.enforcer === null || exists(o.enforcer)))
      )
        bad.push(`${at}: a party of it does not exist (${JSON.stringify([o.debtor, o.creditor, o.enforcer])})`);
      // VB-315: days owed for a debt work off a loan; live, they are worth at most what is left of it (a day for 3 rations, the last
      // part counted whole)
      if (o.kind === 'days' && o.debt !== undefined) {
        const l = byId[o.debt];
        if (!l || !['loan', 'rent'].includes(l.kind))
          bad.push(`${at}: days for debt ${o.debt}, not a loan or rent`); // rent: VB-316
        else if (O.isLive(o) && O.left(o) * 3 > O.left(l) + 3 + 1e-9)
          bad.push(`${at}: ${O.left(o)} days owed for a loan of ${O.left(l)} left`);
      }
    });
    // VB-1315: a keep: owed by a household to a pawn, its short days in a year, the years pressed running, the order and whose it was
    for (const o of all) {
      if (o.kind !== 'keep') continue;
      const at = `obligation ${o.id} (keep)`;
      if (o.debtor.type !== 'household' || o.creditor.type !== 'pawn') bad.push(`${at}: parties`);
      if (!(o.owes.wood >= 0) || ![0, 1].includes(o.owes.milk)) bad.push(`${at}: owes ${JSON.stringify(o.owes)}`);
      if (!o.short || !Number.isInteger(o.short.year) || !Number.isInteger(o.short.days) || o.short.days < 0)
        bad.push(`${at}: short ${JSON.stringify(o.short)}`);
      if (!Number.isInteger(o.pressed) || o.pressed < 0 || (o.pressedIn !== null && !Number.isInteger(o.pressedIn)))
        bad.push(`${at}: pressed ${o.pressed} in ${o.pressedIn}`);
      if (o.ordered !== null && !(o.ordered > 0)) bad.push(`${at}: ordered ${o.ordered}`);
      if (typeof o.held !== 'boolean') bad.push(`${at}: held ${o.held}`);
      if (O.isLive(o) && !st.pawns[o.creditor.id].alive) bad.push(`${at}: live, its pawn dead`);
      // VB-2097: the keep's own: grain, at most a year's keep; the season it last gave from it, not to come
      if (!(o.saved >= 0) || o.saved > o.owes.rations + 1e-9) bad.push(`${at}: saved ${o.saved} of ${o.owes.rations}`);
      const R = globalThis.VB['sim/rules'];
      if (o.giftIn !== null && !(Number.isInteger(o.giftIn) && o.giftIn <= Math.floor(st.t / (R.SEASON_DAYS * R.DAY))))
        bad.push(`${at}: gave in season ${o.giftIn}`);
    }
    // VB-315: the cases pressed, one a loan, each a loan (or, VB-316, a rent) defaulted
    if (st.cases) {
      const seen = new Set();
      for (const c of st.cases) {
        const l = byId[c.loan];
        // VB-1315: or a keep live, pressed by the retired pawn it keeps
        if (l && l.kind === 'keep') {
          if (!O.isLive(l) || l.creditor.id !== c.by)
            bad.push(`case of ${c.loan}: a keep closed, or pressed by ${c.by}`);
        } else if (!l || !['loan', 'rent'].includes(l.kind) || l.status !== 'defaulted')
          bad.push(`case of ${c.loan}: not a loan or rent defaulted`); // VB-316: a rent unpaid is pressed too
        if (seen.has(c.loan)) bad.push(`case of ${c.loan}: pressed twice`);
        seen.add(c.loan);
        if (!st.pawns[c.by] || !(c.since <= st.t)) bad.push(`case of ${c.loan}: by ${c.by}, since ${c.since}`);
      }
    }
    // VB-297: border cases waiting for a gathering: two or more valid villages ascending, a tile still claimed; answers kept for living pawns
    if (st.borderCases) {
      const seen = new Set();
      for (const c of st.borderCases) {
        const ok =
          c.villages.length >= 2 && c.villages.every((v, i) => st.villages[v] && (i === 0 || v > c.villages[i - 1]));
        if (!ok || !(c.since <= st.t) || !Number.isInteger(c.holder) || c.holder >= st.villages.length)
          bad.push(`border case at ${c.t}: villages ${c.villages}, holder ${c.holder}, since ${c.since}`);
        if (!st.claims.get(c.t)) bad.push(`border case at ${c.t}: the tile has no claims`);
        if (seen.has(c.t)) bad.push(`border case at ${c.t}: twice`);
        seen.add(c.t);
      }
    }
    if (st.answers)
      for (const [id, a] of Object.entries(st.answers))
        if (!st.pawns[id] || !st.pawns[id].alive || !Object.keys(a).length)
          bad.push(`answers kept for pawn ${id}, not living or empty`);
    // VB-470: today's lent hands, each a living pawn lent to another live household, its hours worked within those given
    if (st.handsToday) {
      const d = st.handsToday;
      if (!Number.isInteger(d.day) || !Array.isArray(d.asked))
        bad.push(`handsToday: ${JSON.stringify(d).slice(0, 80)}`);
      for (const [id, e] of Object.entries(d.by || {})) {
        const p = st.pawns[id],
          hh = st.households[e.household];
        if (
          !p ||
          !hh ||
          p.household === e.household ||
          !(e.given > 0) ||
          !(e.worked >= 0) ||
          typeof e.ended !== 'boolean' ||
          (!e.ended && e.worked > e.given + 1)
        )
          bad.push(`handsToday: pawn ${id} lent ${JSON.stringify(e)}`);
      }
    }
    // VB-1760: the clock hours each pawn has worked today on its own household's or village's tasks, within a day, of no later day than
    // today; each household plan's members' levies, compiled for a season not later than now, each entry [hours a day of the 12 or null
    // (not levied), hands within 0 and 1, the role compiled at]
    if (st.workToday) {
      const w = st.workToday;
      if (!Number.isInteger(w.day) || w.day > Math.floor(st.t / 24) || !w.by || typeof w.by !== 'object')
        bad.push(`workToday: ${JSON.stringify(w).slice(0, 80)}`);
      else
        for (const [id, h] of Object.entries(w.by))
          if (!st.pawns[id] || !(h >= 0 && h <= 24)) bad.push(`workToday: pawn ${id} worked ${h}`);
    }
    if (st.plans && st.plans.households) {
      const { cal } = globalThis.VB['sim/rules'],
        c = cal(st.t),
        now = c.year * 4 + c.season;
      for (const [hid, plan] of st.plans.households) {
        const L = plan && plan.levies;
        if (L === null || L === undefined) continue;
        if (!L || !Number.isInteger(L.at) || L.at > now || !L.of || typeof L.of !== 'object') {
          bad.push(`plans.households[${hid}].levies: ${JSON.stringify(L).slice(0, 80)}`);
          continue;
        }
        for (const [id, e] of Object.entries(L.of))
          if (
            !st.pawns[id] ||
            !Array.isArray(e) ||
            e.length !== 3 ||
            !(e[0] === null || (e[0] >= 0 && e[0] <= 12)) ||
            !(e[1] >= 0 && e[1] <= 1) ||
            typeof e[2] !== 'string'
          )
            bad.push(`plans.households[${hid}].levies: pawn ${id} ${JSON.stringify(e)}`);
      }
    }
    // VB-1761: each pawn's booked hours: for every pawn-day closed the six parts, none below 0, sum to H (12 times its hands); today's
    // to no more; at most six days behind, the latest first and before the day booked; booked to no later tick than now. Each household
    // plan's tally of the season and the year, by member, never below 0.
    for (const a of st.agents) {
      // VB-1779: a breach's hours run to a tick (agent.taking); the goodwill gathered toward the head is under a ration, owed to a pawn
      if (a && a.taking !== undefined && !Number.isFinite(a.taking)) bad.push(`agents[${a.id}].taking: ${a.taking}`);
      // VB-1926: a call that waits for a load in hand (agent.calledTo {key, by}) is held only by a hand with a task in hand
      if (
        a &&
        a.calledTo !== undefined &&
        (!a.job || typeof a.calledTo.key !== 'string' || !Number.isFinite(a.calledTo.by))
      )
        bad.push(
          `agents[${a.id}].calledTo: ${JSON.stringify(a.calledTo)} with ${a.job ? 'a task' : 'no task'} in hand`,
        );
      const r = a && a.book;
      if (!r) continue;
      if (r.gw !== undefined && (!(Math.abs(r.gw) < 1 + 1e-9) || !st.pawns[r.gwTo]))
        bad.push(`agents[${a.id}].book.gw: ${r.gw} toward ${r.gwTo}`);
      const parts = (P) => Array.isArray(P) && P.length === 6 && P.every((x) => x >= -1e-9);
      const sum = (P) => P.reduce((x, y) => x + y, 0);
      if (
        !Number.isInteger(r.day) ||
        !(r.at <= st.tick) ||
        !(r.hands >= 0) ||
        !parts(r.p) ||
        sum(r.p) > 12 * r.hands + 1e-6 ||
        !Array.isArray(r.past) ||
        r.past.length > 6
      ) {
        bad.push(`agents[${a.id}].book: ${JSON.stringify(r).slice(0, 120)}`);
        continue;
      }
      let last = r.day;
      for (const e of r.past) {
        const P = e.slice(3);
        if (
          e.length !== 9 ||
          !(e[0] < last) ||
          !(e[1] >= 0) ||
          !parts(P) ||
          Math.abs(sum(P) - 12 * e[1]) > 1e-6 * Math.max(1, 12 * e[1])
        )
          bad.push(`agents[${a.id}].book: day ${e[0]}'s six parts ${JSON.stringify(P)} do not sum to H = 12 × ${e[1]}`);
        last = e[0];
      }
    }
    if (st.plans && st.plans.households) {
      const ok = (o) =>
        o &&
        typeof o === 'object' &&
        Object.entries(o).every(
          ([id, e]) => Array.isArray(e) && e.length === 3 && e.every((x) => x >= -1e-9) && st.pawns[id],
        );
      for (const [hid, plan] of st.plans.households) {
        const T = plan && plan.tally;
        if (
          T !== null &&
          T !== undefined &&
          (!T ||
            !Number.isInteger(T.at) ||
            !ok(T.of) ||
            !T.year ||
            !(T.year.at <= Math.floor(T.at / 4)) ||
            !ok(T.year.of))
        )
          bad.push(`plans.households[${hid}].tally: ${JSON.stringify(T).slice(0, 120)}`);
      }
    }
    // VB-1778: each household plan's labour budget, of a season not later than now, three game weeks none below 0 summing to its total;
    // its season's fit, short and demand never below 0, what it lowered never below 0, its help planned within a day's span
    if (st.plans && st.plans.households) {
      const { cal } = globalThis.VB['sim/rules'],
        c = cal(st.t),
        now = c.year * 4 + c.season;
      for (const [hid, plan] of st.plans.households) {
        const B = plan && plan.budget,
          F = plan && plan.fit;
        if (
          B !== null &&
          B !== undefined &&
          (!B ||
            !Number.isInteger(B.at) ||
            B.at > now ||
            !Array.isArray(B.weeks) ||
            B.weeks.length !== 3 ||
            !B.weeks.every((x) => x >= 0) ||
            Math.abs(B.weeks[0] + B.weeks[1] + B.weeks[2] - B.total) > 1e-6 ||
            !(B.outer >= 0))
        )
          bad.push(`plans.households[${hid}].budget: ${JSON.stringify(B).slice(0, 120)}`);
        if (
          F !== null &&
          F !== undefined &&
          (!F ||
            !Number.isInteger(F.at) ||
            F.at > now ||
            !(F.short >= 0) ||
            !(F.week >= 0 && F.week <= 2) ||
            (F.demand !== undefined && !(F.demand >= 0)) ||
            (F.lowered && !Object.values(F.lowered).every((x) => x >= 0)) ||
            (F.help && !F.help.every((h) => h.length === 5 && h[2] <= h[3] && h[4] >= 0)))
        )
          bad.push(`plans.households[${hid}].fit: ${JSON.stringify(F).slice(0, 120)}`);
      }
    }
    // VB-1555: a pawn's days of its own ask and its last visit are whole game days, none in the future. VB-1763: each household plan's
    // grants: standing ones of a season no later than the next, hours a day within the
    // working day; dated ones of a member or one gone since, a first day and whole days, beginning within its first day's working day,
    // begun on no day outside them
    if (st.plans && st.plans.households) {
      const { cal } = globalThis.VB['sim/rules'],
        c = cal(st.t),
        now = c.year * 4 + c.season;
      for (const [hid, plan] of st.plans.households) {
        const G = plan && plan.grants;
        if (G === null || G === undefined) continue;
        if (!G || typeof G.season !== 'object' || !Array.isArray(G.dated)) {
          bad.push(`plans.households[${hid}].grants: ${JSON.stringify(G).slice(0, 80)}`);
          continue;
        }
        for (const [id, e] of Object.entries(G.season))
          if (
            !st.pawns[id] ||
            !Array.isArray(e) ||
            e.length !== 2 ||
            !Number.isInteger(e[0]) ||
            e[0] > now + 1 ||
            !(e[1] > 0 && e[1] <= 12)
          )
            bad.push(`plans.households[${hid}].grants: pawn ${id} ${JSON.stringify(e)}`);
        for (const g of G.dated)
          if (
            !Array.isArray(g) ||
            g.length !== 6 ||
            !st.pawns[g[0]] ||
            !Number.isInteger(g[1]) ||
            !(Number.isInteger(g[2]) && g[2] >= 1) ||
            !(g[3] >= g[1] * 24 && g[3] < g[1] * 24 + 18) ||
            (g[4] !== null && !st.pawns[g[4]]) ||
            !(g[5] === -1 || (g[5] >= g[1] && g[5] < g[1] + g[2]))
          )
            bad.push(`plans.households[${hid}].grants: ${JSON.stringify(g)}`);
      }
    }
    for (const p of st.pawns)
      for (const f of ['voiced', 'sat', 'dutied', 'dutyAsked'])
        if (
          p[f] !== undefined &&
          p[f] !== null &&
          !(Number.isInteger(p[f]) && p[f] >= 0 && p[f] <= Math.floor(st.t / 24))
        )
          bad.push(`pawn ${p.id}.${f}: ${p[f]}`);
    const made = O.rebuilt(st);
    if (JSON.stringify(made.due) !== JSON.stringify(st.obligationsDue))
      bad.push(
        `obligations: the due-queue ${JSON.stringify(st.obligationsDue)} is not the running ones ${JSON.stringify(made.due)}`,
      );
    for (const as of ['debtor', 'creditor']) {
      const have = st.obligationsBy ? st.obligationsBy[as] : {},
        keys = Object.keys(made.by[as]).sort();
      if (
        JSON.stringify(Object.keys(have).sort()) !== JSON.stringify(keys) ||
        keys.some((k) => JSON.stringify(have[k]) !== JSON.stringify(made.by[as][k]))
      )
        bad.push(`obligations: the ${as}s' lists differ from the live records`);
    }
  }
  // VB-637: a stake (shares paid out, a servant's wages) is grain of no crop held by its pawn: a finite number >= 0, and a living pawn
  // has a household to fetch it to
  for (const p of st.pawns) {
    if (p.stake === undefined) continue;
    if (!Number.isFinite(p.stake) || p.stake < -1e-9) bad.push(`pawns[${p.id}]: stake ${p.stake}`);
    else if (p.alive && p.stake > 1e-9 && p.household === null)
      bad.push(`pawns[${p.id}]: a stake of ${p.stake} with no household to lie in`);
    else if (!p.alive && p.stake > 1e-9) bad.push(`pawns[${p.id}]: dead, holding a stake of ${p.stake} (VB-1476)`);
    // VB-1696: the stake lies at houses, its parts (pawn.stakeAt, by farmstead) summing to it; none is a title to nothing
    const parts = Object.entries(p.stakeAt || {});
    const sum = parts.reduce((a, [, n]) => a + n, 0);
    if (Math.abs(sum - p.stake) > 1e-6 * Math.max(1, p.stake))
      bad.push(`pawns[${p.id}]: a stake of ${p.stake} lying at ${JSON.stringify(p.stakeAt)} (VB-1696)`);
    for (const [f, n] of parts)
      if (!st.farmsteads[+f] || !(n > 0)) bad.push(`pawns[${p.id}]: a part of its stake, ${n} at farmstead ${f}`);
  }
};
