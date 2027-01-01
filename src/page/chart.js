// @sys page/chart: the sea chart behind the loading screen: the islands inked in as they are made, a compass rose, and a ship that sails with the work done
// The sheet is drawn once, and each island on a canvas of its own size over it, so an island coming in redraws nothing else; what moves
// (an island fading in, the ship) is moved by the browser's compositor, which goes on while the page is busy. All of it is let go of when
// the game comes into sight.
const loaderArt = $('loaderArt'),
  chartShip = $('chartShip'),
  CHART = {
    ink: '#3a2f22',
    land: '#dcc48c',
    hill: '#cdb277',
    wood: '#6f8354',
    paper: '#ecdfbd',
    red: '#a8392b',
    light: '#f3e8cb',
  };
let chart = null; // {room, sail, s, x, y}: a map unit in px, and where the map's corner stands, set by the first land; null while none is up
// px: between the map and the sheet's frame, between the map and the words, left free at the foot for the build's line; canvas px a px, at most
const SHEET = { edge: 14, gap: 16, foot: 60, dpr: 2 };

// An island's canvas, of w by h px at x, y on the chart, its context scaled to px.
function chartCanvas(x, y, w, h) {
  const q = Math.min(devicePixelRatio || 1, SHEET.dpr),
    c = makeCanvas(Math.ceil(w * q), Math.ceil(h * q)),
    g = c.getContext('2d');
  c.className = 'isle';
  c.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  g.scale(q, q);
  g.lineJoin = 'round';
  loaderArt.insertBefore(c, chartShip);
  return g;
}
function chartRose(x, y, r) {
  const q = (v) => (v * r).toFixed(2);
  let out = [0.62, 0.68].map((k) => `<circle r="${q(k)}"/>`).join('');
  // the points, the least first: [how many, length, half width, turned by degrees]
  for (const [n, long, wide, turn] of [
    [8, 0.55, 0.1, 22.5],
    [4, 0.8, 0.13, 45],
    [4, 1, 0.15, 0],
  ])
    for (let k = 0; k < n; k++)
      for (const side of [-1, 1])
        out +=
          `<path transform="rotate(${turn + (k * 360) / n})" d="M0 0L${q(side * wide)} ${q(-wide * 1.15)}L0 ${q(-long)}Z" ` +
          `fill="${side < 0 ? CHART.light : turn ? CHART.ink : CHART.red}"/>`;
  return (
    `<g transform="translate(${x} ${y})" stroke-width=".8">${out}` +
    `<text y="${q(-1.07)}" font-size="${q(0.3)}" fill="${CHART.ink}" stroke="none">N</text></g>`
  );
}
// The empty sheet: its frame, the lines of the wind and the rose. SVG, for a canvas of the whole screen takes
// some 5 MB on a phone.
function chartOpen() {
  chartClose();
  const w = innerWidth,
    h = innerHeight,
    card = loader.querySelector('.load-card').getBoundingClientRect(),
    top = parseFloat(getComputedStyle(loaderArt).paddingTop) || 0, // the phone's own bar
    foot = h - SHEET.foot - card.bottom, // what is free under the words
    tall = w < h, // the map stands over the words on a phone held upright, behind them on a wide screen
    y = tall ? top + SHEET.edge : 2 * SHEET.edge;
  // `room`: where the map may stand, px
  chart = {
    s: 0,
    room: {
      x: SHEET.edge + 4,
      y,
      w: w - 2 * SHEET.edge - 8,
      h: Math.max(60, tall ? card.top - y - SHEET.gap : h - 2 * y),
    },
  };
  const r = clamp(foot * 0.34, 20, 56),
    rx = w - r - 40,
    ry = card.bottom + foot / 2 + r * 0.15;
  let winds = '';
  for (let k = 0; k < 32; k++) {
    const a = (k * Math.PI) / 16;
    winds += `M${rx} ${ry}L${(rx + (w + h) * Math.cos(a)).toFixed(1)} ${(ry + (w + h) * Math.sin(a)).toFixed(1)}`;
  }
  const sheet = $('chartSheet');
  sheet.setAttribute('viewBox', `0 0 ${w} ${h}`);
  sheet.innerHTML =
    `<path d="${winds}" stroke="rgba(120, 70, 40, 0.2)" stroke-width=".6"/>` +
    `<rect x="7" y="7" width="${w - 14}" height="${h - 14}" stroke-width="1.4"/>` +
    `<rect x="11" y="11" width="${w - 22}" height="${h - 22}" stroke-width=".6"/>` +
    chartRose(rx, ry, r);
  // the ship's way: from the sheet's left toward the rose
  chart.sail = { x: 62, y: ry + r * 0.6, far: Math.max(0, rx - r - 62 - 46), size: clamp(foot / 120, 0.5, 1) };
  chartSail(0);
  chartShip.hidden = false;
}
// The ship where the work done (0 to 1) has brought it.
function chartSail(p) {
  if (!chart) return;
  const { x, y, far, size } = chart.sail;
  chartShip.style.transform = `translate(${(x + far * p).toFixed(1)}px, ${(y - 14 * p * size).toFixed(1)}px) scale(${size.toFixed(2)})`;
}
// Land as it is made: a world, or the ground of one island (gen.ts GenOptions raised) whose corner lies at dx, dy map units on a map
// of W by H.
function chartLand({ hx, hy, nb, he, hm, hrnd, water, R, metres, ...own }, dx = 0, dy = 0, W = own.W, H = own.H) {
  if (!chart) return;
  if (!chart.s) {
    const { x, y, w, h } = chart.room,
      s = Math.min(w / W, h / H);
    Object.assign(chart, { s, x: x + (w - W * s) / 2, y: y + (h - H * s) / 2 });
  }
  const { s } = chart,
    land = [],
    coast = [];
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity,
    wet = 0;
  for (let i = 0; i < water.length; i++) {
    if (water[i]) continue;
    land.push(i);
    wet += hm[i];
    x0 = Math.min(x0, hx[i]);
    x1 = Math.max(x1, hx[i]);
    y0 = Math.min(y0, hy[i]);
    y1 = Math.max(y1, hy[i]);
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d];
      if (j < 0 || !water[j]) continue;
      coast.push(i);
      break;
    }
  }
  if (!land.length) return;
  wet /= land.length;
  const pad = 10, // px round the land for the water lines and the signs
    X = (i) => (hx[i] - x0) * s + pad,
    Y = (i) => (hy[i] - y0) * s + pad,
    g = chartCanvas(
      chart.x + (x0 + dx) * s - pad,
      chart.y + (y0 + dy) * s - pad,
      (x1 - x0) * s + 2 * pad,
      (y1 - y0) * s + 2 * pad,
    );
  // the shore as lines from each coast tile to the next, the land as strips along its rows: a path of every tile's hexagon took ten times as long
  const shore = new Path2D(),
    shores = new Set(coast);
  for (const i of coast) {
    shore.moveTo(X(i), Y(i));
    shore.lineTo(X(i) + 0.01, Y(i)); // a skerry of one tile is a dot
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d];
      if (j <= i || !shores.has(j)) continue;
      shore.moveTo(X(i), Y(i));
      shore.lineTo(X(j), Y(j));
    }
  }
  g.lineCap = 'round';
  // lines along the shore, the faintest farthest out, as on old charts
  for (const [wide, a] of [
    [12, 0.18],
    [8.4, 0.3],
    [5, 0.5],
  ]) {
    g.strokeStyle = `rgba(58, 90, 100, ${a})`;
    g.lineWidth = wide + 1.1;
    g.stroke(shore);
    g.strokeStyle = CHART.paper;
    g.lineWidth = wide;
    g.stroke(shore);
  }
  g.fillStyle = CHART.land;
  const row = 1.5 * R * s;
  for (let k = 0, n; k < land.length; k = n + 1) {
    n = k;
    while (land[n + 1] === land[n] + 1 && hy[land[n + 1]] === hy[land[k]]) n++;
    g.fillRect(X(land[k]), Y(land[k]) - row / 2, X(land[n]) - X(land[k]), row + 0.3);
  }
  g.strokeStyle = CHART.ink;
  g.lineWidth = 1.1;
  g.stroke(shore);
  // a hill where the land is high and a tree where it is moist, strewn at least `apart` px from each other, none on the shore
  const apart = 9,
    signs = new Map(), // the signs by cell of `apart` px
    cell = (a, b) => signs.get(a + 1000 * b);
  g.lineWidth = 0.8;
  const at = [];
  for (const i of land.sort((a, b) => hrnd[a] - hrnd[b])) {
    if (shores.has(i) || nb.subarray(i * 6, i * 6 + 6).some((j) => shores.has(j))) continue;
    const high = he[i] * metres > 80;
    if (!high && hm[i] < wet) continue;
    const a = Math.floor(X(i) / apart),
      b = Math.floor(Y(i) / apart);
    let free = true;
    for (let k = 0; k < 9 && free; k++) {
      const o = cell(a - 1 + (k % 3), b - 1 + ((k / 3) | 0));
      free = o === undefined || Math.hypot(X(o) - X(i), Y(o) - Y(i)) >= apart;
    }
    if (!free) continue;
    signs.set(a + 1000 * b, i);
    at.push(i);
  }
  // from the back to the front, so that a nearer sign stands before a farther one
  for (const i of at.sort((a, b) => hy[a] - hy[b])) {
    const high = he[i] * metres > 80;
    const x = X(i),
      y = Y(i);
    g.beginPath();
    if (high) {
      g.moveTo(x - 4.5, y + 2);
      g.quadraticCurveTo(x - 1, y - 7, x + 1, y - 4.5);
      g.quadraticCurveTo(x + 4, y - 3, x + 5.5, y + 2);
    } else {
      g.moveTo(x - 2.1, y + 1);
      g.lineTo(x, y - 5);
      g.lineTo(x + 2.1, y + 1);
      g.closePath();
    }
    g.fillStyle = high ? CHART.hill : CHART.wood;
    g.fill();
    g.stroke();
  }
}
// The chart let go of, its canvases emptied at once: a phone keeps a dropped canvas's memory until it collects it (page/memory).
function chartClose() {
  chart = null;
  chartShip.hidden = true;
  $('chartSheet').innerHTML = '';
  for (const c of loaderArt.querySelectorAll('canvas')) {
    c.width = c.height = 0;
    c.remove();
  }
}
loader.addEventListener('transitionend', (e) => {
  if (e.target === loader && loader.classList.contains('done')) chartClose();
});
