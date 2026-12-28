// @sys page/churchart: art of the churches given to a village and of their churchyard (sim/works; Kim, 27 Dec 2026)
// Three sizes to one scale, each in timber or, its walls laid anew, in stone: a chapel of one room, a small stave church, and the big log
// church, later enlarged. The big one's measures are those of
// a small Swedish church of the 1200s (Kalvsvik's: a nave of 10.3 by 6.7 m, a choir of 4.75 by 4.75), drawn to the
// scale of the farm's houses: 9.75 art units a metre. On the tile it covers about 7 of the 49 small hexes, across the north half; its door is
// in the south wall, toward the churchyard and its gate. Drawn with the brushes of page/farmart, its shingles white under roofSnow.
const CHURCH = {
  metre: 9.75,
  // each size: its nave and choir (metres, long by deep), its walls' height, and where along the nave its door is, and its windows
  size: {
    chapel: { nave: [5, 4], choir: [0, 0], high: 2.7, door: 0.35, windows: [0.72], seed: 11 },
    'church/small': { nave: [6.5, 4.2], choir: [3, 3], high: 3, door: 0.35, windows: [0.8], seed: 13, staves: true },
    church: { nave: [10.3, 6.7], choir: [4.75, 4.75], high: 3.4, door: 0.3, windows: [0.62, 0.88], seed: 12 },
  },
  largeHigh: 3.8, // the walls of the big one enlarged
  line: -3, // the foot of its south wall, and its bell frame's, from the tile's middle, in map units
  bell: [13, 11],
  graves: 9,
};
const CH = {
  tar: [92, 64, 48],
  tarHi: [128, 92, 64],
  tarDk: [52, 38, 32],
  shingle: [118, 96, 76],
  shingleDk: [70, 54, 44],
  red: [160, 64, 46],
  snow: [236, 240, 244],
  bell: [196, 150, 72],
};
const churchRoof = () => (roofSnow ? CH.snow : CH.shingle);
// Rows of round-ended shingles laid over a box of the canvas
function shingles({ g, line }, a, b, y0, y1) {
  for (let y = y0 + 3, r = 0; y < y1 + 2; y += 4.6, r++)
    for (let x = a + (r % 2) * 2.3; x < b; x += 4.6) {
      g.beginPath();
      g.arc(x, y - 2.3, 2.3, 0, Math.PI);
      line(CH.shingleDk, 0.7, 0.8);
    }
}
// A gable's triangle about x, `half` its half width, from y0 up to its point at y1
function gable(K, x, half, y0, y1, c3, lw) {
  K.poly([
    [x - half, y0],
    [x, y1],
    [x + half, y0],
  ]);
  K.ink(c3, lw);
}
function woodenCross(K, x, y, s) {
  K.pole(x, y, x, y - 14 * s, MP.board, 1.6);
  K.pole(x - 5 * s, y - 9 * s, x + 5 * s, y - 9 * s, MP.board, 1.6);
}
// The height of a church's canvas above its foot, in art units, and the share of the canvas that is (CRAFT's foot)
const churchHigh = (S, large) => (large ? CHURCH.largeHigh : S.high) * CHURCH.metre + S.nave[1] * CHURCH.metre * 0.95;
function churchFoot(kind, large = false) {
  const h = churchHigh(CHURCH.size[kind], large);
  return (h + 27) / (h + 34);
}
// A wall of upright tarred planks between a sill and a wall plate, a post at each end (a stave church's)
function staveWall(K, a, b, foot, h) {
  const { g, line, pole } = K;
  slab(K, a, foot - h, b - a, h, CH.tar, 1);
  for (let x = a + 4.5; x < b - 1; x += 4.5) {
    g.beginPath();
    g.moveTo(x, foot - h);
    g.lineTo(x, foot);
    line(CH.tarDk, 0.8, 0.7);
  }
  for (const y of [foot - 3, foot - h + 3]) pole(a - 1, y, b + 1, y, CH.tarHi, 2.2);
  for (const x of [a, b]) pole(x, foot, x, foot - h, CH.tarHi, 3);
}
// The dressed stones round the door of a church of stone
function doorArch({ g, jit, ink }, x, foot) {
  const stone = (cx, cy, turn, w, h) => {
    g.save();
    g.translate(cx, cy);
    g.rotate(turn);
    rr(g, -w / 2, -h / 2, w, h, 0.7);
    g.restore();
    ink(jit(MP.quoin, 0.02), 0.45);
  };
  for (const side of [-1, 1]) for (let y = foot - 2.6; y > foot - 14; y -= 5) stone(x + side * 10.4, y, 0, 5, 4.7);
  for (let k = 0; k <= 6; k++) {
    const u = Math.PI * (k / 6);
    stone(x - Math.cos(u) * 10.2, foot - 15 - Math.sin(u) * 9, u, 5, 5.2);
  }
}
// The church of `kind` from the south, its choir, if it has one, to the east (right): of tarred logs, or a small one of staves; or the big one
// as an heir enlarges it, with shingled walls and a porch.
function churchCanvas(kind, large = false) {
  const M = CHURCH.metre,
    S = CHURCH.size[kind],
    nave = { long: S.nave[0] * M, deep: S.nave[1] * M },
    choir = { long: S.choir[0] * M, deep: S.choir[1] * M },
    high = (large ? CHURCH.largeHigh : S.high) * M,
    low = high * 0.72,
    K = artKit(nave.long + choir.long + 40, churchHigh(S, large) + 34, S.seed),
    { g, ink, line } = K,
    foot = churchHigh(S, large) + 27,
    x0 = 20,
    x1 = x0 + nave.long,
    x2 = x1 + choir.long;
  K.shadow((x0 + x2) / 2, foot + 1, (x2 - x0) / 2 + 9, 6);
  footStones(K, x0, x2, foot - 0.5);
  const walls = (a, b, h, c3) => {
    if (stoneWalls) return stoneWall(K, a - 2, b + 2, foot - h, foot);
    if (S.staves) return staveWall(K, a, b, foot, h);
    if (!large) {
      const rows = Math.max(3, Math.round(h / 7));
      logWall(K, a, b, foot - h, rows, h / rows, c3);
      return;
    }
    slab(K, a, foot - h, b - a, h, c3, 1);
    shingles(K, a, b, foot - h, foot);
  };
  const roof = (a, b, h, rise, over) => {
    const eave = foot - h + 3,
      ridge = foot - h - rise,
      path = () =>
        roofPath(g, a - over, b + over, b + over * 0.3 - rise * 0.1, a - over * 0.3 + rise * 0.1, eave, ridge, 0);
    path();
    ink(churchRoof(), 1.1);
    if (roofSnow) return;
    g.save();
    path();
    g.clip();
    shingles(K, a - over, b + over, ridge, eave);
    g.restore();
  };
  if (choir.long) {
    walls(x1 - 6, x2, low, large ? CH.tar : CH.tarHi);
    roof(x1 - 8, x2, low, choir.deep * 0.95, 7);
  }
  walls(x0, x1, high, large ? CH.shingle : CH.tar);
  roof(x0, x1, high, nave.deep * 0.95, 9);
  woodenCross(K, x0 + 3, foot - high - nave.deep * 0.95, 1);
  if (choir.long) {
    woodenCross(K, x2 - 2, foot - low - choir.deep * 0.95, 0.8);
    slab(K, (x1 + x2) / 2, foot - low * 0.75, 4.6, 7, MP.dark, 0.6);
  }
  for (const f of S.windows) slab(K, x0 + nave.long * f, foot - high * 0.8, 4.6, 7, MP.dark, 0.6);
  const door = x0 + nave.long * S.door;
  if (large) {
    logWall(K, door - 16, door + 16, foot - 28, 4, 7, CH.tarHi);
    gable(K, door, 21, foot - 26, foot - 52, churchRoof(), 0.9);
    gable(K, door, 13, foot - 27, foot - 45, MP.board, 0.6);
  }
  if (stoneWalls) doorArch(K, door, foot);
  g.beginPath();
  g.moveTo(door - 8, foot);
  g.lineTo(door - 8, foot - 15);
  g.quadraticCurveTo(door, foot - 24, door + 8, foot - 15);
  g.lineTo(door + 8, foot);
  g.closePath();
  ink(CH.red, 0.8);
  g.beginPath();
  g.moveTo(door - 6, foot - 8);
  g.lineTo(door + 6, foot - 8);
  line(MP.iron, 1);
  return K.c;
}
// The bell frame standing by the enlarged church: four raked posts braced, a shingled hood, the bell in it
function bellFrameCanvas() {
  const K = artKit(70, 140, 43),
    { g, ink, poly, pole } = K,
    foot = 136;
  K.shadow(35, foot, 26, 3.5);
  for (const [a, b] of [
    [10, 22],
    [60, 48],
    [22, 28],
    [48, 42],
  ])
    pole(a, foot, b, 44, CH.tarHi, 3.2);
  for (const y of [110, 84, 60]) {
    const k = (foot - y) / (foot - 44);
    pole(10 + 12 * k, y, 60 - 12 * k, y, CH.tar, 2);
  }
  pole(14, 104, 54, 70, CH.tar, 1.6);
  pole(56, 104, 16, 70, CH.tar, 1.6);
  g.beginPath();
  g.moveTo(28, 62);
  g.quadraticCurveTo(28, 46, 35, 46);
  g.quadraticCurveTo(42, 46, 42, 62);
  g.lineTo(44, 66);
  g.lineTo(26, 66);
  g.closePath();
  ink(CH.bell, 0.8);
  pole(22, 46, 48, 46, CH.tarDk, 2.2);
  gable(K, 35, 23, 48, 6, churchRoof(), 1);
  gable(K, 35, 15, 48, 22, CH.tar, 0.6);
  pole(35, 6, 35, 0, MP.iron, 1);
  return K.c;
}
// The churchyard's roofed gate (stiglucka)
function lychgateCanvas() {
  const K = artKit(44, 40, 47);
  K.shadow(22, 37, 18, 2.5);
  for (const x of [8, 36]) K.pole(x, 38, x, 16, CH.tarHi, 2.6);
  slab(K, 10, 22, 24, 15, MP.board, 0.6);
  gable(K, 22, 20, 18, 4, churchRoof(), 0.9);
  return K.c;
}
// The plot of a church being raised, as large as the church; before the door of the smaller one it is to replace, if one stands there
function churchStakes(x, y, fac, K) {
  const S = CHURCH.size[fac.kind],
    half = ((S.nave[0] + S.choir[0]) / 2) * CHURCH.metre * ART_S + 0.5,
    old = (st.facilities || []).some((o) => o.tile === fac.tile && o !== fac && o.built !== null);
  return stakes(x, y + CHURCH.line - (old ? 4 : 7), fac, K, half, S.nave[1] * CHURCH.metre * ART_S);
}
// The church fac on its tile: the church, in timber or in stone, the stone that waits for its walls, its bell frame if it has one, the
// fence with its roofed gate, the way to the door and the graves,
// one more a year to CHURCH.graves (drawn only: nobody is buried there yet).
function drawChurchyard(wd, fac) {
  const [x, y] = [wd.hx[fac.tile], wd.hy[fac.tile]],
    S = CHURCH.size[fac.kind],
    left = (-(S.nave[0] + S.choir[0]) / 2) * CHURCH.metre * ART_S,
    door = [x + left + S.nave[0] * S.door * CHURCH.metre * ART_S, y + CHURCH.line],
    gate = VB['sim/entrances'].gatePoint(st.w, fac.tile),
    village = st.villages[VB['sim/works'].parishOf(st, fac)],
    g = new PIXI.Graphics();
  if (gate) {
    // round by the south, clear of the building
    g.moveTo(door[0], door[1] + 1)
      .quadraticCurveTo(door[0] + 1, Math.max(gate[1], door[1] + 10), gate[0], gate[1])
      .stroke({ width: 3, color: 0xc8a878, alpha: 0.5, cap: 'round' });
    g.zIndex = y - wd.R;
    L.objects.addChild(g);
    fenceHex(wd, fac.tile, village.fence || [], 9000 + fac.id, false, 7);
    drawPart('lychgate', fac, gate[0], gate[1] + 1);
  }
  if (fac.stones) {
    // the stone brought for its walls, a heap by the door
    const heap = new PIXI.Graphics(),
      n = Math.min(12, 2 + Math.floor(fac.stones / 8)),
      R = Noise.mulberry32(fac.id + 5);
    for (let k = 0; k < n; k++) {
      const row = k < 6 ? 0 : k < 10 ? 1 : 2;
      heap
        .ellipse(x - 15 + (k - [0, 6, 10][row]) * 1.7 + row * 0.9, y + 7 - row * 1.3 + R() * 0.4, 1.1, 0.85)
        .fill({ color: [0x9a938c, 0xaaa198, 0x857e78][k % 3] })
        .stroke({ width: 0.25, color: INK, alpha: 0.6 });
    }
    heap.zIndex = y + 7;
    L.objects.addChild(heap);
  }
  drawPart(fac.enlarged ? 'church/enlarged' : fac.kind, fac, x, door[1]);
  if (fac.enlarged) drawPart('bellframe', fac, x + CHURCH.bell[0], y + CHURCH.bell[1]);
  const r = Noise.mulberry32(fac.id + 3),
    n = Math.min(CHURCH.graves, 1 + Math.floor((st.t - fac.built) / Sim.YEAR));
  for (let k = 0; k < n; k++) {
    const gx = x - 1 + (k % 5) * 3.6 + r() * 1.4,
      gy = y + 4 + Math.floor(k / 5) * 4.5 + r() * 1.5,
      cross = new PIXI.Graphics();
    cross.ellipse(gx, gy + 0.6, 2.2, 0.9).fill({ color: 0x6a8a4a, alpha: 0.6 });
    cross
      .rect(gx - 0.4, gy - 4.6, 0.8, 5)
      .rect(gx - 1.8, gy - 3.6, 3.6, 0.8)
      .fill({ color: 0x5c4030 });
    cross.zIndex = gy;
    L.objects.addChild(cross);
  }
}
