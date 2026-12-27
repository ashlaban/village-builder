// @sys page/ui2court: the hex a great house is to stand on, beside its yard (sim/court): chosen on the map, or bought of a neighbour
// ======== choosing the court ========
// The great house's card (page/ui2build) opens this instead of building at once, while the farm has no court: the hexes that would take it
// are marked, a tap on one says whose land it is and what it costs, and the one act there builds, or offers its owner the price.
const COURT_PICK = { name: 'Great house', icon: () => ladderOf('hall').icon() };
// The hexes to choose from, by tile: the farm's own and free ones, or, with none of these, those its neighbours could sell
function courtChoices() {
  const { hh, f } = playedHouse(),
    out = new Map();
  if (!hh || !f || f.court !== undefined || VB['sim/greathouse'].readyWhy(st, hh)) return out;
  for (const s of VB['sim/court'].courtSites(st, f)) out.set(s.tile, { from: s.from });
  if (!out.size) for (const l of Sim.courtLots(st, hh)) out.set(l.tile, { from: l.from, lot: l });
  return out;
}
// What the great house's card offers while its hex is not chosen: a word for its button, or null (it can be built, or cannot be yet)
function courtCall(what) {
  if (what !== 'hall') return null;
  const all = [...courtChoices().values()];
  return !all.length ? null : all[0].lot ? 'Buy land' : 'Choose place';
}
const COURT_LAND = {
  free: ['Free land', 'Free land: it costs nothing.'],
  meadow: ['You lose its hay', 'Your own meadow: you lose its hay for good.'],
  field: ['You lose its grain', 'Your own field: you lose its grain for good.'],
};
const courtRow = (icon, line) => `<div class="u2-rows"><div class="u2-row">${icon}<b>${esc(line)}</b></div></div>`;
/** @returns {PlaceView} */
function courtView(i) {
  const c = courtChoices().get(i),
    { hh } = playedHouse(),
    name = VB['world/biomes'].BIOMES[w.biome[i]].name;
  if (!c)
    return {
      name,
      body: '',
      facts: [
        {
          k: 'can',
          icon: actIcon('no'),
          n: '',
          cls: 'v2',
          label: 'Cannot stand here',
          why: 'It stands on a hex beside your yard: free land, or a meadow or a field with no crop. Not before a gate, nor where it would close a way.',
        },
      ],
      acts: [],
    };
  const l = c.lot,
    who = l && st.pawns[l.holder].given,
    have = Math.floor(VB['sim/spare'].spare(st, hh, 'pay')),
    facts = l
      ? [
          {
            k: 'land',
            chip: false,
            icon: goodIcon(c.from),
            why: `A ${c.from} of ${st.farmsteads[l.farm].name}: ${who} gives it up for good if you agree.`,
          },
          {
            k: 'price',
            icon: goodIcon('grain'),
            n: String(l.price),
            cls: have >= l.price ? 'v0' : 'v2',
            label: `${fmtRations(l.price)} asked`,
            why: `${fmtRations(l.price)}, twenty years of its rent. You can pay ${fmtRations(have)} now.`,
          },
        ]
      : [
          {
            k: 'land',
            chip: false,
            icon: c.from === 'free' ? goodIcon('tile') : goodIcon(c.from),
            why: COURT_LAND[c.from][1],
          },
        ];
  return {
    name: l ? `${cap(c.from)} of ${st.farmsteads[l.farm].name}` : c.from === 'free' ? name : `Your ${c.from}`,
    body: l
      ? courtRow(goodIcon('grain'), `${who} asks ${fmtRations(l.price)}`)
      : courtRow(goodIcon(c.from === 'free' ? 'tile' : c.from === 'meadow' ? 'hay' : 'grain'), COURT_LAND[c.from][0]),
    facts,
    acts: !l
      ? [
          act({ hud: 'courtbuild', site: i }, COURT_PICK.icon(), 'Build here', {
            say: 'Build the great house here',
            go: true,
            plan: true,
          }),
        ]
      : have >= l.price
        ? [
            act({ hud: 'courtask', site: i }, actIcon('offer'), 'Offer', {
              say: `Offer ${who} ${fmtRations(l.price)} for it`,
              go: true,
            }),
          ]
        : [],
  };
}
function courtBuild(site) {
  const args = { upgrade: playedHouse().f.house, what: 'hall', site },
    r = Sim.plan(st, st.player.pawn, 'add', args);
  sayResult(r, 'Added to the plan: the great house, on its own hex.');
  if (r === true) ui.place = null;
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
  if (r === true) ui.place = null;
}
