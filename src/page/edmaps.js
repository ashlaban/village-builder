// @sys page/edmaps: the archipelago editor's overlays of how the land was made (Kim, 16 Dec 2026): drainage basins by tile and by grid, height
// ---- labels on the tiles in view ----
// Kim's overlay rule (2 Dec): a tint and a small label per tile. A map holds tens of thousands of tiles, so the labels are a pool of texts
// laid on the tiles in view only, once the map is zoomed in far enough to read them (EDL.z), and laid again when the camera moves.
// `text(i)`: the label of tile i, or '' for none.
const EDL = { z: 0.9, max: 900, px: 11 };
function tileLabels(layer) {
  const pool = [];
  let at = '',
    of = null;
  return {
    // lay the labels of `text` on the tiles in view, unless the camera and the text are as they were
    lay(text, key) {
      const k = `${key}|${cam.x.toFixed(0)}|${cam.y.toFixed(0)}|${cam.z.toFixed(3)}`;
      if (k === at && of === w) return;
      at = k;
      of = w;
      let n = 0;
      if (w && cam.z >= EDL.z) {
        const hw = app.screen.width / 2 / cam.z + w.R,
          hh = app.screen.height / 2 / cam.z + w.R;
        for (let i = 0; i < w.N && n < EDL.max; i++) {
          if (Math.abs(w.hx[i] - cam.x) > hw || Math.abs(w.hy[i] - cam.y) > hh) continue;
          const s = text(i);
          if (!s) continue;
          let t = pool[n];
          if (!t) {
            t = new PIXI.Text({
              text: '',
              style: {
                fontFamily: 'Inter, system-ui, sans-serif',
                fontWeight: '700',
                fontSize: 22,
                fill: 0xffffff,
                stroke: { color: 0x10283c, width: 4, join: 'round' },
              },
              resolution: 2,
            });
            t.anchor.set(0.5, 0.5);
            layer.addChild(t);
            pool.push(t);
          }
          if (t.text !== s) t.text = s;
          t.position.set(w.hx[i], w.hy[i]);
          t.scale.set(EDL.px / 22 / cam.z);
          t.visible = true;
          n++;
        }
      }
      for (let k2 = n; k2 < pool.length; k2++) pool[k2].visible = false;
    },
    clear() {
      at = '';
      for (const t of pool) t.visible = false;
    },
  };
}
// ---- the coarse grid as a picture ----
// The relief is raised on a grid of cells STEP map units apart, about three across a tile (gen/climate): a canvas of `up` pixels a cell,
// laid over the map as a sprite, `px(gx, gy)` the colour [r, g, b, a] at a point of the grid (cell units) or null for none.
function gridSprite(wd, up, px, smooth) {
  const cw = wd.CW * up,
    ch = wd.CH * up,
    c = makeCanvas(cw, ch),
    g = c.getContext('2d'),
    img = g.createImageData(cw, ch);
  for (let y = 0; y < ch; y++)
    for (let x = 0; x < cw; x++) {
      const v = px((x + 0.5) / up - 0.5, (y + 0.5) / up - 0.5);
      if (!v) continue;
      const o = (y * cw + x) * 4;
      img.data[o] = v[0];
      img.data[o + 1] = v[1];
      img.data[o + 2] = v[2];
      img.data[o + 3] = v[3];
    }
  g.putImageData(img, 0, 0);
  const s = new PIXI.Sprite(texFrom(c, { scaleMode: smooth ? 'linear' : 'nearest' }));
  s.scale.set(wd.STEP / up);
  s.position.set(-wd.STEP / 2, -wd.STEP / 2);
  return s;
}
// the grid's value at a point, between its four cells
function gridAt(wd, arr, gx, gy) {
  gx = Math.max(0, Math.min(wd.CW - 1.001, gx));
  gy = Math.max(0, Math.min(wd.CH - 1.001, gy));
  const ix = gx | 0,
    iy = gy | 0,
    tx = gx - ix,
    ty = gy - iy,
    k = iy * wd.CW + ix;
  return (arr[k] * (1 - tx) + arr[k + 1] * tx) * (1 - ty) + (arr[k + wd.CW] * (1 - tx) + arr[k + wd.CW + 1] * tx) * ty;
}
// ---- basins ----
// A basin is the land whose water leaves by one outlet to the sea. Each basin of at least BASIN.min tiles gets a colour of its own,
// spread round the colour wheel by the golden angle in order of size, so that neighbours differ; smaller ones (mostly the coast's own
// tiles, each draining straight into the sea) are left untinted.
const BASIN = { min: 6, alpha: 0.6 };
const basinColour = (rank) => {
  const h = (rank * 137.508) % 360,
    l = rank % 2 ? 0.5 : 0.62,
    s = 0.65,
    f = (n) => {
      const k = (n + h / 30) % 12,
        a = s * Math.min(l, 1 - l);
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
  return [f(0), f(8), f(4)];
};
// Basins ranked by size: rank[b] for each basin id b with at least `min` members, the largest 0; -1 for the rest.
function basinRanks(size, min) {
  const ids = [...size.keys()].filter((b) => size[b] >= min).sort((a, b) => size[b] - size[a]);
  const rank = new Int32Array(size.length).fill(-1);
  ids.forEach((b, r) => (rank[b] = r));
  return { rank, n: ids.length };
}
/** @param {number[]} c */
const toHex = (c) => (c[0] << 16) | (c[1] << 8) | c[2];

// The tile model (gen/rivers drainage): the one the rivers follow. Each land and lake tile drains to one neighbour; its basin is the sea
// tile the water reaches, and the label is the tile's catchment: how many tiles' water passes through it, itself included.
let tbG = null,
  tbOn = false,
  tbFor = null,
  tbSig = 0,
  tbBasin = null,
  tbAcc = null,
  tbLabels = null;
function measureTileBasins(wd) {
  const { down, order } = VB['gen/rivers'].drainage(wd),
    basin = new Int32Array(wd.N).fill(-1),
    acc = new Int32Array(wd.N),
    size = new Int32Array(wd.N);
  for (const j of order) {
    const d = down[j];
    basin[j] = wd.ocean[d] ? d : basin[d];
  }
  for (let k = order.length - 1; k >= 0; k--) {
    const j = order[k];
    acc[j] += 1;
    if (!wd.ocean[down[j]]) acc[down[j]] += acc[j];
    if (basin[j] >= 0) size[basin[j]]++;
  }
  return { basin, acc, size };
}
function drawTileBasins() {
  if (!w) return;
  const sig = biomeSig(w);
  if (tbFor === w && tbSig === sig) return;
  tbFor = w;
  tbSig = sig;
  if (!tbG) {
    tbG = new PIXI.Graphics();
    L.edbasins.addChild(tbG);
    tbLabels = tileLabels(L.edbasins);
  }
  tbG.clear();
  const { basin, acc, size } = measureTileBasins(w),
    { rank, n } = basinRanks(size, BASIN.min);
  tbBasin = basin;
  tbAcc = acc;
  const byRank = Array.from({ length: n }, () => []);
  for (let i = 0; i < w.N; i++) if (basin[i] >= 0 && rank[basin[i]] >= 0) byRank[rank[basin[i]]].push(i);
  byRank.forEach((tiles, r) => {
    for (const i of tiles) tbG.poly(hexPoly(i));
    tbG.fill({ color: toHex(basinColour(r)), alpha: BASIN.alpha });
  });
  const big = [...size].filter((s) => s >= BASIN.min).sort((a, b) => b - a);
  $('edbasinsKey').innerHTML =
    '<h2 class="menu-label">Drainage basins, by tile</h2><ul>' +
    big
      .slice(0, 6)
      .map((s, r) => bandKeyRow('rock', toHex(basinColour(r)), `<b>${s}</b> tiles`))
      .join('') +
    `<li>${n} basins of ${BASIN.min} tiles or more</li></ul>` +
    '<p>The rivers follow this drainage. Label: the tiles whose water passes through.</p>';
}
function setTileBasins(on) {
  tbOn = on;
  L.edbasins.visible = on;
  if (on) drawTileBasins();
  else if (tbLabels) tbLabels.clear();
}
let tbAt = -1;
function refreshTileBasins() {
  if (!tbOn) return;
  if (time - tbAt >= 0.5) ((tbAt = time), drawTileBasins());
  if (tbLabels && tbAcc) tbLabels.lay((i) => (tbBasin[i] >= 0 && !w.ocean[i] ? String(tbAcc[i]) : ''), tbSig);
}
function resetTileBasins() {
  tbFor = null;
  if (tbG) tbG.clear();
  if (tbLabels) tbLabels.clear();
  if (tbOn) drawTileBasins();
}
registerOverlay({
  id: 'edbasins',
  name: 'Basins',
  icon: 'freshwater',
  group: 'nature',
  set: setTileBasins,
  refresh: refreshTileBasins,
  reset: resetTileBasins,
  layer: L.edbasins,
  keyEl: $('edbasinsKey'),
});

// The coarse model (gen/climate drainage): the grid that erosion cuts and lakes pond on. Its sea is the water joined to the map's edge;
// every other cell, a lake's too, drains to one of its eight neighbours, and its basin is the sea cell its water reaches. Each tile's label
// is the size of its basin, in cells.
let cbS = null,
  cbOn = false,
  cbFor = null,
  cbSize = null,
  cbBasin = null,
  cbLabels = null;
function measureCoarseBasins(wd) {
  const { CW, CH, elev } = wd,
    N = CW * CH,
    sea = new Uint8Array(N),
    q = [];
  for (let k = 0; k < N; k++) {
    const x = k % CW,
      y = (k / CW) | 0;
    if (elev[k] <= 0 && (x === 0 || y === 0 || x === CW - 1 || y === CH - 1)) ((sea[k] = 1), q.push(k));
  }
  for (let h = 0; h < q.length; h++) {
    const x = q[h] % CW,
      y = (q[h] / CW) | 0;
    for (const [X, Y] of [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ]) {
      if (X < 0 || Y < 0 || X >= CW || Y >= CH) continue;
      const j = Y * CW + X;
      if (elev[j] <= 0 && !sea[j]) ((sea[j] = 1), q.push(j));
    }
  }
  const { down, order } = VB['gen/climate'].drainage(elev, CW, CH, sea),
    basin = new Int32Array(N).fill(-1),
    size = new Int32Array(N);
  for (const j of order) {
    const d = down[j];
    basin[j] = sea[d] ? d : basin[d];
    if (basin[j] >= 0) size[basin[j]]++;
  }
  return { basin, size };
}
function drawCoarseBasins() {
  if (!w || cbFor === w) return;
  cbFor = w;
  if (cbS) cbS.destroy({ texture: true, textureSource: true });
  if (!cbLabels) cbLabels = tileLabels(L.edcoarse);
  const { basin, size } = measureCoarseBasins(w),
    min = BASIN.min * 9, // a tile is about nine cells
    { rank, n } = basinRanks(size, min),
    cols = Array.from({ length: n }, (_, r) => basinColour(r)),
    a = Math.round(255 * BASIN.alpha);
  cbBasin = basin;
  cbSize = size;
  cbS = gridSprite(
    w,
    1,
    (gx, gy) => {
      const b = basin[Math.round(gy) * w.CW + Math.round(gx)];
      if (b < 0 || rank[b] < 0) return null;
      const c = cols[rank[b]];
      return [c[0], c[1], c[2], a];
    },
    false,
  );
  L.edcoarse.addChildAt(cbS, 0);
  const big = [...size].filter((s) => s >= min).sort((x, y) => y - x);
  $('edcoarseKey').innerHTML =
    '<h2 class="menu-label">Drainage basins, by the coarse grid</h2><ul>' +
    big
      .slice(0, 6)
      .map((s, r) => bandKeyRow('rock', toHex(cols[r]), `<b>${s}</b> cells`))
      .join('') +
    `<li>${n} basins of ${min} cells or more</li></ul>` +
    '<p>Erosion and the lakes follow this drainage, about three cells across a tile. Label: the size of the basin in cells.</p>';
}
// the coarse basin under tile i's centre
const coarseOf = (i) => Math.round(w.hy[i] / w.STEP) * w.CW + Math.round(w.hx[i] / w.STEP);
function setCoarseBasins(on) {
  cbOn = on;
  L.edcoarse.visible = on;
  if (on) drawCoarseBasins();
  else if (cbLabels) cbLabels.clear();
}
function refreshCoarseBasins() {
  if (!cbOn || !cbSize) return;
  cbLabels.lay((i) => {
    if (w.water[i]) return '';
    const b = cbBasin[coarseOf(i)];
    return b >= 0 && cbSize[b] >= BASIN.min * 9 ? String(cbSize[b]) : '';
  }, 'c');
}
function resetCoarseBasins() {
  cbFor = null;
  if (cbS) cbS.destroy({ texture: true, textureSource: true });
  cbS = null;
  if (cbLabels) cbLabels.clear();
  if (cbOn) drawCoarseBasins();
}
registerOverlay({
  id: 'edcoarse',
  name: 'Coarse basins',
  icon: 'freshwater',
  group: 'nature',
  set: setCoarseBasins,
  refresh: refreshCoarseBasins,
  reset: resetCoarseBasins,
  layer: L.edcoarse,
  keyEl: $('edcoarseKey'),
});

// ---- the height ----
// The coarse grid's height (w.elev, 0 at the shore to 1 at the highest), drawn smooth at four pixels a cell on one ramp from low green to
// high brown and white, with a dark contour every tenth; the sea is left as it is. Each land tile's label is its own height, 0 to 100
// (Kim, 16 Dec 2026: 0 to 100 for now; heights have no unit in the game yet).
const HEIGHT_RAMP = [
  { at: 0, c: [46, 125, 50] },
  { at: 0.25, c: [156, 196, 96] },
  { at: 0.5, c: [233, 214, 134] },
  { at: 0.75, c: [176, 122, 76] },
  { at: 1, c: [248, 248, 248] },
];
const HEIGHT = { up: 4, alpha: 205, contours: 10 };
function heightColour(v) {
  for (let k = 1; k < HEIGHT_RAMP.length; k++)
    if (v <= HEIGHT_RAMP[k].at) {
      const A = HEIGHT_RAMP[k - 1],
        B = HEIGHT_RAMP[k],
        t = (v - A.at) / (B.at - A.at);
      return [0, 1, 2].map((c) => Math.round(A.c[c] + (B.c[c] - A.c[c]) * t));
    }
  return HEIGHT_RAMP[HEIGHT_RAMP.length - 1].c;
}
let htS = null,
  htOn = false,
  htFor = null,
  htLabels = null;
function drawHeight() {
  if (!w || htFor === w) return;
  htFor = w;
  if (htS) htS.destroy({ texture: true, textureSource: true });
  if (!htLabels) htLabels = tileLabels(L.edheight);
  const up = HEIGHT.up,
    C = HEIGHT.contours,
    d = 1 / up;
  htS = gridSprite(
    w,
    up,
    (gx, gy) => {
      const v = gridAt(w, w.elev, gx, gy);
      if (v <= 0) return null;
      const band = Math.floor(v * C),
        edge =
          Math.floor(gridAt(w, w.elev, gx + d, gy) * C) !== band ||
          Math.floor(gridAt(w, w.elev, gx, gy + d) * C) !== band;
      const c = edge ? [40, 40, 36] : heightColour(Math.min(1, v));
      return [c[0], c[1], c[2], edge ? 220 : HEIGHT.alpha];
    },
    true,
  );
  L.edheight.addChildAt(htS, 0);
  $('edheightKey').innerHTML =
    '<h2 class="menu-label">Height, 0 to 100</h2><ul>' +
    [0, 25, 50, 75, 100].map((h) => bandKeyRow('rock', toHex(heightColour(h / 100)), `<b>${h}</b>`)).join('') +
    '</ul><p>The relief as raised, about three cells across a tile; a line every 10. Label: the tile’s height.</p>';
}
function setHeight(on) {
  htOn = on;
  L.edheight.visible = on;
  if (on) drawHeight();
  else if (htLabels) htLabels.clear();
}
function refreshHeight() {
  if (htOn && htLabels) htLabels.lay((i) => (w.water[i] ? '' : String(Math.round(100 * Math.max(0, w.he[i])))), 'h');
}
function resetHeight() {
  htFor = null;
  if (htS) htS.destroy({ texture: true, textureSource: true });
  htS = null;
  if (htLabels) htLabels.clear();
  if (htOn) drawHeight();
}
registerOverlay({
  id: 'edheight',
  name: 'Height',
  icon: 'ground',
  group: 'nature',
  set: setHeight,
  refresh: refreshHeight,
  reset: resetHeight,
  layer: L.edheight,
  keyEl: $('edheightKey'),
});
