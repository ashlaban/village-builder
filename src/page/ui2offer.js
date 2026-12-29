// @sys page/ui2offer: a proposal that waits for the played pawn's answer: its proposer's face in the alert column, its line, Yes and No (Kim, 26 Dec 2026)
// ======== proposals: trades and marriages, shown without a pause (Kim, 26 Dec 2026) ========
// Every open offer the played pawn has still to answer (Sim.offersTo; sim/offers) is an entry of the alert column (page/ui2alerts), a face
// in a ring that runs down with the time it stands and its kind's icon at the corner; red in its last day. As it arrives a line slides out
// beside it for OFFER_SLIP: who, what is given and what is asked; several take turns. A tap on either unfolds the panel, with No and Yes.
// The game runs on through it all. One left unanswered lapses (sim/offers PROPOSAL).
const OFFER_SLIP = 7000; // ms the line stays out beside the face
const OFFER_SWAP = svgIcon(24, 24, '<path d="M4 9h15l-4-4M20 15H5l4 4"/>', ICON_STROKE);
// The proposals open now, read with the alerts (each game hour or player act)
/** @returns {any[]} */
const offersNow = () =>
  (st && played() >= 0 ? /** @type {any[]} */ (Sim.offersTo(st, played())) : []).map((o) => ({
    ...o,
    head:
      o.basis === 'match'
        ? (Sim.bargainTable(st, played(), o.id)?.them ?? null)
        : o.basis === 'swap'
          ? (Sim.swapTable(st, played(), +o.from, [], [])?.them ?? null)
          : o.basis === 'place' && o.terms
            ? (st.offers.find((x) => x.id === o.id)?.servant ?? null)
            : null,
  })); // head: of a match the pawn speaks in, the other side's; of a swap, the dealer still at the fair; its tap opens the table (page/ui2table)
const offerOpens = (o) => ((o.head ?? null) !== null ? `data-hud="openTable" data-id="${o.id}"` : 'data-hud="pinfo"');
const offerPawn = (o) => {
  // the face: the one who would marry into the line, else who proposes
  if (o.rounds && o.head !== null) return o.head; // who has named other terms
  if (o.basis === 'match') return [o.man, o.woman].find((p) => p.id !== played() && p.id !== o.for)?.id ?? o.man.id;
  return Number.isInteger(o.from) ? o.from : -1;
};
// A side's goods: [good, count] pairs, days of work, or a field
const offerGoods = (x) =>
  !x
    ? []
    : x.lots
      ? x.lots.map((l) => [l.good, l.n]).concat(x.days ? [['work', x.days]] : [])
      : x.good
        ? [[x.good, x.n]]
        : x.field !== undefined
          ? [['field', 1]]
          : [];
const offerChips = (x) =>
  offerGoods(x)
    .map(([good, n]) => {
      const icon = good === 'work' ? unitIcon('day', 'days') : goodIcon(good),
        word =
          good === 'work'
            ? plural(n, 'day') + ' of work'
            : good === 'field'
              ? 'a field'
              : `${Math.round(n)} ${VB['sim/goods'].wordOf(good)}`;
      return `<span class="u2-ochip" title="${esc(word)}" aria-label="${esc(word)}">${icon}<b>${Math.round(n)}</b></span>`;
    })
    .join('');
// How each kind shows: its icon and its words after the proposer's name; a kind not named here says its own sentence (sim/offers what)
const OFFER_KINDS = {
  match: {
    icon: () => goodIcon('courting'),
    words: (o) => {
      const me = played(),
        kin = [o.man, o.woman].find((p) => p.id === o.for);
      if (o.rounds && o.head !== null) return 'names other terms';
      return o.man.id === me || o.woman.id === me
        ? 'would marry you'
        : `would marry ${kin ? st.pawns[kin.id].given : 'here'}`;
    },
  },
  swap: { icon: () => OFFER_SWAP, words: () => 'offers a swap' },
  sale: { icon: (o) => goodIcon(o.wants.good), words: () => 'asks to buy' },
  orderMade: {
    icon: (o) => goodIcon(o.wants.good),
    words: () => 'orders iron of you',
    facts: (o) => [
      o.gives.builds ? 'You would build a bloomery for it first.' : '',
      `They fetch it, and pay, once it is made. You have ${VB['sim/commission'].COMMISSION.years} years.`,
    ],
  },
  food: { icon: () => goodIcon('grain'), words: () => 'asks to buy' },
  tenancy: { icon: () => goodIcon('lease'), words: () => 'would let you a field' },
  farmTenancy: { icon: () => goodIcon('lease'), words: (o) => `would let you ${st.farmsteads[o.gives.farm].name}` },
  fieldForDebt: { icon: () => actIcon('scales'), words: () => 'asks a field for a debt' },
  fieldSale: {
    icon: () => goodIcon('field'),
    words: (o) => (o.gives.last ? `would sell you ${st.farmsteads[o.gives.farm].name}` : 'would sell you a field'),
    facts: (o) => [`They farm it on as your tenant, for ${Math.round(o.gives.rent)} grain a year.`],
  },
  courtSale: {
    icon: (o) => goodIcon(o.wants.meadow ? 'meadow' : 'field'),
    words: (o) => `would buy your ${o.wants.meadow ? 'meadow' : 'field'} to build on`,
    facts: () => ['It lies beside their yard, for their great house. You give it up for good.'],
  },
  placing: {
    icon: (o) => goodIcon((o.gives.good || o.wants.good) === 'sheep' ? 'sheep' : 'cow'),
    words: (o) =>
      keeperBuys(o) ? 'would buy of you' : o.gives.good ? 'offers animals to keep' : 'asks to keep animals',
    facts: (o) => [keeperBuys(o) ? '' : `${cap(o.text)}.`],
    trade: (o) => {
      const lot = o.gives.good ? o.gives : o.wants,
        worth = VB['sim/norms'].norm('worth', lot.good) * lot.n,
        chip = (icon, n) => `<span class="u2-ochip">${icon}<b>${n}</b></span>`,
        beasts = chip(keeperIcon(lot.good), lot.n),
        T = o.gives.good ? o.wants : o.gives;
      if (keeperBuys(o)) return chip(goodIcon('grain'), Math.round(worth)) + OFFER_SWAP + beasts;
      const rent = chip(goodIcon('grain'), keeperN(worth * T.rent)) + chip(actIcon('wait'), `${T.years} y`);
      return o.gives.good ? beasts + OFFER_SWAP + rent : rent + OFFER_SWAP + beasts;
    },
  },
  place: {
    icon: () => actIcon('home'),
    words: (o) => (o.rounds ? 'would come for other terms' : 'asks for a place with you'),
    trade: (o) => (o.terms ? offerChips({ lots: [{ good: 'grain', n: `${o.terms.wage}/y` }] }) : ''),
  },
  hire: {
    icon: () => goodIcon('people'),
    words: (o) => `would hire ${st.pawns[o.wants.pawn].given} for a day`,
    facts: (o) => [
      `${cap(whenDay(o.wants.day * Sim.DAY))}, ${plural(o.wants.hours, 'hour')} of work. Work you have given ${st.pawns[o.wants.pawn].given} waits meanwhile.`,
    ],
  },
  foster: { icon: () => goodIcon('child'), words: (o) => `asks you to take in ${st.pawns[o.gives.child].given}` },
};
// A third farm's placing in which the played one sells the animals (sim/placed)
const keeperBuys = (o) => o.gives.seller !== undefined && st.households[o.gives.seller].holder === played();
const offerKind = (o) => OFFER_KINDS[o.basis] || { icon: () => actIcon('offer'), words: () => `: ${o.text}` };
const offerName = (o) => (offerPawn(o) >= 0 ? st.pawns[offerPawn(o)].given : 'A household');
const offerLine = (o) => `${offerName(o)} ${offerKind(o).words(o)}`.replace(' : ', ': ');
const offerTime = (o) => {
  const h = Math.max(1, Math.ceil(o.due - st.t));
  return h > Sim.DAY ? fmtDays(Math.ceil(h / Sim.DAY)) : plural(h, 'hour');
};
const offerLeft = (o) => (o.said ? 1 : Math.max(0, Math.min(1, (o.due - st.t) / (o.due - o.made))));
const offerLast = (o) => o.due - st.t <= Math.min(Sim.DAY, (o.due - o.made) / 3);
// What is given and asked, as icons with their numbers: theirs, then yours
const offerTrade = (o) => {
  if (offerKind(o).trade) return `<span class="u2-otrade">${offerKind(o).trade(o)}</span>`;
  const a = offerChips(o.gives),
    b = offerChips(o.wants);
  return a || b ? `<span class="u2-otrade">${a}${a && b ? OFFER_SWAP : ''}${b}</span>` : '';
};
conditionAlert('offer', {
  each: true,
  check: offersNow,
  key: (o) => (o.rounds ? `${o.id}-${o.rounds}` : String(o.id)), // told again when other terms are named
  look: (o) => {
    const id = offerPawn(o);
    return {
      level: offerLast(o) ? 'warning' : 'info',
      n: '',
      line: `${offerLine(o)}: ${offerTime(o)} to answer`,
      icon:
        `<span class="u2-oface" style="--left:${offerLeft(o).toFixed(3)}">${(id >= 0 && faceImg(id)) || offerKind(o).icon(o)}</span>` +
        `<i class="u2-okind">${offerKind(o).icon(o)}</i>`,
      offer: o,
    };
  },
});
// The line beside a face just arrived; a tap unfolds the panel, as a tap on the face does. What came of an answer is said the same way.
const offerSlip = (a) =>
  !ui.slip || ui.slip.k !== a.k
    ? ''
    : a.offer.said
      ? `<div class="u2-abody u2-ypanel side u2-oslip" role="status"><span>${esc(a.line)}</span></div>`
      : `<button type="button" class="u2-abody u2-ypanel side u2-oslip" ` +
        `${offerOpens(a.offer)} data-slot="yinfo" data-k="alert-${esc(a.k)}">` +
        `<span>${esc(offerLine(a.offer))}</span>${offerTrade(a.offer)}</button>`;
// What came of the last answer, an entry of the column while its line is out: its proposal has left the column
const offerSaid = () =>
  ui.slip && ui.slip.said
    ? [
        {
          k: ui.slip.k,
          level: 0,
          icon: actIcon('offer'),
          n: '',
          line: ui.slip.said,
          offer: { said: true, due: 1, made: 0 },
        },
      ]
    : [];
// Each frame: the next proposal not yet told has its line out, one at a time, for its time
const offerTold = new Set();
let offerGame = null;
function offerSlipTick(now) {
  if (offerGame !== st) {
    offerGame = st;
    offerTold.clear();
    ui.slip = null;
  }
  if (ui.slip && now < ui.slip.until) return;
  const { hh, f } = playedHouse(),
    next = alertsNow(hh, f).find((a) => a.offer && !offerTold.has(a.k));
  if (!next && !ui.slip) return;
  ui.slip = next ? { k: next.k, until: now + OFFER_SLIP } : null;
  if (next) offerTold.add(next.k);
  redraw('year');
}
function offerPanel(a) {
  const o = a.offer,
    me = st.pawns[played()],
    match = o.basis === 'match',
    button = (yes) =>
      `<button type="button" class="u2-ygo${yes ? ' u2-oyes' : ''}" data-hud="offerAnswer" data-id="${o.id}" data-yes="${yes ? 1 : 0}">` +
      `${yes ? 'Yes' : 'No'}</button>`;
  const facts = [
    match ? `To live at ${o.farm}.` : '',
    match && o.terms && o.terms.dowry > 0 ? `Dowry worth ${Math.round(o.terms.dowry)} grain.` : '',
    match && o.terms && o.terms.gift > 0 ? `Morning gift worth ${Math.round(o.terms.gift)} grain.` : '',
    ...(offerKind(o).facts?.(o) || []),
    o.warning || '',
    o.advice === null ? '' : `${me.given} would say ${o.advice ? 'yes' : 'no'}.`,
  ].filter(Boolean);
  return (
    `<div class="u2-abody u2-ypanel side u2-opanel a${a.level}"><p class="u2-ywords"><b>${esc(offerLine(o))}</b></p>${offerTrade(o)}` +
    facts.map((x) => `<p class="u2-ywords">${esc(x)}</p>`).join('') +
    `<small>${actIcon('wait')}${esc(offerTime(o))} to answer</small><div class="u2-oacts">${button(false)}${button(true)}</div></div>`
  );
}
// Yes or No (the table's too: page/ui2table): the verb answer.
// What came of it is said: closed, agreed till the two meet, waiting for the others, or fallen through.
UI_CLICKS.offerAnswer = (d) => {
  const o = offersNow().find((x) => x.id === +d.id),
    yes = d.yes === '1',
    n = st.record.length,
    r = Sim.answer(st, played(), +d.id, yes),
    lapsed = st.record.slice(n).find((e) => e && e.kind === 'offerLapsed'),
    open = st.offers.some((x) => x.id === +d.id);
  const said =
    r !== true
      ? cap(plainWords(String(r)))
      : yes && lapsed
        ? String(Sim.eventLine(st, lapsed))
        : !yes
          ? `You said no to ${o ? offerName(o) : 'it'}`
          : !open
            ? `Agreed with ${o ? offerName(o) : 'it'}`
            : o && o.basis === 'swap'
              ? 'Agreed: the goods change hands when you two next stand together'
              : 'You said yes: the others have still to answer';
  ui.yinfo = null;
  ui.slip = { k: 'offer-said', until: performance.now() + OFFER_SLIP, said };
  alertsStale();
  redraw('year');
};
