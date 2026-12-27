// @sys page/ui2court: the hex a great house is to stand on, beside its yard (sim/court): chosen on the map, or bought of a neighbour
// ======== a great house, from the build mode ========
// A great house is a building of its own on a new hex, begun in the build mode alone (Kim, 27 Dec 2026): its button there (page/ui2bmode)
// marks the hexes that would take it, a tap on one says whose land it is and what it costs, and the one act there builds, or offers its
// owner the price. With none, the line of help says what it waits for. The build mode's ring on such a hex offers the same act at once.
const COURT_PICK = { name: 'Great house', icon: () => ladderOf('hall').icon() };
// Whether the played farm could have a great house next: a farmhouse stands, and none is planned or under way
function courtNext() {
  const { hh, f } = playedHouse();
  if (!hh || !f || f.rung !== 'timber') return false;
  const x = Sim.farmView(st, f.id, st.player.pawn).next.find((e) => e.what === 'hall');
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
const courtHelpKey = () => `court|${courtWhy()}`;
const courtHelp = () =>
  `${COURT_PICK.icon()}<span>${esc(courtWhy() || 'Tap a marked tile')}</span>` +
  '<button type="button" class="u2-chip" data-hud="placeoff">Cancel</button>';
const COURT_LAND = {
  bought: ['Your land', 'The land you bought for the great house.'],
  free: ['Free land', 'Free land: it costs nothing.'],
  meadow: ['You lose its hay', 'Your own meadow: you lose its hay for good.'],
  field: ['You lose its grain', 'Your own field: you lose its grain for good.'],
};
const LAND_ICON = { meadow: 'hay', field: 'grain' }; // what is lost with it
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
          why: 'It stands on a hex beside your yard that is nobody’s or your own, with no other building. Not before a gate, nor where it would close a way.',
        },
      ],
      acts: [],
    };
  const l = c.lot,
    who = l && st.pawns[l.holder].given,
    have = Math.floor(VB['sim/spare'].spare(st, hh, 'pay')),
    /** @type {any[]} */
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
            icon: goodIcon(LAND_ICON[c.from] ? c.from : 'tile'),
            why: COURT_LAND[c.from][1],
          },
        ];
  if (c.wait)
    facts.push({
      k: 'wait',
      icon: actIcon('wait'),
      n: '',
      cls: 'v1',
      label: c.from === 'field' ? 'After the harvest' : 'After the hay',
      why: `It is begun once the ${c.from === 'field' ? 'crop' : 'hay'} here is in and no work is left on it.`,
    });
  if (c.last)
    facts.push({
      k: 'last',
      icon: goodIcon('grain'),
      n: '',
      cls: 'v2',
      label: 'Your only field',
      why: 'It is your only field.',
    });
  const { needs } = VB['sim/ladder'].RUNGS.hall;
  facts.push(...buildNeedFacts(needs, 'c-'), ...hireFact({ what: 'hall' }, 'c-'));
  return {
    name: l
      ? `${cap(c.from)} of ${st.farmsteads[l.farm].name}`
      : c.from === 'bought'
        ? 'Your land'
        : c.from === 'free'
          ? name
          : `Your ${c.from}`,
    body: l
      ? courtRow(goodIcon('grain'), `${who} asks ${fmtRations(l.price)}`)
      : courtRow(goodIcon(LAND_ICON[c.from] || 'tile'), COURT_LAND[c.from][0]),
    facts,
    acts: !l
      ? [
          act({ hud: 'courtbuild', site: i }, COURT_PICK.icon(), ui.place ? 'Build here' : COURT_PICK.name, {
            say: 'Build the great house here',
            go: true,
            plan: true,
            days: fmtWork(needs.hours, 'short'),
            recipe: buildRecipe(needs, COURT_PICK.icon()),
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
  const args = { upgrade: playedHouse().f.house, what: 'hall', site, ...bAt() },
    r = Sim.plan(st, st.player.pawn, 'add', args);
  sayResult(r, 'Added to the plan: the great house, on its own hex.');
  if (r !== true) return;
  ui.place = null;
  ui.at = -1;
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
  if (r === true) ui.place = f.court === site ? 'court' : null; // the land is there: next, Build here
}
