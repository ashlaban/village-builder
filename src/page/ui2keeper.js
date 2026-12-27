// @sys page/ui2keeper: animals placed with another farm, or kept for it, a trade for a term of years (Kim, 27 Dec 2026)
// ======== animals placed out: the terms, and what the other head would say ========
// Animals on the ring at another farm's house turns the tile's panel into the trade's: who keeps (they or you), a row an animal that may
// go (the played farm's own; one a third farm cannot winter, bought to be placed; or theirs, to keep), the rent a year and the years, both
// stepped, and what is owed when the years are over. The faces of the heads asked show what each would answer (Sim.placingAsked), so the
// terms are bargained before they are offered. Offer is the verb offer, on the basis `placing` (sim/placed).
// ui.keeper, page state only: {tile, side ('place' | 'keep'), pick (a row's key), n (ewes), rent (a share of the worth), years}.
const KEEPER_RENTS = [0, 0.05, 0.1, 0.15, 0.2, 0.25],
  KEEPER_ROWS = 3;
const KEEPER_SIDES = { place: 'They keep', keep: 'You keep' };
const keeperIcon = (good) => goodIcon(good === 'sheep' ? 'sheep' : 'cow');
const keeperN = (n) => String(Math.round(n * 10) / 10);
const keeperKey = (r) => `${r.lot.seller ?? ''}:${r.lot.good === 'sheep' ? 'ewes' : r.lot.head}`;
// The lot of row r as it would be offered
const keeperLot = (r, n) => (r.lot.good === 'sheep' ? { ...r.lot, n: Math.min(n, r.most) } : r.lot);
// The offer the panel stands at: {target, gives, wants}
function keeperOffer(X, r, g) {
  const lot = keeperLot(r, X.n),
    terms = { rent: X.rent, years: X.years };
  return {
    target: st.households[g.household].holder,
    gives: X.side === 'place' ? lot : terms,
    wants: X.side === 'place' ? terms : lot,
  };
}
const keeperAnswers = (X, r, g) => {
  const o = keeperOffer(X, r, g);
  return Sim.placingAsked(st, played(), o.target, o.gives, o.wants);
};
const keeperGood = (A) => typeof A !== 'string' && A.every((a) => a.yes);
// The rows of a side, those they would agree to on the usual terms first, as far as the panel shows them; asked once a game hour, or as the terms change
let keeperSeen = { key: '', rows: [] };
function keeperRows(X, hh, g) {
  const key = [Math.floor(st.t), X.tile, X.side, X.rent, X.years, X.n, st.record.length].join();
  if (keeperSeen.key !== key) {
    const P = VB['sim/placed'].PLACED,
      usual = { ...X, rent: P.rent, years: P.years[0] },
      all = Sim.placingLots(st, hh, st.households[g.household])[X.side].map((r) => ({ ...r, key: keeperKey(r) })),
      first = new Set(all.filter((r) => keeperGood(keeperAnswers(usual, r, g))));
    keeperSeen = {
      key,
      rows: all
        .sort((a, b) => +first.has(b) - +first.has(a))
        .slice(0, KEEPER_ROWS)
        .map((r) => ({ ...r, ok: keeperGood(keeperAnswers(X, r, g)) })),
    };
  }
  return keeperSeen.rows;
}
// The act Animals of the ring at another farm's house, for a played head, where either farm has animals the other could keep; or null
function keeperAct(i, g, id, hh) {
  const to = st.households[g.household],
    beasts = (h) => h.herds.some((k) => (st.herds[k].head || []).length || st.herds[k].ewes);
  if (hh.holder !== id || to.holder === null || !(beasts(hh) || beasts(to))) return null;
  return act({ hud: 'keeper', tile: i }, goodIcon('cow'), 'Animals', {
    group: 'beasts',
    say: `Animals: place some with ${g.name}, or keep some of theirs, for a rent`,
  });
}
// The tile's panel as the trade's while it is open: {name, body, facts}, or null
function keeperView(i, g, hh) {
  const X = ui.keeper;
  if (!X || X.tile !== i) return null;
  const rows = keeperRows(X, hh, g),
    r = rows.find((x) => x.key === X.pick) || rows[0],
    tabs =
      '<div class="u2-row2" role="group" aria-label="Who keeps them">' +
      Object.entries(KEEPER_SIDES)
        .map(
          ([k, name]) =>
            `<button type="button" class="u2-chip" data-hud="keeperside" data-k="${k}" aria-pressed="${k === X.side}">` +
            `${k === 'place' ? actIcon('give') : actIcon('home')}<span>${name}</span></button>`,
        )
        .join('') +
      '</div>';
  if (!r) return { name: 'Animals', body: `${tabs}<p class="u2-anone">No animals</p>`, facts: [] };
  const step = (k, v, sign, off, say) =>
      `<button type="button" class="u2-chip u2-cstep" data-hud="keeperset" data-k="${k}" data-v="${v}"${off ? ' disabled' : ''} ` +
      `aria-label="${say}">${sign}</button>`,
    stepper = (k, down, shown, up, name) =>
      `<span class="u2-cctl">${step(k, down ?? '', '−', down === null, `Less: ${name}`)}<b>${shown}</b>` +
      `${step(k, up ?? '', '+', up === null, `More: ${name}`)}</span>`,
    flock = r.lot.good === 'sheep',
    n = flock ? Math.min(X.n, r.most) : 1,
    worth = n * r.each,
    k = KEEPER_RENTS.indexOf(X.rent),
    most = VB['sim/placed'].PLACED.most.years;
  const list = rows
    .map((x) => {
      const on = x === r,
        ewes = x.lot.good === 'sheep',
        what = ewes ? `×${x.most}` : `${x.lot.good === 'cattle/cow' ? 'cow' : 'heifer'}, ${x.age} y`;
      return (
        `<li class="${x.ok ? '' : 'gone'}"><button type="button" class="u2-plrow" data-hud="keeperset" data-k="pick" data-v="${esc(x.key)}" ` +
        `aria-pressed="${on}"><span class="u2-aico">${keeperIcon(x.lot.good)}</span><span>${esc(x.name)}<small> ${what}` +
        `${x.price ? `, ${esc(x.farm)}` : ''}</small></span>` +
        `<span class="u2-anum">${x.price ? `−${x.price * (ewes ? Math.min(X.n, x.most) : 1)}${goodIcon('grain')}` : ''}</span></button></li>`
      );
    })
    .join('');
  const row = (icon, name, ctl) => `<li><span class="u2-aico">${icon}</span><span>${name}</span>${ctl}</li>`,
    terms =
      (flock && r.most > 1
        ? row(goodIcon('sheep'), 'Ewes', stepper('n', n > 1 ? n - 1 : null, n, n < r.most ? n + 1 : null, 'ewes'))
        : '') +
      row(
        goodIcon('grain'),
        'Rent a year',
        stepper(
          'rent',
          k > 0 ? KEEPER_RENTS[k - 1] : null,
          keeperN(worth * X.rent),
          k < KEEPER_RENTS.length - 1 ? KEEPER_RENTS[k + 1] : null,
          'rent',
        ),
      ) +
      row(
        actIcon('wait'),
        'Years',
        stepper('years', X.years > 1 ? X.years - 1 : null, X.years, X.years < most ? X.years + 1 : null, 'years'),
      ) +
      row(actIcon('scales'), 'Owed at the end', `<b class="u2-plend">${keeperN(worth)}${goodIcon('grain')}</b>`);
  const A = keeperAnswers({ ...X, n }, r, g),
    ok = keeperGood(A),
    said =
      typeof A === 'string'
        ? `<span class="u2-anone">${esc(cap(plainWords(A)))}</span>`
        : A.map((a) => {
            const say = `${st.pawns[a.by].given} would say ${a.yes ? 'yes' : 'no'}`;
            return (
              `<span class="u2-fact u2-plsays ${a.yes ? 'yes' : 'no'}" title="${esc(say)}" aria-label="${esc(say)}">` +
              `${faceImg(a.by, 'u2-aface')}<b>${a.yes ? 'Yes' : 'No'}</b></span>`
            );
          }).join(''),
    go =
      `<div class="u2-row2">${said}` +
      (typeof A === 'string'
        ? ''
        : `<button type="button" class="u2-chip${ok ? ' go' : ''}" data-hud="keeperoffer">${actIcon('offer')}<span>Offer</span></button>`) +
      '</div>';
  return {
    name: `Animals: ${g.name}`,
    body: `${tabs}<ul class="u2-alist u2-placing">${list}</ul><ul class="u2-alist u2-cull u2-plterms">${terms}</ul>${go}`,
    facts: [],
  };
}
UI_CLICKS.keeper = (d) => {
  const { hh } = playedHouse(),
    P = VB['sim/placed'].PLACED;
  if (ui.keeper) return void (ui.keeper = null);
  const own = hh.herds.some((k) => (st.herds[k].head || []).length || st.herds[k].ewes);
  ui.keeper = {
    tile: +d.tile,
    side: own ? 'place' : 'keep',
    pick: null,
    n: P.ewes,
    rent: P.rent,
    years: P.years[0],
  };
  ui.cinfo = null;
};
UI_CLICKS.keeperside = (d) => {
  if (ui.keeper) Object.assign(ui.keeper, { side: d.k, pick: null });
};
UI_CLICKS.keeperset = (d) => {
  if (ui.keeper) ui.keeper[d.k] = d.k === 'pick' ? d.v : +d.v;
};
// The offer made: an unplayed head answers at once, and what came of it is said
UI_CLICKS.keeperoffer = () => {
  const X = ui.keeper,
    { hh, f } = playedHouse(),
    g = X && otherFarm(X.tile, f);
  if (!g) return;
  const rows = keeperRows(X, hh, g),
    r = rows.find((x) => x.key === X.pick) || rows[0];
  if (!r) return;
  const o = keeperOffer(X, r, g),
    count = () => Sim.debtsOf(st, hh).filter((x) => x.kind === 'placed').length,
    before = count(),
    open = st.offers.length,
    done = Sim.command(st, {
      actor: played(),
      verb: 'offer',
      target: o.target,
      args: { basis: 'placing', gives: o.gives, wants: o.wants },
      source: 'player',
    }),
    what = r.lot.good === 'sheep' ? plural(keeperLot(r, X.n).n, 'ewe') : r.name;
  if (done === true && count() > before) {
    ui.keeper = null;
    return sayResult(
      true,
      X.side === 'place'
        ? `Agreed: ${g.name} keeps ${what} for ${plural(X.years, 'year')}.`
        : `Agreed: you keep ${what} for ${plural(X.years, 'year')}. One of yours leads ${r.lot.n > 1 || X.n > 1 ? 'them' : 'her'} home.`,
    );
  }
  sayResult(
    done === true && st.offers.length <= open ? 'They said no to these terms' : done,
    'They have still to answer.',
  );
};
