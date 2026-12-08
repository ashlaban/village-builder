// @sys page/gathering: a gathering while it is on (VB-1032): its mark on the map, a sign of its kind over the spot where its people stand,
// and its card, opened by the mark: what it is, for whom, until when, and who is there, each portrait with what it is to the played pawn
// ======== gatherings ========
// The page's own state, never saved: the occasion whose card is open (selOcc, an id of st.occasions, or -1), the selection as it was when
// the card opened (occKey: another selection closes it), and a mark an occasion that is on (occMarks).
let selOcc = -1,
  occKey = '';
const occMarks = new Map(),
  occLayer = new PIXI.Container();
L.hover.addChild(occLayer);
const OCC_WORDS = {
  meeting: 'The village meeting',
  rite: 'The rite',
  wedding: 'A wedding',
  funeral: 'A funeral ale',
  harvest: 'A harvest home',
  ale: 'An ale evening',
  call: 'A call at a farm',
  gathering: 'The gathering',
};
const OCC_R = 11, // the mark's radius on screen, in pixels
  OCC_LIFT = 30; // and how far over the spot it floats, in map units: over the heads
const occOn = () => (st ? st.occasions.filter((o) => st.t >= o.start && st.t < o.end) : []);
const occScale = () => 1 / Math.max(cam.z, 0.35); // the same size on screen down to a far view, then smaller with the map
const occSelection = () => `${selPawn}|${selVillage}|${selFarm}|${sel}`;
// One mark: a pale disc, ringed in gold while its card is open, and on it the occasion's icon, the interface's own (page/cardicons), drawn
// by PixiJS from the same path.
function makeOccMark(kind) {
  const c = new PIXI.Container(),
    disc = new PIXI.Graphics(),
    glyph = new PIXI.Graphics();
  if (typeof glyph.svg === 'function') {
    const ink = ' fill="none" stroke="#2c201c" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"';
    glyph.svg(`<svg viewBox="0 0 24 24">${OCCASION_PATHS[kind].replace(/<(path|circle)/g, `<$1${ink}`)}</svg>`);
  }
  glyph.scale.set((OCC_R * 1.35) / 24);
  glyph.position.set(-OCC_R * 0.675, -OCC_R * 0.675);
  c.addChild(disc);
  c.addChild(glyph);
  occLayer.addChild(c);
  return { c, disc, sel: null };
}
// Each frame (page/animate): a mark for each occasion that is on, where its people stand; the marks of those over are taken away.
function drawGatherings(show) {
  const on = show ? occOn() : [],
    k = occScale();
  drawGreenLoads(on);
  const marked = UI2 ? [] : on; // the new interface marks a gathering with a pin of its own (page/ui2occ)
  for (const [id, m] of occMarks)
    if (!marked.some((o) => o.id === id)) {
      m.c.destroy({ children: true });
      occMarks.delete(id);
    }
  for (const o of marked) {
    let m = occMarks.get(o.id);
    if (!m) occMarks.set(o.id, (m = makeOccMark(o.kind)));
    m.c.position.set(o.x, o.y - OCC_LIFT - OCC_R * k);
    m.c.scale.set(k);
    const picked = o.id === selOcc;
    if (m.sel !== picked) {
      m.sel = picked;
      m.disc
        .clear()
        .circle(0, 0, OCC_R)
        .fill({ color: 0xfbf6e6 })
        .stroke({ width: picked ? 2.6 : 1.4, color: picked ? 0xf2c14e : 0x2c201c });
    }
  }
}
// The loads set out on the host's green for a gathering's days (VB-303; design.md, The gathering, What the player sees): the load of each
// dealer there (sim/fair's pawn.load), set down in a ring about the spot where its people stand, a lump for each good it holds (a sack of
// grain, a barrel, a bundle of hides or of fish, a bloom of iron). One Graphics, kept across a new world as moveG is (page/settlement's
// buildFarms), redrawn only when what is set out changes; the key is read from st.fair.loads, the dealers, not from every agent.
// Animals led to the fair are drawn when the fair leads them (VB-1478).
const greenG = new PIXI.Graphics(),
  LUMP_INK = { width: 0.7, color: 0x2c201c, join: 'round' },
  LUMP_FILL = { sack: 0xd9c79c, barrel: 0x8a5a36, hide: 0x9a6a46, lot: 0xb8a27a, bloom: 0x55504c };
let greenKey = '';
function drawGreenLoads(on) {
  const loads = st.fair ? st.fair.loads : [],
    here = (o, id) => {
      const a = st.agents[id];
      return a && a.occasion === o.id && !a.path && st.pawns[id].alive && st.pawns[id].load;
    };
  let key = '';
  for (const o of on)
    if (o.kind === 'gathering')
      for (const id of loads)
        if (here(o, id)) {
          key += `${o.id}:${id}`;
          for (const x of st.pawns[id].load.lots) if (x.n > 0) key += x.good[0] + x.good.length;
          key += ';';
        }
  if (key === greenKey) return;
  const Goods = VB['sim/goods'],
    sets = [];
  for (const o of on) {
    if (o.kind !== 'gathering') continue;
    const ids = loads.filter((id) => here(o, id));
    if (ids.length) sets.push({ o, ids });
  }
  const goodsOf = (id) => [...new Set(st.pawns[id].load.lots.filter((x) => x.n > 0).map((x) => x.good))];
  greenKey = key;
  greenG.clear();
  let low = 0;
  for (const { o, ids } of sets)
    ids.forEach((id, k) => {
      const ring = 22 + 9 * Math.floor(k / 12),
        a = ((k % 12) / 12) * Math.PI * 2 + Math.floor(k / 12) * 0.26,
        x = o.x + Math.cos(a) * ring,
        y = o.y + Math.sin(a) * ring * 0.55;
      low = Math.max(low, y);
      goodsOf(id)
        .slice(0, 3)
        .forEach((g, j) => {
          const lump = Goods.goodOf(g).lump,
            lx = x - 4 + j * 4,
            ly = y - j * 0.6,
            fill = LUMP_FILL[lump] || LUMP_FILL.lot;
          if (lump === 'sack')
            greenG
              .ellipse(lx, ly - 2.6, 2.6, 3)
              .fill(fill)
              .stroke(LUMP_INK);
          else if (lump === 'barrel')
            greenG
              .roundRect(lx - 2.2, ly - 5, 4.4, 5, 1)
              .fill(fill)
              .stroke(LUMP_INK);
          else
            greenG
              .roundRect(lx - 3, ly - 2.4, 6, 2.4, 0.8)
              .fill(fill)
              .stroke(LUMP_INK);
        });
    });
  greenG.zIndex = low + 1;
}
// The occasion whose mark is at map point (x, y), or -1.
function gatheringAt(x, y) {
  const k = occScale(),
    r = (OCC_R + 3) * k;
  for (const o of occOn()) if (Math.hypot(x - o.x, y - (o.y - OCC_LIFT - OCC_R * k)) <= r) return o.id;
  return -1;
}
function selectGathering(id) {
  selectionPinned = true;
  openPanel('tile');
  selPawn = -1;
  selVillage = -1;
  selFarm = -1;
  sel = -1;
  hoverDirty = true;
  selOcc = id;
  occKey = occSelection();
  showGathering();
}
// Is a gathering's card the one open: until something else is selected, or the gathering is over (the card then closes).
function gatheringShown() {
  if (selOcc < 0) return false;
  if (occSelection() !== occKey) {
    selOcc = -1;
    return false;
  }
  if (!st.occasions.some((o) => o.id === selOcc)) {
    selOcc = -1;
    if (activePanel === 'tile') openPanel(null);
    return false;
  }
  return true;
}
// The card: the occasion in words, where and until when, and who is there and who is on the way, as chips; with a pawn played, each
// portrait carries what that one is to it (VB-1026).
function showGathering() {
  const o = st.occasions.find((x) => x.id === selOcc);
  if (!o) return;
  const me = played(),
    name = (id) => Sim.fullName(st.pawns[id]),
    place = o.farm !== null && o.farm !== undefined ? st.farmsteads[o.farm] : null,
    v = st.villages[o.village];
  const set = st.agents.filter((a) => a.occasion === o.id && st.pawns[a.id].died === null),
    there = set.filter((a) => !a.path).map((a) => a.id),
    coming = set.filter((a) => a.path).map((a) => a.id);
  const chips = (ids) => ids.map((id) => pawnChip(id, '', me)).join('');
  const what =
    o.kind === 'wedding'
      ? `For ${o.for.map(name).join(' and ')}`
      : o.kind === 'funeral'
        ? `For ${o.for.map(name).join(' and ')}, who died`
        : o.kind === 'harvest'
          ? `Held by ${name(o.for[0])}`
          : o.kind === 'ale' && o.for.length
            ? `Opened by ${name(o.for[0])}`
            : '';
  card(
    OCC_WORDS[o.kind],
    [
      what,
      `${place ? `At ${place.name}` : `On the green of ${v.name}`}, until ${clockOf(o.end)}`,
      `${there.length} there${coming.length ? `, ${coming.length} on the way` : ''}`,
    ].filter(Boolean),
    '',
    {
      badge: `<span class="occ-badge">${occasionIcon(o.kind)}</span>`,
      links: (place ? farmChip(place) : '') + villageChip(v),
      list:
        (there.length ? `<h3>There</h3><div class="links">${chips(there)}</div>` : '') +
        (coming.length ? `<h3>On the way</h3><div class="links">${chips(coming)}</div>` : ''),
    },
  );
}
