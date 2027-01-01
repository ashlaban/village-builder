// @sys page/edmaps: the archipelago editor's overlays of how the land was made (Kim, 16 Dec 2026): drainage basins of the one drainage, height
// ---- labels on the tiles in view ----
// Kim's overlay rule (2 Dec): a tint and a small label per tile. A map holds tens of thousands of tiles, so the labels are a pool of texts
// laid on the tiles in view only, once the map is zoomed in far enough to read them (TILE_PX), and laid again when the camera moves;
// a label is never wider than EDL.fit of its tile (it is drawn smaller instead).
// Zoomed out past that, one label stands for a group of seven tiles, at its middle, then for one of 49, then of 343 (Kim, 23 Dec 2026;
// world/groups): the level at which the groups' middles are about as far apart on the screen as single tiles just large enough to be
// labelled. The group's outline is drawn round it. The pins on the land group by the same level (page/ui2notes).
// What an overlay labels, `of`: value(i), what tile i has, or null for none; label(v), its words: a string, or a list of parts, each a
// string, '\n' for a new line, {season: k}, that season's icon (page/cardicons SEASON_PATHS; Kim, 17 Dec 2026: a temperature as "<degrees>
// <winter icon> / <degrees> <summer icon>"), or {good: k}, a good's (page/goodicons); join(vs), a group's value from its tiles' (their
// mean when not given); least, the share of a group's tiles that must have a value for it to be labelled (LABEL_LEAST when not given);
// fits(v, joined), whether a tile's value is of the kind the group's is (a height map's land or water); names, more names on the map to keep
// clear of ([{t}], t a text centred on its place).
// A group's label stands at its middle, or where the middle has nothing to say (the open sea, off the map), on the tile nearest the middle of
// those that have. A label that would lie on a place's name, or a moved one on another label, stands just above or below it.
const EDL = { max: 900, px: 11, fit: 0.9 };
const TILE_PX = 24, // the least radius of a tile, or of a group, on the screen for a label or a pin of its own
  GROUP_LEVELS = 3,
  LABEL_LEAST = 0.25; // a mean of fewer tiles than this is said of too little of the group
// What one mark on the map stands for at the zoom now: 0 a tile, 1 a group of seven, 2 of 49, 3 of 343.
function groupLevel() {
  let k = 0;
  while (k < GROUP_LEVELS && w.R * cam.z * 7 ** (k / 2) < TILE_PX) k++;
  return k;
}
const meanOf = (vs) => vs.reduce((s, v) => s + v, 0) / vs.length;
const sumOf = (vs) => vs.reduce((s, v) => s + v, 0);
// The outline of a group of `level` about its middle, one drawing shared by all of them: they are the same shape.
const groupLines = new Map();
function groupLine(level) {
  const key = `${level}|${w.R}`;
  let g = groupLines.get(key);
  if (g) return g;
  const { membersOf } = VB['world/groups'],
    tiles = membersOf(0, 0, level),
    own = new Set(tiles.map((t) => t.join())),
    at = (k) => [w.R * Math.cos(((k - 0.5) * Math.PI) / 3), w.R * Math.sin(((k - 0.5) * Math.PI) / 3)];
  const edges = []; // the tiles' sides that face another group
  for (const [q, r] of tiles)
    [
      [1, 0],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [0, -1],
      [1, -1],
    ].forEach(([u, v], k) => {
      if (own.has(`${q + u},${r + v}`)) return;
      const x = w.HW * (q + r / 2),
        y = 1.5 * w.R * r;
      edges.push([at(k), at(k + 1)].map((p) => [x + p[0], y + p[1]]));
    });
  g = new PIXI.GraphicsContext();
  // light with a dark edge, as the labels' letters: seen on snow and on the sea
  for (const [width, color, alpha] of [
    [0.13, 0x1f2a26, 0.3],
    [0.06, 0xffffff, 0.6],
  ]) {
    for (const [p, q] of edges) g.moveTo(...p).lineTo(...q);
    g.stroke({ width: width * w.R * 7 ** ((level - 1) / 2), color, alpha });
  }
  groupLines.set(key, g);
  return g;
}
const EDL_SIZE = 22; // the labels' font size, drawn at EDL.px on screen
// One style object for all of them: Pixi paints a word once for all the texts that share a style, and once for each text that has its own
// (398 pictures for 96 words on a phone, painted again as the map moved, up to 262 ms a frame: 1 Jan 2027).
const EDL_STYLE = new PIXI.TextStyle({
  fontFamily: 'Inter, system-ui, sans-serif',
  fontWeight: '700',
  fontSize: EDL_SIZE,
  fill: 0xffffff,
  stroke: { color: 0x10283c, width: 4, join: 'round' },
});
const labelText = () => new PIXI.Text({ text: '', style: EDL_STYLE, resolution: 2 });
// An icon (`paths`, its svg on a box of `box`) as a texture for the labels, drawn as their text is: white, with a dark edge. Path2D reads the
// icon's paths, so it
// is drawn at once.
const labelIcons = new Map();
function labelIcon(part) {
  const k = part.good || part.season,
    [paths, box] = part.good ? [GOOD_PATHS[k], 24] : [SEASON_PATHS[k], 14];
  let t = labelIcons.get(k);
  if (t) return t;
  const S = 48,
    c = makeCanvas(S, S),
    g = c.getContext('2d'),
    shapes = [];
  for (const m of paths.matchAll(/<(path|circle)([^>]*)\/>/g)) {
    const at = (n) => (m[2].match(new RegExp(`${n}="([^"]*)"`)) || [])[1];
    let sh;
    if (m[1] === 'path') sh = new Path2D(at('d'));
    else ((sh = new Path2D()), sh.arc(+at('cx'), +at('cy'), +at('r'), 0, 2 * Math.PI));
    shapes.push(sh);
  }
  g.scale(S / 16, S / 16);
  g.translate(1, 1);
  g.lineCap = g.lineJoin = 'round';
  for (const { colour, width } of [
    { colour: '#10283c', width: 3.2 },
    { colour: '#ffffff', width: 1.5 },
  ]) {
    g.strokeStyle = colour;
    g.lineWidth = width;
    for (const sh of shapes) g.stroke(sh);
  }
  t = texFrom(c);
  labelIcons.set(k, t);
  return t;
}
// one label of the pool: rows of texts and icons (its slots, kept and reused), centred on its tile
function labelLay(box, parts) {
  const key = parts.map((x) => (typeof x === 'string' ? x : `\u0000${x.good || x.season}`)).join('\u0001');
  if (box.key === key) return;
  box.key = key;
  const rows = [{ x: 0, at: [] }];
  let k = 0;
  for (const part of parts) {
    if (part === '\n') {
      rows.push({ x: 0, at: [] });
      continue;
    }
    const row = rows[rows.length - 1],
      txt = typeof part === 'string';
    let c = box.children[k];
    if (!c || c instanceof PIXI.Text !== txt) {
      if (c) c.destroy();
      c = txt ? labelText() : new PIXI.Sprite();
      c.anchor.set(0, 0.5);
      box.addChildAt(c, k);
    }
    if (txt) {
      if (c.text !== part) c.text = part;
    } else {
      c.texture = labelIcon(part);
      c.width = c.height = EDL_SIZE * 1.15;
    }
    c.visible = true;
    c.x = row.x;
    row.x += c.width + (txt ? 0 : 2);
    row.at.push(c);
    k++;
  }
  for (; k < box.children.length; k++) box.children[k].visible = false;
  rows.forEach((row, n) => {
    for (const c of row.at) ((c.x -= row.x / 2), (c.y = (n - (rows.length - 1) / 2) * EDL_SIZE * 1.15));
  });
  box.wide = Math.max(...rows.map((row) => row.x));
  box.high = rows.length * EDL_SIZE * 1.15;
}
// The boxes [x0, y0, x1, y1] of the names on the map at the zoom now, in map units: the places' (page/animate sizes them so and fades them out
// by cam.z 1.5) and `more`, an overlay's own ({t}).
const NAME_SCALE = 0.55;
function nameBoxes(more) {
  const k = NAME_SCALE / cam.z,
    out = [];
  if (cam.z < 1.49)
    for (const { t, x, y } of labels) {
      const wide = (t.width / t.scale.x) * k,
        high = (t.height / t.scale.y) * k,
        top = y - t.anchor.y * high;
      out.push([x - wide / 2, top, x + wide / 2, top + high]);
    }
  for (const { t } of more) out.push([t.x - t.width / 2, t.y - t.height / 2, t.x + t.width / 2, t.y + t.height / 2]);
  return out;
}
// The height nearest y at which a box `wide` by `high` about x lies on none of `boxes`, within `far` of y; y itself when there is none.
function clearOf(boxes, x, y, wide, high, far) {
  const hit = (at) =>
    boxes.filter(
      ([x0, y0, x1, y1]) => x - wide / 2 < x1 && x + wide / 2 > x0 && at - high / 2 < y1 && at + high / 2 > y0,
    );
  const on = hit(y);
  if (!on.length) return y;
  const e = high * 0.01;
  return (
    on
      .flatMap(([, y0, , y1]) => [y0 - high / 2 - e, y1 + high / 2 + e])
      .filter((at) => Math.abs(at - y) <= far && !hit(at).length)
      .sort((a, b) => Math.abs(a - y) - Math.abs(b - y))[0] ?? y
  );
}
// Where group g's label stands: its middle, if one of `on`, the tiles it speaks of, is there; else on the one nearest the middle of them.
function groupSpot(g, on) {
  if (!on.length || on.some((i) => Math.hypot(w.hx[i] - g.x, w.hy[i] - g.y) < w.R / 2)) return { x: g.x, y: g.y };
  const x = meanOf(on.map((i) => w.hx[i])),
    y = meanOf(on.map((i) => w.hy[i])),
    far = (i) => (w.hx[i] - x) ** 2 + (w.hy[i] - y) ** 2,
    at = on.reduce((a, b) => (far(b) < far(a) ? b : a));
  return { x: w.hx[at], y: w.hy[at] };
}
const POOL_LEVEL = 1e6; // more than a map has tiles
function tileLabels(layer) {
  const pool = new Map(), // by the tile or the group each stands on, so that a label keeps its words while the map is moved
    lines = [];
  let at = '',
    of = null,
    said = new Map(), // the groups' labels, kept a second while the map is moved: a group's is read from all its tiles
    saidFor = '',
    saidAt = 0,
    laid = new Set(), // the tiles or groups labelled now
    spare = []; // those of the pool out of view
  // the label of tile or group k (one out of view is taken for a new one), `s` its words, at x, y, no wider than `wide`, clear of `boxes`
  // if that takes it no further than `far`; its own box
  const put = (k, s, x, y, wide, boxes, far) => {
    let t = pool.get(k);
    if (!t) {
      const old = spare.pop();
      if (old === undefined) overText(layer).addChild((t = Object.assign(new PIXI.Container(), { key: null })));
      else ((t = pool.get(old)), pool.delete(old));
      pool.set(k, t);
    }
    laid.add(k);
    labelLay(t, typeof s === 'string' ? [s] : s);
    const z = Math.min(EDL.px / EDL_SIZE / cam.z, (EDL.fit * wide) / t.wide),
      hw = (t.wide * z) / 2,
      hh = (t.high * z) / 2,
      at = clearOf(boxes, x, y, 2 * hw, 2 * hh, far);
    t.position.set(x, at);
    t.scale.set(z);
    t.visible = true;
    return [x - hw, at - hh, x + hw, at + hh];
  };
  // outline k of the pool, round the group about x, y; on the land, under the houses
  const line = (k, level, x, y) => {
    let g = lines[k];
    if (!g) {
      g = new PIXI.Graphics(groupLine(level));
      layer.addChild(g);
      lines.push(g);
    }
    g.context = groupLine(level);
    g.position.set(x, y);
    g.visible = true;
  };
  return {
    // lay the labels of `what` (value, label, join, least, fits, names: above) on the tiles or the groups in view, unless the camera and the text are
    // as they were
    lay({ value, label, join = meanOf, least = LABEL_LEAST, fits = null, names = [] }, key) {
      const k = `${key}|${cam.x.toFixed(0)}|${cam.y.toFixed(0)}|${cam.z.toFixed(3)}|${labels.length}`;
      if (k === at && of === w) return;
      let n = 0,
        level = 0;
      if (!w) laid = new Set();
      else {
        level = groupLevel();
        const far = w.R * 7 ** (level / 2),
          hw = app.screen.width / 2 / cam.z + far,
          hh = app.screen.height / 2 / cam.z + far,
          boxes = nameBoxes(names),
          seen = (x, y) => Math.abs(x - cam.x) <= hw && Math.abs(y - cam.y) <= hh,
          groups = level ? VB['world/groups'].tileGroups(w, level).list : [],
          // the pool's own number for tile or group j at this zoom, and whether one of the pool is still in view
          own = (j) => level * POOL_LEVEL + j,
          stays = (k) => {
            const j = k - level * POOL_LEVEL;
            if (j < 0 || j >= (level ? groups.length : w.N)) return false;
            return level ? seen(groups[j].x, groups[j].y) : seen(w.hx[j], w.hy[j]);
          };
        laid = new Set();
        spare = [...pool.keys()].filter((k) => !stays(k));
        if (!level)
          for (let i = 0; i < w.N && n < EDL.max; i++) {
            if (!seen(w.hx[i], w.hy[i])) continue;
            const v = value(i),
              s = v === null ? '' : label(v);
            if (s && s.length) (n++, put(own(i), s, w.hx[i], w.hy[i], w.HW, boxes, w.R * 0.6));
          }
        else {
          // the words of group g and where they stand
          const groupLabel = (g) => {
              const own = [],
                vs = [];
              for (const i of g.tiles) {
                const v = value(i);
                if (v !== null) (own.push(i), vs.push(v));
              }
              if (!vs.length || vs.length < least * 7 ** level) return { s: '' };
              const all = join(vs),
                on = fits ? own.filter((_, k) => fits(vs[k], all)) : own;
              return { s: label(all), ...groupSpot(g, on) };
            },
            fresh = `${key}|${level}`,
            now = performance.now();
          if (saidFor !== fresh || of !== w || now - saidAt > 1000)
            ((said = new Map()), (saidFor = fresh), (saidAt = now));
          const placed = [];
          for (let j = 0; j < groups.length && n < EDL.max; j++) {
            const g = groups[j];
            if (!seen(g.x, g.y)) continue;
            let a = said.get(j);
            if (!a) said.set(j, (a = groupLabel(g)));
            if (!a.s || !a.s.length) continue;
            const moved = a.x !== g.x || a.y !== g.y,
              box = put(
                own(j),
                a.s,
                a.x,
                a.y,
                w.HW * 7 ** (level / 2),
                moved ? [...boxes, ...placed] : boxes,
                far * (moved ? 1 : 0.6),
              );
            placed.push(box);
            if (moved) boxes.push(box);
            line(n++, level, g.x, g.y);
          }
        }
      }
      at = k;
      of = w;
      for (const [j, t] of pool) if (!laid.has(j)) t.visible = false;
      for (let j = level ? n : 0; j < lines.length; j++) lines[j].visible = false;
    },
    clear() {
      at = saidFor = '';
      for (const t of [...pool.values(), ...lines]) t.visible = false;
    },
  };
}
// ---- a tile's climate, as these overlays and the tile's panel read it (page/ui2place placeClimate; Kim, 17 Dec 2026) ----
// What w.he 1 stands for in metres (w.metres, the height model's).
const worldMetres = (wd) => wd.metres || VB['gen/climate'].SCALE.metres;
// The water's depth at tile i in metres: from its surface (w.level: 0 on the sea, a lake's own level) down to its bed (w.he), 0 on land.
const tileDepth = (wd, i) => (wd.water[i] ? Math.max(0, (wd.level ? wd.level[i] : 0) - wd.he[i]) * worldMetres(wd) : 0);
// Its height in metres above the sea: the ground's, or a lake's surface.
const tileMetres = (wd, i) => (wd.water[i] ? (wd.level ? wd.level[i] : 0) : Math.max(0, wd.he[i])) * worldMetres(wd); // a lake at its own level
// The climate's normal at tile i: [January mean, July mean] in °C, as the generator keeps them (w.tJan, w.tJul: world/climate tiles, by
// the row's latitude, the height and the open sea's hold; Kim, 16 and 19 Dec 2026).
const tileTemps = (wd, i) => [wd.tJan[i], wd.tJul[i]];
// The prevailing wind near the ground at tile i, in m/s (gen/climate winds): the open wind (AIRFLOW.windSpeed) times the flow's speed over
// the relief (w.flow, quicker over a crest or through a gap, slower before a hill) times what the lee of a rise and the woods leave. The lee is
// not kept apart: w.shelter is 1 - min(1, speed) (1 - lee), so on land the wind is the open wind (1 - shelter) max(1, speed); on water,
// where there is no lee, the open wind times the speed. null for a world raised before there was a flow.
function tileWind(wd, i) {
  if (!wd.flow) return null;
  const U = VB['gen/climate'].AIRFLOW.windSpeed,
    sp = Math.hypot(wd.flow[2 * i], wd.flow[2 * i + 1]);
  return wd.water[i] || !wd.shelter ? U * sp : U * (1 - wd.shelter[i]) * Math.max(1, sp);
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

// The world's one drainage (Kim, 19 Dec 2026: one model): gen/climate drain on the coarse grid, as the tiles read it (gen/rivers
// tileDrain), the drainage the rivers follow and the valleys' wetness reads. Each land and lake tile drains to one neighbour; its basin
// is the sea tile the water reaches, and the label is the tile's catchment, in tiles of land at the world's mean rain.
let tbG = null,
  tbOn = false,
  tbFor = null,
  tbSig = 0,
  tbBasin = null,
  tbAcc = null,
  tbLabels = null;
function measureTileBasins(wd) {
  const C = VB['gen/climate'],
    raw = C.rawWet(wd),
    cells = { ...C.drain(wd.elev, wd.CW, wd.CH, raw), mean: C.landMean(raw, wd.elev) },
    { down, order, acc } = VB['gen/rivers'].tileDrain(wd, cells, wd.CW, wd.STEP),
    basin = new Int32Array(wd.N).fill(-1),
    size = new Int32Array(wd.N);
  for (const j of order) {
    const d = down[j];
    basin[j] = wd.ocean[d] ? d : basin[d];
    if (basin[j] >= 0) size[basin[j]]++;
  }
  return { basin, acc: Int32Array.from(acc, Math.round), size };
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
    '<h2 class="menu-label">Drainage basins</h2><ul>' +
    big
      .slice(0, 6)
      .map((s, r) => bandKeyRow('rock', toHex(basinColour(r)), `<b>${s}</b> tiles`, `${s}`))
      .join('') +
    `<li>${n} basins of ${BASIN.min} tiles or more</li></ul>` +
    "<p>The rivers and the valleys' wetness follow this drainage. Label: the water gathered, in tiles of land at the mean rain.</p>";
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
  if (tbLabels && tbAcc)
    tbLabels.lay(
      {
        value: (i) => (tbBasin[i] >= 0 && !w.ocean[i] ? tbAcc[i] : null),
        label: String,
        join: (vs) => vs.reduce((a, b) => Math.max(a, b)), // the water where most of it has gathered
      },
      tbSig,
    );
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
  icon: 'basins',
  group: 'nature',
  set: setTileBasins,
  refresh: refreshTileBasins,
  reset: resetTileBasins,
  layer: L.edbasins,
  keyEl: $('edbasinsKey'),
});

// ---- the height ----
// The coarse grid's height (w.elev, 0 at the shore to 1 at the highest), drawn smooth at four pixels a cell on one ramp from low green to
// high brown and white, with a dark contour at round metres; the sea is left as it is. Each land tile's label is its own height in
// metres above the sea, as the tile panel gives it (tileMetres; Kim, 20 Dec 2026: the height map shows metres).
// The water is tinted by its depth (tileDepth) in the bands DEPTH.edges, pale shallows to dark deep water, and labelled with it below
// its surface ("−12 m"; Kim, 20 Dec 2026: depth goes on the height map): the sea's below 0, what its ice reads (sim/climate seaIce); a
// lake's below its own level, the spill of its hollow (gen/climate pools).
const DEPTH = { edges: [2, 5, 10, 20, 40, 80], alpha: 0.75 };
const DEPTH_RAMP = [
  { at: 0, c: [222, 235, 247] },
  { at: 0.5, c: [66, 146, 198] },
  { at: 1, c: [8, 48, 107] },
];
// The depth band of d metres: 0 shallower than the first edge, DEPTH.edges.length deeper than the last.
const depthBand = (d) => DEPTH.edges.filter((e) => d >= e).length;
const depthColour = (b) => toHex(rampColour(DEPTH_RAMP, b / DEPTH.edges.length));
const HEIGHT_RAMP = [
  { at: 0, c: [46, 125, 50] },
  { at: 0.25, c: [156, 196, 96] },
  { at: 0.5, c: [233, 214, 134] },
  { at: 0.75, c: [176, 122, 76] },
  { at: 1, c: [248, 248, 248] },
];
// up: pixels a coarse cell; line: half a contour's width in them; steps: the contour spacings in metres, the finest that
// gives at most `lines` contours up to the world's top
const HEIGHT = { up: 4, alpha: 205, line: 0.7, steps: [5, 10, 20, 25, 50, 100, 200], lines: 15 };
// The highest land of the world in metres (the coarse grid's top) and the contour spacing for it.
function heightScale(wd) {
  let top = 0;
  for (let k = 0; k < wd.elev.length; k++) if (wd.elev[k] > top) top = wd.elev[k];
  top *= worldMetres(wd);
  const step = HEIGHT.steps.find((s) => top / s <= HEIGHT.lines) || HEIGHT.steps[HEIGHT.steps.length - 1];
  return { top, step };
}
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
  htDepth = null,
  htOn = false,
  htFor = null,
  htLabels = null;
function drawHeight() {
  if (!w || htFor === w) return;
  htFor = w;
  if (htS) htS.destroy({ texture: true, textureSource: true });
  if (!htLabels) htLabels = tileLabels(L.edheight);
  const up = HEIGHT.up,
    M = worldMetres(w),
    { top, step } = heightScale(w),
    C = M / step, // contours a unit of w.elev
    d = 1 / up,
    line = [40, 40, 36];
  htS = gridSprite(
    w,
    up,
    (gx, gy) => {
      const v = gridAt(w, w.elev, gx, gy);
      if (v <= 0) {
        // a shore tile's land that the coarse grid has under water: the lowest colour, so that no land is left without
        const i = Grid.hexAt(w, gx * w.STEP, gy * w.STEP);
        return i >= 0 && !w.water[i] ? [...heightColour(0), HEIGHT.alpha] : null;
      }
      // the contour: its share of the pixel, from how far the nearest round height lies (in pixels, by the slope here), so its edge is smooth
      const f = v * C,
        near = Math.round(f),
        slope = Math.hypot(gridAt(w, w.elev, gx + d, gy) * C - f, gridAt(w, w.elev, gx, gy + d) * C - f),
        on = near > 0 && slope > 0 ? clamp(HEIGHT.line + 0.5 - Math.abs(f - near) / slope, 0, 1) : 0,
        c = heightColour(Math.min(1, v));
      return [...c.map((x, k) => Math.round(x + (line[k] - x) * on)), HEIGHT.alpha + 15 * on];
    },
    true,
  );
  L.edheight.addChildAt(htS, 0);
  if (!htDepth) L.edheight.addChildAt((htDepth = new PIXI.Graphics()), 1);
  htDepth.clear();
  const nb = DEPTH.edges.length + 1;
  for (let b = 0; b < nb; b++) {
    let any = false;
    for (let i = 0; i < w.N; i++)
      if (w.water[i] && depthBand(tileDepth(w, i)) === b) ((any = true), htDepth.poly(hexPoly(i)));
    if (any) htDepth.fill({ color: depthColour(b), alpha: DEPTH.alpha });
  }
  // the key: about eight even, round heights from the sea to the top (a whole number of contours apart), each marked with its unit
  const keyStep = step * Math.max(1, Math.ceil(top / 8 / step)),
    stops = Array.from({ length: Math.floor(top / keyStep) + 1 }, (_, k) => k * keyStep);
  $('edheightKey').innerHTML =
    '<h2 class="menu-label">Height above the sea, metres</h2><ul>' +
    stops.map((m) => bandKeyRow('rock', toHex(heightColour(Math.min(1, m / M))), `<b>${m}</b> m`, `${m} m`)).join('') +
    '</ul><h2 class="menu-label">Depth of the water, metres</h2><ul>' +
    [0, ...DEPTH.edges]
      .map((e, b) =>
        bandKeyRow(
          'rock',
          depthColour(b),
          `<b>${e}</b> m${b === DEPTH.edges.length ? ' and deeper' : ''}`,
          `${b ? '−' : ''}${e} m`,
        ),
      )
      .join('') +
    `</ul><p>The relief as raised, about three cells across a tile; a line every ${step} m. Label: the tile’s height in metres, ` +
    'or on the water its depth below the sea.</p>';
}
function setHeight(on) {
  htOn = on;
  L.edheight.visible = on;
  if (on) drawHeight();
  else if (htLabels) htLabels.clear();
}
function refreshHeight() {
  if (htOn && htLabels)
    htLabels.lay(
      {
        value: (i) => (w.water[i] ? { wet: true, m: tileDepth(w, i) } : { wet: false, m: tileMetres(w, i) }),
        label: ({ wet, m }) => `${wet && Math.round(m) ? '\u2212' : ''}${Math.round(m)} m`,
        // the mean of a group's land, or where more than half of it is water, of its water
        join: (vs) => {
          const wet = 2 * vs.filter((v) => v.wet).length > vs.length;
          return { wet, m: meanOf(vs.filter((v) => v.wet === wet).map((v) => v.m)) };
        },
        fits: (v, all) => v.wet === all.wet,
      },
      'h',
    );
}
function resetHeight() {
  htFor = null;
  if (htS) htS.destroy({ texture: true, textureSource: true });
  htS = null;
  if (htDepth) htDepth.clear();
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

// ---- a tint per tile, on a ramp ----
// The tiles for which `v(i)` is a number, filled in RAMP_BANDS bands of the ramp `ramp` (stops of {at, c}) between lo and hi.
const RAMP_BANDS = 12;
function rampColour(ramp, t) {
  t = Math.max(0, Math.min(1, t));
  for (let k = 1; k < ramp.length; k++)
    if (t <= ramp[k].at) {
      const A = ramp[k - 1],
        B = ramp[k],
        u = (t - A.at) / (B.at - A.at);
      return [0, 1, 2].map((c) => Math.round(A.c[c] + (B.c[c] - A.c[c]) * u));
    }
  return ramp[ramp.length - 1].c;
}
function rampFill(g, v, lo, hi, ramp, alpha) {
  const band = new Int16Array(w.N).fill(-1);
  for (let i = 0; i < w.N; i++) {
    const x = v(i);
    if (x !== null) band[i] = Math.max(0, Math.min(RAMP_BANDS - 1, Math.floor(((x - lo) / (hi - lo)) * RAMP_BANDS)));
  }
  for (let b = 0; b < RAMP_BANDS; b++) {
    let any = false;
    for (let i = 0; i < w.N; i++) if (band[i] === b) ((any = true), g.poly(hexPoly(i)));
    if (any) g.fill({ color: toHex(rampColour(ramp, (b + 0.5) / RAMP_BANDS)), alpha });
  }
}

// ---- the wind and the rain ----
// The prevailing wind over the relief (w.flow, gen/climate airflow: the seed's wind, w.wind, bent and slowed or quickened by the land;
// Kim, 16 Dec 2026) as arrows on a lattice of every WIND.every-th tile, as long as the wind is strong, over its wind shadow: w.shelter,
// 0 in the full wind to 1 in the deep lee of the hills and woods, each land tile labelled with it, 0 to 100. A world raised before there was a
// flow shows the seed's wind, and one before a shelter the arrows alone.
// The Air pressure overlay: w.pressure, the pressure the land makes in the wind against the open wind, higher (red) where the air is
// slowed in front of a hill, lower (blue) where it speeds over a crest or through a gap; each tile's label in pascal (100 Pa = 1 hPa).
// The Rain overlay: the rain the wind leaves on the land (w.rain, mm a year), on one fixed linear scale (RAIN_SCALE; Kim, 20 Dec 2026), so
// worlds compare. Air takes up water over the sea and drifts along the wind as
// the land bends it in rainy weather (gen/climate rainFlow), dropping it as the ground rises and less where it falls (RAIN.lee), so
// the lee of the hills is dry: the rain shadow. Each land tile's label is its rain in mm, to the nearest 10.
const RAIN_SCALE = { lo: 400, hi: 1000, unit: 'mm', step: 10 };
const RAIN_RAMP = [
  { at: 0, c: [191, 129, 45] },
  { at: 0.35, c: [246, 232, 195] },
  { at: 0.65, c: [128, 205, 193] },
  { at: 1, c: [1, 102, 94] },
];
const SHELTER_RAMP = [
  { at: 0, c: [255, 255, 204] },
  { at: 0.5, c: [161, 218, 180] },
  { at: 1, c: [37, 52, 148] },
];
const WIND = { every: 4, alpha: 0.65 };
const windFrom = ([ux, uy]) =>
  ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][
    Math.round((((Math.atan2(-ux, uy) * 180) / Math.PI + 360) % 360) / 45) % 8
  ];
// One overlay of a tint per land tile (`v(i)` 0 to 1 on `ramp`, or none), with the wind's arrows over it or not, and a label 0 to 100;
// or, with `fixed` ({lo, hi, unit, step, mul}), on a fixed linear scale from lo to hi, labelled in its unit times `mul` (1 if none) to
// the nearest `step`.
function windLens(id, name, layer, keyEl, field, ramp, arrows, key, words, icon, fixed = null) {
  let g = null,
    ar = null,
    on = false,
    of = null,
    labels = null;
  const values = () => (w && w[field] ? w[field] : null);
  function draw() {
    if (!w || of === w) return;
    of = w;
    if (!g) {
      g = new PIXI.Graphics();
      ar = new PIXI.Graphics();
      layer.addChild(g, ar);
      labels = tileLabels(layer);
    }
    g.clear();
    ar.clear();
    const v = values();
    // the ramp ends near the top of the land's values (its 98th percentile, rounded up to 0.05), so that a field that stays low, as the
    // wind shadow does on real heights (about 70% of land at 0), still shows its pattern; the label keeps the true value
    let hi = 1;
    if (v && !fixed) {
      const xs = [];
      for (let i = 0; i < w.N; i++) if (!w.water[i]) xs.push(v[i]);
      xs.sort((a, b) => a - b);
      hi = Math.min(1, Math.max(0.05, Math.ceil((xs[Math.floor(0.98 * (xs.length - 1))] || 0) * 20) / 20));
    }
    if (v)
      rampFill(g, (i) => (w.water[i] ? null : v[i]), fixed ? fixed.lo : 0, fixed ? fixed.hi : hi, ramp, WIND.alpha);
    if (arrows) {
      const L = w.HW * 1.6,
        head = w.HW * 0.45;
      for (let r = 1; r < w.ROWS; r += WIND.every)
        for (let c = (r / WIND.every) % 2 ? WIND.every / 2 : 0; c < w.COLS; c += WIND.every) {
          const i = Grid.tileOn(w, c, r),
            fx = w.flow ? w.flow[2 * i] : w.wind[0],
            fy = w.flow ? w.flow[2 * i + 1] : w.wind[1],
            sp = Math.hypot(fx, fy);
          if (sp < 0.05) continue; // land that stops the air
          const ux = fx / sp,
            uy = fy / sp,
            len = L * Math.min(2, sp),
            tx = w.hx[i] + (ux * len) / 2,
            ty = w.hy[i] + (uy * len) / 2;
          ar.moveTo(w.hx[i] - (ux * len) / 2, w.hy[i] - (uy * len) / 2).lineTo(tx, ty);
          ar.moveTo(tx - ux * head - uy * head * 0.6, ty - uy * head + ux * head * 0.6)
            .lineTo(tx, ty)
            .lineTo(tx - ux * head + uy * head * 0.6, ty - uy * head - ux * head * 0.6);
        }
      ar.stroke({ width: w.R * 0.16, color: 0x10283c, alpha: 0.75, cap: 'round', join: 'round' });
    }
    // a key mark's value at t (0..1 along the ramp): the fixed scale's, in its unit, or the share of the ramp's top as 0 to 100
    const keyValue = (t) => {
      if (!fixed) return Math.round(100 * hi * t);
      const x = Math.round((fixed.lo + (fixed.hi - fixed.lo) * t) * (fixed.mul || 1));
      return fixed.unit ? `${x} ${fixed.unit}` : `${x}`;
    };
    keyEl.innerHTML =
      `<h2 class="menu-label">${name}</h2><ul>` +
      (v
        ? [0, 0.25, 0.5, 0.75, 1]
            .map((t, k) =>
              bandKeyRow('rock', toHex(rampColour(ramp, t)), `${words[k]} <b>${keyValue(t)}</b>`).replace(
                '<li>',
                `<li data-word="${words[k]}">`,
              ),
            )
            .join('')
        : '') +
      `</ul><p>${key(!!v)}</p>`;
  }
  registerOverlay({
    id,
    name,
    icon,
    group: 'nature',
    set(x) {
      on = x;
      layer.visible = x;
      if (x) draw();
      else if (labels) labels.clear();
    },
    refresh() {
      const v = values();
      if (on && labels && v)
        labels.lay(
          {
            value: (i) => (w.water[i] ? null : v[i]),
            label: (x) =>
              String(fixed ? Math.round((x * (fixed.mul || 1)) / fixed.step) * fixed.step : Math.round(100 * x)),
          },
          id,
        );
    },
    reset() {
      of = null;
      if (g) (g.clear(), ar.clear());
      if (labels) labels.clear();
      if (on) draw();
    },
    layer,
    keyEl,
  });
}
windLens(
  'edwind',
  'Wind and its shadow',
  L.edwind,
  $('edwindKey'),
  'shelter',
  SHELTER_RAMP,
  true,
  (has) =>
    has
      ? `The prevailing wind blows from the ${windFrom(w.wind)}` +
        (w.airLayer
          ? `, in an air layer ${w.airLayer} m deep: land that high stops it, and lower hills bend and quicken it`
          : '') +
        (w.airStability > 1 ? `; stability ${w.airStability}: the air would rather go round than climb` : '') +
        '. Woods break it in and up to three tiles behind them. Arrows: the wind, longer where it is stronger. 0 is the full wind, ' +
        '100 the deep lee. Label: the tile\u2019s shelter.'
      : `The prevailing wind blows from the ${windFrom(w.wind)}. This land has no wind shadow reckoned yet.`,
  ['strong', 'fresh', 'light', 'sheltered', 'lee'],
  'wind',
);

// ---- the air pressure ----
const PRESS_RAMP = [
  { at: 0, c: [33, 102, 172] },
  { at: 0.5, c: [247, 247, 247] },
  { at: 1, c: [178, 24, 43] },
];
// a whole number with its sign, a true minus
const signed = (x) => `${Math.round(x) > 0 ? '+' : ''}${deg(x)}`;
(function pressureLens() {
  const layer = L.edpress,
    keyEl = $('edpressKey');
  let g = null,
    on = false,
    of = null,
    labels = null,
    span = 1;
  // the tint spans the 99th percentile of the pressure's size on the map, in Pa, at least 1
  function draw() {
    if (!w || of === w) return;
    of = w;
    if (!g) {
      g = new PIXI.Graphics();
      layer.addChild(g);
      labels = tileLabels(layer);
    }
    g.clear();
    const p = w.pressure;
    if (p) {
      const a = Array.from(p, (x) => Math.abs(x * 100)).sort((x, y) => x - y);
      span = Math.max(1, a[Math.floor(0.99 * (a.length - 1))]);
      rampFill(g, (i) => p[i] * 100, -span, span, PRESS_RAMP, WIND.alpha);
    }
    const rows = [-span, -span / 2, 0, span / 2, span].map((x) =>
      bandKeyRow('rock', toHex(rampColour(PRESS_RAMP, 0.5 + x / (2 * span))), `<b>${signed(x)}</b>`),
    );
    keyEl.innerHTML =
      '<h2 class="menu-label">Air pressure, Pa</h2><ul>' +
      (p ? rows.join('') : '') +
      '</ul><p>' +
      (p
        ? `Against the open wind from the ${windFrom(w.wind)}: higher where the air is slowed in front of a hill, ` +
          'lower where it speeds over a crest or through a gap. 100 Pa is 1 hPa. Label: the tile\u2019s pressure.'
        : 'This land has no air pressure reckoned yet.') +
      '</p>';
  }
  const label = (p) => signed(p * 100);
  registerOverlay({
    id: 'edpress',
    name: 'Air pressure',
    icon: 'wind',
    group: 'nature',
    set(x) {
      on = x;
      layer.visible = x;
      if (x) draw();
      else if (labels) labels.clear();
    },
    refresh() {
      if (on && labels && w.pressure) labels.lay({ value: (i) => w.pressure[i], label }, 'edpress');
    },
    reset() {
      of = null;
      if (g) g.clear();
      if (labels) labels.clear();
      if (on) draw();
    },
    layer,
    keyEl,
  });
})();
// ---- the water's current ----
// The Water current overlay: w.current, the water's prevailing current (gen/currents: the wind drives the surface, the water piled up
// against a shore runs back where it is deep, a sound runs fast; Kim, 20 Dec 2026), as a tint per water tile by its speed, arrows on
// the wind's lattice along the current, longer where it runs faster, and each water tile's label its speed in cm/s.
const CURRENT_RAMP = [
  { at: 0, c: [239, 243, 255] },
  { at: 0.4, c: [158, 202, 225] },
  { at: 0.75, c: [49, 130, 189] },
  { at: 1, c: [8, 48, 107] },
];
const CURRENT_WORDS = ['still', 'slow', 'steady', 'brisk', 'fast'];
(function currentLens() {
  const layer = L.edcurrent,
    keyEl = $('edcurrentKey');
  let g = null,
    ar = null,
    on = false,
    of = null,
    labels = null,
    span = 1;
  const cms = (i) => 100 * Math.hypot(w.current[2 * i], w.current[2 * i + 1]);
  // the tint spans the 99th percentile of the water's speed, in cm/s, at least 1
  function draw() {
    if (!w || of === w) return;
    of = w;
    if (!g) {
      g = new PIXI.Graphics();
      ar = new PIXI.Graphics();
      layer.addChild(g, ar);
      labels = tileLabels(layer);
    }
    g.clear();
    ar.clear();
    const c = w.current;
    if (c) {
      const xs = [];
      for (let i = 0; i < w.N; i++) if (w.water[i]) xs.push(cms(i));
      xs.sort((a, b) => a - b);
      span = Math.max(1, Math.ceil(xs[Math.floor(0.99 * (xs.length - 1))] || 0));
      rampFill(g, (i) => (w.water[i] ? cms(i) : null), 0, span, CURRENT_RAMP, WIND.alpha);
      const Lh = w.HW * 1.6,
        head = w.HW * 0.45;
      for (let r = 1; r < w.ROWS; r += WIND.every)
        for (let col = (r / WIND.every) % 2 ? WIND.every / 2 : 0; col < w.COLS; col += WIND.every) {
          const i = Grid.tileOn(w, col, r),
            sp = w.water[i] ? cms(i) : 0;
          if (sp < 0.5) continue; // still water
          const ux = c[2 * i] / (sp / 100),
            uy = c[2 * i + 1] / (sp / 100),
            len = Lh * Math.min(2, 0.4 + (1.6 * sp) / span),
            tx = w.hx[i] + (ux * len) / 2,
            ty = w.hy[i] + (uy * len) / 2;
          ar.moveTo(w.hx[i] - (ux * len) / 2, w.hy[i] - (uy * len) / 2).lineTo(tx, ty);
          ar.moveTo(tx - ux * head - uy * head * 0.6, ty - uy * head + ux * head * 0.6)
            .lineTo(tx, ty)
            .lineTo(tx - ux * head + uy * head * 0.6, ty - uy * head - ux * head * 0.6);
        }
      ar.stroke({ width: w.R * 0.16, color: 0x10283c, alpha: 0.75, cap: 'round', join: 'round' });
    }
    const rows = [0, 0.25, 0.5, 0.75, 1].map((t, k) =>
      bandKeyRow(
        'rock',
        toHex(rampColour(CURRENT_RAMP, t)),
        `${CURRENT_WORDS[k]} <b>${Math.round(span * t)}</b>`,
        CURRENT_WORDS[k],
      ),
    );
    keyEl.innerHTML =
      '<h2 class="menu-label">Water current, cm/s</h2><ul>' +
      (c ? rows.join('') : '') +
      '</ul><p>' +
      (c
        ? `The wind from the ${windFrom(w.wind)} drives the water: open water drifts with it, water piled against a shore runs ` +
          'back where it is deep, the earth\u2019s turn bends it to the right, and a narrow sound runs fast. Arrows: the current. Label: the tile\u2019s speed.'
        : 'This land has no current reckoned yet.') +
      '</p>';
  }
  registerOverlay({
    id: 'edcurrent',
    name: 'Water current',
    icon: 'current',
    group: 'nature',
    set(x) {
      on = x;
      layer.visible = x;
      if (x) draw();
      else if (labels) labels.clear();
    },
    refresh() {
      if (on && labels && w.current)
        labels.lay({ value: (i) => (w.water[i] ? cms(i) : null), label: (x) => String(Math.round(x)) }, 'edcurrent');
    },
    reset() {
      of = null;
      if (g) (g.clear(), ar.clear());
      if (labels) labels.clear();
      if (on) draw();
    },
    layer,
    keyEl,
  });
})();
windLens(
  'edrain',
  'Rain',
  L.edrain,
  $('edrainKey'),
  'rain',
  RAIN_RAMP,
  false,
  () =>
    `Rain from the wind off the sea, from the ${windFrom(w.wind)}, in mm a year. ` +
    'The dry land in the lee of the hills is the rain shadow. Label: the tile\u2019s rain in mm.',
  ['dry', 'light', 'moderate', 'wet', 'very wet'],
  'freshwater',
  RAIN_SCALE,
);

// The Ground moisture overlay (Kim, 20 Dec 2026): w.hm, how wet the ground lies, 0 to 1 on one fixed scale: the local wetness of the slopes
// the wind's rain meets, the valley floors and some noise (gen/climate moisture), dealt out so each biome keeps its share. What reads it:
// a field loses fertility above WET.from (sim/crops), a wood is pine from COVER.forest, low land marsh above COVER.marshWet (gen/biomes).
// Each land tile's label is its moisture, 0 to 100.
const MOIST_RAMP = [
  { at: 0, c: [166, 97, 26] },
  { at: 0.35, c: [245, 235, 200] },
  { at: 0.6, c: [128, 205, 193] },
  { at: 0.8, c: [53, 151, 143] },
  { at: 1, c: [8, 64, 129] },
];
windLens(
  'edmoist',
  'Ground moisture',
  L.edmoist,
  $('edmoistKey'),
  'hm',
  MOIST_RAMP,
  false,
  () =>
    'How wet the ground lies: wet where slopes face the rain-bringing wind and on valley floors. ' +
    'Fields lose yield above 45; woods are pine above 70; low land is marsh above 80. Label: the tile\u2019s moisture.',
  ['dry', 'fresh', 'moist', 'wet', 'soaked'],
  'moisture',
  { lo: 0, hi: 1, unit: '', step: 1, mul: 100 },
);

// ---- the temperature ----
// The climate's normal per tile (w.tJan, w.tJul, tileTemps): by the row's latitude, colder with height and milder in winter, cooler in
// summer by the open sea (world/climate tiles; shown on Kim's word, 16 Dec 2026).
// Land is tinted by its January mean; each land tile's label is its winter and summer means (tempParts), in whole degrees.
const TEMP_RAMP = [
  { at: 0, c: [49, 54, 149] },
  { at: 0.35, c: [116, 173, 209] },
  { at: 0.55, c: [224, 243, 248] },
  { at: 0.75, c: [253, 174, 97] },
  { at: 1, c: [165, 0, 38] },
];
const TEMP = { alpha: 0.65 };
let tpG = null,
  tpOn = false,
  tpFor = null,
  tpJan = null,
  tpJul = null,
  tpLabels = null;
function measureTemps(wd) {
  const jan = new Float32Array(wd.N),
    jul = new Float32Array(wd.N);
  for (let i = 0; i < wd.N; i++) [jan[i], jul[i]] = tileTemps(wd, i);
  return { jan, jul };
}
function drawTemps() {
  if (!w || tpFor === w) return;
  tpFor = w;
  if (!tpG) {
    tpG = new PIXI.Graphics();
    L.edtemp.addChild(tpG);
    tpLabels = tileLabels(L.edtemp);
  }
  tpG.clear();
  const { jan, jul } = measureTemps(w);
  tpJan = jan;
  tpJul = jul;
  // the ramp spans the land's own range, so that the pattern shows on every map (at least 4 degrees)
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < w.N; i++) if (!w.water[i]) ((lo = Math.min(lo, jan[i])), (hi = Math.max(hi, jan[i])));
  lo = Math.floor(lo);
  hi = Math.max(lo + 4, Math.ceil(hi));
  rampFill(tpG, (i) => (w.water[i] ? null : jan[i]), lo, hi, TEMP_RAMP, TEMP.alpha);
  const steps = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(lo + (hi - lo) * t));
  $('edtempKey').innerHTML =
    '<h2 class="menu-label">January mean, \u00b0C</h2><ul>' +
    steps
      .map((t) => bandKeyRow('rock', toHex(rampColour(TEMP_RAMP, (t - lo) / (hi - lo))), `<b>${deg(t)}\u00b0</b>`))
      .join('') +
    "</ul><p>The climate's normal, a tile at a time: colder to the north and up high, milder in winter and cooler in summer " +
    'by the open sea. Label: the winter mean, then the summer mean.</p>';
}
const deg = (t) => `${Math.round(t) || 0}`.replace('-', '−');
// a temperature label: "<winter mean>° <winter icon> / <summer mean>° <summer icon>" (Kim, 17 Dec 2026)
const tempParts = (jan, jul) => [`${deg(jan)}°`, { season: 3 }, ` / ${deg(jul)}°`, { season: 1 }];
function setTemps(on) {
  tpOn = on;
  L.edtemp.visible = on;
  if (on) drawTemps();
  else if (tpLabels) tpLabels.clear();
}
function refreshTemps() {
  if (tpOn && tpLabels && tpJan)
    tpLabels.lay(
      {
        value: (i) => (w.water[i] ? null : [tpJan[i], tpJul[i]]),
        label: ([jan, jul]) => tempParts(jan, jul),
        join: (vs) => [meanOf(vs.map((v) => v[0])), meanOf(vs.map((v) => v[1]))],
      },
      't',
    );
}
function resetTemps() {
  tpFor = null;
  if (tpG) tpG.clear();
  if (tpLabels) tpLabels.clear();
  if (tpOn) drawTemps();
}
registerOverlay({
  id: 'edtemp',
  name: 'Temperature',
  icon: 'temp',
  group: 'nature',
  set: setTemps,
  refresh: refreshTemps,
  reset: resetTemps,
  layer: L.edtemp,
  keyEl: $('edtempKey'),
});
