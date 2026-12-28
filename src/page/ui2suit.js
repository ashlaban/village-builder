// @sys page/ui2suit: how well each hex suits the building being placed (Kim, 28 Dec 2026), shaded and labelled on the hexes that take it
// ======== the suitability of a new hex ========
// What is built on a new hex shows on the map how good each hex is for it before one is tapped. A farm reads the House sites overlay
// (page/sitescore, turned on by torpLens). A church, a green and a mill read the walk to them: the hours one of the people they serve goes
// on foot, a church's as the game itself weighs its site (sim/works walksTo), a green's and a mill's from the houses of the village. A
// bridge reads the walking it saves the village in a year. One ramp for all, the overlay's, poor to good among the hexes in view; the
// hex's label is the number the shade reads, and the card of a tapped hex says it in words. A great house's few hexes say on the card
// whose land they are (page/ui2court): their worth is what is lost with them, not a number.
const SUIT_WALK = ['green', 'mill', 'windmill', 'chapel', 'church/small', 'church'];
const suitOf = (what) => (what === 'bridge' ? 'saves' : SUIT_WALK.includes(what) ? 'walk' : null);
// The numbers read so far, kept for the game day: hex to hours, null for a hex nobody can walk to
const suitMemo = { key: '', at: new Map(), saves: (i) => /** @type {any} */ (i) };
function suitRead(what, tiles) {
  const { f } = playedHouse(),
    v = st.villages[f.village],
    W = VB['sim/works'],
    key = `${u2Epoch}|${what}|${f.village}|${Math.floor(st.t / Sim.DAY)}`;
  if (suitMemo.key !== key)
    Object.assign(suitMemo, { key, at: new Map(), saves: what === 'bridge' ? W.savingOf(st, v) : null });
  const { at } = suitMemo,
    ask = [...tiles].filter((i) => !at.has(i));
  if (!ask.length) return at;
  if (what === 'bridge') for (const i of ask) at.set(i, suitMemo.saves(i));
  else {
    const walks = W.isChurch(what) ? W.walksTo(st, v.id, what, ask) : suitFromHouses(v, ask);
    ask.forEach((i, k) => at.set(i, walks[k]));
  }
  return at;
}
// The hours on foot to each of `tiles` from the houses of village v, on average
function suitFromHouses(v, tiles) {
  const { SPEED } = VB['sim/rules'],
    far = 4 * SPEED,
    houses = v.farmsteads.map((id) => st.farmsteads[id]).filter((x) => x.household !== null),
    sum = tiles.map(() => 0);
  for (const x of houses)
    VB['sim/routes'].reachCosts(w, x.house, far, tiles).forEach((c, k) => (sum[k] += (c ?? far) / SPEED));
  return sum.map((s) => s / Math.max(1, houses.length));
}
const suitNum = (h) => `${h < 9.5 ? (Math.round(h * 10) / 10).toString() : Math.round(h)}h`;
// Hexes `tiles` shaded for `what`, and labelled (suitMarks); false where nothing of the kind is read for it
let suitOn = null; // what is shaded: {what, tiles, at}
function suitShade(what, tiles) {
  const as = tiles && tiles.size > 1 ? suitOf(what) : null, // one hex alone, a church's that is built up, is no choice
    was = suitOn && suitOn.tiles;
  suitOn = as ? { what, tiles, at: suitRead(what, tiles) } : null;
  if (was !== (as ? tiles : null)) redraw('marks');
  if (!as) return false;
  const { at } = suitOn,
    worth = (i) => (as === 'saves' ? (at.get(i) ?? 0) : -(at.get(i) ?? 0)),
    all = [...tiles].map(worth),
    lo = Math.min(...all),
    hi = Math.max(...all),
    top = HSSITE_RAMP.length - 1,
    bands = HSSITE_RAMP.map(() => []);
  for (const i of tiles)
    bands[hi > lo ? Math.round(((worth(i) - lo) / (hi - lo)) * top) : as === 'saves' && !hi ? 0 : top].push(i);
  bands.forEach((those, k) => {
    if (!those.length) return;
    for (const i of those) placeG.poly(hexPoly(i, 0.86));
    placeG.fill({ color: HSSITE_RAMP[k], alpha: 0.6 });
  });
  return true;
}
// The labels, as marks on the land (page/ui2land landMarks): each hex's number
const suitMarks = () =>
  suitOn && ui.place
    ? [...suitOn.tiles].map((tile) => ({
        id: `suit${tile}`,
        tile,
        cls: 'u2-ylab',
        html: `<span class="suit">${actIcon('walk')}${suitOn.what === 'bridge' && suitOn.at.get(tile) ? '−' : ''}${suitNum(suitOn.at.get(tile) ?? 0)}</span>`,
      }))
    : [];
// Hex i for `what`, as a fact of its card
function suitFact(what, i) {
  const h = suitRead(what, [i]).get(i) ?? 0,
    church = VB['sim/works'].isChurch(what);
  return {
    k: 'swalk',
    icon: actIcon('walk'),
    n: suitNum(h),
    label: `${suitNum(h)} on foot to it`,
    why: `${church ? 'The people it serves walk' : 'The farms of the village walk'} about ${suitNum(h)} to it, on average. Shorter is better.`,
  };
}
