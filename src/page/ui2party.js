// @sys page/ui2party: goods sent for from afar: the trading parties, in the farm's Trade tab (sim/tradeparty)
// ======== the trading parties, in the Trade tab (Kim, 2 Jan 2027: beside what is ordered of the household, page/ui2sell) ========
// Under what is ordered stands what the household may send for: a far farm that spares a good it lacks, a party of the village it may join,
// and, for the alderman, a party called in the village's name; and the parties it has joined, each with its day. A tap on a row unfolds the
// walk, the food and the price, and the button, or what is missing. Each is a Decision (sim/decisions), its alert opening the tab at it.
// ui.sell.party, page state only: the row unfolded (its decId).
const PARTY_DECS = {
  joinparty: { act: 'Join', note: 'A party of your village' },
  tradeparty: { act: 'Send', note: '' },
  callparty: { act: 'Call', note: 'For the village, as alderman' },
};
// The far seller and the good of party Decision d: {good, seller}, or null where its party has gone
function partyOfDec(d) {
  if (d.key !== 'joinparty') return { good: d.args.good || 'metal/iron', seller: d.args.from };
  const x = (st.tradeParties || []).find((p) => p.id === d.args.party);
  return x ? { good: x.good, seller: x.seller } : null;
}
const partyDecs = () => decisionsNow(played()).filter((d) => PARTY_DECS[d.key] && partyOfDec(d));
// The parties household hh has joined, called or on the way
const partiesOf = (hh) =>
  (st.tradeParties || []).filter((x) =>
    x.due === undefined ? VB['sim/tradeparty'].joinedOf(st, x).some((j) => j.hh === hh.id) : x.due[hh.id] !== undefined,
  );
const partyFarm = (hid) => st.farmsteads[st.households[hid].farmstead]?.name || 'a far farm';
function partyRow(d) {
  const { good, seller } = partyOfDec(d),
    K = PARTY_DECS[d.key],
    id = decId(d),
    open = ui.sell.party === id,
    missing = d.prereqs.filter((p) => !p.met),
    want = d.key === 'callparty' ? d.prereqs.find((p) => p.k === 'households') : null,
    row =
      `<li class="u2-partyrow"><button type="button" data-hud="partyrow" data-id="${esc(id)}" aria-expanded="${open}">` +
      `<span class="u2-aico">${goodIcon(good)}</span><span>${esc(cap(sellStuff(good)))} from ${esc(partyFarm(seller))}` +
      `${K.note ? `<small>${K.note}</small>` : ''}</span>${missing.length ? actIcon('wait') : ''}</button></li>`;
  if (!open) return row;
  return (
    `${row}<li class="u2-partymore">${decTrip(d)}` +
    (want ? `<p class="u2-dwords">${plural(want.have, 'household')} of the village want it.</p>` : '') +
    (missing.length
      ? missing.map((p) => `<p class="u2-dwords">${esc(decWords(p))}.</p>`).join('')
      : `<div class="u2-sellacts">${sellAct(`data-hud="partygo" data-id="${esc(id)}"`, actIcon('walk'), K.act, ' go')}</div>`) +
    '</li>'
  );
}
// The tab's part of them, or '' with nothing to send for and nobody on the way
function partySeg(hh) {
  const mine = partiesOf(hh),
    order = Object.keys(PARTY_DECS),
    ds = partyDecs().sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  if (!mine.length && !ds.length) return '';
  const gone = mine.map((x) => {
    const at = x.due === undefined ? x.departs : x.back;
    return (
      `<li class="u2-partygone"><span class="u2-aico">${goodIcon(x.good)}</span><span>${esc(cap(sellStuff(x.good)))} from ${esc(partyFarm(x.seller))}` +
      `<small>${x.due === undefined ? 'The party sets out in' : 'On the way, home in'}</small></span>` +
      `<b>${at === undefined ? '' : sellLeft(Math.max(0, at - st.t))}</b></li>`
    );
  });
  return (
    `<section class="u2-aseg" data-seg="party">${sellHead(goodIcon('cart'), 'Send for goods')}` +
    `<ul class="u2-alist u2-sell">${gone.join('')}${ds.map(partyRow).join('')}</ul></section>`
  );
}
// The Trade tab opened on the farm, party Decision `id` unfolded
function partyOpen(id) {
  u2Fold(null);
  ui.yinfo = ui.panel = null;
  if (cam.z < U2_PANEL_Z) cam.z = zt = U2_PANEL_Z; // from the map far out: near enough to read the panel
  UI_CLICKS.gotile({ tile: playedHouse().f.house });
  ui.cinfo = 'sell';
  Object.assign(ui.sell, {
    view: 'orders',
    buyer: null,
    good: null,
    party: id,
    said: false,
    fit: performance.now(),
  });
}
Object.assign(UI_CLICKS, {
  partyrow: (d) => {
    ui.sell.party = ui.sell.party === d.id ? null : d.id;
    ui.sell.said = false;
    ui.sell.fit = performance.now();
  },
  partygo: (d, b, id) => {
    const x = decNow(d.id),
      r = x
        ? Sim.command(st, { actor: id, verb: 'choose', args: { key: x.key, args: x.args }, source: 'player' })
        : 'it is no longer open';
    ui.sell.party = null;
    ui.sell.said = r !== true; // sent: the party's own row says so
    sayResult(r, r === true ? decTaken(id) : '');
    redraw('all');
  },
});
