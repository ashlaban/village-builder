// ======== The harbour mock's own art (docs/mocks/harbour): spliced after the town mock's art.js, never part of the game ========
// A skuta (small trading vessel of the neighbouring island), a stone labyrinth (trojaborg), a beach market's goods laid out on the
// shingle (salt sacks, osmund barrels, skin bales), a harbour poor-box post (hamnstock), a ship's tender drawn up, and drying nets.

// The skuta: a clinker hull with a high stem and stern, one mast, its square sail brailed up to the yard, deck cargo amidships under
// a hide cover, anchored by a cable from the bow. About Skuldelev 3's size: ~14 m, 5 to 10 t.
function skutaCanvas(v) {
  const K = artKit(130, 120, 700 + v),
    { g, ink, line, poly, pole } = K,
    yW = 100;
  g.fillStyle = 'rgba(30,50,70,0.25)';
  g.beginPath();
  g.ellipse(65, yW + 5, 60, 6, 0, 0, 7);
  g.fill();
  // the anchor cable, out to the left and down into the water
  g.beginPath();
  g.moveTo(10, yW - 34);
  g.quadraticCurveTo(2, yW - 10, -2, yW + 6);
  line(MP.dark, 1, 0.8);
  pole(64, yW - 20, 64, 10, MP.post, 2.8); // the mast
  pole(36, 16, 94, 16, MP.post, 2); // the yard
  // the sail brailed up: a fat roll under the yard, and a little of it hanging
  poly([[38, 17], [92, 17], [88, 30], [42, 30]]);
  ink(v ? [196, 116, 78] : TM.sail, 0.8);
  for (const x of [48, 58, 70, 80]) {
    g.beginPath();
    g.moveTo(x, 18);
    g.lineTo(x + 1, 29);
    line(MP.dark, 0.5, 0.5);
  }
  // stays fore and aft
  for (const [a, b] of [[8, yW - 44], [122, yW - 42]]) {
    g.beginPath();
    g.moveTo(64, 12);
    g.lineTo(a, b);
    line(MP.dark, 0.6, 0.7);
  }
  // the hull: stem and stern rise high
  const hull = [
    [6, yW - 46], [12, yW - 40], [20, yW - 26], [110, yW - 26], [118, yW - 40], [124, yW - 48],
    [116, yW - 18], [100, yW + 2], [30, yW + 2], [14, yW - 18],
  ];
  poly(hull);
  ink(TM.hull, 1.2);
  g.save();
  poly(hull);
  g.clip();
  for (let k = 1; k < 6; k++) {
    g.beginPath();
    g.moveTo(0, yW - 40 + k * 7);
    g.quadraticCurveTo(65, yW - 24 + k * 5, 130, yW - 42 + k * 7.6);
    line(TM.hullDk, 0.9, 0.8);
  }
  g.restore();
  // deck cargo: barrels and a bale under a hide, amidships
  for (const [x, y] of [[34, yW - 30], [44, yW - 31], [86, yW - 30]]) {
    g.beginPath();
    g.ellipse(x, y, 5, 6.5, 0, 0, 7);
    ink(MP.barn, 0.7);
  }
  poly([[50, yW - 26], [54, yW - 38], [78, yW - 38], [82, yW - 26]]);
  ink([150, 112, 76], 0.8);
  // a pennant
  pole(64, 10, 64, 3, MP.post, 1.2);
  poly([[65, 3], [80, 6], [65, 9]]);
  ink(TM.awn[2], 0.5);
  return K.c;
}
// A stone labyrinth (trojaborg) on the point, as the fishing and harbour places of the coast have them: rings of fist-sized stones.
function labyrinthCanvas() {
  const K = artKit(60, 34, 731),
    { g } = K;
  g.fillStyle = 'rgba(30,50,30,0.15)';
  g.beginPath();
  g.ellipse(30, 18, 28, 14, 0, 0, 7);
  g.fill();
  for (let ring = 0; ring < 5; ring++) {
    const rx = 6 + ring * 5.2, ry = 3 + ring * 2.6;
    const n = 10 + ring * 7;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      if (Math.abs(a - 1.6) < 0.35 && ring > 0) continue; // the way in
      g.beginPath();
      g.ellipse(30 + Math.cos(a) * rx, 18 + Math.sin(a) * ry, 1.4, 1, 0, 0, 7);
      g.fillStyle = 'rgb(196,192,180)';
      g.fill();
      g.strokeStyle = MP.line;
      g.lineWidth = 0.35 * MP.lw;
      g.stroke();
    }
  }
  return K.c;
}
// Bales of skins (gråverk: squirrel; marten) in bundles of forty, tied, on a hide.
function skinsCanvas() {
  const K = artKit(44, 26, 741),
    { g, ink, line } = K;
  K.shadow(22, 23, 20, 3);
  g.beginPath();
  g.rect(4, 14, 36, 9);
  ink([170, 128, 90], 0.6);
  for (const [x, y, c] of [[12, 14, [128, 128, 132]], [24, 13, [150, 100, 64]], [34, 15, [128, 128, 132]], [18, 7, [92, 62, 44]]]) {
    g.beginPath();
    g.ellipse(x, y, 6.5, 4.5, 0, 0, 7);
    ink(c, 0.7);
    g.beginPath();
    g.moveTo(x, y - 4.5);
    g.lineTo(x, y + 4.5);
    line([224, 210, 170], 0.8);
  }
  return K.c;
}
// The poor-box post (hamnstock): a stout post with an iron-bound box, where a crew gave for the harbour's poor and its chapel.
function stockCanvas() {
  const K = artKit(20, 40, 751),
    { g, ink, pole } = K;
  K.shadow(10, 37, 7, 2);
  pole(10, 37, 10, 12, MP.post, 4);
  g.beginPath();
  g.rect(4, 6, 12, 9);
  ink(MP.barn, 0.8);
  g.beginPath();
  g.rect(4, 9.5, 12, 1.6);
  ink(MP.iron, 0.4);
  return K.c;
}
// Nets hung to dry on poles by the sheds.
function netsCanvas() {
  const K = artKit(50, 36, 761),
    { g, line, pole } = K;
  for (const x of [5, 25, 45]) pole(x, 34, x, 6, MP.post, 1.8);
  for (let k = 0; k < 8; k++) {
    g.beginPath();
    g.moveTo(5, 8 + k * 2.6);
    g.quadraticCurveTo(15, 12 + k * 2.6, 25, 8 + k * 2.6);
    g.quadraticCurveTo(35, 12 + k * 2.6, 45, 8 + k * 2.6);
    line([96, 86, 70], 0.5, 0.7);
  }
  for (let x = 6; x < 45; x += 3) {
    g.beginPath();
    g.moveTo(x, 9);
    g.lineTo(x, 28);
    line([96, 86, 70], 0.4, 0.5);
  }
  return K.c;
}
TM_MAKE.skuta = (v) => skutaCanvas(v);
TM_MAKE.labyrinth = () => labyrinthCanvas();
TM_MAKE.skins = () => skinsCanvas();
TM_MAKE.stock = () => stockCanvas();
TM_MAKE.nets = () => netsCanvas();
