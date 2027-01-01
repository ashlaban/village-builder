// @sys page/beastart: art of beasts and fences: cattle and sheep by coat, the roundpole fence
const COATS = [[178, 82, 52], [140, 94, 60], [70, 60, 56], [214, 176, 116], 'pied'];
function cowCanvas(coat, look) {
  const K = artKit(64, 44, 31 + coat * 7),
    { g, r, col, under, line } = K;
  const base = COATS[coat] === 'pied' ? [240, 232, 214] : COATS[coat],
    sh = (f) => base.map((v) => v * f);
  const hx = 56,
    hy = look ? 14 : 31;
  const body = () => rr(g, 11, 13, 41, 17, 8);
  K.shadow(32, 41, 24, 3);
  under(
    [
      ...[16, 22, 42, 48].map((x) => [sh(0.78), () => rr(g, x, 26, 3.8, 15, 1.4)]),
      [
        sh(0.8),
        () => {
          g.beginPath();
          g.moveTo(11.5, 16);
          g.quadraticCurveTo(6.5, 24, 7.5, 33);
          g.lineTo(9.6, 33);
          g.quadraticCurveTo(9, 24, 13, 18);
          g.closePath();
        },
      ],
      [base, body],
      [
        base,
        () => {
          g.beginPath();
          g.moveTo(44, 15);
          g.quadraticCurveTo(52, look ? 9 : 20, hx - 3, hy - 2);
          g.lineTo(hx, hy + 4);
          g.quadraticCurveTo(50, 28, 44, 27);
          g.closePath();
        },
      ],
      [
        [240, 228, 200],
        () => {
          g.beginPath();
          g.moveTo(hx - 2.4, hy - 1);
          g.quadraticCurveTo(hx - 4.6, hy - 7.5, hx - 0.6, hy - 8.6);
          g.lineTo(hx, hy - 1);
          g.closePath();
        },
      ],
      [
        base,
        () => {
          g.beginPath();
          g.ellipse(hx, hy + 2, 5, 4.4, look ? 0.5 : 1.2, 0, 7);
        },
      ],
    ],
    0.55,
  );
  g.fillStyle = col(MP.dark);
  for (const x of [16, 22, 42, 48]) g.fillRect(x, 39.3, 3.8, 1.7); // hooves
  g.beginPath();
  g.ellipse(hx + (look ? 3.5 : 1.5), hy + (look ? 4.5 : 6), 2.5, 2.1, 0, 0, 7);
  g.fillStyle = col(sh(0.64));
  g.fill(); // muzzle
  g.fillStyle = col(MP.dark);
  g.beginPath();
  g.arc(hx + 1.4, hy + 0.6, 1, 0, 7);
  g.fill(); // eye
  if (COATS[coat] === 'pied') {
    g.save();
    body();
    g.clip();
    g.fillStyle = 'rgb(76,60,52)';
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.ellipse(15 + r() * 32, 15 + r() * 12, 4 + r() * 5, 3 + r() * 3, r() * 3, 0, 7);
      g.fill();
    }
    g.restore();
  }
  g.beginPath();
  g.moveTo(15, 27.6);
  g.quadraticCurveTo(31, 30.4, 48, 27.6);
  line(sh(0.62), 1.1, 0.7); // the belly's line
  return K.c;
}
// A sheep is painted white and tinted by its fleece (page/settlement); its face and legs are dark either way.
function sheepCanvas(look) {
  const K = artKit(36, 28, 53),
    { g, r, under } = K,
    hx = 30,
    hy = look ? 9 : 18,
    face = [86, 68, 56];
  K.shadow(17, 26, 12, 2);
  const curls = [];
  for (let k = 0; k < 9; k++)
    curls.push([8 + (k % 5) * 4.5 + r() * 1.5, 9.5 + ((k / 5) | 0) * 6 + r() * 1.5, 5 + r() * 1.2]);
  under(
    [
      ...[9, 13, 21, 25].map((x) => [
        face,
        () => {
          g.beginPath();
          g.rect(x, 17, 2.2, 9);
        },
      ]),
      ...curls.map(([x, y, rad]) => [
        [255, 255, 255],
        () => {
          g.beginPath();
          g.arc(x, y, rad, 0, 7);
        },
      ]),
      [
        face,
        () => {
          g.beginPath();
          g.ellipse(hx - 2.5, hy - 2.2, 1.7, 1.1, -0.6, 0, 7);
        },
      ],
      [
        face,
        () => {
          g.beginPath();
          g.ellipse(hx, hy, 3.4, 2.8, look ? 0.4 : 1, 0, 7);
        },
      ],
    ],
    0.5,
  );
  g.strokeStyle = 'rgba(0,0,0,0.2)';
  g.lineWidth = 0.9;
  for (const [x, y, rad] of curls.slice(0, 5)) {
    g.beginPath();
    g.arc(x, y + 1, rad * 0.5, Math.PI * 0.1, Math.PI * 0.9);
    g.stroke();
  }
  return K.c;
}
// Roundpole fence along a stretch of hex edges: paired posts with slanted rails; a neglected stretch sags and loses rails. Each pole is
// drawn twice, a dark contour under the wood's own colour. A map has hundreds of stretches and some 40,000 poles, but few sides that
// differ: each look of a side (the way it runs, whole or one of FENCE.broken broken) is painted once on a sheet, when first asked for, and a
// stretch is a mesh of its sides' pictures, four corners a side. Pixi draws so small a mesh together with the others; as a mesh of
// poles each stretch was a draw call of its own, 87 of the 91 of a far view (1 Jan 2027).
// each kind of pole: its contour, then the wood
const FENCE_POLES = {
  rail: [
    { width: 1.5, ink: 'rgba(44,32,28,0.9)' },
    { width: 0.75, ink: '#d8b070' },
  ],
  post: [
    { width: 1.3, ink: 'rgba(44,32,28,0.9)' },
    { width: 0.6, ink: '#96462f' },
  ],
  fallen: [
    { width: 1.5, ink: 'rgba(44,32,28,0.8)' },
    { width: 0.75, ink: '#c49a5c' },
  ],
};
const FENCE = {
  k: 5, // the sheet's pixels to a map unit: the closest view's on a phone (page/setup zMax, two pixels a point)
  // the sheets, in pixels: the whole sides', and the broken ones', made once a fence breaks; room for every look there is, a hex's sides
  // and, whole, the shorter ones beside a church's gate (tests/fencesheet.js)
  sheets: [
    { wide: 720, high: 232 },
    { wide: 1024, high: 472 },
  ],
  gap: 8, // between two pictures, in pixels, so that they do not run together in the sheet's smaller copies
  broken: 3, // the broken looks of each side
};
const fenceSheets = FENCE.sheets.map(() => ({ canvas: null, texture: null, spots: new Map(), x: 0, y: 0, rowH: 0 }));
// The poles of a side that runs dx, dy from 0, 0, on g in map units: all their contours, then the wood.
function paintFence(g, dx, dy, look) {
  const len = Math.hypot(dx, dy),
    ux = dx / len,
    uy = dy / len,
    n = Math.max(2, Math.round(len / 5.2)),
    run = 6.5;
  for (const pass of [0, 1]) {
    const r = Noise.mulberry32(look * 97);
    const pole = (kind, x1, y1, x2, y2) => {
      const { width, ink } = FENCE_POLES[kind][pass];
      g.lineWidth = width;
      g.strokeStyle = ink;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
    };
    for (let k = 0; k < n * 2; k++) {
      if (look && r() < 0.45) continue;
      const x = (dx * k) / (n * 2),
        y = (dy * k) / (n * 2);
      pole('rail', x, y - 0.2, x + ux * run, y + uy * run - 4.6);
    }
    for (let k = 0; k <= n; k++) {
      const x = (dx * k) / n,
        y = (dy * k) / n;
      pole('post', x - 0.5, y + 0.6, x - 0.5, y - 5.2);
      pole('post', x + 0.6, y + 0.6, x + 0.6, y - 5.2);
    }
    for (let k = 0; look && k < 2; k++) {
      const t0 = r(),
        x = dx * t0,
        y = dy * t0 + 1.5;
      pole('fallen', x, y, x + ux * 6, y + uy * 6 + 0.8);
    }
  }
}
// The picture of a side that runs dx (0 or more), dy, in its look (0 whole, else broken), painted if it is not yet: its place on its
// sheet {u, v, wide, high} in pixels, and its corner x, y from the side's first end in map units.
function fenceSpot(dx, dy, look) {
  const S = fenceSheets[look ? 1 : 0],
    room = FENCE.sheets[look ? 1 : 0],
    { k, gap } = FENCE,
    tenth = (v) => Math.round(10 * v + 0.3), // off the halves, where a side and its like elsewhere on the map would round apart
    key = `${tenth(dx)},${tenth(dy)},${look}`,
    had = S.spots.get(key);
  if (had) return had;
  const len = Math.hypot(dx, dy),
    ex = dx + (dx / len) * 7, // where the last rail ends
    ey = dy + (dy / len) * 7,
    x = -2,
    y = Math.min(0, ey) - 6,
    wide = Math.ceil((ex + 2 - x) * k),
    high = Math.ceil((Math.max(0, ey) + 4 - y) * k);
  if (!S.canvas) {
    S.canvas = makeCanvas(room.wide, room.high);
    // one of its smaller copies, not a blend of two, which told softer than the poles had been
    S.texture = texFrom(S.canvas, { autoGenerateMipmaps: true, mipmapFilter: 'nearest' });
  }
  if (S.x + wide > room.wide) ((S.x = 0), (S.y += S.rowH + gap), (S.rowH = 0));
  if (S.y + high > room.high) throw new Error(`no room for the fence side ${key}`);
  const spot = { u: S.x, v: S.y, wide, high, x, y },
    g = S.canvas.getContext('2d');
  g.setTransform(k, 0, 0, k, S.x - x * k, S.y - y * k);
  paintFence(g, dx, dy, look);
  S.x += wide + gap;
  S.rowH = Math.max(S.rowH, high);
  S.spots.set(key, spot);
  S.texture.source.update();
  return spot;
}
// A side that runs to the left is the picture of its mirror image.
function fenceGeometry(s, broken) {
  const room = FENCE.sheets[broken ? 1 : 0],
    n = s.edges.length,
    positions = new Float32Array(8 * n),
    uvs = new Float32Array(8 * n),
    indices = new Uint32Array(6 * n);
  s.edges.forEach((e, i) => {
    const look = broken ? 1 + ((s.id + i) % FENCE.broken) : 0,
      dx = e.x2 - e.x1,
      way = dx < -0.05 ? -1 : 1,
      p = fenceSpot(Math.abs(dx), e.y2 - e.y1, look);
    for (let c = 0; c < 4; c++) {
      const right = c === 1 || c === 2 ? p.wide : 0,
        down = c > 1 ? p.high : 0;
      positions[8 * i + 2 * c] = e.x1 + way * (p.x + right / FENCE.k);
      positions[8 * i + 2 * c + 1] = e.y1 + p.y + down / FENCE.k;
      uvs[8 * i + 2 * c] = (p.u + right) / room.wide;
      uvs[8 * i + 2 * c + 1] = (p.v + down) / room.high;
    }
    indices.set([4 * i, 4 * i + 1, 4 * i + 2, 4 * i, 4 * i + 2, 4 * i + 3], 6 * i);
  });
  const geometry = new PIXI.MeshGeometry({ positions, uvs, indices });
  geometry.batchMode = 'batch'; // a long stretch too, which Pixi would else draw by itself
  return geometry;
}
function fenceMesh(s, broken) {
  const geometry = fenceGeometry(s, broken), // first, as it makes the sheet
    g = new PIXI.Mesh({ geometry, texture: fenceSheets[broken ? 1 : 0].texture });
  g.once('destroyed', () => g.geometry.destroy(true));
  return g;
}
// Mesh `g` of a stretch drawn anew, as it breaks or is mended.
function redrawFence(g, s, broken) {
  const old = g.geometry;
  g.geometry = fenceGeometry(s, broken);
  g.texture = fenceSheets[broken ? 1 : 0].texture;
  old.destroy(true);
}
