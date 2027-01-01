// @sys page/craftart: art of the craft buildings: water mill, windmill, smithy, pottery, tile kiln, bloomery, copper furnace (Kim's picks, 24 Dec 2026)
// Drawn with the brushes of page/farmart (artKit, its walls and its roofs), so that they stand among the farm's own buildings. `lit`: the
// fire burns, while someone works there (page/animate); the hearth is dark otherwise. Under roofSnow each roof carries its snow.
const CP = {
  glow: [244, 150, 60],
  hot: [255, 214, 120],
  clay: [196, 128, 88],
  clayDk: [150, 92, 62],
  coal: [46, 40, 40],
  slag: [86, 78, 80],
  ore: [84, 146, 120],
  copper: [206, 120, 74],
  sail: [238, 226, 196],
  leather: [170, 110, 70],
  earth: [128, 142, 82],
  shade: [70, 52, 46], // the dark inside of an open shed
  flow: [120, 170, 190],
};
const blob = ({ g, ink }, x, y, rx, ry, c3) => {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, 7);
  ink(c3, 0.6);
};
const slab = ({ g, ink }, x, y, w, h, c3, lw = 0.7) => {
  g.beginPath();
  g.rect(x, y, w, h);
  ink(c3, lw);
};
const dash = ({ g, line }, x0, y0, x1, y1, c3, wd, alpha = 1) => {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  line(c3, wd, alpha);
};
// Rows of fieldstones laid up from y1 to y0: a hearth, a furnace's front, a mill's feet.
function rubble(K, x0, x1, y0, y1) {
  for (let y = y1, row = 0; y > y0; y -= 5, row++)
    for (let x = x0 + (row % 2) * 3; x < x1; x += 6.6) blob(K, x, y, 3.7, 2.9, K.jit(MP.stone, 0.08));
}
// A low heap of round lumps: charcoal, slag, ore.
function lumps(K, x, y, r, c3) {
  for (let k = 0; k < 9; k++) {
    const top = k >= 5;
    blob(
      K,
      x + ((k % 5) / 4 - 0.5) * r * 2 * (top ? 0.55 : 1),
      y - (top ? r * 0.4 : 0),
      r * 0.32,
      r * 0.25,
      K.jit(c3, 0.14),
    );
  }
}
function flame({ g, ink }, x, y, s) {
  for (const [c3, q, lw] of [
    [CP.glow, s, 0.5],
    [CP.hot, s * 0.55, 0],
  ]) {
    g.beginPath();
    g.moveTo(x - 5 * q, y);
    g.quadraticCurveTo(x - 5 * q, y - 7 * q, x, y - 13 * q);
    g.quadraticCurveTo(x + 5 * q, y - 7 * q, x + 5 * q, y);
    g.closePath();
    ink(c3, lw);
  }
}
// The arched mouth of a furnace or a kiln, glowing while it burns.
function mouth({ g, ink }, x, y, r, lit) {
  g.beginPath();
  g.arc(x, y, r, Math.PI, 0);
  g.closePath();
  ink(lit ? CP.glow : MP.dark, 0.7);
}
function bellows(K, x, y) {
  K.poly([
    [x, y],
    [x + 20, y - 8],
    [x + 22, y + 4],
    [x, y + 3],
  ]);
  K.ink(CP.leather, 0.7);
  for (const q of [7, 12, 17]) dash(K, x + q, y - q * 0.36, x + q, y + 3.4, MP.dark, 0.7, 0.6);
  K.pole(x - 7, y + 1.6, x, y + 1.6, MP.iron, 1.2);
  K.pole(x + 20, y - 7, x + 28, y - 11, MP.post, 1.6);
}
function anvil(K, x, y) {
  slab(K, x - 3.6, y - 7, 7.2, 7, MP.logs[1]);
  K.poly([
    [x - 7, y - 11],
    [x + 5, y - 11],
    [x + 5, y - 8],
    [x + 2.5, y - 7],
    [x - 2.5, y - 7],
    [x - 4, y - 9],
  ]);
  K.ink([104, 100, 104], 0.7);
}
function clayPot(K, x, y) {
  const { g } = K;
  g.beginPath();
  g.moveTo(x - 2.3, y);
  g.quadraticCurveTo(x - 5, y - 4.8, x - 2.3, y - 7.6);
  g.lineTo(x + 2.3, y - 7.6);
  g.quadraticCurveTo(x + 5, y - 4.8, x + 2.3, y);
  g.closePath();
  K.ink(CP.clay, 0.6);
  dash(K, x - 2.9, y - 8, x + 2.9, y - 8, MP.dark, 1.1);
}
// A raised louver on the ridge, to let a forge's smoke out.
function louver(K, x, y) {
  slab(K, x, y, 16, 9, MP.board);
  slab(K, x + 3, y + 2, 10, 5, MP.dark, 0);
}
// The water mill: the small mill of a brook, a log hut on stone feet over the water (or of stone, over an arch), its chute from upstream and
// the lying wheel (skvalta) on its upright shaft beneath the floor. The water is the map's own river.
function millCanvas() {
  const K = artKit(124, 92, 1);
  if (stoneWalls) {
    // its walls stand in the brook themselves, the wheel turning under an arch
    stoneWall(K, 28, 92, 62, 81);
    K.g.beginPath();
    K.g.moveTo(40, 81);
    K.g.lineTo(40, 74);
    K.g.quadraticCurveTo(60, 58, 80, 74);
    K.g.lineTo(80, 81);
    K.g.closePath();
    K.ink(MP.dark, 1);
  } else for (const x of [36, 82]) rubble(K, x - 3, x + 5, 62, 80);
  K.pole(4, 44, 40, 66, MP.board, 4);
  dash(K, 4, 43.4, 40, 65.4, CP.flow, 1.8);
  K.pole(60, 60, 60, 76, MP.post, 3);
  for (const a of [-9, -3, 3, 9]) K.pole(60, 75, 60 + a * 1.3, 78, MP.board, 2);
  logWall(K, 30, 90, 34, 4, 7, MP.logs[0]);
  plankDoor(K, 54, 41, 14, 20);
  turfRoof(K, 20, 100, 86, 34, 34, 12, 0);
  return K.c;
}
// The four cloth sails of a windmill and the hub they turn on.
function sails(K) {
  const { g, pole } = K;
  for (let k = 0; k < 4; k++) {
    g.save();
    g.translate(54, 48);
    g.rotate(0.42 + (k * Math.PI) / 2);
    slab(K, 1.2, -42, 7, 35, CP.sail);
    for (let q = 11; q < 42; q += 5) dash(K, 1.2, -q, 8.2, -q, MP.logs[2], 0.7, 0.8);
    pole(0, 0, 0, -43, MP.post, 2);
    g.restore();
  }
  blob(K, 54, 48, 2.8, 2.8, MP.iron);
}
// The tower of a windmill of stone: round, narrowing to a shingled cap that turns to the wind.
function towerMill(K) {
  const { g, poly, ink } = K;
  g.save();
  poly([
    [30, 118],
    [39, 44],
    [73, 44],
    [82, 118],
  ]);
  g.clip();
  stoneWall(K, 28, 84, 44, 118);
  g.restore();
  poly([
    [30, 118],
    [39, 44],
    [73, 44],
    [82, 118],
  ]);
  K.line(MP.dark, 1);
  plankDoor(K, 49, 98, 14, 20);
  slab(K, 60, 78, 6, 8, MP.dark);
  g.beginPath();
  g.moveTo(35, 46);
  g.quadraticCurveTo(38, 24, 56, 20);
  g.quadraticCurveTo(74, 24, 77, 46);
  g.closePath();
  ink(roofSnow ? [236, 240, 244] : MP.shingle, 1);
}
// The windmill: a post mill, its boarded house turning on one post stayed by struts, with four cloth sails.
function windmillCanvas() {
  const K = artKit(112, 126, 3),
    { g, poly, ink, pole } = K;
  K.shadow(56, 118, 34, 5);
  if (stoneWalls) {
    towerMill(K);
    sails(K);
    return K.c;
  }
  pole(56, 116, 56, 84, MP.logs[1], 6);
  pole(36, 117, 56, 96, MP.post, 3.4);
  pole(76, 117, 56, 96, MP.post, 3.4);
  pole(32, 117, 80, 117, MP.logs[1], 3.4);
  slab(K, 36, 44, 40, 48, MP.board, 1);
  for (let x = 41; x < 75; x += 5) dash(K, x, 45, x, 91, MP.dark, 0.6, 0.35);
  plankDoor(K, 58, 70, 12, 20);
  poly([
    [31, 46],
    [56, 22],
    [81, 46],
  ]);
  ink(roofSnow ? [236, 240, 244] : MP.shingle, 1);
  for (const [x0, x1, y] of [
    [37, 75, 44],
    [44, 68, 37],
  ])
    dash(K, x0, y, x1, y, MP.shingleDk, 1, roofSnow ? 0.3 : 1);
  sails(K);
  return K.c;
}
// The smithy: half open, so that the stone forge, its bellows and the anvil are seen; turf over it, a louver for the smoke, charcoal by it.
function smithyCanvas(lit) {
  const K = artKit(124, 86, 5);
  K.shadow(58, 78, 50, 6);
  slab(K, 14, 38, 86, 38, CP.shade, 0);
  rubble(K, 28, 50, 54, 76);
  if (lit) flame(K, 38, 56, 1.15);
  bellows(K, 56, 58);
  logWall(K, 72, 100, 40, 5, 7, MP.logs[2]);
  for (const x of [14, 71]) K.pole(x, 76, x, 38, MP.post, 3);
  anvil(K, 58, 78);
  turfRoof(K, 4, 110, 94, 20, 40, 11, 2);
  louver(K, 50, 3);
  lumps(K, 113, 78, 8, CP.coal);
  return K.c;
}
// The pottery: a log workshop, the long clay kiln beside it, and pots set out before the wall.
function potteryCanvas(lit) {
  const K = artKit(130, 86, 8),
    { g, ink } = K;
  K.shadow(64, 78, 58, 6);
  footStones(K, 10, 64, 75);
  logWall(K, 8, 64, 44, 4, 7.4, MP.logs[0]);
  plankDoor(K, 20, 52, 14, 22);
  turfRoof(K, 1, 73, 62, 12, 44, 16, 0);
  g.beginPath();
  g.moveTo(76, 76);
  g.quadraticCurveTo(80, 54, 96, 50);
  g.lineTo(116, 50);
  g.quadraticCurveTo(124, 60, 124, 76);
  g.closePath();
  ink(CP.clay, 1);
  for (const y of [58, 66]) dash(K, 84, y, 120, y, CP.clayDk, 1.2, 0.7);
  mouth(K, 90, 76, 6, lit);
  if (lit) flame(K, 90, 76, 0.45);
  slab(K, 102, 42, 9, 9, CP.clayDk);
  for (const x of [42, 51, 60, 69]) clayPot(K, x, 84);
  return K.c;
}
// The tile kiln: a squat clay kiln with two fire mouths under an open roof of its own tiles, the fired tiles stacked beside it.
function tilekilnCanvas(lit) {
  const K = artKit(112, 86, 13),
    { g, ink } = K;
  K.shadow(56, 78, 50, 6);
  slab(K, 14, 38, 66, 38, CP.shade, 0);
  g.beginPath();
  g.moveTo(24, 78);
  g.lineTo(24, 56);
  g.quadraticCurveTo(47, 40, 70, 56);
  g.lineTo(70, 78);
  g.closePath();
  ink(CP.clay, 1);
  dash(K, 26, 60, 68, 60, CP.clayDk, 1.2, 0.7);
  for (const x of [37, 57]) {
    mouth(K, x, 78, 6, lit);
    if (lit) flame(K, x, 78, 0.4);
  }
  for (const x of [14, 80]) K.pole(x, 78, x, 38, MP.post, 3);
  tileRoof(K, 4, 90, 74, 20, 40, 15);
  for (const [x, n] of [
    [88, 4],
    [99, 3],
  ])
    for (let k = 0; k < n; k++) slab(K, x, 78 - k * 4.4, 9, 4, k % 2 ? MP.tileHi : MP.tile, 0.6);
  return K.c;
}
// The bloomery: a clay shaft on a stone front set into an earth bank, its bellows to one side and the slag it has run to the other.
function bloomeryCanvas(lit) {
  const K = artKit(120, 86, 10),
    { g, ink } = K;
  K.shadow(58, 78, 50, 6);
  g.beginPath();
  g.moveTo(22, 79);
  g.quadraticCurveTo(26, 50, 48, 46);
  g.lineTo(72, 46);
  g.quadraticCurveTo(94, 52, 98, 79);
  g.closePath();
  ink(roofSnow ? [226, 232, 238] : CP.earth, 1);
  rubble(K, 40, 80, 52, 79);
  K.poly([
    [47, 50],
    [51, 22],
    [69, 22],
    [73, 50],
  ]);
  ink(CP.clay, 1);
  dash(K, 50, 34, 70, 34, CP.clayDk, 1.4);
  if (lit) flame(K, 60, 23, 1);
  mouth(K, 60, 79, 8, lit);
  bellows(K, 86, 76);
  lumps(K, 18, 82, 11, CP.slag);
  return K.c;
}
// The copper furnace: a stone hearth under a shingled roof on posts, green ore heaped by it and the round cakes of copper it has given.
function copperCanvas(lit) {
  const K = artKit(124, 86, 11);
  K.shadow(60, 78, 50, 6);
  slab(K, 16, 40, 88, 36, CP.shade, 0);
  rubble(K, 38, 76, 52, 77);
  slab(K, 48, 60, 18, 8, MP.dark);
  if (lit) flame(K, 57, 68, 0.8);
  bellows(K, 82, 64);
  for (const x of [16, 104]) K.pole(x, 78, x, 38, MP.post, 3);
  shingleRoof(K, 6, 116, 100, 22, 40, 13);
  louver(K, 50, 5);
  lumps(K, 20, 82, 10, CP.ore);
  for (const x of [88, 98]) blob(K, x, 82, 5.4, 2.6, CP.copper);
  return K.c;
}
// A bridge given (sim/works): split logs laid on two long beams over the water, a post at each end; the wide one longer, on a trestle.
function bridgeCanvas(wide) {
  const K = artKit(wide ? 150 : 110, 50, 5),
    x1 = wide ? 142 : 102;
  for (const x of wide ? [50, 100] : [55]) K.pole(x, 30, x, 45, MP.post, 4);
  K.pole(8, 32, x1, 32, MP.logs[1], 5);
  for (let x = 10; x < x1; x += 6.4) {
    K.poly([
      [x, 30],
      [x + 5.4, 30],
      [x + 9, 18],
      [x + 3.6, 18],
    ]);
    K.ink(K.jit(MP.board, 0.08), 0.6);
  }
  for (const x of [10, x1 - 4]) K.pole(x, 34, x, 12, MP.post, 3);
  K.pole(10, 15, x1 - 4, 15, MP.board, 2);
  return K.c;
}
// Each craft building by its facility's kind: its canvas; `yard`, whether it stands in a farm's yard
// (page/facilityart craftAt) or on a tile of its own; `sc`, its scale; `foot`, the share of the canvas above its foot;
// `hole`, where its smoke leaves, in art units; `jobs`, the job kinds that burn its fire.
const CRAFT = {
  mill: { canvas: millCanvas, sc: 0.27, foot: 0.72 },
  windmill: { canvas: windmillCanvas, sc: 0.29, foot: 0.93 },
  bridge: { canvas: () => bridgeCanvas(false), sc: 0.3, foot: 0.95 },
  'bridge/wide': { canvas: () => bridgeCanvas(true), sc: 0.32, foot: 0.95 },
  chapel: { canvas: () => churchCanvas('chapel'), sc: 0.17, foot: churchFoot('chapel') },
  'church/small': { canvas: () => churchCanvas('church/small'), sc: 0.17, foot: churchFoot('church/small') },
  church: { canvas: () => churchCanvas('church'), sc: 0.17, foot: churchFoot('church') },
  'church/enlarged': { canvas: () => churchCanvas('church', true), sc: 0.17, foot: churchFoot('church', true) }, // and its bell frame and gate (page/churchart)
  bellframe: { canvas: bellFrameCanvas, sc: 0.105, foot: 0.97 },
  lychgate: { canvas: lychgateCanvas, sc: 0.145, foot: 0.94 },
  smithy: {
    canvas: smithyCanvas,
    yard: true,
    sc: 0.13,
    foot: 0.91,
    hole: [58, 3],
    jobs: ['forge', 'mendtools', 'ironpot', 'ironware', 'kettle', 'melt'],
  },
  pottery: { canvas: potteryCanvas, yard: true, sc: 0.11, foot: 0.93, hole: [106, 40], jobs: ['kilnfire'] },
  tilekiln: { canvas: tilekilnCanvas, yard: true, sc: 0.11, foot: 0.93, hole: [47, 14], jobs: ['tilefire'] },
  'furnace/bloomery': { canvas: bloomeryCanvas, yard: true, sc: 0.11, foot: 0.93, hole: [60, 18], jobs: ['smelt'] },
  'furnace/copper': { canvas: copperCanvas, yard: true, sc: 0.105, foot: 0.92, hole: [58, 5], jobs: ['smeltcopper'] },
};
// The textures of every craft building by kind, dark and lit, each drawn by T at its first use (page/fieldart makeArt).
const craftTextures = (T) =>
  Object.fromEntries(
    Object.entries(CRAFT).map(([kind, c]) => [
      kind,
      atFirstUse([() => T(() => c.canvas(false)), () => T(() => c.canvas(true))]),
    ]),
  );
