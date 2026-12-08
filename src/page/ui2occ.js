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
// The dealers at the fair the played pawn may deal with: a thin list, each one's portrait, name and the goods of its load
function occDealers(sides) {
  return `<ul class="u2-alist u2-adeal">${sides.dealers
    .map(
      (d) =>
        `<li data-hud="faceof" data-pawn="${d.id}"><img class="u2-aface" src="${faceOf(d.id)}" alt="">` +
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
