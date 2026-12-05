// ======== The church mock's art (docs/mocks/church): spliced after the town mock's art.js by town.js --art; never part of the game ========
// A parish's first church as the 1100s and 1200s raised it in timber (thread "Analyse the seasonal church gathering", 5 Dec 2026):
// a nave of tarred logs (or staves) under a steep shingled roof, a lower, narrower choir to the east, a small porch (vapenhus) on the
// south side, and no tower: the bells hang in a free-standing timber bell frame (klockstapel) beside it. Round it a churchyard behind
// a roundpole fence with a roofed gate (stiglucka), wooden grave crosses, and outside the gate the church hill (kyrkbacken).
const CH = {
  tar: [92, 64, 48],
  tarHi: [128, 92, 64],
  tarDk: [52, 38, 32],
  shingle: [118, 96, 76],
  shingleDk: [70, 54, 44],
  red: [160, 64, 46],
};
// The timber church, seen from the south (its long side), the choir to the right (east).
function woodChurchCanvas() {
  const K = artKit(210, 150, 41),
    { g, ink, line, poly, pole } = K;
  const yB = 144;
  K.shadow(108, yB + 1, 100, 6);
  footStones(K, 30, 186, yB - 0.5);
  // the choir, lower and narrower, to the east
  logWall(K, 140, 188, yB - 42, 6, 7, CH.tarHi);
  roofPath(g, 134, 196, 186, 144, yB - 40, yB - 74, 0);
  ink(CH.shingle, 1);
  // the nave
  logWall(K, 26, 144, yB - 63, 9, 7, CH.tar);
  roofPath(g, 16, 154, 140, 30, yB - 60, yB - 116, 0);
  ink(CH.shingle, 1.1);
  g.save();
  roofPath(g, 17, 153, 139, 31, yB - 59, yB - 115, 0);
  g.clip();
  for (let y = yB - 112, row = 0; y < yB - 56; y += 4.6, row++)
    for (let x = 10 + (row % 2) * 2.3; x < 160; x += 4.6) {
      g.beginPath();
      g.arc(x, y - 2.3, 2.3, 0, Math.PI);
      line(CH.shingleDk, 0.7, 0.8);
    }
  g.restore();
  // a ridge cross on the west gable end and on the choir
  for (const [x, y, s] of [
    [26, yB - 116, 1],
    [186, yB - 74, 0.8],
  ]) {
    pole(x, y, x, y - 14 * s, MP.board, 1.6);
    pole(x - 5 * s, y - 9 * s, x + 5 * s, y - 9 * s, MP.board, 1.6);
  }
  // small high windows (gluggar), only a few: a dark church lit by candles
  for (const x of [52, 118]) {
    g.beginPath();
    g.rect(x, yB - 52, 5, 7);
    ink(MP.dark, 0.5);
  }
  g.beginPath();
  g.rect(162, yB - 32, 4, 6);
  ink(MP.dark, 0.5);
  // the porch (vapenhus) on the south side, gable on, its door painted red
  const px = 70,
    pw = 34;
  logWall(K, px, px + pw, yB - 30, 4, 7, CH.tarHi);
  poly([
    [px - 5, yB - 28],
    [px + pw / 2, yB - 52],
    [px + pw + 5, yB - 28],
  ]);
  ink(CH.shingle, 0.9);
  poly([
    [px + 2, yB - 29],
    [px + pw / 2, yB - 47],
    [px + pw - 2, yB - 29],
  ]);
  ink(MP.board, 0.6);
  for (let x = px + 5; x < px + pw - 2; x += 4) {
    g.beginPath();
    g.moveTo(x, yB - 30);
    g.lineTo(x, yB - 30 - Math.max(0, 16 - Math.abs(x - px - pw / 2)));
    line(MP.dark, 0.5, 0.3);
  }
  g.beginPath();
  g.moveTo(px + 10, yB);
  g.lineTo(px + 10, yB - 16);
  g.quadraticCurveTo(px + pw / 2, yB - 26, px + pw - 10, yB - 16);
  g.lineTo(px + pw - 10, yB);
  g.closePath();
  ink(CH.red, 0.8);
  g.beginPath();
  g.moveTo(px + 12, yB - 8);
  g.lineTo(px + pw - 12, yB - 8);
  line(MP.iron, 1);
  return K.c;
}
// The free-standing bell frame (klockstapel): four raked posts braced, under a shingled hood, the bell in it.
function belfryCanvas() {
  const K = artKit(70, 140, 43),
    { g, ink, poly, pole } = K;
  const yB = 136;
  K.shadow(35, yB, 26, 3.5);
  for (const [a, b] of [
    [10, 22],
    [60, 48],
    [22, 28],
    [48, 42],
  ])
    pole(a, yB, b, 44, CH.tarHi, 3.2);
  for (const y of [110, 84, 60]) {
    const k = (yB - y) / (yB - 44);
    pole(10 + 12 * k, y, 60 - 12 * k, y, CH.tar, 2);
  }
  pole(14, 104, 54, 70, CH.tar, 1.6);
  pole(56, 104, 16, 70, CH.tar, 1.6);
  // the bell
  g.beginPath();
  g.moveTo(28, 62);
  g.quadraticCurveTo(28, 46, 35, 46);
  g.quadraticCurveTo(42, 46, 42, 62);
  g.lineTo(44, 66);
  g.lineTo(26, 66);
  g.closePath();
  ink([196, 150, 72], 0.8);
  pole(22, 46, 48, 46, CH.tarDk, 2.2);
  // the hood
  poly([
    [12, 48],
    [35, 6],
    [58, 48],
  ]);
  ink(CH.shingle, 1);
  poly([
    [20, 48],
    [35, 22],
    [50, 48],
  ]);
  ink(CH.tar, 0.6);
  pole(35, 6, 35, 0, MP.iron, 1);
  return K.c;
}
// The roofed churchyard gate (stiglucka): two posts, a little shingled roof, and a plank gate.
function lychgateCanvas() {
  const K = artKit(44, 40, 47),
    { g, ink, poly, pole } = K;
  K.shadow(22, 37, 18, 2.5);
  pole(8, 38, 8, 16, CH.tarHi, 2.6);
  pole(36, 38, 36, 16, CH.tarHi, 2.6);
  g.beginPath();
  g.rect(10, 22, 24, 15);
  ink(MP.board, 0.6);
  poly([
    [2, 18],
    [22, 4],
    [42, 18],
  ]);
  ink(CH.shingle, 0.9);
  return K.c;
}
// A boathouse for the church boats (kyrkbåtshus), long and low, tarred, its open end to the water.
function churchBoatHouseCanvas() {
  const K = artKit(90, 40, 49),
    { g, ink, poly } = K;
  K.shadow(45, 37, 42, 3);
  logWall(K, 8, 82, 18, 3, 6, CH.tarHi);
  poly([
    [2, 20],
    [12, 6],
    [78, 6],
    [88, 20],
  ]);
  ink(CH.shingle, 0.9);
  g.beginPath();
  g.rect(74, 22, 8, 14);
  ink(MP.dark, 0.6);
  return K.c;
}
TM_MAKE.woodchurch = () => woodChurchCanvas();
TM_MAKE.belfry = () => belfryCanvas();
TM_MAKE.lychgate = () => lychgateCanvas();
TM_MAKE.boathouse = () => churchBoatHouseCanvas();

// What the plan names beyond the town's kinds: wooden grave crosses, a boat's way over the water (dashed), and small notes on the map.
function townExtra(P) {
  const w = st.w,
    at = (c, r, dx = 0, dy = 0) => {
      const i = r * w.COLS + c;
      return [w.hx[i] + dx, w.hy[i] + dy];
    };
  for (const gv of P.graves || []) {
    const [x, y] = at(...gv.at),
      r = Noise.mulberry32(gv.seed || 5);
    for (let k = 0; k < gv.n; k++) {
      const gx = x + (r() - 0.5) * gv.rx * 2,
        gy = y + (r() - 0.5) * gv.ry * 2,
        g = new PIXI.Graphics();
      g.ellipse(gx, gy + 0.6, 2.2, 0.9).fill({ color: 0x6a8a4a, alpha: 0.6 });
      g.rect(gx - 0.4, gy - 4.6, 0.8, 5).fill({ color: 0x5c4030 });
      g.rect(gx - 1.8, gy - 3.6, 3.6, 0.8).fill({ color: 0x5c4030 });
      g.zIndex = gy;
      L.objects.addChild(g);
    }
  }
  for (const rt of P.boatRoutes || []) {
    const g = new PIXI.Graphics(),
      p = rt.map((q) => at(...q));
    for (let k = 0; k + 1 < p.length; k++) {
      const [x0, y0] = p[k],
        [x1, y1] = p[k + 1],
        n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 6));
      for (let j = 0; j < n; j += 2)
        g.moveTo(x0 + ((x1 - x0) * j) / n, y0 + ((y1 - y0) * j) / n).lineTo(
          x0 + ((x1 - x0) * (j + 1)) / n,
          y0 + ((y1 - y0) * (j + 1)) / n,
        );
    }
    g.stroke({ width: 1.4, color: 0xfdf6e3, alpha: 0.85 });
    g.zIndex = 1e6;
    L.labels.addChild(g);
  }
  for (const n of P.notes || []) {
    const [x, y] = at(...n.at),
      t = new PIXI.Text({
        text: n.text,
        style: {
          fontFamily: 'serif',
          fontSize: n.size || 9,
          fontStyle: 'italic',
          fill: 0xfdf6e3,
          stroke: { color: 0x2c201c, width: 2.4 },
        },
      });
    t.anchor.set(0.5);
    t.position.set(x, y);
    t.zIndex = 1e7;
    L.labels.addChild(t);
  }
}
