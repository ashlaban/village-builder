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
// For the marks' key (page/ui2land landMarks): what the triangles show.
const lyingKey = (hh) =>
  [...lyingTiles(hh)].map(([i, list]) => `${i}@${list[0].x},${list[0].y}:${lyingWords(list)}`).join(';');
// The marks: one a tile, over its largest pile, so that it stands clear of the round pin on the tile's middle. None on the tile open now, nor on
// `but` (the landing, which has its own pin). A tap opens the tile with its words.
const LYING_LIFT = 17; // how far over a pile's foot the triangle's middle stands, on the landscape
function lyingPins(hh, but) {
  return [...lyingTiles(hh)]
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
