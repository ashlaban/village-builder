// ======== The manor mock's art (docs/mocks/manor): spliced into the page's closure after the town mock's art, never part of the game ========
// Drawn with the farm art's brushes (page/farmart) and the town mock's walls and tiles (docs/mocks/town/art.js). What a manor has that a
// farm has not: one great house, higher than anything a farm builds, under gilded weathervanes; long ranges that frame a court; a hop
// garden and an orchard. No towers, moats or palisades: there is no violence in the game (Kim, 27 Nov).
const MM = {
  gilt: [236, 190, 72],
  glass: [96, 124, 132],
  glassHi: [176, 200, 196],
  slate: [120, 124, 132],
  slateDk: [74, 78, 88],
  hop: [112, 150, 72],
  apple: [198, 66, 48],
  leaf: [104, 146, 78],
  leafDk: [70, 106, 58],
};
// a gilded weathervane on its rod, its foot at (x, y)
function vane(K, x, y, dir = 1) {
  K.pole(x, y, x, y - 14, MP.iron, 1.2);
  K.poly([
    [x, y - 14],
    [x + 10 * dir, y - 14],
    [x + 7 * dir, y - 11],
    [x + 10 * dir, y - 8],
    [x, y - 8],
  ]);
  K.ink(MM.gilt, 0.6);
}
// Fieldstone or limewashed rubble over a rect, with its contour.
function rubbleWall(K, x0, y0, x1, y1, fill, dk, n = 60) {
  const { g, r, ink, line } = K;
  g.beginPath();
  g.rect(x0, y0, x1 - x0, y1 - y0);
  ink(fill, 1);
  g.save();
  g.beginPath();
  g.rect(x0, y0, x1 - x0, y1 - y0);
  g.clip();
  for (let k = 0; k < ((x1 - x0) * (y1 - y0)) / n; k++) {
    g.beginPath();
    g.ellipse(x0 + r() * (x1 - x0), y0 + r() * (y1 - y0), 2.6 + r() * 2, 1.5 + r(), 0, 0, 7);
    line(dk, 0.7, 0.7);
  }
  g.restore();
}
// Corner stones, long and short by turns.
function quoins(K, x, y0, y1, side, c3 = MP.stone) {
  for (let y = y0, k = 0; y < y1 - 3; y += 8, k++) {
    const wd = k % 2 ? 6 : 9,
      h = Math.min(8, y1 - y);
    K.g.beginPath();
    K.g.rect(side > 0 ? x : x - wd, y, wd, h);
    K.ink(c3, 0.45);
  }
}
// A round-headed opening, dark or glazed.
function archWin(K, x, y, wd, h, glazed) {
  const { g, ink, line } = K;
  const path = () => {
    g.beginPath();
    g.moveTo(x, y + h);
    g.lineTo(x, y + wd / 2);
    g.arc(x + wd / 2, y + wd / 2, wd / 2, Math.PI, 0);
    g.lineTo(x + wd, y + h);
    g.closePath();
  };
  path();
  ink(glazed ? MM.glass : MP.dark, 0.7);
  if (!glazed) return;
  g.save();
  path();
  g.clip();
  g.beginPath();
  for (let d = -h; d < wd + h; d += 3.4) {
    g.moveTo(x + d, y);
    g.lineTo(x + d + h, y + h);
    g.moveTo(x + d + h, y);
    g.lineTo(x + d, y + h);
  }
  line(MM.glassHi, 0.5, 0.75);
  g.restore();
}
// Two round-headed lights under one arch, a small pillar between them (the coupled window of Gotland's stone houses).
function coupled(K, cx, y, c3 = MP.stone) {
  const { g, ink } = K;
  g.beginPath();
  g.moveTo(cx - 11, y + 21);
  g.lineTo(cx - 11, y + 7);
  g.arc(cx, y + 7, 11, Math.PI, 0);
  g.lineTo(cx + 11, y + 21);
  g.closePath();
  ink(c3, 0.7);
  for (const d of [-8.6, 1.4]) archWin(K, cx + d, y + 3.5, 7.2, 16, true);
}
// Rows of tiles, slates or shingles over the roof path given.
function tiledRoof(K, e0, e1, r1, r0, yE, yR, fill, dk, s = 4.8) {
  const { g, ink, line } = K;
  roofPath(g, e0, e1, r1, r0, yE, yR, 0);
  ink(fill, 1.1);
  g.save();
  roofPath(g, e0 + 1, e1 - 1, r1 - 1, r0 + 1, yE - 1, yR + 1, 0);
  g.clip();
  for (let y = yR + s, row = 0; y < yE + s; y += s, row++)
    for (let x = e0 - (row % 2) * (s / 2); x < e1 + s; x += s) {
      g.beginPath();
      g.arc(x, y - s / 2, s / 2, 0, Math.PI);
      line(dk, 0.8, 0.75);
    }
  g.restore();
  rr(g, r0 - 1.5, yR - 2, r1 - r0 + 3, 4, 1.6);
  ink(dk, 0.7);
  snowOnRoof(K, e0, e1, r1, r0, yE, yR, 0);
}
// A flight of stairs seen from the front, narrowing upward to a door's sill.
function stairs(K, cx, yB, yT, wB, wT, c3 = MP.stone) {
  const n = Math.max(2, Math.round((yB - yT) / 4));
  for (let k = 0; k < n; k++) {
    const y0 = yT + ((yB - yT) * k) / n,
      wd = wT + ((wB - wT) * (k + 1)) / n;
    K.g.beginPath();
    K.g.rect(cx - wd / 2, y0, wd, (yB - yT) / n);
    K.ink(K.jit(c3, 0.03), 0.5);
  }
}

// A. The timber hall (loftsal) on a stone cellar, after Hultaby (c. 1280-1390): a cellar of fieldstone, the hall's log storey, over it a
// jutting storey behind an open gallery (svalgång) with carved arches, and a steep shingled roof with two vanes.
function hallTimberCanvas() {
  const W = 236,
    H = 196,
    K = artKit(W, H, 301),
    { g, ink, line, poly } = K,
    yB = H - 10,
    x0 = 20,
    x1 = W - 20,
    cx = W / 2,
    yC = yB - 24,
    yL = yC - 42,
    yG = yL - 32,
    yR = 26;
  K.shadow(cx, yB + 2, (x1 - x0) / 2 + 12, 7);
  rubbleWall(K, x0 - 3, yC, x1 + 3, yB, MP.stone, [150, 140, 124], 34);
  for (const x of [x0 + 20, x1 - 34]) archWin(K, x, yB - 17, 14, 17, false);
  logWall(K, x0, x1, yL, 6, 7, MP.logs[1]);
  for (const x of [cx - 34, cx + 34])
    logEndsAt(K, x, yL, 6, 7); // the inner walls' ends show in the long wall
  for (const x of [x0 + 22, x0 + 44, x1 - 56, x1 - 34]) {
    g.beginPath();
    g.rect(x, yL + 13, 12, 13);
    ink(MP.frame, 0.7);
    archWin(K, x + 2, yL + 14.5, 8, 11, true);
  }
  plankDoor(K, cx - 11, yL + 11, 22, 31);
  stairs(K, cx, yB + 3, yC, 44, 28);
  // the gallery storey, jutting out on its beams
  g.beginPath();
  g.rect(x0 - 8, yG, x1 - x0 + 16, yL - yG);
  ink([96, 66, 46], 1);
  for (let x = x0 + 4; x < x1; x += 26) {
    g.beginPath();
    g.rect(x + 4, yG + 7, 9, 13);
    ink(MP.dark, 0.5);
  }
  const n = 9,
    sp = (x1 - x0 + 16) / n;
  for (let k = 0; k < n; k++) {
    const a = x0 - 8 + k * sp;
    // the arch board between two posts
    g.beginPath();
    g.moveTo(a, yG);
    g.lineTo(a + sp, yG);
    g.lineTo(a + sp, yG + 13);
    g.quadraticCurveTo(a + sp - 2, yG + 5, a + sp / 2, yG + 5);
    g.quadraticCurveTo(a + 2, yG + 5, a, yG + 13);
    g.closePath();
    ink(MP.board, 0.6);
    g.beginPath();
    g.rect(a, yL - 13, sp, 11);
    ink(MP.board, 0.6);
    for (let x = a + 4; x < a + sp; x += 4) {
      g.beginPath();
      g.moveTo(x, yL - 12);
      g.lineTo(x, yL - 3);
      line(MP.dark, 0.7, 0.4);
    }
  }
  for (let k = 0; k <= n; k++) {
    g.beginPath();
    g.rect(x0 - 10 + k * sp, yG, 4, yL - yG);
    ink(MP.post, 0.7);
  }
  g.beginPath();
  g.rect(x0 - 11, yL - 3, x1 - x0 + 22, 4.5);
  ink(MP.eave, 0.7);
  tiledRoof(K, x0 - 17, x1 + 17, x1 - 14, x0 + 14, yG + 4, yR, MP.shingle, MP.shingleDk, 5.4);
  // a gabled bay over the stair
  poly([
    [cx - 25, yG + 3],
    [cx, yR + 10],
    [cx + 25, yG + 3],
  ]);
  ink(MP.board, 1);
  for (let x = cx - 20; x < cx + 22; x += 5) {
    g.beginPath();
    g.moveTo(x, yG + 1);
    g.lineTo(x, yR + 14 + Math.abs(x - cx) * 1.5);
    line(MP.dark, 0.6, 0.35);
  }
  archWin(K, cx - 5, yG - 19, 10, 14, false);
  for (const d of [-1, 1]) K.pole(cx + d * 29, yG + 6, cx - d * 3, yR + 5, MP.eave, 3.4);
  vane(K, x0 + 15, yR);
  vane(K, x1 - 15, yR);
  return K.c;
}
function logEndsAt(K, x, y0, n, h) {
  for (let k = 0; k < n; k++) {
    K.g.beginPath();
    K.g.arc(x, y0 + k * h + h / 2, h / 2 - 0.4, 0, 7);
    K.ink(MP.logEnd, 0.6);
  }
}
// One end of a house's stepped gable, seen from the long side: the steps stand up past the roof's end. `side` -1 the left end.
function stepEnd(K, x, yE, yR, steps, wd, side, c3) {
  const pts = [[x, yE + 2]],
    sh = (yE - yR + 8) / steps;
  for (let k = 0; k < steps; k++) {
    const xo = x - side * (k * wd),
      y = yE - (k + 1) * sh;
    pts.push([xo, y], [xo - side * wd, y]);
  }
  pts.push([x - side * steps * wd, yE - steps * sh + 9]);
  for (let k = steps - 1; k >= 0; k--) pts.push([x - side * (k * wd + 9), yE - k * sh + 2]);
  K.poly(pts);
  K.ink(c3, 0.9);
}
// B. The stone house (stenhus), after Gotland's farmer-traders' (Stora Hästnäs, 1200s to 1300s): three storeys of limewashed limestone,
// a store below, the hall over it with coupled windows, a loft with a hoist; stepped gables and a roof of tiles.
function hallStoneCanvas() {
  const W = 214,
    H = 224,
    K = artKit(W, H, 302),
    { g, ink } = K,
    yB = H - 10,
    x0 = 24,
    x1 = W - 24,
    cx = W / 2,
    yW = yB - 108,
    yR = 30;
  K.shadow(cx, yB + 2, (x1 - x0) / 2 + 12, 7);
  tiledRoof(K, x0 - 4, x1 + 4, x1 - 30, x0 + 30, yW + 4, yR, TM.tile, TM.tileDk, 5);
  rubbleWall(K, x0, yW, x1, yB, TM.lime, TM.limeDk, 75);
  g.fillStyle = 'rgba(60,40,40,0.16)';
  g.fillRect(x0 + 1, yW + 1, x1 - x0 - 2, 4);
  quoins(K, x0, yW + 4, yB, 1);
  quoins(K, x1, yW + 4, yB, -1);
  for (const y of [yW + 34, yW + 72]) {
    g.beginPath();
    g.rect(x0 - 2, y, x1 - x0 + 4, 3);
    ink(MP.stone, 0.55);
  }
  stepEnd(K, x0 - 7, yW + 3, yR, 6, 6.4, -1, TM.lime);
  stepEnd(K, x1 + 7, yW + 3, yR, 6, 6.4, 1, TM.lime);
  // the loft's small lights and the hoist's hatch
  for (const x of [x0 + 24, x0 + 52, x1 - 59, x1 - 31]) archWin(K, x, yW + 12, 7, 13, false);
  g.beginPath();
  g.rect(cx - 8, yW + 9, 16, 19);
  ink(MP.frame, 0.7);
  g.beginPath();
  g.rect(cx - 6, yW + 11, 12, 17);
  ink(MP.board, 0.5);
  K.pole(cx, yW + 5, cx, yW + 1, MP.post, 3);
  // the hall's coupled windows
  for (const x of [x0 + 30, cx, x1 - 30]) coupled(K, x, yW + 44);
  // the store below: the portal up its steps, slits
  for (const x of [x0 + 26, x1 - 33]) {
    g.beginPath();
    g.rect(x, yW + 84, 7, 11);
    ink(MP.dark, 0.7);
  }
  g.beginPath();
  g.moveTo(cx - 15, yB);
  g.lineTo(cx - 15, yB - 18);
  g.arc(cx, yB - 18, 15, Math.PI, 0);
  g.lineTo(cx + 15, yB);
  g.closePath();
  ink(MP.stone, 0.9);
  g.beginPath();
  g.moveTo(cx - 9.5, yB);
  g.lineTo(cx - 9.5, yB - 17);
  g.arc(cx, yB - 17, 9.5, Math.PI, 0);
  g.lineTo(cx + 9.5, yB);
  g.closePath();
  ink(MP.door, 0.8);
  for (const y of [yB - 18, yB - 7]) {
    g.beginPath();
    g.moveTo(cx - 8, y);
    g.lineTo(cx + 5, y);
    K.line(MP.iron, 1.2);
  }
  stairs(K, cx, yB + 5, yB - 1, 40, 32);
  vane(K, x0 + 34, yR - 2);
  vane(K, x1 - 34, yR - 2);
  return K.c;
}
// C. The brick hall, borrowed from the continent and the late 1400s: red brick with limewashed niches, stepped gables, a slated roof and
// a round stair turret with a pointed cap before the front.
function hallBrickCanvas() {
  const W = 232,
    H = 240,
    K = artKit(W, H, 303),
    { g, ink, line, poly } = K,
    yB = H - 10,
    x0 = 24,
    x1 = W - 24,
    cx = W / 2,
    yW = yB - 94,
    yR = 56;
  K.shadow(cx, yB + 2, (x1 - x0) / 2 + 12, 7);
  tiledRoof(K, x0 - 4, x1 + 4, x1 - 32, x0 + 32, yW + 4, yR, MM.slate, MM.slateDk, 5);
  wallPanel(K, x0, x1, yW, yB - 14, 'brick');
  rubbleWall(K, x0 - 2, yB - 16, x1 + 2, yB, MP.stone, [150, 140, 124], 34);
  g.fillStyle = 'rgba(40,20,20,0.2)';
  g.fillRect(x0 + 1, yW + 1, x1 - x0 - 2, 4);
  stepEnd(K, x0 - 7, yW + 3, yR, 5, 8, -1, TM.brick);
  stepEnd(K, x1 + 7, yW + 3, yR, 5, 8, 1, TM.brick);
  // a limewashed frieze and the blind niches under the eaves
  g.beginPath();
  g.rect(x0 - 1, yW + 40, x1 - x0 + 2, 5);
  ink(TM.lime, 0.6);
  for (let k = 0; k < 11; k++) {
    const x = x0 + 9 + (k * (x1 - x0 - 26)) / 10;
    if (Math.abs(x + 4 - (cx + 34)) < 23) continue;
    if (k % 2) {
      archWin(K, x, yW + 11, 8, 22, false);
      g.beginPath();
    } else {
      g.beginPath();
      g.moveTo(x, yW + 33);
      g.lineTo(x, yW + 15);
      g.arc(x + 4, yW + 15, 4, Math.PI, 0);
      g.lineTo(x + 8, yW + 33);
      g.closePath();
      ink(TM.lime, 0.6);
    }
  }
  for (const x of [x0 + 20, x0 + 48, x1 - 22]) {
    g.beginPath();
    g.rect(x - 8.5, yW + 51, 17, 20);
    ink(TM.lime, 0.6);
    for (const d of [-6.5, 0.8]) archWin(K, x + d, yW + 53, 5.7, 16, true);
  }
  // the door, in a stepped surround
  g.beginPath();
  g.rect(cx - 27, yB - 40, 24, 40);
  ink(TM.lime, 0.7);
  plankDoor(K, cx - 23.5, yB - 34, 17, 30);
  stairs(K, cx - 15, yB + 4, yB - 4, 34, 24);
  // the stair turret
  const tx = cx + 34,
    tw = 19,
    tT = yW - 22;
  g.beginPath();
  g.moveTo(tx - tw, tT);
  g.lineTo(tx - tw, yB);
  g.quadraticCurveTo(tx, yB + 7, tx + tw, yB);
  g.lineTo(tx + tw, tT);
  g.closePath();
  ink(TM.brick, 1);
  g.save();
  g.clip();
  for (let y = tT; y < yB + 6; y += 3.2) {
    g.beginPath();
    g.moveTo(tx - tw, y);
    g.quadraticCurveTo(tx, y + 5, tx + tw, y);
    line(TM.brickDk, 0.4, 0.45);
  }
  g.fillStyle = 'rgba(40,14,16,0.24)';
  g.fillRect(tx + 7, tT, 20, yB - tT + 8);
  g.restore();
  for (const [d, y] of [
    [-6, tT + 14],
    [-1, tT + 42],
    [-6, tT + 70],
  ])
    archWin(K, tx + d, y, 7, 13, false);
  g.beginPath();
  g.moveTo(tx - tw - 1, tT + 5);
  g.quadraticCurveTo(tx, tT + 11, tx + tw + 1, tT + 5);
  line(TM.lime, 3);
  poly([
    [tx - tw - 6, tT + 3],
    [tx, tT - 48],
    [tx + tw + 6, tT + 3],
  ]);
  ink(MM.slate, 1);
  poly([
    [tx + 2, tT - 44],
    [tx + tw + 5, tT + 2],
    [tx + 7, tT + 2],
  ]);
  g.fillStyle = 'rgba(30,30,44,0.25)';
  g.fill();
  vane(K, tx, tT - 47);
  vane(K, x0 + 38, yR - 2);
  return K.c;
}
// A range (länga) that runs away from the viewer, to frame a court: its gable to the south and its whole roof seen from above, both
// slopes, the one away from the light darker. `o`: len the roof's run, wall, roof (shingle|thatch|turf|tile), use (stable|store|dwell).
function rangeCanvas(o, v) {
  const wd = 78,
    len = o.len || 150,
    gH = 28,
    wall = 42,
    W = wd + 20,
    H = len + gH + wall + 14,
    K = artKit(W, H, 320 + v),
    { g, r, ink, line, poly, jit } = K,
    x0 = 10,
    x1 = 10 + wd,
    cx = W / 2,
    yB = H - 7,
    yW = yB - wall,
    yT = yW - len;
  const fill = { shingle: MP.shingle, thatch: MP.thatch, turf: MP.turf[v % 3], tile: TM.tile }[o.roof],
    dk = { shingle: MP.shingleDk, thatch: MP.thatchDk, turf: MP.turfDk, tile: TM.tileDk }[o.roof];
  g.fillStyle = 'rgba(30,44,30,0.28)'; // the shadow, to the right, along the whole range
  poly([
    [x0, yB + 3],
    [x1 + 9, yB + 3],
    [x1 + 9, yT + 30],
    [x1, yT + 20],
    [x0, yT + 20],
  ]);
  g.fill();
  footStones(K, x0 + 2, x1 - 1, yB - 0.5);
  if (o.wall === 'lime') rubbleWall(K, x0, yW - 1, x1, yB, TM.lime, TM.limeDk);
  else if (o.wall === 'daub') wallPanel(K, x0, x1, yW - 1, yB - 1, 'daub');
  else logWall(K, x0, x1, yW, 6, 7, MP.logs[v % 3]);
  poly([
    [x0 + 1, yW + 1],
    [cx, yW - gH + 4],
    [x1 - 1, yW + 1],
  ]);
  ink(o.wall === 'lime' ? TM.lime : o.wall === 'daub' ? TM.daub : jit(MP.board, 0.03), 0.8);
  if (!o.wall)
    for (let x = x0 + 6; x < x1 - 3; x += 5) {
      g.beginPath();
      g.moveTo(x, yW);
      g.lineTo(x, yW - gH + 6 + Math.abs(x - cx) * 0.85);
      line(MP.dark, 0.6, 0.32);
    }
  g.beginPath();
  g.rect(cx - 5, yW - 17, 10, 9);
  ink(MP.dark, 0.6);
  if (o.use === 'stable') {
    plankDoor(K, cx - 14, yB - 29, 28, 28);
    g.beginPath();
    g.moveTo(cx, yB - 26);
    g.lineTo(cx, yB - 1);
    line(MP.dark, 1);
  } else {
    plankDoor(K, x0 + 11, yB - 26, 16, 25);
    g.beginPath();
    g.rect(x1 - 29, yB - 25, 14, 12);
    ink(MP.frame, 0.7);
    g.beginPath();
    g.rect(x1 - 27, yB - 23, 10, 8);
    ink(o.use === 'dwell' ? MM.glass : MP.dark, 0.5);
  }
  const ov = 7,
    drop = 5;
  for (const side of [-1, 1]) {
    const e = side < 0 ? x0 - ov : x1 + ov;
    const pts = [
      [e, yW + drop],
      [cx, yW - gH],
      [cx, yT - gH],
      [e, yT + drop],
    ];
    poly(pts);
    ink(roofSnow ? [236, 240, 246] : fill.map((q) => q * (side > 0 ? 0.8 : 1)), 1.1);
    if (roofSnow) continue;
    g.save();
    poly(pts);
    g.clip();
    const at = (u, y) => [cx + (e - cx) * u, y - gH + (gH + drop) * u]; // u 0 at the ridge, 1 at the eave
    if (o.roof === 'turf') {
      for (let k = 0; k < len * 0.45; k++) {
        const [x, y] = at(r(), yT + r() * len);
        g.beginPath();
        if (k % 7 === 0) {
          g.arc(x, y, 1.5, 0, 7);
          g.fillStyle = K.col(MP.flowers[k % 4]);
          g.fill();
          continue;
        }
        g.moveTo(x - 1.4, y - 2.4);
        g.lineTo(x, y);
        g.lineTo(x + 1.6, y - 2.6);
        line(k % 2 ? MP.turfDk : MP.turfHi, 1);
      }
    } else if (o.roof === 'thatch') {
      for (let y = yT - 6; y < yW + 6; y += 4) {
        g.beginPath();
        g.moveTo(...at(0, y));
        g.lineTo(...at(1.05, y));
        line(dk, 0.8, 0.5);
      }
      g.beginPath();
      g.moveTo(...at(0.52, yT));
      for (let y = yT, k = 0; y <= yW + 2; y += 3, k++) g.lineTo(...at(0.52 + (k % 2 ? 0.05 : 0), y));
      line(dk, 1.1);
    } else
      for (let u = 0.12, row = 0; u < 1.05; u += 0.125, row++)
        for (let y = yT - (row % 2) * 2.7; y < yW + 5; y += 5.4) {
          const [a, b] = at(u, y);
          g.beginPath();
          g.moveTo(a - side * 4, b - 2.7);
          g.quadraticCurveTo(a + side * 1.6, b - 2.4, a, b + 0.4);
          g.quadraticCurveTo(a - side, b + 2.4, a - side * 4, b + 2.6);
          line(dk, 0.8, 0.8);
        }
    g.restore();
  }
  rr(g, cx - 2.4, yT - gH - 1.5, 4.8, len + 3, 2.2);
  ink(o.roof === 'turf' ? MP.turfHi : o.roof === 'thatch' ? MP.thatchDk : MP.eave, 0.7);
  for (const s of [-1, 1]) K.pole(s < 0 ? x0 - ov : x1 + ov, yW + drop + 1, cx + s, yW - gH, MP.eave, 2.8); // the barge boards
  // the dormers over the loft's hatches, on the slope toward the court
  for (const t of o.roof === 'thatch' ? [] : [0.28, 0.68]) {
    const s = o.court || 1,
      dx = cx + s * 20,
      dy = yT + len * t + 4;
    poly([
      [cx + s * 5, dy - 17],
      [dx, dy - 15],
      [dx + s * 9, dy - 2],
      [cx + s * 16, dy - 7],
    ]);
    ink(roofSnow ? [236, 240, 246] : fill.map((q) => q * 0.92), 0.7);
    g.beginPath();
    g.rect(dx - 5, dy - 5, 11, 9);
    ink(MP.board, 0.7);
    g.beginPath();
    g.rect(dx - 2, dy - 2.5, 5, 6);
    ink(MP.dark, 0.4);
  }
  if (o.roof === 'thatch')
    for (let y = yT - gH + 12; y < yW - gH - 4; y += 15) K.pole(cx - 6, y + 4, cx + 6, y - 3, MP.post, 1.5);
  return K.c;
}
// The great barn along the farmyard's back: two bays of doors, wider than any farm's.
function greatBarnCanvas() {
  const K = artKit(196, 92, 330),
    { g, ink, line } = K;
  K.shadow(99, 86, 92, 7);
  footStones(K, 14, 184, 84.5);
  g.beginPath();
  g.rect(13, 44, 170, 40);
  ink(MP.dark, 0);
  logWall(K, 12, 184, 44, 6, 6.6, MP.barn, 1.5);
  for (const x of [98]) logEndsAt(K, x, 44, 6, 6.6);
  for (const x of [36, 128]) {
    g.beginPath();
    g.rect(x, 51, 32, 33);
    ink(MP.frame, 0.7);
    g.beginPath();
    g.rect(x + 2, 53, 28, 31);
    ink(MP.board, 0.5);
    g.beginPath();
    g.moveTo(x + 16, 53);
    g.lineTo(x + 16, 84);
    line(MP.dark, 1);
    g.beginPath();
    g.moveTo(x + 3, 82);
    g.lineTo(x + 15, 54);
    g.moveTo(x + 17, 54);
    g.lineTo(x + 29, 82);
    line(MP.frame, 1.6);
  }
  thatchRoof(K, 2, 194, 174, 22, 46, 10);
  return K.c;
}
// The court's well under its own little roof.
function wellHouseCanvas() {
  const K = artKit(54, 66, 331),
    { g, ink, pole } = K;
  K.shadow(27, 61, 22, 4);
  for (let k = 0; k < 2; k++)
    for (let x = 11 + k * 3; x < 44; x += 7) {
      g.beginPath();
      g.ellipse(x + 2, 58 - k * 5, 4.4, 3.2, 0, 0, 7);
      ink(K.jit(MP.stone, 0.05), 0.6);
    }
  g.beginPath();
  g.ellipse(27, 49, 17, 4, 0, 0, 7);
  ink(MP.water, 0.8);
  for (const x of [11, 43]) pole(x, 57, x, 22, MP.post, 3);
  pole(11, 34, 43, 34, MP.logs[1], 3);
  pole(27, 34, 27, 47, MP.dark, 0.7);
  shingleRoof(K, 2, 52, 43, 11, 25, 8);
  return K.c;
}
// The way in: a gate of two posts under a small shingled roof (stiglucka), its leaves standing open; not a gatehouse.
function manorGateCanvas() {
  const K = artKit(76, 74, 332),
    { g, ink, pole } = K;
  K.shadow(38, 70, 32, 3.5);
  for (const x of [15, 61]) pole(x, 69, x, 26, MP.post, 5);
  for (const [a, b] of [
    [15, 3],
    [61, 73],
  ]) {
    K.poly([
      [a, 40],
      [b, 45],
      [b, 70],
      [a, 65],
    ]);
    ink(MP.door, 0.8);
    pole(a, 48, b, 53, MP.iron, 1.2);
    pole(a, 58, b, 63, MP.iron, 1.2);
  }
  g.beginPath();
  g.rect(10, 24, 56, 6);
  ink(MP.eave, 0.8);
  shingleRoof(K, 3, 73, 60, 16, 26, 7);
  return K.c;
}
// Hops on their poles, in the garden every greater farm had to keep.
function hopsCanvas(v) {
  const K = artKit(70, 58, 340 + v),
    { g, r, ink, pole } = K;
  for (let row = 0; row < 3; row++)
    for (let k = 0; k < 6; k++) {
      const x = 7 + k * 11 + (row % 2) * 3,
        y = 30 + row * 12;
      pole(x, y, x + 0.6, y - 27, MP.post, 1.2);
      for (let q = 0; q < (roofSnow ? 0 : 6); q++) {
        g.beginPath();
        g.ellipse(x + (q % 2 ? 1.7 : -1.5), y - 3 - q * 3.9, 3.2, 2.5, 0, 0, 7);
        ink(K.jit(q % 3 ? MM.hop : MM.leafDk, 0.06), 0.5);
      }
      if (!roofSnow && r() < 0.7) {
        g.beginPath();
        g.arc(x + 1, y - 17, 1.2, 0, 7);
        ink(MP.turfHi, 0.3);
      }
    }
  return K.c;
}
// An apple tree of the orchard: low and round, in fruit.
function appleCanvas(v) {
  const K = artKit(46, 50, 350 + v),
    { g, r, ink, pole } = K;
  K.shadow(23, 46, 14, 3);
  pole(23, 46, 22, 27, [128, 84, 60], 3.4);
  if (roofSnow) {
    for (const [x, y] of [[11, 17], [17, 9], [25, 7], [33, 15]]) pole(22, 29, x, y, [128, 84, 60], 1.8);
    return K.c;
  }
  K.under([13, 23, 33, 18, 28].map((x, k) => [MM.leaf, () => (g.beginPath(), g.arc(x, k > 2 ? 12 : 21, 9.4, 0, 7))]));
  g.fillStyle = K.col(MM.leafDk);
  for (let k = 0; k < 9; k++) {
    g.beginPath();
    g.arc(10 + r() * 27, 20 + r() * 8, 1.8, 0, 7);
    g.fill();
  }
  for (let k = 0; k < 8; k++) {
    g.beginPath();
    g.arc(9 + ((k * 8.3 + v * 5) % 29), 9 + ((k * 5.7 + v * 3) % 18), 1.9, 0, 7);
    ink(MM.apple, 0.4);
  }
  return K.c;
}
Object.assign(TM_MAKE, {
  hallA: () => hallTimberCanvas(),
  hallB: () => hallStoneCanvas(),
  hallC: () => hallBrickCanvas(),
  range: (v, o) => rangeCanvas(o, v),
  greatbarn: () => greatBarnCanvas(),
  wellhouse: () => wellHouseCanvas(),
  manorgate: () => manorGateCanvas(),
  hops: (v) => hopsCanvas(v),
  apple: (v) => appleCanvas(v),
});
// The plan drawn on the map; in winter every roof under its snow (page/farmart roofSnow, art.snowOf), as the game draws its farms.
function manorDraw(P) {
  roofSnow = !!P.winter;
  const out = townDraw(P.winter ? { ...P, ground: P.ground.map((q) => ({ ...q, a: q.a * 0.4 })), gardens: [], streets: [] } : P);
  if (P.winter) for (const s of P.streets) tmWay(s.pts.map((p) => window.__town.at(...p)), s.w).alpha = 0.45;
  roofSnow = false;
  if (P.winter) for (const s of L.objects.children) if (s.texture && art.snowOf.has(s.texture)) s.texture = art.snowOf.get(s.texture);
  return out;
}
