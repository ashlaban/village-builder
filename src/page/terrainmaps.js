// @sys page/terrainmaps: terrain overlays the rules read but no other overlay showed (Kim, 20 Dec 2026): Growing warmth, Soil, Winter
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
    wmLabels.lay({ value: (i) => (w.water[i] ? null : w.gdd[i]), label: (x) => String(Math.round(x / 10) * 10) }, 'g');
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

// ---- soil ----
// Each land tile's soil (w.soil, world/terrain SOIL: laid by the generator and the editor's brush), in one categorical colour per kind,
// each patch named once as on the Biomes overlay (page/biomemap tilePatches). The soil decides a field's inherent fertility (sim/crops
// GROUND.soil; sand and bare rock are not farmed) and how hard the ground is to cross (sim/walking TERRAIN.soil), which the key gives
// beside each kind's share of the land.
const SOIL_MAP = [
  // code: its key in world/terrain SOIL; its name is the tile panel's (page/ui2place SOIL_NAMES)
  { code: 'TILL', c: 0xb8860b },
  { code: 'STONY', c: 0x8c8c8c },
  { code: 'SAND', c: 0xf1e3a0 },
  { code: 'PEAT', c: 0x5b3a29 },
  { code: 'ROCK', c: 0x4a4a52 },
  { code: 'LEACHED', c: 0xc9a3c9 },
];
const SOIL_ALPHA = 0.7;
let slG = null,
  slOn = false,
  slFor = null,
  slSig = 0,
  slPatches = [],
  slAt = -1;
function soilSig(wd) {
  let h = 0;
  for (let i = 0; i < wd.N; i++) h = (h * 31 + wd.soil[i] + 1) | 0;
  return h;
}
function drawSoil() {
  if (!w || !w.soil) return;
  const sig = soilSig(w);
  if (slFor === w && sig === slSig) return;
  slFor = w;
  slSig = sig;
  if (!slG) {
    slG = new PIXI.Graphics();
    L.edsoil.addChild(slG);
  }
  slG.clear();
  for (const p of slPatches) p.t.destroy();
  const SOIL = VB['world/terrain'].SOIL,
    byCode = new Map(SOIL_MAP.map(({ code, c }) => [SOIL[code], { name: SOIL_NAMES[SOIL[code]], c, n: 0 }])),
    kindOf = (i) => (!w.water[i] && byCode.has(w.soil[i]) ? w.soil[i] : -1);
  let land = 0;
  for (let i = 0; i < w.N; i++) {
    if (w.water[i]) continue;
    land++;
    const s = byCode.get(w.soil[i]);
    if (s) s.n++;
  }
  for (const [code, s] of byCode) {
    if (!s.n) continue;
    for (let i = 0; i < w.N; i++) if (kindOf(i) === code) slG.poly(hexPoly(i));
    slG.fill({ color: s.c, alpha: SOIL_ALPHA });
  }
  slPatches = patchLabels(L.edsoil, tilePatches(w, kindOf), (code) => byCode.get(code).name);
  const C = VB['sim/crops'],
    walk = VB['sim/walking'].TERRAIN.soil,
    pct = (k) => (k / land < 0.1 ? ((100 * k) / land).toFixed(1) : Math.round((100 * k) / land)) + '%';
  $('edsoilKey').innerHTML =
    '<h2 class="menu-label">Soil on the map</h2><ul>' +
    [...byCode]
      .filter(([, s]) => s.n)
      .map(([code, s]) => {
        const g = C.GROUND.soil[code],
          field = g ? feedsText(VB['sim/carry'].feeds(g.inherent)) : 'not farmed',
          step = walk[code] !== undefined && walk[code] !== 1 ? `, walk ×${walk[code]}` : '';
        return bandKeyRow('rock', s.c, `${s.name} <b>${pct(s.n)}</b> ${field}${step}`, s.name.toLowerCase());
      })
      .join('') +
    '</ul><p>The ground under the plants. Feeds: the grown people a barley field on it feeds all year, on dry ' +
    'open land. Walk: how much slower it is to cross.</p>';
}
function setSoil(on) {
  slOn = on;
  L.edsoil.visible = on;
  if (on) drawSoil();
}
// Each frame while on: the names sized for the screen; the soil looked at again twice a second, so that what the brush paints shows.
function refreshSoil() {
  if (!slOn) return;
  if (time - slAt >= 0.5) {
    slAt = time;
    drawSoil();
  }
  refreshPatchLabels(slPatches);
}
function resetSoil() {
  slFor = null;
  slSig = 0;
  if (slG) slG.clear();
  for (const p of slPatches) p.t.destroy();
  slPatches = [];
  if (slOn) drawSoil();
}
registerOverlay({
  id: 'edsoil',
  name: 'Soil',
  icon: 'ground',
  group: 'nature',
  set: setSoil,
  refresh: refreshSoil,
  reset: resetSoil,
  layer: L.edsoil,
  keyEl: $('edsoilKey'),
});

// ---- winter ----
// What a normal winter (warmth 0) does to each tile, by its own dates (sim/climate tileDates: its curve, and for the sea its depth, the
// wind and the open water the wind runs over; Kim, 19 Dec 2026). The land is tinted by how many days snow lies (frost to thaw), in
// regions of whole game weeks; the water by what its ice does: a lake's ice bears, the sea's ice bears, the sea shuts to boats but its
// ice never bears, or it stays open (left untinted). Each region is named once, as on the Biomes overlay (Kim, 20 Dec 2026: "with
// regions labelled"). Each tile's label is its days of it: snow lying, ice bearing, or shut to boats, with the winter icon. A run's own
// winter is milder or harder than the normal one (sim/weather's warmth); the overlay shows the normal, what people expect.
const WINTER_WATER = {
  // kind: [name, colour]
  1: ['Shuts to boats', 0x9ecae1],
  2: ['Sea ice bears', 0x3182bd],
  3: ['Lake ice bears', 0x1b9e77],
};
const WINTER_LAND_RAMP = [
  { at: 0, c: [255, 237, 160] },
  { at: 0.33, c: [161, 217, 155] },
  { at: 0.66, c: [107, 174, 214] },
  { at: 1, c: [84, 39, 143] },
];
const WINTER = { alpha: 0.7, week: 4, landKind: 100 };
let wnG = null,
  wnOn = false,
  wnFor = null,
  wnDays = null,
  wnPatches = [],
  wnLabels = null;
// Each tile's winter: [kind, days] (kind 0 open water or no winter; WINTER_WATER's on the water; on land, landKind plus its whole game
// weeks of snow, or landKind with no snow), from the normal winter's dates.
function winterKinds(wd) {
  const Cl = VB['sim/climate'],
    td = Cl.tileDates(wd, 0),
    D = (x) => Cl.DATES.indexOf(x),
    NO = 255,
    kind = new Int16Array(wd.N),
    days = new Uint8Array(wd.N);
  for (let i = 0; i < wd.N; i++) {
    const at = (x) => td.dates[6 * i + D(x)],
      span = (a, b) => (at(a) === NO ? 0 : Math.max(0, (at(b) === NO ? 48 : at(b)) - at(a)));
    if (!wd.water[i]) {
      days[i] = span('frost', 'thaw');
      kind[i] = WINTER.landKind + Math.round(days[i] / WINTER.week);
    } else if (!wd.ocean[i]) {
      days[i] = span('lakeBears', 'thaw');
      kind[i] = days[i] ? 3 : 0;
    } else if (at('soundBears') !== NO) ((days[i] = span('soundBears', 'thaw')), (kind[i] = 2));
    else if (at('soundShut') !== NO) ((days[i] = span('soundShut', 'open')), (kind[i] = 1));
  }
  return { kind, days };
}
const winterName = (k) =>
  k >= WINTER.landKind
    ? k === WINTER.landKind
      ? 'No snow'
      : `Snow ${k - WINTER.landKind} week${k - WINTER.landKind > 1 ? 's' : ''}`
    : WINTER_WATER[k][0];
function drawWinter() {
  if (!w || wnFor === w) return;
  wnFor = w;
  if (!wnG) {
    wnG = new PIXI.Graphics();
    L.edwinter.addChild(wnG);
    wnLabels = tileLabels(L.edwinter);
  }
  wnG.clear();
  for (const p of wnPatches) p.t.destroy();
  const { kind, days } = winterKinds(w);
  wnDays = days;
  const n = new Map();
  for (let i = 0; i < w.N; i++) if (kind[i]) n.set(kind[i], (n.get(kind[i]) || 0) + 1);
  const weeks = [...n.keys()].filter((k) => k >= WINTER.landKind).map((k) => k - WINTER.landKind),
    few = Math.min(...weeks),
    span = Math.max(1, Math.max(...weeks) - few),
    // the land's ramp spans the weeks of snow this map has, so that its regions stand apart
    colour = (k) =>
      k >= WINTER.landKind
        ? toHex(rampColour(WINTER_LAND_RAMP, (k - WINTER.landKind - few) / span))
        : WINTER_WATER[k][1],
    order = [...n.keys()].sort((a, b) => b - a);
  for (const k of order) {
    for (let i = 0; i < w.N; i++) if (kind[i] === k) wnG.poly(hexPoly(i));
    wnG.fill({ color: colour(k), alpha: WINTER.alpha });
  }
  wnPatches = patchLabels(
    L.edwinter,
    tilePatches(w, (i) => (kind[i] ? kind[i] : -1)),
    winterName,
  );
  $('edwinterKey').innerHTML =
    '<h2 class="menu-label">A normal winter</h2><ul>' +
    order
      .map((k) =>
        bandKeyRow(
          'rock',
          colour(k),
          `${winterName(k)} <b>${n.get(k)} tiles</b>`,
          k > WINTER.landKind ? `${k - WINTER.landKind} wk snow` : winterName(k).toLowerCase(),
        ),
      )
      .join('') +
    '</ul><p>What an ordinary winter does to each tile; a hard winter freezes more, a mild one less. ' +
    'Label: the days snow lies, ice bears, or the sea is shut to boats.</p>';
}
function setWinter(on) {
  wnOn = on;
  L.edwinter.visible = on;
  if (on) drawWinter();
  else if (wnLabels) wnLabels.clear();
}
function refreshWinter() {
  if (!wnOn) return;
  refreshPatchLabels(wnPatches);
  // no number on a tile that carries its region's name; a group's number stands clear of the name (page/edmaps tileLabels)
  const names = wnPatches.filter((p) => p.t.visible),
    named = new Set(groupLevel() ? [] : names.map((p) => p.at));
  if (wnLabels && wnDays)
    wnLabels.lay(
      {
        value: (i) => (!wnDays[i] || named.has(i) ? null : wnDays[i]),
        label: (x) => [`${Math.round(x)}`, { season: 3 }],
        names,
      },
      `w${names.length}`,
    );
}
function resetWinter() {
  wnFor = null;
  wnDays = null;
  if (wnG) wnG.clear();
  for (const p of wnPatches) p.t.destroy();
  wnPatches = [];
  if (wnLabels) wnLabels.clear();
  if (wnOn) drawWinter();
}
registerOverlay({
  id: 'edwinter',
  name: 'Winter',
  icon: 'temp',
  group: 'nature',
  set: setWinter,
  refresh: refreshWinter,
  reset: resetWinter,
  layer: L.edwinter,
  keyEl: $('edwinterKey'),
});
