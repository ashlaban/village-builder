// @sys page/hallart: the great house (sim/greathouse): a timber hall on a stone cellar, plain, and as each round of its decoration leaves it
// Kim's pick of the three great houses drawn for the manor (24 Dec 2026, docs/mocks/manor: Hultaby, c. 1280-1390): a cellar of
// fieldstone, the hall's log storey, over it a storey that juts out behind an open gallery, under a steep shingled roof. It is raised
// plain. Its decoration (farmstead.decor) shows a round at a time: 1 the carved portal and window frames, 2 the gallery's carved arches
// and railing, 3 the paint on them, the gable's rose and the carved beasts' heads at the ridge's ends.
// HALL names its size and where its smoke hole and its door are, in art units, as STUGA does the cottage's (page/farmart).
// s: world units per art unit, in a yard, and `court` on a hex of its own; foot: the ground's line, as a share of h.
const HALL = { w: 236, h: 196, hole: [166, 22], door: [118, 190], foot: 0.95, s: 0.12, court: 0.15 };
const HP = {
  plain: [196, 148, 84], // bare timber, posts and boards alike
  red: [168, 62, 44],
  ochre: [236, 190, 72],
  green: [92, 126, 84],
  white: [244, 236, 212],
};
// A cellar's or a foundation's fieldstones over a rect, with its contour.
function rubbleWall(K, x0, y0, x1, y1) {
  const { g, r, ink, line } = K,
    rect = () => {
      g.beginPath();
      g.rect(x0, y0, x1 - x0, y1 - y0);
    };
  rect();
  ink(MP.stone, 1);
  g.save();
  rect();
  g.clip();
  for (let k = 0; k < ((x1 - x0) * (y1 - y0)) / 34; k++) {
    g.beginPath();
    g.ellipse(x0 + r() * (x1 - x0), y0 + r() * (y1 - y0), 2.6 + r() * 2, 1.5 + r(), 0, 0, 7);
    line([150, 140, 124], 0.7, 0.7);
  }
  g.restore();
}
// A dark opening with a round head.
function archHole(K, x, y, wd, h) {
  const { g, ink } = K;
  g.beginPath();
  g.moveTo(x, y + h);
  g.lineTo(x, y + wd / 2);
  g.arc(x + wd / 2, y + wd / 2, wd / 2, Math.PI, 0);
  g.lineTo(x + wd, y + h);
  g.closePath();
  ink(MP.dark, 0.7);
}
// A carved twining band from (x0, y0) to (x1, y1): a wave with leaves.
function carvedBand(K, x0, y0, x1, y1, c3, amp = 2) {
  const { g, line } = K,
    len = Math.hypot(x1 - x0, y1 - y0),
    [ux, uy] = [(x1 - x0) / len, (y1 - y0) / len],
    at = (d, o) => [x0 + ux * d - uy * o, y0 + uy * d + ux * o];
  g.beginPath();
  for (let d = 0; d <= len; d += 1) g[d ? 'lineTo' : 'moveTo'](...at(d, Math.sin(d / 2.4) * amp));
  line(c3, 1.3);
  for (let d = 3.8, k = 0; d < len; d += 7.5, k++) {
    g.beginPath();
    g.arc(...at(d, k % 2 ? amp : -amp), 1, 0, 7);
    line(c3, 1.1);
  }
}
// The door at the head of its stair; carved (`decor` 1) its frame stands wide, with a twining band up each side under a round head.
function hallDoor(K, cx, y, decor) {
  const { g, ink } = K,
    paint = decor > 2;
  if (decor) {
    g.beginPath();
    g.moveTo(cx - 19, y + 31);
    g.lineTo(cx - 19, y + 4);
    g.quadraticCurveTo(cx, y - 17, cx + 19, y + 4);
    g.lineTo(cx + 19, y + 31);
    g.closePath();
    ink(paint ? HP.red : HP.plain, 0.9);
    const cut = paint ? HP.white : MP.dark;
    for (const d of [-14.6, 14.6]) carvedBand(K, cx + d, y + 30, cx + d, y + 3, cut);
    carvedBand(K, cx - 11, y - 2, cx + 11, y - 2, cut, 1.6);
  }
  plankDoor(K, cx - 11, y, 22, 31);
}
// A window of the log storey, its frame carved to a point and, painted, green (`decor` 1, 3).
function hallWindow(K, x, y, decor) {
  const { g, ink } = K;
  if (decor) {
    K.poly([
      [x - 2.5, y + 1],
      [x + 6, y - 6],
      [x + 14.5, y + 1],
      [x + 14.5, y + 15],
      [x - 2.5, y + 15],
    ]);
    ink(decor > 2 ? HP.green : HP.plain, 0.7);
  }
  g.beginPath();
  g.rect(x, y, 12, 13);
  ink(MP.frame, 0.6);
  archHole(K, x + 2, y + 1.5, 8, 11);
}
// The gallery round the upper storey: posts and a plain rail; carved (2), an arch board from post to post and a pierced railing; painted (3).
function hallGallery(K, x0, x1, y0, y1, decor) {
  const { g, ink, line } = K,
    carved = decor > 1,
    paint = decor > 2,
    n = 9,
    sp = (x1 - x0) / n;
  g.beginPath();
  g.rect(x0, y0, x1 - x0, y1 - y0);
  ink([96, 66, 46], 1);
  for (let k = 0; k < n; k++) {
    const a = x0 + k * sp;
    g.beginPath();
    g.rect(a + sp / 2 - 4.5, y0 + 7, 9, 13);
    ink(MP.dark, 0.5);
    if (carved) {
      g.beginPath();
      g.moveTo(a, y0);
      g.lineTo(a + sp, y0);
      g.lineTo(a + sp, y0 + 14);
      g.quadraticCurveTo(a + sp - 2, y0 + 5, a + sp / 2, y0 + 5);
      g.quadraticCurveTo(a + 2, y0 + 5, a, y0 + 14);
      g.closePath();
      ink(paint ? HP.ochre : MP.board, 0.6);
    }
    g.beginPath();
    g.rect(a, y1 - 13, sp, carved ? 11 : 4);
    ink(carved ? (paint ? (k % 2 ? HP.green : HP.red) : MP.board) : HP.plain, 0.6);
    if (!carved) continue;
    // the pierced railing: a cross of two laths and a boss in each length
    g.beginPath();
    g.moveTo(a + 4, y1 - 11.5);
    g.lineTo(a + sp - 2, y1 - 3.5);
    g.moveTo(a + sp - 2, y1 - 11.5);
    g.lineTo(a + 4, y1 - 3.5);
    line(paint ? HP.white : MP.dark, 1.2, paint ? 1 : 0.7);
  }
  for (let k = 0; k <= n; k++) {
    g.beginPath();
    g.rect(x0 - 2 + k * sp, y0, 4, y1 - y0);
    ink(paint ? HP.red : HP.plain, 0.7);
  }
  g.beginPath();
  g.rect(x0 - 3, y1 - 3, x1 - x0 + 6, 4.5);
  ink(paint ? HP.red : HP.plain, 0.7);
}
// The gabled bay over the stair, boarded; painted (3) with a rose of six petals round its opening.
function hallBay(K, cx, yE, yR, decor) {
  const { g, ink, line, poly } = K,
    paint = decor > 2;
  poly([
    [cx - 25, yE],
    [cx, yR],
    [cx + 25, yE],
  ]);
  ink(paint ? HP.white : MP.board, 1);
  if (paint)
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      g.beginPath();
      g.ellipse(cx + Math.cos(a) * 6, yE - 14 + Math.sin(a) * 6, 4.6, 2.7, a, 0, 7);
      ink(k % 2 ? HP.green : HP.red, 0.4);
    }
  else
    for (let x = cx - 20; x < cx + 22; x += 5) {
      g.beginPath();
      g.moveTo(x, yE - 2);
      g.lineTo(x, yR + 4 + Math.abs(x - cx) * 1.5);
      line(MP.dark, 0.6, 0.35);
    }
  if (paint) {
    g.beginPath();
    g.arc(cx, yE - 14, 3.2, 0, 7);
    ink(HP.ochre, 0.5);
  } else archHole(K, cx - 5, yE - 21, 10, 14);
  for (const d of [-1, 1]) K.pole(cx + d * 29, yE + 3, cx - d * 3, yR - 5, paint ? HP.red : MP.eave, 3.4);
}
// A carved beast's head rearing off the ridge's end, looking outward (`dir`).
function ridgeHead(K, x, y, dir) {
  K.poly(
    [
      [-6, 1],
      [0, -3],
      [3, -12],
      [9, -16],
      [17, -12],
      [10, -10.5],
      [15, -8],
      [8, -7],
      [7, 1],
    ].map(([dx, dy]) => [x + dx * dir, y + dy]),
  );
  K.ink(HP.red, 0.6);
}
function hallCanvas(decor, tiled = false) {
  const K = artKit(HALL.w, HALL.h, 301),
    { g, ink } = K,
    x0 = 20,
    x1 = HALL.w - 20,
    cx = HALL.w / 2,
    yB = HALL.h - 10,
    yC = yB - 24, // the cellar's top, the log storey's, the gallery's
    yL = yC - 42,
    yG = yL - 32,
    yR = 26;
  K.shadow(cx, yB + 2, (x1 - x0) / 2 + 12, 7);
  rubbleWall(K, x0 - 3, yC, x1 + 3, yB);
  for (const x of [x0 + 20, x1 - 34]) archHole(K, x, yB - 17, 14, 17);
  logWall(K, x0, x1, yL, 6, 7, MP.logs[1]);
  for (const x of [x0 + 20, x0 + 46, x1 - 58, x1 - 32]) hallWindow(K, x, yL + 13, decor);
  hallDoor(K, cx, yL + 11, decor);
  for (let k = 0; k < 6; k++) {
    const wd = 28 + 3 * (k + 1); // the stair to the door, wider downward
    g.beginPath();
    g.rect(cx - wd / 2, yC + k * 4.5, wd, 4.5);
    ink(K.jit(MP.stone, 0.03), 0.5);
  }
  hallGallery(K, x0 - 8, x1 + 8, yG, yL, decor);
  (tiled ? tileRoof : shingleRoof)(K, x0 - 17, x1 + 17, x1 - 14, x0 + 14, yG + 4, yR);
  // the smoke hole, under its raised boards
  const [hx, hy] = HALL.hole;
  K.poly([
    [hx - 9, hy + 9],
    [hx - 7, hy - 3],
    [hx + 7, hy - 3],
    [hx + 9, hy + 9],
  ]);
  ink(MP.board, 0.7);
  g.beginPath();
  g.rect(hx - 4.5, hy, 9, 5);
  ink(MP.dark, 0);
  hallBay(K, cx, yG + 3, yR + 10, decor);
  if (decor > 2) for (const d of [-1, 1]) ridgeHead(K, d < 0 ? x0 + 15 : x1 - 15, yR, d);
  return K.c;
}
// The hall's windows and the crack round its door lit from within, to lay over it at night (stugaLitCanvas, page/farmart).
function hallLitCanvas() {
  const K = artKit(HALL.w, HALL.h, 1),
    { g } = K,
    yL = HALL.h - 76,
    cx = HALL.w / 2;
  g.fillStyle = 'rgb(255,214,120)';
  for (const x of [40, 66, HALL.w - 78, HALL.w - 52]) g.fillRect(x + 2.6, yL + 16.5, 6.8, 9);
  g.fillStyle = 'rgb(255,190,96)';
  g.fillRect(cx - 9, yL + 13, 18, 1.4);
  for (const x of [cx - 9, cx + 7.6]) g.fillRect(x, yL + 13, 1.4, 28);
  return K.c;
}
