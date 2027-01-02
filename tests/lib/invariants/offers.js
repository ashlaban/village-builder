// State invariants owned by sim/offers (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { B, Y, keys } = $;
  // the open offers (VB-293, VB-690): sorted by due, made by now and due after, within a year, and no later than the basis's wait after
  // it was made when the played pawn's answer extended it; ids below st.offerSeq and unique; a known basis; answers by pawns, keys unique,
  // none a no and one at least still to give (an offer closes at a no or at all yes). A match: a man and a woman, the one whose side asks in no other open
  // match and the one asked asked by at most ASK.held (VB-693), its fancy within 0..1; the answers are theirs (by them) and at most one spokesman's a side (by another pawn); its home a household. Goods (a gift,
  // an ask): the parties are households or villages, the terms a positive amount of a good, the asked one answer (key 'to'). Who spoke
  // for whom is checked where the offer is made (tests/offers.js): a spokesman may have changed since. A match may also be answered by
  // the head of the home one of them moves to (key 'head', VB-692). An offer about a life (handover, land, party, place; VB-692): its
  // terms of its basis, its answers by pawns; its subject (the basis's) a living pawn who holds it as pawn.ask; `round`, when present,
  // true. And each pawn's ask (VB-692): null or absent, or the id of an open offer of which it is the subject.
  if (st.offers !== undefined) {
    const { YEAR: Y, ASK: ASKS } = globalThis.VB['sim/rules'],
      { BASES } = globalThis.VB['sim/offers'],
      seen = new Set(),
      ids = new Set(),
      held = new Map();
    if (!Array.isArray(st.offers) || !Number.isInteger(st.offerSeq) || st.offerSeq < 0)
      bad.push(`offers: ${typeof st.offers}, offerSeq ${st.offerSeq}`);
    else
      st.offers.forEach((o, n) => {
        const at = `offers[${n}] (id ${o.id})`;
        if (n > 0 && st.offers[n - 1].due > o.due) bad.push(`${at}: due ${o.due} before the one ahead of it`);
        if (!(o.made <= st.t && o.due > o.made && o.due <= o.made + Y)) bad.push(`${at}: made ${o.made}, due ${o.due}`);
        if (!Number.isInteger(o.id) || o.id < 0 || o.id >= st.offerSeq || ids.has(o.id))
          bad.push(`${at}: id against offerSeq ${st.offerSeq}`);
        ids.add(o.id);
        if (!BASES[o.basis]) {
          bad.push(`${at}: basis ${o.basis}`);
          return;
        }
        const keys = (o.answers || []).map((x) => x.key);
        if (new Set(keys).size !== keys.length || !(o.answers || []).every((x) => !!st.pawns[x.by]))
          bad.push(`${at}: answers ${JSON.stringify(o.answers)}`);
        for (const x of o.answers || [])
          if (!(x.yes === null || x.yes === true)) bad.push(`${at}: ${x.key} answered ${x.yes}, and the offer is open`);
        // (a swap agreed to waits till the two stand together: sim/offers ready)
        if (!BASES[o.basis].ready && (o.answers || []).every((x) => x.yes === true))
          bad.push(`${at}: all have said yes, and the offer is open`);
        if (o.basis === 'match') {
          const man = o.gives && o.gives.man,
            woman = o.wants && o.wants.woman,
            home = o.gives && o.gives.home;
          if (!st.pawns[man] || !st.pawns[woman] || st.pawns[man].sex !== 'm' || st.pawns[woman].sex !== 'f')
            bad.push(`${at}: man ${man}, woman ${woman}`);
          // the one whose side asks (the man, or the woman: `asker`, VB-693) is in no other open match; the one asked asks in none, and may
          // be asked by up to ASK.held (VB-823)
          const asker = o.asker === 'woman' ? woman : man,
            asked = o.asker === 'woman' ? man : woman;
          if (o.asker !== undefined && o.asker !== 'woman') bad.push(`${at}: asker ${o.asker}`);
          if (o.fancy !== undefined && !(o.fancy >= 0 && o.fancy <= 1)) bad.push(`${at}: fancy ${o.fancy}`);
          if (seen.has(asker) || held.has(asker)) bad.push(`${at}: pawn ${asker} is in two open offers`);
          seen.add(asker);
          held.set(asked, (held.get(asked) || 0) + 1);
          if (held.get(asked) > ASKS.held || seen.has(asked))
            bad.push(`${at}: pawn ${asked} is asked by ${held.get(asked)} open matches`);
          if (!st.households[home] || !Number.isInteger(o.village))
            bad.push(`${at}: home ${home}, village ${o.village}`);
          if (!keys.includes('man') || !keys.includes('woman')) bad.push(`${at}: answers ${keys.join()}`);
          for (const x of o.answers || []) {
            const own = x.key === 'man' ? man : x.key === 'woman' ? woman : null,
              side = x.key === 'manSide' ? man : x.key === 'womanSide' ? woman : null;
            if (x.key === 'head') {
              if (x.by === man || x.by === woman) bad.push(`${at}: head answered by ${x.by}`);
              continue;
            }
            if (own === null && side === null) bad.push(`${at}: an answer of ${x.key}`);
            else if (own !== null ? x.by !== own : x.by === side) bad.push(`${at}: ${x.key} answered by ${x.by}`);
          }
        } else if (o.basis === 'swap') {
          // a swap of the fair (VB-1598): whole quanta of its goods, both dealers still carrying their loads
          const F = globalThis.VB['sim/fair'],
            lot = (t) => t && F.FAIR.goods.includes(t.good) && Number.isInteger(t.n) && t.n > 0,
            term = (t) => t && (t.lots ? t.lots.length > 0 && t.lots.every(lot) : lot(t)); // of one good, or of several
          if (!term(o.gives) || !term(o.wants))
            bad.push(`${at}: a swap of the fair: gives ${JSON.stringify(o.gives)}, wants ${JSON.stringify(o.wants)}`);
          for (const id of [o.from, o.to])
            if (!st.pawns[id] || !st.pawns[id].load)
              bad.push(`${at}: a swap of the fair outlives the load of pawn ${id}`);
          if (keys.join() !== 'to' || o.answers[0].by !== o.to)
            bad.push(`${at}: a swap of the fair: answers ${keys.join()} of ${o.to}`);
        } else if (o.basis === 'hire') {
          // a hand asked for a day's work of the head of its household (sim/hireahead)
          const g = o.gives || {},
            w = o.wants || {};
          if (g.good !== 'grain' || !(g.n >= 0) || !(g.rate > 0) || !(w.hours > 0) || !(w.walk >= 0))
            bad.push(`${at}: hire: gives ${JSON.stringify(g)}, wants ${JSON.stringify(w)}`);
          if (!st.pawns[w.pawn] || !Number.isInteger(w.day) || o.due > w.day * 24 + 1e-6)
            bad.push(`${at}: hire: pawn ${w.pawn}, day ${w.day}, due ${o.due}`);
          if (keys.join() !== 'head' || o.answers[0].by !== o.to)
            bad.push(`${at}: hire: answers ${keys.join()} of ${o.to}`);
        } else if (o.basis === 'food') {
          // grain asked of a household's head for goods and days of work (sim/foodbuy)
          const g = o.gives || {},
            w = o.wants || {};
          if (
            w.good !== 'grain' ||
            !(w.n > 0) ||
            !Array.isArray(g.lots) ||
            !g.lots.every((x) => typeof x.good === 'string' && x.n > 0) ||
            !(Number.isInteger(g.days) && g.days >= 0)
          )
            bad.push(`${at}: food: gives ${JSON.stringify(o.gives)}, wants ${JSON.stringify(o.wants)}`);
          if (keys.join() !== 'to' || o.answers[0].by !== o.to)
            bad.push(`${at}: food: answers ${keys.join()} of ${o.to}`);
        } else if (o.basis === 'placing') {
          // animals to be placed with a keeper, by their owner or asked for by the keeper (sim/placed)
          const asked = !!(o.wants && o.wants.good),
            lot = asked ? o.wants : o.gives,
            terms = asked ? o.gives : o.wants;
          if (!(lot && lot.n > 0 && terms && terms.rent >= 0 && terms.years >= 1))
            bad.push(`${at}: placing: gives ${JSON.stringify(o.gives)}, wants ${JSON.stringify(o.wants)}`);
          if (keys.join() !== (asked ? 'owner' : lot.seller === undefined ? 'keeper' : 'keeper,seller'))
            bad.push(`${at}: placing: answers ${keys.join()} of ${o.to}`);
        } else if (o.basis === 'leave') {
          // a member's ask of leave (VB-1555): of its household's head, from an hour, a visit named or none
          const hh = st.households[o.household],
            w = o.wants || {};
          if (!hh || hh.holder !== o.to || !hh.members.includes(o.from) || o.gives !== null)
            bad.push(`${at}: leave of ${o.from} asked of ${o.to}, household ${o.household}`);
          if (!Number.isFinite(w.from) || !(w.with === null || !!st.pawns[w.with]))
            bad.push(`${at}: leave wants ${JSON.stringify(w)}`);
          if (keys.join() !== 'head' || o.answers[0].by !== o.to) bad.push(`${at}: answers ${keys.join()} of ${o.to}`);
        } else if (o.basis === 'help') {
          // a head's ask of hands (VB-470, VB-690): of another household's head, who answers it (a played head in its time, HANDS.wait)
          const hh = st.households[o.household],
            w = o.wants || {};
          if (!hh || hh.holder !== o.from || o.gives !== null || !st.pawns[o.to])
            bad.push(`${at}: help of ${o.from} asked of ${o.to}, household ${o.household}`);
          if (!(Number.isInteger(w.hands) && w.hands > 0 && w.hours > 0))
            bad.push(`${at}: help wants ${JSON.stringify(w)}`);
          if (keys.join() !== 'head' || o.answers[0].by !== o.to) bad.push(`${at}: answers ${keys.join()} of ${o.to}`);
        } else if (o.basis === 'duty') {
          // a member's ask of a duty (VB-1556): of its household's head, a type of recurring work
          const hh = st.households[o.household];
          if (!hh || hh.holder !== o.to || !hh.members.includes(o.from) || o.gives !== null)
            bad.push(`${at}: duty of ${o.from} asked of ${o.to}, household ${o.household}`);
          if (!o.wants || typeof o.wants.duty !== 'string') bad.push(`${at}: duty wants ${JSON.stringify(o.wants)}`);
          if (keys.join() !== 'head' || o.answers[0].by !== o.to) bad.push(`${at}: answers ${keys.join()} of ${o.to}`);
        } else if (o.basis === 'care') {
          // kin care asked of a played pawn (VB-695): the household it is for, answered by the one asked
          if (!st.households[(o.gives || {}).household] || typeof o.gives.kind !== 'string' || o.wants !== null)
            bad.push(`${at}: care gives ${JSON.stringify(o.gives)}, wants ${JSON.stringify(o.wants)}`);
          if (!['head', 'self'].includes(keys.join()) || o.answers[0].by !== o.to)
            bad.push(`${at}: answers ${keys.join()} of ${o.to}`);
        } else if (o.basis === 'release' || o.basis === 'transfer') {
          // a head's ask to be let off a day owed, or to give it to another (sim/levies, VB-1769): of the levier's agent, who answers it
          const w = o.wants || {};
          if (!st.pawns[o.from] || !st.pawns[o.to] || o.gives !== null)
            bad.push(`${at}: ${o.basis} of ${o.from} asked of ${o.to}`);
          if (!Number.isInteger(w.levy) || !Number.isInteger(w.day))
            bad.push(`${at}: ${o.basis} wants ${JSON.stringify(w)}`);
          if (keys.join() !== 'agent' || o.answers[0].by !== o.to) bad.push(`${at}: answers ${keys.join()} of ${o.to}`);
        } else if (BASES[o.basis].where) {
          // an offer about a life: answered at a village's step of the round (a handover has no subject, VB-824)
          const g = o.gives || {},
            w = o.wants || {};
          const terms =
            o.basis === 'handover'
              ? !!st.households[g.household] && ['marriage', 'retirement'].includes(g.reason)
              : o.basis === 'place'
                ? !!st.households[g.household] &&
                  (o.servant === undefined || o.servant === o.from || o.servant === o.to)
                : o.basis === 'inheritance'
                  ? !!st.households[g.household]
                  : o.basis === 'party'
                    ? !!st.villages[g.from] && Array.isArray(g.all) && g.all[0] === o.from
                    : o.basis === 'land'
                      ? w.farm !== undefined
                        ? !!st.farmsteads[w.farm]
                        : !!st.villages[w.plot]
                      : false;
          if (!terms) bad.push(`${at}: ${o.basis}: gives ${JSON.stringify(o.gives)}, wants ${JSON.stringify(o.wants)}`);
          if (!(o.answers || []).length) bad.push(`${at}: ${o.basis} with no answer to give`);
        } else {
          // (a sale at a door, sim/woodsale, and an order made, sim/commission, name both sides: the good and what is paid for it)
          const both = o.basis === 'sale' || o.basis === 'orderMade',
            t = o.gives || o.wants,
            party = (r) =>
              r && (r.type === 'household' ? !!st.households[r.id] : r.type === 'village' && !!st.villages[r.id]);
          if ((both ? !o.gives || !o.wants : !!o.gives === !!o.wants) || !t || typeof t.good !== 'string' || !(t.n > 0))
            bad.push(`${at}: gives ${JSON.stringify(o.gives)}, wants ${JSON.stringify(o.wants)}`);
          if (!o.parties || !party(o.parties.from) || !party(o.parties.to))
            bad.push(`${at}: parties ${JSON.stringify(o.parties)}`);
          if (
            keys.join() !== (Number.isInteger(o.to) ? 'to' : '') ||
            (Number.isInteger(o.to) && o.answers[0].by !== o.to)
          )
            bad.push(`${at}: answers ${keys.join()} of ${JSON.stringify(o.to)}`);
        }
        if (o.judged !== undefined && !(o.judged >= o.made && o.judged <= o.due))
          bad.push(`${at}: judged ${o.judged}, made ${o.made}, due ${o.due}`);
        if (o.round !== undefined && o.round !== true) bad.push(`${at}: round ${o.round}`);
        const sub = BASES[o.basis].subject ? BASES[o.basis].subject(st, o) : null;
        // a place a head offers has none: the adult it is offered to may hold several (VB-694)
        if (BASES[o.basis].subject && sub !== null && !(st.pawns[sub] && st.pawns[sub].ask === o.id))
          bad.push(`${at}: its subject ${sub} does not hold it`);
      });
    // what a played pawn turned down: whose, and till when (sim/offers PROPOSAL)
    const until = st.t + globalThis.VB['sim/offers'].PROPOSAL.again * globalThis.VB['sim/rules'].DAY;
    for (const x of st.saidNo || [])
      if (typeof x.key !== 'string' || !(x.until <= until)) bad.push(`saidNo: ${JSON.stringify(x)}`);
    for (const p of st.pawns) {
      if (p.ask === undefined || p.ask === null) continue;
      const o = Array.isArray(st.offers) ? st.offers.find((x) => x.id === p.ask) : null,
        B = o && BASES[o.basis];
      if (!o || !B.subject || B.subject(st, o) !== p.id)
        bad.push(`pawn ${p.id}: ask ${p.ask} is no open offer about its future`);
    }
  }
  for (const o of Array.isArray(st.offers) ? st.offers : [])
    if (
      o.basis === 'match' &&
      o.terms !== undefined &&
      !['dowry', 'gift'].every((k) => Number.isInteger(o.terms[k]) && o.terms[k] >= 0)
    )
      bad.push(`offer ${o.id}: terms ${JSON.stringify(o.terms)}`);
};
