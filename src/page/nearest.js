// @sys page/nearest: the Nearest village overlay: every place's walking time to the village nearest it, with contours, and where two are as near
// ---- the walk to the nearest village (sim/routes reachCosts, from every green at once) ----
// Kim, 29 Dec 2026: a view of the Reach lens beside the time from one tile. The land is coloured by the walking time from the nearest
// village's green, by the way a walker chooses (the ground as it stands, ice and worn paths included; unladen, one way), with a dark line
// at each time of WALKTO.hours and a red line where two villages are equally far. Drawn smooth: a point's time lies between those of
// the three tiles about it. Land with no way to a village by land is left as it is. Each tile's label is its time.
// Measured again every WALKTO.every seconds while shown. Only the tiles whose village is another, or whose time has moved by more than
// WALKTO.stir of itself or into another band, are painted again, and only their squares of the picture (WALKTO.square pixels) sent to the graphics card anew.
const WALKTO = {
  hours: [0.5, 1, 2, 3, 4, 6],
  every: 5,
  stir: 0.1,
  up: 4, // pixels a cell of the coarse grid
  square: 256,
  alpha: 165,
  line: 0.6, // half a contour's width and half a border's, in pixels
  border: 1.3,
  frame: 60, // tiles painted between two looks at the clock
};
const NEAR_COLOUR = [0xfff5c8, 0xfee08a, 0xfec44f, 0xfb9a3a, 0xe0701c, 0xb04a10, 0x702c0c]; // near to far; the last beyond the last hour
const NEAR_INK = [44, 32, 28],
  NEAR_BORDER = [150, 24, 24];
let nearSquares = new Map(), // the picture's squares with land in them, by their place: {img, g, s}
  nearDots = null,
  nearLabels = null,
  nearOn = false,
  nearAt = -1,
  nearHours = null, // each tile's walking hours, NaN with no way by land
  nearBy = null, // the green each is nearest to
  nearSaid = null, // the hours and greens as painted: {hours, by}
  nearTodo = [], // the tiles still to be painted again
  nearCost = [];
const nearJob = slowly();
const nearBandOf = (h) => {
  const k = WALKTO.hours.findIndex((x) => h <= x);
  return k < 0 ? WALKTO.hours.length : k;
};
const nearGreens = () => [...new Set(st.villages.filter((v) => v.farmsteads.length).map(villageSpot))];
// Every tile's hours and its village, into nearHours and nearBy.
function nearMeasure() {
  const { passable } = VB['sim/walking'],
    speed = VB['sim/rules'].SPEED,
    targets = [];
  nearHours = new Float32Array(w.N).fill(NaN);
  nearBy = new Int32Array(w.N).fill(-1);
  for (let i = 0; i < w.N; i++) if (passable(w, i)) targets.push(i);
  nearCost = VB['sim/routes'].reachCosts(w, nearGreens(), Infinity, targets, nearCost, nearBy);
  targets.forEach((i, t) => {
    if (nearCost[t] !== null) nearHours[i] = nearCost[t] / speed;
  });
}
// The tiles to paint again: those that differ from what is painted (all with a way, when nothing is), and the ones beside them.
function nearStirred() {
  const out = new Set(),
    was = nearSaid;
  for (let i = 0; i < w.N; i++) {
    const h = nearHours[i],
      h0 = was ? was.hours[i] : NaN;
    if (h >= 0 || h0 >= 0)
      if (
        !(h >= 0 && h0 >= 0) ||
        nearBy[i] !== was.by[i] ||
        nearBandOf(h) !== nearBandOf(h0) ||
        Math.abs(h - h0) > WALKTO.stir * h0
      ) {
        out.add(i);
        for (let d = 0; d < 6; d++) if (w.nb[i * 6 + d] >= 0) out.add(w.nb[i * 6 + d]);
      }
  }
  return out;
}
// The colour of the map at map units x, y, into D at o, if its own tile is `own`, from the three tiles whose centres stand about the
// point; false, and nothing written, on another tile.
const nearC = {
  at: [0, 0, 0],
  share: [0, 0, 0],
  h: [0, 0, 0],
  rgb: NEAR_COLOUR.map((c) => [c >> 16, (c >> 8) & 255, c & 255]),
};
function nearPoint(x, y, own, D, o) {
  const { R, HW, AP, COLS, ROWS } = w,
    { at, share, h, rgb } = nearC,
    fr = (y - R) / (1.5 * R),
    fq = (x - AP) / HW - fr / 2,
    q = Math.floor(fq),
    r = Math.floor(fr),
    u = fq - q,
    v = fr - r,
    far = u + v > 1, // the farther of the two triangles of the cell
    tile = (q, r) => {
      const col = q + ((r - (r & 1)) >> 1);
      return r >= 0 && r < ROWS && col >= 0 && col < COLS ? r * COLS + col : -1;
    };
  share[0] = far ? u + v - 1 : 1 - u - v;
  share[1] = far ? 1 - v : u;
  share[2] = far ? 1 - u : v;
  const k0 = share[1] > share[0] ? (share[2] > share[1] ? 2 : 1) : share[2] > share[0] ? 2 : 0;
  at[0] = far ? tile(q + 1, r + 1) : tile(q, r);
  at[1] = tile(q + 1, r);
  at[2] = tile(q, r + 1);
  if (at[k0] !== own) return false;
  let sum = 0,
    n = 0,
    mine = 0; // the share of the point's own village
  for (let k = 0; k < 3; k++) {
    h[k] = at[k] < 0 ? NaN : nearHours[at[k]];
    if (h[k] >= 0) ((sum += h[k]), n++);
    if (!(h[k] >= 0) || nearBy[at[k]] === nearBy[own]) mine += share[k];
  }
  for (let k = 0; k < 3; k++) if (!(h[k] >= 0)) h[k] = sum / n; // water or no way: as the land beside it
  const here = h[0] * share[0] + h[1] * share[1] + h[2] * share[2],
    px = w.STEP / WALKTO.up, // a pixel in map units
    // how fast the hours grow here, a pixel: the slope of the plane through the three
    dx = far ? h[0] - h[2] : h[1] - h[0],
    dy = far ? h[0] - h[1] : h[2] - h[0],
    slope = Math.hypot(dx / HW, (dy - dx / 2) / (1.5 * R)) * px,
    // a line between villages, where the shares of the point's village and of the others are even
    edge = mine < 1 - 1e-9 ? clamp(WALKTO.border + 0.5 - (Math.abs(mine - 0.5) * 1.5 * R) / px, 0, 1) : 0;
  let on = edge;
  if (!edge && slope > 0)
    for (const e of WALKTO.hours) on = Math.max(on, 0.8 * clamp(WALKTO.line + 0.5 - Math.abs(here - e) / slope, 0, 1));
  const line = edge ? NEAR_BORDER : NEAR_INK,
    c = rgb[nearBandOf(here)];
  for (let k = 0; k < 3; k++) D[o + k] = c[k] + (line[k] - c[k]) * on;
  D[o + 3] = WALKTO.alpha + (255 - WALKTO.alpha) * on;
  return true;
}
// Square (a, b) of the picture, made when its first tile is painted.
function nearSquare(a, b) {
  const key = a + b * 4096;
  let q = nearSquares.get(key);
  if (!q) {
    const n = WALKTO.square,
      px = w.STEP / WALKTO.up,
      c = makeCanvas(n, n),
      g = c.getContext('2d'),
      s = new PIXI.Sprite(texFrom(c, { scaleMode: 'linear' }));
    s.scale.set(px);
    s.position.set(a * n * px, b * n * px);
    L.nearest.addChildAt(s, 0);
    nearSquares.set(key, (q = { g, s, img: g.createImageData(n, n) }));
  }
  return q;
}
// The tiles `list` painted, each on the pixels that are its own.
function nearPaint(list) {
  const px = w.STEP / WALKTO.up,
    n = WALKTO.square,
    touched = new Set();
  for (const i of list) {
    const way = nearHours[i] >= 0,
      x1 = Math.floor((w.hx[i] + w.HW / 2) / px),
      y1 = Math.floor((w.hy[i] + w.R) / px);
    for (let y = Math.max(0, Math.floor((w.hy[i] - w.R) / px)); y <= y1; y++)
      for (let x = Math.max(0, Math.floor((w.hx[i] - w.HW / 2) / px)); x <= x1; x++) {
        const mx = (x + 0.5) * px,
          my = (y + 0.5) * px;
        if (!way && Grid.hexAt(w, mx, my) !== i) continue;
        const a = Math.floor(x / n),
          b = Math.floor(y / n);
        if (!way && !nearSquares.has(a + b * 4096)) continue; // nothing to wipe
        const q = nearSquare(a, b),
          o = ((y - b * n) * n + x - a * n) * 4;
        if (!way) q.img.data[o + 3] = 0;
        else if (!nearPoint(mx, my, i, q.img.data, o)) continue;
        touched.add(q);
      }
  }
  for (const q of touched) {
    q.g.putImageData(q.img, 0, 0);
    q.s.texture.source.update();
  }
}
function nearKey() {
  const time = (h) => (h < 1 ? `${h * 60} min` : `${h} h`),
    last = WALKTO.hours[WALKTO.hours.length - 1],
    row = (c, mark, text) => `<li data-mark="${mark}"><i class="rock" style="background:${hex6(c)}"></i>${text}</li>`;
  $('nearestKey').innerHTML =
    '<h2 class="menu-label">Walk to the nearest village</h2><ul>' +
    WALKTO.hours.map((h, k) => row(NEAR_COLOUR[k], reachMark(h), `Within ${time(h)}`)).join('') +
    row(NEAR_COLOUR[WALKTO.hours.length], `&gt;${reachMark(last)}`, 'Further, by land') +
    '</ul><p>One way, on foot. Red line: two villages are as near. No colour: no way by land.</p>';
}
function nearWipe() {
  for (const { s } of nearSquares.values()) dropPicture(s);
  nearSquares = new Map();
  nearSaid = null;
  nearTodo = [];
  nearJob.stop();
  if (nearDots) nearDots.clear();
  if (nearLabels) nearLabels.clear();
}
// The next n tiles to paint again, painted; what is painted is kept (nearSaid), the rest as they were.
function nearStep(n) {
  const list = nearTodo.splice(0, n);
  nearPaint(list);
  for (const i of list) ((nearSaid.hours[i] = nearHours[i]), (nearSaid.by[i] = nearBy[i]));
}
function* nearSteps() {
  while (nearTodo.length) {
    nearStep(WALKTO.frame);
    yield;
  }
}
// Tiles in the order of the picture's squares they lie in, the square nearest the middle of the screen first: what is seen is painted
// first, and a square goes to the graphics card few times.
function bySquares(list) {
  const side = (WALKTO.square * w.STEP) / WALKTO.up,
    far = (i) => {
      const a = Math.floor(w.hx[i] / side),
        b = Math.floor(w.hy[i] / side);
      return Math.hypot((a + 0.5) * side - cam.x, (b + 0.5) * side - cam.y) * 16 + (a + b * 64) * 1e-3;
    };
  return list
    .map((i) => ({ i, d: far(i) }))
    .sort((p, q) => p.d - q.d)
    .map((x) => x.i);
}
function drawNearest() {
  if (!w || !st) return;
  nearAt = time;
  nearMeasure();
  nearTodo = bySquares([...nearStirred()]);
  if (!nearSaid) nearSaid = { hours: new Float32Array(w.N).fill(NaN), by: new Int32Array(w.N).fill(-1) };
  nearJob.start(nearSteps());
  if (!nearDots) {
    nearDots = new PIXI.Graphics();
    L.nearest.addChild(nearDots);
    nearLabels = tileLabels(L.nearest);
  }
  nearDots.clear();
  for (const i of nearGreens()) nearDots.circle(w.hx[i], w.hy[i], w.R * 0.6);
  nearDots.fill({ color: 0xffffff }).stroke({ width: w.R * 0.2, color: 0x2c201c });
  nearKey();
}
function setNearest(on) {
  nearOn = on;
  L.nearest.visible = on;
  if (on) drawNearest();
  else if (nearLabels) nearLabels.clear();
}
function refreshNearest() {
  if (!nearOn || !w || !st) return;
  if (time - nearAt >= WALKTO.every) drawNearest();
  nearJob.run();
  if (nearLabels && nearHours)
    nearLabels.lay(
      {
        value: (i) => (nearHours[i] >= 0 ? nearHours[i] : null),
        label: (h) => (h < 1 ? `${Math.round(h * 12) * 5}m` : `${h < 10 ? +h.toFixed(1) : Math.round(h)}h`),
      },
      `near${nearAt}`,
    );
}
function resetNearest() {
  nearWipe();
  if (nearOn) drawNearest();
}
registerOverlay({
  id: 'nearest',
  name: 'Nearest village',
  icon: 'reach',
  group: 'ways',
  set: setNearest,
  refresh: refreshNearest,
  reset: resetNearest,
  layer: L.nearest,
  keyEl: $('nearestKey'),
});
