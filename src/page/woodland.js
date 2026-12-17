// @sys page/woodland: the Woodland overlay: each wooded tile banded by the trees standing as a share of its full cover, so that felling and regrowth show
// ---- the Woodland overlay (sim/forest): what is left of the woods ----
// A tile that can carry trees (w.treesMax above 0) is tinted by w.trees against w.treesMax, from bare to full cover in six bands, on a
// ramp of its kind (Kim, 17 Dec 2026): broadleaf pale to dark green (YlGn), pine pale to dark blue-green (GnBu); any other tile is
// left as it is. The bands are worked out again at most twice a second and the tiles drawn again
// only when a band has changed; a new world wipes them.
// bandFill and bandKeyRow are shared with page/wildfood: a band's tiles are filled in one batch, its count kept for the key.
const WOOD_COLOUR = [0xffffcc, 0xd9f0a3, 0xaddd8e, 0x78c679, 0x31a354, 0x006837]; // broadleaf, bare to full (YlGn)
const PINE_COLOUR = [0xf7fcf0, 0xccebc5, 0xa8ddb5, 0x7bccc4, 0x2b8cbe, 0x084081]; // pine, bare to full (GnBu)
const WOOD_BANDS = [
  'Bare: no tree standing',
  'Under a quarter standing',
  'A quarter to half',
  'Half to three quarters',
  'Over three quarters',
  'Full cover',
];
const WOOD_MARKS = ['0', '25', '50', '75', '99', '100']; // the bands' marks on the key strip: the share standing, at most
const WOOD_KINDS = [
  { name: 'broadleaf', colours: WOOD_COLOUR },
  { name: 'pine', colours: PINE_COLOUR },
];
const BAND_NONE = 255,
  BAND_ALPHA = 0.62;
let woodG = null,
  woodOn = false,
  woodFor = null,
  woodAt = -1,
  woodBand = null;
// Fill each tile whose band is k in colours[k] (a disc of `disc` tile radii, or the whole hex with none); the tiles counted by band.
function bandFill(g, band, colours, disc) {
  const seen = colours.map(() => 0);
  for (let k = 0; k < colours.length; k++) {
    for (let i = 0; i < band.length; i++)
      if (band[i] === k) {
        if (disc) g.circle(w.hx[i], w.hy[i], w.R * disc);
        else g.poly(hexPoly(i));
        seen[k]++;
      }
    if (seen[k])
      disc
        ? g.fill({ color: colours[k], alpha: 0.9 }).stroke({ width: w.R * 0.08, color: 0x10283c, alpha: 0.8 })
        : g.fill({ color: colours[k], alpha: BAND_ALPHA });
  }
  return seen;
}
// `word`: the colour's short word on the key strip (page/ui2key), set as the row's data-word
const bandKeyRow = (cls, colour, text, word = '') =>
  `<li${word ? ` data-word="${esc(word)}"` : ''}><i class="${cls}" style="background:${hex6(colour)}"></i>${text}</li>`;
// The band of a tile's trees: 0 bare, 5 full, BAND_NONE where no tree grows; a pine tile's band is 6 more (WOOD_KINDS).
function woodBandOf(i) {
  const max = w.treesMax[i];
  if (!(max > 0)) return BAND_NONE;
  const s = w.trees[i] / max,
    b = s <= 0 ? 0 : s >= 1 ? 5 : s < 0.25 ? 1 : s < 0.5 ? 2 : s < 0.75 ? 3 : 4;
  return w.biome[i] === Biomes.B.PINE ? b + WOOD_BANDS.length : b;
}
function drawWoodland() {
  if (!w || !w.treesMax) return;
  const band = new Uint8Array(w.N);
  for (let i = 0; i < w.N; i++) band[i] = woodBandOf(i);
  woodAt = time;
  if (woodFor === w && woodBand && band.every((b, i) => b === woodBand[i])) return;
  if (!woodG) {
    woodG = new PIXI.Graphics();
    L.woodland.addChild(woodG);
  }
  woodG.clear();
  woodFor = w;
  woodBand = band;
  const n = WOOD_BANDS.length,
    seen = bandFill(woodG, band, WOOD_COLOUR.concat(PINE_COLOUR), 0);
  // the key: each kind on the map, with every band of it (a heading row, the strip's group word), the share standing as the mark
  const kinds = WOOD_KINDS.map((K, j) => {
    const of = seen.slice(j * n, j * n + n);
    if (!of.some(Boolean)) return '';
    return (
      `<li data-group="${K.name}"><b>${K.name[0].toUpperCase() + K.name.slice(1)}</b></li>` +
      WOOD_BANDS.map((t, k) =>
        bandKeyRow('rock', K.colours[k], of[k] ? t : `${t} (none now)`).replace(
          '<li>',
          `<li data-mark="${WOOD_MARKS[k]}">`,
        ),
      ).join('')
    );
  });
  $('woodlandKey').innerHTML =
    '<h2 class="menu-label">Trees standing, of full cover</h2><ul>' +
    (kinds.join('') || '<li>No woodland on this map</li>') +
    '</ul><p>The mark: the share of full cover standing, in percent, at most.</p>';
}
function setWoodland(on) {
  woodOn = on;
  L.woodland.visible = on;
  if (on) drawWoodland();
}
// Each frame while the overlay is on: felling and regrowth are looked for at most twice a second.
function refreshWoodland() {
  if (woodOn && time - woodAt >= 0.5) drawWoodland();
}
function resetWoodland() {
  woodFor = null;
  woodBand = null;
  if (woodG) woodG.clear();
  if (woodOn) drawWoodland();
}
registerOverlay({
  id: 'woodland',
  name: 'Woodland',
  icon: 'woodland',
  group: 'nature',
  set: setWoodland,
  refresh: refreshWoodland,
  reset: resetWoodland,
  layer: L.woodland,
  keyEl: $('woodlandKey'),
});
