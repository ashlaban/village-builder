// @sys page/fertility: the Fertility overlay: each farmable tile in one of four bands by its fertility as a field (sim/crops), with a key
// ---- the Fertility overlay (sim/crops): how good a tile is as a field ----
// Each tile a field can be made on is tinted by its band, best to poor (Kim, 30 Dec 2026: few entries, told in words); land no field can
// be made on is left as it is. The value is read from sim/crops, never copied: its soil's GROUND.soil inherent (a wood's times its
// forest type's), more by RIVER.irrigation with a river beside it; the number itself stands in the tile's panel (page/ui2place).
// Fertility changes only with the land (a new world, the editor), so the tiles' kinds are looked at at most twice a second and the
// overlay drawn again only when one changed.
// The bands, best first: from: the least fertility in it (open meadow 1; good and fair begin where a site's soil does, sim/landing
// LANDING.soil); colours far apart on one ramp (viridis), the same on every map.
const FERTILITY_BANDS = [
  { word: 'best', from: 1.05, c: 0xfde725 },
  { word: 'good', from: 0.9, c: 0x4ac16d },
  { word: 'fair', from: 0.7, c: 0x277f8e },
  { word: 'poor', from: 0, c: 0x440154 },
];
const FERTILITY_RAMP = FERTILITY_BANDS.map((b) => b.c).reverse(); // poor to best, for the landing's key (page/ui2site)
const fertilityBand = (v) => FERTILITY_BANDS.findIndex((b) => v >= b.from - 1e-9);
let fertilityG = null,
  fertilityOn = false,
  fertilityFor = null,
  fertilityKind = null,
  fertilityAt = -1;
// A tile's kind as fertility sees it: its biome, its soil and whether a river waters it, or 255 where no field can be made.
function fertilityKinds() {
  const C = VB['sim/crops'],
    kind = new Uint8Array(w.N);
  for (let i = 0; i < w.N; i++)
    kind[i] = C.farmable(w, i) ? (w.biome[i] * 8 + w.soil[i]) * 2 + (C.byRiver(w, i) ? 1 : 0) : 255;
  return kind;
}
// What gives a band, in words: its kinds of ground, then those that need a river beside them. A kind that is in the band dry is not named
// again with a river, nor a wood on stones where the same wood without them is there.
function fertilityWords(kinds) {
  const STONY = VB['world/terrain'].SOIL.STONY,
    wood = VB['sim/crops'].GROUND.wood,
    of = (wet) => {
      const ks = [...kinds].filter((k) => (k & 1) === wet).sort((a, b) => a - b),
        name = (k) => Biomes.BIOMES[k >> 4].name.toLowerCase(),
        stony = (k) => wood[k >> 4] && ((k >> 1) & 7) === STONY,
        plain = new Set(ks.filter((k) => !stony(k)).map(name));
      return [...new Set(ks.map((k) => (stony(k) && !plain.has(name(k)) ? 'stony ' : '') + name(k)))];
    },
    dry = of(0),
    wet = of(1).filter((n) => !dry.includes(n) && !dry.includes(n.replace(/^stony /, '')));
  return cap(
    [dry.join(', '), wet.length ? `${wet.join(', ').replace(/, ([^,]*)$/, ' or $1')} by a river` : '']
      .filter(Boolean)
      .join('; '),
  );
}
const fertilityNumber = (v) => Math.round(v * 100); // as the plan's tile line gives it: open meadow is 100
function drawFertility() {
  if (!w) return;
  const kind = fertilityKinds();
  fertilityAt = time;
  if (fertilityFor === w && fertilityKind && kind.every((k, i) => k === fertilityKind[i])) return;
  if (!fertilityG) {
    fertilityG = new PIXI.Graphics();
    L.fertility.addChild(fertilityG);
  }
  const C = VB['sim/crops'],
    g = fertilityG,
    bands = FERTILITY_BANDS.map((b) => ({ ...b, tiles: [], kinds: new Set() }));
  fertilityFor = w;
  fertilityKind = kind;
  g.clear();
  for (let i = 0; i < w.N; i++) {
    if (kind[i] === 255) continue;
    const b = bands[fertilityBand(C.fertility(w, i))];
    b.tiles.push(i);
    b.kinds.add(kind[i]);
  }
  const shown = bands.filter((b) => b.tiles.length);
  for (const b of shown) {
    for (const i of b.tiles) g.poly(hexPoly(i));
    g.fill({ color: b.c, alpha: 0.62 });
  }
  // the key: the bands present, best first, each with the ground that gives it; last, at the right of the strip (Kim, 17 Dec 2026), the
  // land no field can be made on, left uncoloured
  const unfarmed = Biomes.BIOMES.filter((b, k) => !b.water && !C.FIELD_BIOMES.includes(k)).map((b) =>
    b.name.toLowerCase(),
  );
  $('fertilityKey').innerHTML = shown.length
    ? '<ul>' +
      shown
        .map((b) => bandKeyRow('rock', b.c, `<span><b>${cap(b.word)}</b> ${fertilityWords(b.kinds)}</span>`, b.word))
        .join('') +
      '<li data-word="no field"><i class="rock" style="background:transparent;border-style:dashed"></i>' +
      `<span><b>No field</b> ${cap(['river', ...unfarmed].join(', '))}</span></li></ul>`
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
  fertilityKind = null;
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
});
