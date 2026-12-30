// @sys page/fertility: the Fertility overlay: each farmable tile in one of six bands by the people a field of the crop chosen there feeds (sim/carry)
// ---- the Fertility overlay: how good a tile is as a field ----
// Each tile a field can be made on is tinted by the grown people a field of one crop on it feeds the year round (Kim, 30 Dec 2026: few entries,
// said in what the game counts), in an ordinary year with its seed kept back: sim/carry's reckoning, never copied, by the tile's soil, its
// wood, a river beside it, its wetness and its summers' warmth. Land no field can be made on is left as it is. It changes only with the
// land (a new world, the editor), so the tiles are looked at at most twice a second and the overlay drawn again only when one changed.
// The bands, best first: from: the fewest people fed in it; mark: on the key strip. Good
// land runs down one ramp (viridis); at the foot, apart from it (Kim, 30 Dec 2026), near black where a field only breaks even and red where
// it costs more seed than it gives.
const FERTILITY_BANDS = [
  { word: 'best', from: 2, mark: '2+', says: 'feeds 2 or more', c: 0xfde725 },
  { word: 'good', from: 1.5, mark: '1½', says: 'feeds 1½ to 2', c: 0x4ac16d },
  { word: 'fair', from: 1, mark: '1', says: 'feeds 1 to 1½', c: 0x277f8e },
  { word: 'poor', from: 0.25, mark: '<1', says: 'feeds less than 1', c: 0x6a4bb0 },
  { word: 'break even', from: 0, mark: '0', says: 'gives little but its seed back', c: 0x17101f },
  { word: 'loss', from: -Infinity, mark: '<0', says: 'costs more seed than it gives', c: 0xc0392b },
];
const FERTILITY_RAMP = FERTILITY_BANDS.map((b) => b.c).reverse(); // worst to best, for the landing's key (page/ui2site)
const NO_FIELD = 255;
// the crops shown, one at a time, chosen on the key strip (Kim, 30 Dec 2026): every crop that is sown
const FERTILITY_CROPS = Object.keys(VB['sim/crops'].CROPS).filter((k) => !VB['sim/crops'].CROPS[k].fallow);
let fertilityCrop = 'barley';
let fertilityG = null,
  fertilityOn = false,
  fertilityFor = null,
  fertilityOf = '', // the crop drawn
  fertilityBands = null, // per tile, its band, or NO_FIELD
  fertilityAt = -1;
// the grown people a field of the crop chosen feeds on tile i
const tileFeeds = (i) => VB['sim/carry'].feeds(VB['sim/carry'].landOf(w, i, fertilityCrop), fertilityCrop);
// the tile's panel and the soil's key: the people fed, or whose food a field there costs
const feedsText = (n) => (n > -0.05 ? `feeds ${Math.abs(n).toFixed(1)}` : `costs ${(-n).toFixed(1)}`);
function drawFertility() {
  if (!w) return;
  const C = VB['sim/crops'],
    band = new Uint8Array(w.N);
  for (let i = 0; i < w.N; i++) {
    if (!C.farmable(w, i)) band[i] = NO_FIELD;
    else {
      const n = tileFeeds(i);
      band[i] = FERTILITY_BANDS.findIndex((b) => n >= b.from);
    }
  }
  fertilityAt = time;
  if (
    fertilityFor === w &&
    fertilityOf === fertilityCrop &&
    fertilityBands &&
    band.every((k, i) => k === fertilityBands[i])
  )
    return;
  if (!fertilityG) {
    fertilityG = new PIXI.Graphics();
    L.fertility.addChild(fertilityG);
  }
  fertilityFor = w;
  fertilityOf = fertilityCrop;
  fertilityBands = band;
  fertilityG.clear();
  const rows = [];
  FERTILITY_BANDS.forEach((b, k) => {
    if (!band.includes(k)) return;
    for (let i = 0; i < w.N; i++) if (band[i] === k) fertilityG.poly(hexPoly(i));
    fertilityG.fill({ color: b.c, alpha: 0.62 });
    rows.push(
      `<li data-mark="${esc(b.mark)}"><i class="rock" style="background:${hex6(b.c)}"></i>` +
        `<span><b>${cap(b.word)}</b> ${b.says}</span></li>`,
    );
  });
  // the key: the bands present, best first; last, at the right of the strip (Kim, 17 Dec 2026), the land no field can be made on,
  // left uncoloured
  const unfarmed = Biomes.BIOMES.filter((b, k) => !b.water && !C.FIELD_BIOMES.includes(k)).map((b) =>
    b.name.toLowerCase(),
  );
  $('fertilityKey').innerHTML = rows.length
    ? `<h2 class="menu-label">Grown people a field of ${fertilityCrop} feeds</h2><ul>` +
      rows.join('') +
      '<li data-word="no field"><i class="rock" style="background:transparent;border-style:dashed"></i>' +
      `<span><b>No field</b> ${['river', ...unfarmed].join(', ')}</span></li></ul>` +
      '<p>All year, in an ordinary year, the seed kept back. A child eats half as much.</p>'
    : '<p>No land on this map can be farmed.</p>';
}
function setFertility(on) {
  fertilityOn = on;
  L.fertility.visible = on;
  if (on) drawFertility();
}
// Each frame while the overlay is on: an edited tile is looked for at most twice a second.
function refreshFertility() {
  if (fertilityOn && time - fertilityAt >= 0.5) drawFertility();
}
// A new world: the old one's fertility is wiped, and drawn anew if the overlay is on.
function resetFertility() {
  fertilityFor = null;
  fertilityBands = null;
  if (fertilityG) fertilityG.clear();
  if (fertilityOn) drawFertility();
}
registerOverlay({
  id: 'fertility',
  name: 'Fertility',
  icon: 'fertility',
  group: 'nature',
  set: setFertility,
  refresh: refreshFertility,
  reset: resetFertility,
  layer: L.fertility,
  keyEl: $('fertilityKey'),
  // the choice on the key strip (page/ui2key): what it is of, its icons, the one on
  picks: {
    name: 'The crop',
    list: () => FERTILITY_CROPS.map((k) => ({ k, name: cap(k), icon: u2CropIcon(k) })),
    on: () => fertilityCrop,
    pick: (k) => {
      fertilityCrop = k;
      drawFertility();
    },
  },
});
