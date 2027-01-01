// @sys page/chart: the sea chart behind the loading screen: the islands inked in as they are made, a compass rose, and a ship that sails with the work done
// The sheet is drawn once, and each island on a canvas of its own size over it, so an island coming in redraws nothing else; what moves
// (an island fading in, the ship) is moved by the browser's compositor, which goes on while the page is busy. All of it is let go of when
// the game comes into sight.
const loaderArt = $('loaderArt'),
  chartShip = $('chartShip'),
  CHART = {
    ink: '#3a2f22',
    land: '#c3cf94',
    hill: '#d3b679',
    wood: '#4f7048',
    paper: '#ecdfbd',
    red: '#a8392b',
    light: '#f3e8cb',
  };
// {room, sail, done, s, x, y}: where the map may stand, the ship's way, the work done (0 to 1), a map unit in px, and where the map's corner stands, both set
// by the first land; null while none is up
let chart = null;
// px: between the map and the sheet's frame, between the map and the words; canvas px a px, at most; how
// much wider than the sheet the islands may be; the outer and the inner line of the frame from the screen's edge, and the radius of the outer
// at a rounded corner of the screen: no page is told the screen's own, 47 to 62 px on iPhones, and 42 stays inside all of them
const SHEET = { edge: 14, gap: 10, dpr: 2, over: 1.35, lines: [7, 11], round: 42 };

// An island's canvas, of w by h px at x, y on the chart, its context scaled to px.
function chartCanvas(x, y, w, h) {
  const q = Math.min(devicePixelRatio || 1, SHEET.dpr),
    c = makeCanvas(Math.ceil(w * q), Math.ceil(h * q)),
    g = c.getContext('2d');
  c.className = 'isle';
  c.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  g.scale(q, q);
  g.lineJoin = 'round';
  $('chartSea').appendChild(c);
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
// The radii of the frame's corners `inset` px from the screen's edge, [top, bottom]: rounded where the phone's screen is. The room it keeps
// free at the foot (the home bar) tells that the page reaches the screen's foot, at a side that the phone is held sideways.
function chartCorners(inset) {
  const { paddingTop, paddingBottom, paddingLeft, paddingRight } = getComputedStyle(loaderArt),
    r = SHEET.round + SHEET.lines[0] - inset,
    side = parseFloat(paddingLeft) + parseFloat(paddingRight) > 0;
  return [side || parseFloat(paddingTop) > 0 ? r : 0, side || parseFloat(paddingBottom) > 0 ? r : 0];
}
// The frame's line `inset` px from the edge of a screen of w by h px.
function chartFrame(inset, w, h) {
  const [t, b] = chartCorners(inset),
    x = w - inset,
    y = h - inset,
    arc = (r, dx, dy) => `a${r} ${r} 0 0 1 ${dx * r} ${dy * r}`;
  return (
    `M${inset + t} ${inset}H${x - t}${arc(t, 1, 1)}V${y - b}${arc(b, -1, 1)}` +
    `H${inset + b}${arc(b, -1, -1)}V${inset + t}${arc(t, 1, -1)}Z`
  );
}
function chartOpen() {
  chartClose();
  chart = { s: 0, done: 0 };
  chartLay();
  chartShip.hidden = false;
}
// The empty sheet, for the screen as it is: its frame, the lines of the wind and the rose. SVG, for a canvas of the whole screen takes
// some 5 MB on a phone.
function chartLay() {
  const w = loaderArt.clientWidth, // not the window's, which may be the old ones after the screen has grown (page/setup)
    h = loaderArt.clientHeight,
    old = chart.room,
    at = (part) => loader.querySelector(part).getBoundingClientRect(),
    y = at('.load-title').bottom + SHEET.gap,
    free = at('.load-foot').top - SHEET.gap - y, // between the title and what stands at the foot: the map, and the ship's way under it
    way = clamp(free * 0.3, 46, 116);
  // `room`: where the map may stand, px
  chart.room = { x: SHEET.edge + 4, y, w: w - 2 * SHEET.edge - 8, h: Math.max(60, free - way - SHEET.gap) };
  if (chart.s)
    chartShift(chart.room.x - old.x + (chart.room.w - old.w) / 2, chart.room.y - old.y + (chart.room.h - old.h) / 2);
  const r = way * 0.42,
    rx = w - r - 40,
    ry = y + free - way / 2 + r * 0.15;
  let winds = '';
  for (let k = 0; k < 32; k++) {
    const a = (k * Math.PI) / 16;
    winds += `M${rx} ${ry}L${(rx + (w + h) * Math.cos(a)).toFixed(1)} ${(ry + (w + h) * Math.sin(a)).toFixed(1)}`;
  }
  const sheet = $('chartSheet'),
    [outer, inner] = SHEET.lines,
    [t, b] = chartCorners(inner);
  $('chartSea').style.clipPath = `inset(${inner}px round ${t}px ${t}px ${b}px ${b}px)`;
  sheet.setAttribute('viewBox', `0 0 ${w} ${h}`);
  sheet.innerHTML =
    `<path d="${winds}" stroke="rgba(120, 70, 40, 0.2)" stroke-width=".6"/>` +
    `<path d="${chartFrame(outer, w, h)}" stroke-width="1.4"/>` +
    `<path d="${chartFrame(inner, w, h)}" stroke-width=".6"/>` +
    chartRose(rx, ry, r);
  // the ship's way: from the sheet's left toward the rose
  chart.sail = { x: 62, y: ry + r * 0.6, far: Math.max(0, rx - r - 62 - 46), size: way / 116 };
  chartSail(chart.done);
}
// The islands already inked in, and those to come, moved by dx, dy px: they keep to the middle of their room.
function chartShift(dx, dy) {
  chart.x += dx;
  chart.y += dy;
  for (const c of loaderArt.querySelectorAll('canvas')) {
    c.style.left = `${parseFloat(c.style.left) + dx}px`;
    c.style.top = `${parseFloat(c.style.top) + dy}px`;
  }
}
// The ship where the work done (0 to 1) has brought it.
function chartSail(p) {
  if (!chart) return;
  chart.done = p;
  const { x, y, far, size } = chart.sail;
  chartShip.style.transform = `translate(${(x + far * p).toFixed(1)}px, ${(y - 14 * p * size).toFixed(1)}px) scale(${size.toFixed(2)})`;
}
// The bounds and the middle of the points [x, y].
function chartBounds(points) {
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, x: 0, y: 0 };
  for (const [x, y] of points) {
    b.x0 = Math.min(b.x0, x);
    b.x1 = Math.max(b.x1, x);
    b.y0 = Math.min(b.y0, y);
    b.y1 = Math.max(b.y1, y);
    b.x += x / points.length;
    b.y += y / points.length;
  }
  return b;
}
// Land as it is made: a world, or the ground of one island (gen.ts GenOptions raised) whose corner lies at dx, dy map units. plan: the
// islands' (gen/isles), for where all the map's land will stand, which fills the room there is; without one, the land's own bounds do.
function chartLand({ hx, hy, nb, he, hm, hrnd, water, R, HW, metres }, dx = 0, dy = 0, plan = undefined) {
  if (!chart) return;
  if (!chart.s) {
    const b = chartBounds(
        plan
          ? plan.isles.flatMap((i) => i.land.map(([col, row]) => [(col + 0.75) * HW, (row * 1.5 + 1) * R]))
          : [...water.keys()].filter((i) => !water[i]).map((i) => [hx[i], hy[i]]),
      ),
      { x, y, w, h } = chart.room,
      wide = b.x1 - b.x0,
      high = b.y1 - b.y0,
      // as large as the room is high, its outlying islands cut by the frame as on a chart, but no more than SHEET.over of its width lost
      s = Math.min((SHEET.over * w) / wide, h / high),
      off = Math.max(0, (wide * s - w) / 2), // how far it may be moved to have most of the land in the middle
      mid = (b.x0 + b.x1) / 2;
    Object.assign(chart, {
      s,
      x: x + w / 2 - mid * s - clamp((b.x - mid) * s, -off, off),
      y: y + h / 2 - ((b.y0 + b.y1) / 2) * s,
    });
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
  g.lineWidth = 1.5;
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
// the screen grown under an open chart (styles/panels: a home screen app is opened too short)
window.addEventListener('resize', () => chart && chartLay());
// the words come to stand otherwise once their own font is there, which may be after the chart is laid between them (Kim, 1 Jan 2027: the
// ship lay over them)
if (typeof ResizeObserver === 'function') {
  const words = new ResizeObserver(() => chart && chartLay());
  for (const part of ['.load-title', '.load-foot']) words.observe(loader.querySelector(part));
}
loader.addEventListener('transitionend', (e) => {
  if (e.target === loader && loader.classList.contains('done')) chartClose();
});
