// @sys page/biomemap: the Biomes overlay (the archipelago editor's, Kim 16 Dec 2026): every biome on the map in a colour of its own, each patch named once
// ---- the Biomes overlay (world/biomes): which ground lies where ----
// Each land tile, and each lake tile, is tinted by its biome in one categorical colour per biome (the map's own paint is too close
// between kinds to tell them apart). A patch, the tiles of one biome joined edge to edge, is named once, at the tile nearest its middle,
// and the name shows only while the patch is large enough on the screen to carry it, so that the map is not buried in words. The key
// lists the biomes on the map with their share of the land. Drawn again when the world changes or a brush stroke ends (resetBiomeMap).
const BIOME_MAP_COLOUR = {
  lake: 0x4e79a7,
  beach: 0xedc948,
  meadow: 0x8cd17d,
  heath: 0xb07aa1,
  forest: 0x59a14f,
  pine: 0x2f6b3a,
  marsh: 0x76b7b2,
  hills: 0xf28e2b,
  mountain: 0x9c755f,
  tundra: 0xbab0ac,
  rocks: 0x79706e,
};
const BIOME_MAP_ALPHA = 0.7,
  BIOME_LABEL_PX = 90; // a patch is named once it spans about this many pixels across on the screen
let bmG = null,
  bmOn = false,
  bmFor = null,
  bmSig = '',
  bmPatches = [];
const bmKeyOf = (b) => Biomes.BIOMES[b].key;
// The patches of tiles of one kind joined edge to edge: [{kind, tiles, at}], `at` the patch's tile nearest its centre of mass. `kindOf(i)`
// is tile i's kind, or -1 for a tile in no patch (shared with page/terrainmaps).
function tilePatches(wd, kindOf) {
  const seen = new Uint8Array(wd.N),
    out = [];
  for (let s = 0; s < wd.N; s++) {
    const b = kindOf(s);
    if (seen[s] || b < 0) continue;
    const tiles = [s];
    seen[s] = 1;
    let sx = 0,
      sy = 0;
    for (let k = 0; k < tiles.length; k++) {
      const i = tiles[k];
      sx += wd.hx[i];
      sy += wd.hy[i];
      for (let d = 0; d < 6; d++) {
        const j = wd.nb[i * 6 + d];
        if (j >= 0 && !seen[j] && kindOf(j) === b) {
          seen[j] = 1;
          tiles.push(j);
        }
      }
    }
    const cx = sx / tiles.length,
      cy = sy / tiles.length;
    let at = s,
      best = Infinity;
    for (const i of tiles) {
      const d = (wd.hx[i] - cx) ** 2 + (wd.hy[i] - cy) ** 2;
      if (d < best) {
        best = d;
        at = i;
      }
    }
    out.push({ kind: b, tiles: tiles.length, at });
  }
  return out;
}
// The names' style, one object for them all: PixiJS keeps one picture for the texts of the same words and the same style object, so the
// thousand patches of a map share a picture a kind. A style each was a canvas and a texture each, hundreds of them in one frame.
const PATCH_STYLE = new PIXI.TextStyle({
  fontFamily: 'Inter, system-ui, sans-serif',
  fontWeight: '700',
  fontSize: 26,
  fill: 0xffffff,
  stroke: { color: 0x10283c, width: 5, join: 'round' },
});
// A name for each patch of `patches`, at its middle tile, on `layer`, hidden until refreshPatchLabels shows it: [{...patch, t, span}].
function patchLabels(layer, patches, nameOf) {
  return patches.map((p) => {
    const t = new PIXI.Text({ text: nameOf(p.kind), style: PATCH_STYLE, resolution: 2 });
    t.anchor.set(0.5, 0.5);
    t.position.set(w.hx[p.at], w.hy[p.at]);
    t.visible = false;
    overText(layer).addChild(t);
    return { ...p, t, span: Math.sqrt(p.tiles) * w.HW };
  });
}
// Each frame: a patch's name sized for the screen, shown only while the patch is large enough on it to carry the name and its
// middle is on the screen or near it, clear of the places' names (page/edmaps clearOf).
function refreshPatchLabels(patches) {
  const boxes = nameBoxes([]),
    hw = (app.screen.width / 2 + BIOME_LABEL_PX) / cam.z,
    hh = (app.screen.height / 2 + BIOME_LABEL_PX) / cam.z;
  for (const p of patches) {
    p.t.visible =
      p.span * cam.z >= BIOME_LABEL_PX &&
      Math.abs(w.hx[p.at] - cam.x) <= hw &&
      Math.abs(w.hy[p.at] - cam.y) <= hh + p.span / 2; // a name may stand off its tile by half the patch
    if (!p.t.visible) continue;
    p.t.scale.set(0.55 / cam.z);
    p.t.y = clearOf(boxes, p.t.x, w.hy[p.at], p.t.width, p.t.height, (p.span + 2 * w.R) / 2);
  }
}
function drawBiomeMap() {
  if (!w) return;
  const sig = `${w.seed}|${w.N}|${biomeSig(w)}`;
  if (bmFor === w && sig === bmSig) return;
  bmFor = w;
  bmSig = sig;
  if (!bmG) {
    bmG = new PIXI.Graphics();
    L.biomemap.addChild(bmG);
  }
  bmG.clear();
  for (const p of bmPatches) p.t.destroy();
  bmPatches = [];
  const n = new Array(Biomes.BIOMES.length).fill(0);
  let land = 0;
  for (let i = 0; i < w.N; i++) {
    n[w.biome[i]]++;
    if (!w.water[i]) land++;
  }
  for (let b = 0; b < Biomes.BIOMES.length; b++) {
    const c = BIOME_MAP_COLOUR[bmKeyOf(b)];
    if (c === undefined || !n[b]) continue;
    for (let i = 0; i < w.N; i++) if (w.biome[i] === b) bmG.poly(hexPoly(i));
    bmG.fill({ color: c, alpha: BIOME_MAP_ALPHA });
  }
  bmPatches = patchLabels(
    L.biomemap,
    tilePatches(w, (i) => (bmKeyOf(w.biome[i]) in BIOME_MAP_COLOUR ? w.biome[i] : -1)),
    (b) => Biomes.BIOMES[b].name,
  );
  const pct = (k) => (k / land < 0.1 ? ((100 * k) / land).toFixed(1) : Math.round((100 * k) / land)) + '%';
  $('biomemapKey').innerHTML =
    '<h2 class="menu-label">Biomes on the map</h2><ul>' +
    Biomes.BIOMES.map((B, b) =>
      BIOME_MAP_COLOUR[B.key] !== undefined && n[b]
        ? bandKeyRow(
            'rock',
            BIOME_MAP_COLOUR[B.key],
            `${B.name} <b>${B.water ? `${n[b]} tiles` : pct(n[b])}</b>`,
            B.name.toLowerCase().replace(/ forest$/, ''), // its word on the key strip: "broadleaf", "sandy shore"
          )
        : '',
    ).join('') +
    '</ul>';
}
// The biomes as one string, cheap enough to compare twice a second: a painted tile changes it.
function biomeSig(wd) {
  let h = 0;
  for (let i = 0; i < wd.N; i++) h = (h * 31 + wd.biome[i] + 1) | 0;
  return h;
}
function setBiomeMap(on) {
  bmOn = on;
  L.biomemap.visible = on;
  if (on) drawBiomeMap();
}
let bmAt = -1;
// Each frame while on: the names sized for the screen and shown where their patch is large enough; the biomes looked at again twice
// a second, so that what the brush paints shows.
function refreshBiomeMap() {
  if (!bmOn) return;
  if (time - bmAt >= 0.5) {
    bmAt = time;
    drawBiomeMap();
  }
  refreshPatchLabels(bmPatches);
}
function resetBiomeMap() {
  bmFor = null;
  bmSig = '';
  if (bmG) bmG.clear();
  for (const p of bmPatches) p.t.destroy();
  bmPatches = [];
  if (bmOn) drawBiomeMap();
}
registerOverlay({
  id: 'biomemap',
  name: 'Biomes',
  icon: 'biomes',
  group: 'nature',
  set: setBiomeMap,
  refresh: refreshBiomeMap,
  reset: resetBiomeMap,
  layer: L.biomemap,
  keyEl: $('biomemapKey'),
});
