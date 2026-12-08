// @sys page/ui2occ: a gathering while it is on, in the new interface (Kim, 8 Dec): an event mark over the spot where its people stand
// (the fair on its green, an ale evening over the house), and the panel that unfolds from it, the anchored panels' frame (page/ui2anchor)
// ======== gatherings ========
// The marks are pins (page/ui2land landMarks) in place of the old interface's drawn marks (page/gathering, hidden under body.ui2); a tap
// on one opens ui.panel {kind: 'occ', id (the occasion's), over (its mark)}. The panel: who is there (the household panel's thin list of
// people), how many are on their way, the hours left; at the fair, with a load, the dealers there and their goods.
const occMarkId = (o) => `occ${o.id}`;
// What the panel calls an occasion: the fair by its own name, the rest as the old card did (page/gathering OCC_WORDS)
const occTitle = (o) => (o.kind === 'gathering' ? 'The fair' : OCC_WORDS[o.kind] || 'A gathering');
// One pin a gathering that is on, over the spot (as high over the heads as the old mark: OCC_LIFT), set off its tile's centre
function occPins() {
  return occOn().map((o) => {
    const tile = loc(o.x, o.y, [0, 0]);
    return {
      id: occMarkId(o),
      tile,
      cls: `u2-round occ ${o.kind}`,
      off: [(o.x - w.hx[tile]) * U2_PANEL_Z, (o.y - OCC_LIFT - w.hy[tile]) * U2_PANEL_Z],
      html: roundIcon(occasionIcon(o.kind)),
      why: `${occTitle(o)}: tap for who is there.`,
    };
  });
}
// Who of an occasion's people stand at it, and who are still on their way: within a hex and a half of its spot, or further
function occPeople(o) {
  const there = [],
    coming = [];
  for (let i = 0; i < st.agents.length; i++) {
    const a = st.agents[i];
    if (!a || a.occasion !== o.id || !st.pawns[i] || st.pawns[i].died !== null) continue;
    (Math.hypot(a.x - o.x, a.y - o.y) <= w.R * 1.5 ? there : coming).push(i);
  }
  const me = played();
  there.sort((a, b) => Number(b === me) - Number(a === me)); // the played pawn first
  return { there, coming };
}
// The goods of a load as icons and numbers (the dealers' list)
const occGoods = (side) =>
  side
    .map(
      (x) =>
        `<span class="u2-ogood" title="${esc(`${x.n} ${x.good}`)}">${goodIcon(goodKey(x.good))}<b>${x.n}</b></span>`,
    )
    .join('');
// A good of the fair as the goods' icons draw it: salted and dried fish as fish, salt meat as meat, an animal as a beast
function goodKey(good) {
  if (GOOD_PATHS[good]) return good;
  if (/fish|herring/.test(good)) return 'fish';
  if (/meat/.test(good)) return 'meat';
  if (good.includes('/')) return 'beast';
  return good;
}
// The dealers at the fair the played pawn may deal with: a thin list, each one's portrait, name and the goods of its load; a tap on one
// opens the swap with them on the ring at the fair's mark
function occDealers(sides) {
  return `<ul class="u2-alist u2-adeal">${sides.dealers
    .map(
      (d) =>
        `<li data-hud="swapwith" data-pawn="${d.id}" data-tile="${ui.panel ? ui.panel.tile : -1}">` +
        `<img class="u2-aface" src="${faceOf(d.id)}" alt="">` +
        `<span>${esc(st.pawns[d.id].given)}</span><span class="u2-ogoods">${occGoods(d.goods)}</span></li>`,
    )
    .join('')}</ul>`;
}
// The panel's body (page/ui2anchor anchorMark): its title and chips; null once the occasion is over (the panel then closes)
function anchorOcc(id) {
  const o = occOn().find((x) => x.id === id);
  if (!o) return null;
  const { there, coming } = occPeople(o),
    hrs = Math.max(1, Math.round((o.end - st.t) / (Sim.DAY / 24))),
    left = hrs < 24 ? `${hrs}h` : `${Math.round(hrs / 24)}d`,
    me = played(),
    sides = o.kind === 'gathering' && me >= 0 ? Sim.fairSides(st, me) : null;
  const facts = [
    {
      k: 'people',
      icon: goodIcon('people'),
      n: String(there.length),
      label: 'Who is there',
      list: anchorPeople(there.map((i) => st.pawns[i])),
    },
    coming.length
      ? {
          k: 'coming',
          icon: actIcon('walk'),
          n: String(coming.length),
          label: 'On their way',
          why: `${plural(coming.length, 'person is', 'people are')} on the way here.`,
        }
      : null,
    {
      k: 'time',
      icon: actIcon('clock'),
      n: left,
      label: 'Time left',
      why: `${occTitle(o)} goes on until ${clockOf(o.end)}${hrs >= 24 ? `, ${plural(Math.round(hrs / 24), 'day')} from now` : ''}.`,
    },
    sides && sides.dealers.length
      ? {
          k: 'deal',
          icon: actIcon('offer'),
          n: String(sides.dealers.length),
          label: 'Dealers',
          list: occDealers(sides),
        }
      : null,
  ].filter(Boolean);
  return { title: occTitle(o), facts };
}
// ======== the swap at the fair: the dealer's goods on the ring, the amount on Fell's slider (Kim, 8 Dec) ========
// A tap on a dealer's row (the fair's panel) opens the ring at the fair's mark, the dealer's place panel above it: a group for each good
// the dealer holds, unfolding into what the played pawn could give for it, one act each. A first tap on an act unfolds what is given
// and what is got; the slider beside it sets how many of the dealer's lots are asked for (ui.swapN), and as many of one's own are given
// as come nearest in customary worth without falling short (Sim.swapTerms; the rest is booked as goodwill, a chip of the panel). A
// second tap offers the swap, the verb offer on the basis swap (sim/fair), through the queue, as the old interface's form did.
const SWAP_STOPS = [1, 2, 3, 4, 5, 6, 8, 10];
// One's own lots of `give` to offer for m of the dealer's `want`: the fewest worth as much, at most what is held; and their terms
function swapEven(me, d, give, want, m) {
  let k = 1,
    t = Sim.swapTerms(st, me, d, { good: give.good, n: 1 }, { good: want.good, n: m });
  while (k < give.n && t.give < t.get - 1e-9) {
    k++;
    t = Sim.swapTerms(st, me, d, { good: give.good, n: k }, { good: want.good, n: m });
  }
  return { k, t };
}
// The fair's tile when a dealer was chosen there (ui.swap), its panel and ring: null when it is not, or the dealer or the load is gone.
function swapView(i) {
  const S = ui.swap;
  if (!S || S.tile !== i) return null;
  const me = played(),
    sides = me >= 0 ? Sim.fairSides(st, me) : null,
    d = sides && sides.dealers.find((x) => x.id === S.with);
  if (!d) {
    ui.swap = null;
    return null;
  }
  const p = st.pawns[d.id],
    hh = st.households[d.household],
    farm = hh && st.farmsteads[hh.farmstead];
  const facts = [
    {
      k: 'with',
      icon: faceImg(d.id, 'u2-aface'),
      n: '',
      label: Sim.fullName(p),
      why: `${Sim.fullName(p)}${farm ? `, of ${farm.name}` : ''}. They answer by their household's need.`,
    },
  ];
  /** @type {Act[]} */
  const acts = [];
  for (const want of d.goods)
    for (const give of sides.mine) {
      const what = `${give.good}>${want.good}`,
        key = `swap:${what}`,
        m = Math.max(1, Math.min(want.n, ui.swapN && ui.swapN.key === key ? ui.swapN.n : 1)),
        { k, t } = swapEven(me, d.id, give, want, m);
      if (ui.ract === key) {
        const r = Math.round(t.residual * 10) / 10;
        if (t.why)
          facts.push({
            k: 'why',
            icon: actIcon('no') + actIcon('offer'),
            n: '',
            cls: 'v2',
            label: 'Not as it stands',
            why: `Not as it stands: ${plainWords(t.why)}.`,
          });
        else if (Math.abs(r) >= 0.05)
          facts.push({
            k: 'goodwill',
            icon: goodIcon('standing'),
            n: `${r > 0 ? '+' : ''}${r}`,
            cls: r > 0 ? '' : 'v1',
            label: 'Goodwill',
            why:
              r > 0
                ? `${p.given} would owe you ${r} rations' worth: booked as goodwill.`
                : `You would owe ${p.given} ${r * -1} rations' worth: booked as goodwill.`,
          });
        if (t.warning)
          facts.push({
            k: 'floor',
            icon: actIcon('offer') + goodIcon('grain'),
            n: `−${Math.ceil(t.warning.below)}`,
            cls: 'v2',
            label: 'Below the floor',
            why: `This leaves your household ${Math.ceil(t.warning.below)} rations short of its floor.`,
          });
      }
      acts.push(
        act(
          { hud: 'swap', what, with: d.id, give: give.good, want: want.good, k, n: m },
          goodIcon(goodKey(give.good)),
          cap(give.good),
          {
            group: `want:${want.good}`,
            groupIcon: () => goodIcon(goodKey(want.good)),
            groupLabel: cap(want.good),
            say: `Offer ${k} ${give.good} for ${m} ${want.good}`,
            recipe: {
              needs: [{ icon: goodIcon(goodKey(give.good)), n: k }],
              gives: [{ icon: goodIcon(goodKey(want.good)), n: m }],
            },
            slider: { tile: i, max: want.n, stops: SWAP_STOPS, of: 'swap' },
          },
        ),
      );
    }
  return { name: p.given, body: '', facts, acts };
}
