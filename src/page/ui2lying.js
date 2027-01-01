// @sys page/ui2lying: the played household's things lying on the ground, a small red triangle over each tile of them (Kim, 30 Dec 2026)
// What of household hh's lies out (sim/lying), by tile: its loads there, the largest first. Any season, whether or not work to fetch it is
// planned: a load felled and not yet carried, a cart left standing, goods put down on the road or at another farm. What spoils or presses
// has its alert beside this (page/ui2conds `lying`); the triangle says only where things are.
const LYING_LEAST = 1e-6; // a rounding's leftover is no load (sim/lying DUST)
function lyingTiles(hh) {
  const by = new Map();
  for (const l of VB['sim/lying'].ownedPiles(st, { type: 'household', id: hh.id }) || [])
    if (l.n > LYING_LEAST) by.set(l.tile, [...(by.get(l.tile) || []), l]);
  for (const list of by.values()) list.sort((a, b) => b.n - a.n);
  return by;
}
// What lies there in words, each thing named once.
const lyingWords = (list) => `Yours, lying here: ${[...new Set(list.map(VB['sim/lying'].whatOf))].join(', ')}`;
// What was set down a moment ago and is soon taken up again (a cart left for an hour) only flashed at 10x (Kim, 1 Jan 2027): a tile has its
// triangle once its things have lain for twice SEEN_S seconds of play at the speed now (page/input; at 10x 30 hours, so a cart left
// overnight has none), and then until they are gone. Paused, all have; and so has what lay there when this was first asked of the run,
// or of another household.
/** @type {{st: any, hh: number, at: Map<number, number>}} */
let lyingSeen = { st: null, hh: -1, at: new Map() }; // by tile, when its things were first seen; -Infinity once it has its triangle
function lyingShown(hh) {
  const by = lyingTiles(hh),
    fresh = lyingSeen.st !== st || lyingSeen.hh !== hh.id;
  if (fresh) lyingSeen = { st, hh: hh.id, at: new Map() };
  const { at } = lyingSeen;
  for (const tile of at.keys()) if (!by.has(tile)) at.delete(tile);
  for (const tile of by.keys()) {
    if (!at.has(tile)) at.set(tile, fresh ? -Infinity : st.t);
    if (seenLong((st.t - at.get(tile)) / 2)) at.set(tile, -Infinity);
    else by.delete(tile);
  }
  return by;
}
// For the marks' key (page/ui2land landMarks): what the triangles show.
const lyingKey = (hh) =>
  [...lyingShown(hh)].map(([i, list]) => `${i}@${list[0].x},${list[0].y}:${lyingWords(list)}`).join(';');
// The marks: one a tile, over its largest pile, so that it stands clear of the round pin on the tile's middle. None on the tile open now, nor on
// `but` (the landing, which has its own pin). A tap opens the tile with its words.
const LYING_LIFT = 17; // how far over a pile's foot the triangle's middle stands, on the landscape
function lyingPins(hh, but) {
  return [...lyingShown(hh)]
    .filter(([tile]) => tile !== ui.at && tile !== but)
    .map(([tile, list]) => ({
      id: `lying${tile}`,
      tile,
      off: [(list[0].x - w.hx[tile]) * U2_PANEL_Z, (list[0].y - LYING_LIFT - w.hy[tile]) * U2_PANEL_Z],
      cls: 'u2-round u2-lying',
      html: '<svg viewBox="0 0 20 18" aria-hidden="true"><path d="M2.5 2.5h15L10 15.5z"/></svg>',
      says: true,
      why: `${lyingWords(list)}.`,
      note: { icon: actIcon('sack'), name: lyingWords(list), n: '', press: 0 },
    }));
}
