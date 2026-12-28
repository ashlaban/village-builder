// @sys page/ui2court: the hex a great house is to stand on, beside its yard (sim/court): chosen on the map, or bought of a neighbour
// ======== a great house, from the build mode ========
// A great house is a building of its own on a new hex, begun in the build menu alone (Kim, 27 Dec 2026): chosen there (page/ui2tray), the
// hexes that would take it are marked; a tap on one says on the card whose land it is and what it costs, and the card's button builds, or
// offers its owner the price. With none, the card says what it waits for.
// Whether the played farm could have a great house next: a farmhouse stands, and none is planned or under way
function courtNext() {
  const { hh, f } = playedHouse();
  if (!hh || !f || f.rung !== 'timber') return false;
  const x = Sim.farmView(st, f.id, planner()).next.find((e) => e.what === 'hall');
  return !!x && !x.planned && !VB['sim/projects'].underWay(st, hh.id, 'greathouse');
}
// The hexes to choose from, by tile: the land bought for it, else the farm's own and free ones, or, with none of these, those its
// neighbours could sell
function courtChoices() {
  const { hh, f } = playedHouse(),
    out = new Map();
  if (!hh || !f || VB['sim/greathouse'].readyWhy(st, hh)) return out;
  if (f.court !== undefined) return out.set(f.court, { from: 'bought' });
  const now = new Set(VB['sim/court'].courtSites(st, f).map((s) => s.tile));
  for (const s of VB['sim/court'].courtSites(st, f, 'planned'))
    out.set(s.tile, { from: s.from, wait: !now.has(s.tile), last: s.from === 'field' && f.fields.length === 1 });
  if (!out.size) for (const l of Sim.courtLots(st, hh)) out.set(l.tile, { from: l.from, lot: l });
  return out;
}
// Why no hex can be chosen for it now, in words, or ''
function courtWhy() {
  if (courtChoices().size) return '';
  const { hh, f } = playedHouse(),
    why = VB['sim/greathouse'].readyWhy(st, hh);
  return why ? `Not yet: ${plainWords(why)}` : `No free land beside ${f.name}, and nobody can sell any`;
}
const COURT_LAND = {
  bought: ['Your land', 'The land you bought for the great house.'],
  free: ['Free land', 'Free land: it costs nothing.'],
  meadow: ['You lose its hay', 'Your own meadow: you lose its hay for good.'],
  field: ['You lose its grain', 'Your own field: you lose its grain for good.'],
};
const LAND_ICON = { meadow: 'hay', field: 'grain' }; // what is lost with it
/** Hex i for a great house, as the card says it (page/ui2tray TraySite) @returns {TraySite} */
function courtSite(i) {
  const c = courtChoices().get(i),
    { hh } = playedHouse();
  if (!c)
    return {
      ok: false,
      why: 'It stands on a hex beside your yard that is nobody’s or your own, with no other building',
      facts: [],
    };
  const l = c.lot,
    who = l && st.pawns[l.holder].given,
    have = Math.floor(VB['sim/spare'].spare(st, hh, 'pay')),
    /** @type {any[]} */
    facts = l
      ? [
          {
            k: 'land',
            icon: goodIcon(c.from),
            n: `${cap(c.from)} of ${st.farmsteads[l.farm].name}`,
            why: `A ${c.from} of ${st.farmsteads[l.farm].name}: ${who} gives it up for good if you agree.`,
          },
          {
            k: 'price',
            icon: goodIcon('grain'),
            n: String(l.price),
            cls: have >= l.price ? 'v0' : 'v2',
            label: `${fmtRations(l.price)} asked`,
            why: `${who} asks ${fmtRations(l.price)}, twenty years of its rent. You can pay ${fmtRations(have)} now.`,
          },
        ]
      : [
          {
            k: 'land',
            icon: goodIcon(LAND_ICON[c.from] || 'tile'),
            n: COURT_LAND[c.from][0],
            why: COURT_LAND[c.from][1],
          },
        ];
  if (c.wait)
    facts.push({
      k: 'wait',
      icon: actIcon('wait'),
      n: c.from === 'field' ? 'After the harvest' : 'After the hay',
      cls: 'v1',
      why: `It is begun once the ${c.from === 'field' ? 'crop' : 'hay'} here is in and no work is left on it.`,
    });
  if (c.last)
    facts.push({ k: 'last', icon: goodIcon('grain'), n: 'Your only field', cls: 'v2', why: 'It is your only field.' });
  if (!l) return { ok: true, facts };
  if (askedOf() !== null) return { ok: false, why: `Only ${st.pawns[askedOf()].given} can buy land for it`, facts };
  return have >= l.price
    ? {
        ok: true,
        facts,
        go: { label: 'Offer', icon: actIcon('offer'), say: `Offer ${who} ${fmtRations(l.price)} for it` },
      }
    : { ok: false, why: 'You cannot pay what is asked', facts };
}
function courtBuild(site) {
  const args = { upgrade: playedHouse().f.house, what: 'hall', site, ...bAt() },
    r = Sim.plan(st, st.player.pawn, 'add', args);
  sayAdded(r, 'the great house, on its own hex');
  return r;
}
function courtAsk(site) {
  const { hh, f } = playedHouse(),
    l = Sim.courtLots(st, hh).find((x) => x.tile === site);
  if (!l) return;
  const r = Sim.command(st, {
      actor: hh.holder,
      verb: 'offer',
      target: l.holder,
      args: { basis: 'courtSale', gives: { good: 'grain', n: l.price }, wants: { field: site } },
      source: 'player',
    }),
    who = st.pawns[l.holder].given;
  sayResult(
    r,
    f.court === site ? `${who} sells. The land is yours: the great house can be built.` : `${who} will not sell.`,
  );
  return f.court === site ? null : r; // the land is there: its card stays, to build on it
}
