// @sys page/terrainmaps: terrain overlays the rules read but no other overlay showed (Kim, 20 Dec 2026): Growing warmth
// ---- growing warmth ----
// Each land tile's growing degree-days of its normal year (w.gdd, world/climate: the degrees above 5 °C summed over the real days of the
// year; its latitude, its height and the open sea). Crop yields are proportional to it (sim/crops warmthOf; Kim, 19 Dec 2026), and a
// broadleaf wood north of the oak line (COVER.oakGdd) grows as pine. Land is tinted in bands of WARMTH.step degree-days on one ramp that
// spans the map's own range (so that the pattern shows on every map; at least WARMTH.span), the band edges at round numbers so that a
// band means the same on every map; the oak line is drawn as a dark line between the tiles on either side of it. Each land tile's label
// is its degree-days, rounded to ten as on the tile's panel. The key gives each band's crop yield against the middle world's (warmthOf).
const WARMTH_RAMP = [
  { at: 0, c: [37, 52, 148] },
  { at: 0.3, c: [65, 182, 196] },
  { at: 0.55, c: [199, 233, 180] },
  { at: 0.8, c: [254, 217, 118] },
  { at: 1, c: [217, 95, 14] },
];
const WARMTH = { step: 25, span: 200, alpha: 0.6, keyRows: 6 };
let wmG = null,
  wmLine = null,
  wmOn = false,
  wmFor = null,
  wmLabels = null;
function drawWarmth() {
  if (!w || !w.gdd || wmFor === w) return;
  wmFor = w;
  if (!wmG) {
    wmG = new PIXI.Graphics();
    wmLine = new PIXI.Graphics();
    L.edwarmth.addChild(wmG, wmLine);
    wmLabels = tileLabels(L.edwarmth);
  }
  wmG.clear();
  wmLine.clear();
  const S = WARMTH.step;
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < w.N; i++) if (!w.water[i]) ((lo = Math.min(lo, w.gdd[i])), (hi = Math.max(hi, w.gdd[i])));
  if (lo > hi) return;
  lo = Math.floor(lo / S) * S;
  hi = Math.max(lo + WARMTH.span, Math.ceil(hi / S) * S);
  const n = Math.round((hi - lo) / S),
    colour = (b) => toHex(rampColour(WARMTH_RAMP, (b + 0.5) / n)),
    band = new Int16Array(w.N).fill(-1);
  for (let i = 0; i < w.N; i++) if (!w.water[i]) band[i] = Math.min(n - 1, Math.floor((w.gdd[i] - lo) / S));
  for (let b = 0; b < n; b++) {
    let any = false;
    for (let i = 0; i < w.N; i++) if (band[i] === b) ((any = true), wmG.poly(hexPoly(i)));
    if (any) wmG.fill({ color: colour(b), alpha: WARMTH.alpha });
  }
  // the oak line: the edges between a land tile below it and a land tile at or above it
  const oak = VB['gen/biomes'].COVER.oakGdd;
  let oakSeen = false;
  for (let i = 0; i < w.N; i++) {
    if (w.water[i] || w.gdd[i] >= oak) continue;
    for (let d = 0; d < 6; d++) {
      const j = w.nb[i * 6 + d];
      if (j >= 0 && !w.water[j] && w.gdd[j] >= oak) ((oakSeen = true), edge(wmLine, i, d));
    }
  }
  if (oakSeen) wmLine.stroke({ width: w.R * 0.12, color: 0x2a1a0c, alpha: 0.85 });
  // the key: at most keyRows rows, from cold to warm, each with the crop yield there against the middle world's
  const C = VB['sim/crops'],
    every = Math.max(1, Math.ceil(n / WARMTH.keyRows)),
    ref = (g) => {
      for (let i = 0; i < w.N; i++) if (w.gdd[i] > 0) return Math.round((100 * g * C.warmthOf(w, i)) / w.gdd[i]);
      return 100;
    },
    rows = [];
  for (let b = 0; b < n; b += every)
    rows.push(bandKeyRow('rock', colour(b), `<b>${lo + b * S}</b> crops ${ref(lo + b * S)}%`, `${lo + b * S}`));
  $('edwarmthKey').innerHTML =
    '<h2 class="menu-label">Growing warmth, °C·d</h2><ul>' +
    rows.join('') +
    (oakSeen
      ? `<li data-word="oak line"><i class="line" style="border-color:#2a1a0c"></i>Oak line, ${oak}: pine to the north</li>`
      : '') +
    '</ul><p>The degrees above 5 °C, summed over a normal year. Crops yield in proportion; 100% is the middle world at sea level. ' +
    'Label: the tile’s degree-days.</p>';
}
function setWarmth(on) {
  wmOn = on;
  L.edwarmth.visible = on;
  if (on) drawWarmth();
  else if (wmLabels) wmLabels.clear();
}
function refreshWarmth() {
  if (wmOn && wmLabels && w && w.gdd)
    wmLabels.lay((i) => (w.water[i] ? '' : String(Math.round(w.gdd[i] / 10) * 10)), 'g');
}
function resetWarmth() {
  wmFor = null;
  if (wmG) (wmG.clear(), wmLine.clear());
  if (wmLabels) wmLabels.clear();
  if (wmOn) drawWarmth();
}
registerOverlay({
  id: 'edwarmth',
  name: 'Growing warmth',
  icon: 'temp',
  group: 'nature',
  set: setWarmth,
  refresh: refreshWarmth,
  reset: resetWarmth,
  layer: L.edwarmth,
  keyEl: $('edwarmthKey'),
});
