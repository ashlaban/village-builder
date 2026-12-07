// ======== The mining mock's art (docs/mocks/mining): spliced into the page's closure after the town mock's art, never game code ========
// What a bergslag village had that a farming village had not, drawn with the farm art's brushes (artKit, logWall, turfRoof) in its
// manner: the furnace (hytta) on its stream, the bellows house and wheel, the charging bridge; the mine pit with its windlass and the
// smoke of fire-setting; ore and slag heaps; the roasting pit; charcoal stacks (kolmilor) in three states; billet piles; the charcoal
// shed; ore sledges. See research.md (project files mining-village/) for what each is and why it stands where it does.
const MN = {
  ore: [150, 98, 84],
  oreDk: [104, 66, 60],
  rock: [170, 164, 156],
  rockDk: [118, 112, 106],
  slag: [104, 116, 112],
  slagHi: [160, 182, 172],
  soot: [52, 46, 44],
  soil: [118, 96, 72],
  soilDk: [86, 68, 52],
  billet: [214, 176, 120],
  billetEnd: [236, 214, 166],
  glow: [255, 170, 70],
  wheel: [128, 84, 56],
};
// The furnace: a squat tower of rubble against the slope, a hot glow at its throat; the charging bridge from the slope to the top; the
// bellows house of logs on the stream side, and its undershot wheel in the race.
function hyttaCanvas() {
  const K = artKit(130, 110, 41),
    { g, ink, poly, pole, line, jit, r } = K;
  K.shadow(64, 102, 60, 7);
  // the race and the wheel
  g.beginPath();
  g.rect(96, 86, 32, 10);
  ink(MP.water, 0.6);
  g.beginPath();
  g.arc(110, 80, 15, 0, 7);
  ink(MN.wheel, 1);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    pole(110, 80, 110 + Math.cos(a) * 15, 80 + Math.sin(a) * 15, MP.board, 1.6);
  }
  g.beginPath();
  g.arc(110, 80, 4, 0, 7);
  ink(MP.iron, 0.6);
  // the furnace: rubble, tapering, the tymp arch at its foot
  poly([[30, 100], [76, 100], [70, 30], [36, 30]]);
  ink(MP.stone, 1.2);
  for (let y = 36; y < 98; y += 7)
    for (let x = 34 + ((y / 7) % 2) * 4; x < 74; x += 9) {
      const inset = (100 - y) * 0.09;
      if (x < 31 + inset || x > 75 - inset) continue;
      g.beginPath();
      g.ellipse(x, y, 4, 2.6, 0, 0, 7);
      ink(jit(MP.stone, 0.08), 0.4);
    }
  g.beginPath();
  g.moveTo(44, 100);
  g.lineTo(44, 84);
  g.arc(53, 84, 9, Math.PI, 0);
  g.lineTo(62, 100);
  g.closePath();
  ink(MP.dark, 0.8);
  g.fillStyle = 'rgb(255,150,60)';
  g.beginPath();
  g.ellipse(53, 96, 6, 3, 0, 0, 7);
  g.fill();
  // the throat at the top
  g.beginPath();
  g.ellipse(53, 30, 17, 4.5, 0, 0, 7);
  ink(MN.soot, 1);
  g.fillStyle = 'rgba(255,170,70,0.9)';
  g.beginPath();
  g.ellipse(53, 30, 10, 2.4, 0, 0, 7);
  g.fill();
  // the charging bridge from the slope (left) to the throat
  poly([[0, 44], [36, 32], [36, 36], [0, 49]]);
  ink(MP.board, 0.8);
  for (const x of [6, 18, 30]) pole(x, 46 - x * 0.33, x, 100, MP.post, 1.8);
  // the bellows house on the stream side
  logWall(K, 74, 104, 66, 4, 7.5, MP.logs[1]);
  turfRoof(K, 70, 108, 104, 72, 66, 52, 1);
  pole(66, 74, 78, 70, MP.iron, 2.2); // the tuyere's pipe into the furnace
  line(MP.iron, 0);
  void r;
  return K.c;
}
// A charcoal stack: v 0 burning (a dome of soil and turf, smoke added by the plan), v 1 being built (a cone of billets on end), v 2
// opened (a black heap being raked out).
function kolmilaCanvas(v) {
  const K = artKit(70, 44, 50 + v),
    { g, ink, jit, r } = K;
  K.shadow(35, 40, 32, 4);
  if (v === 1) {
    for (let k = 0; k < 26; k++) {
      const x = 8 + k * 2.1,
        h = 30 - Math.abs(x - 35) * 0.9;
      g.beginPath();
      g.rect(x, 40 - h, 3, h);
      ink(jit(MN.billet, 0.08), 0.35);
    }
    return K.c;
  }
  g.beginPath();
  g.ellipse(35, 40, 31, v === 2 ? 14 : 30, 0, Math.PI, 0);
  g.closePath();
  ink(v === 2 ? MN.soot : MN.soil, 1);
  for (let k = 0; k < 40; k++) {
    const a = Math.PI + r() * Math.PI,
      d = r() * 0.9;
    g.beginPath();
    g.ellipse(35 + Math.cos(a) * 28 * d, 40 + Math.sin(a) * (v === 2 ? 12 : 27) * d, 3, 1.8, 0, 0, 7);
    ink(v === 2 ? [30, 28, 28] : jit(r() < 0.5 ? MP.turf[0] : MN.soilDk, 0.1), 0);
  }
  if (!v)
    for (const [x, y] of [[22, 22], [46, 20], [35, 14]]) {
      g.beginPath();
      g.ellipse(x, y, 1.8, 1.2, 0, 0, 7);
      ink(MN.glow, 0.3);
    }
  return K.c;
}
// The mine: an open pit in the rock, its rim of broken stone, a windlass over the shaft at its deep end, a ladder down, the glow and
// soot of the fire set against the face last night.
function pitCanvas() {
  const K = artKit(120, 74, 61),
    { g, ink, pole, jit, r } = K;
  g.beginPath();
  g.ellipse(60, 44, 54, 26, 0, 0, 7);
  ink(MN.rockDk, 1);
  for (let k = 0; k < 46; k++) {
    const a = r() * 7;
    g.beginPath();
    g.ellipse(60 + Math.cos(a) * 52, 44 + Math.sin(a) * 25, 4 + r() * 3, 2.6 + r() * 1.5, 0, 0, 7);
    ink(jit(MN.rock, 0.1), 0.5);
  }
  g.beginPath();
  g.ellipse(58, 46, 40, 17, 0, 0, 7);
  ink(MN.soot, 0.8);
  g.beginPath();
  g.ellipse(52, 48, 24, 9, 0, 0, 7);
  ink([30, 26, 26], 0);
  g.fillStyle = 'rgba(255,150,60,0.85)';
  g.beginPath();
  g.ellipse(40, 50, 5, 2, 0, 0, 7);
  g.fill();
  // ore face, reddish
  g.beginPath();
  g.ellipse(76, 40, 12, 5, -0.3, 0, 7);
  ink(MN.ore, 0.4);
  // the ladder
  pole(84, 30, 72, 52, MP.post, 1.2);
  pole(89, 31, 77, 53, MP.post, 1.2);
  for (let k = 0; k < 6; k++) pole(84 - k * 2, 30 + k * 4, 89 - k * 2, 31 + k * 4, MP.post, 0.9);
  // the windlass
  pole(30, 46, 30, 20, MP.post, 2.2);
  pole(56, 46, 56, 20, MP.post, 2.2);
  g.beginPath();
  g.rect(28, 18, 30, 6);
  ink(MP.board, 0.8);
  pole(58, 21, 64, 15, MP.iron, 1.2);
  pole(43, 24, 43, 46, [200, 180, 140], 0.8);
  g.beginPath();
  g.rect(39, 44, 8, 6);
  ink(MP.barn, 0.6);
  return K.c;
}
// A heap: v 0 ore (rusty), v 1 slag (dark, glassy), v 2 broken rock (the mine's waste).
function heapCanvas(v) {
  const K = artKit(56, 34, 70 + v),
    { g, ink, jit, r } = K,
    base = [MN.ore, MN.slag, MN.rock][v],
    dk = [MN.oreDk, [70, 80, 78], MN.rockDk][v];
  K.shadow(28, 31, 26, 3);
  g.beginPath();
  g.ellipse(28, 31, 25, 20, 0, Math.PI, 0);
  g.closePath();
  ink(dk, 1);
  for (let k = 0; k < 34; k++) {
    const a = Math.PI + r() * Math.PI,
      d = Math.sqrt(r()) * 0.92;
    g.beginPath();
    g.ellipse(28 + Math.cos(a) * 23 * d, 31 + Math.sin(a) * 18 * d, 2.6 + r() * 1.6, 1.8 + r(), r(), 0, 7);
    ink(jit(r() < 0.3 && v === 1 ? MN.slagHi : base, 0.12), 0.35);
  }
  return K.c;
}
// The roasting pit: a low stone kerb round a bed of ore laid on burning wood, to crack and sweeten the ore before the furnace.
function rostCanvas() {
  const K = artKit(64, 32, 81),
    { g, ink, jit, r } = K;
  K.shadow(32, 26, 30, 4);
  g.beginPath();
  g.rect(4, 12, 56, 16);
  ink(MP.stone, 1);
  g.beginPath();
  g.rect(9, 15, 46, 10);
  ink(MN.soot, 0.6);
  for (let k = 0; k < 22; k++) {
    g.beginPath();
    g.ellipse(11 + r() * 42, 17 + r() * 6, 2.4, 1.6, 0, 0, 7);
    ink(jit(r() < 0.3 ? MN.glow : MN.ore, 0.1), 0.3);
  }
  return K.c;
}
// Billets stacked to dry for the next stack, seen end on.
function woodpileCanvas() {
  const K = artKit(54, 30, 90),
    { g, ink, jit } = K;
  K.shadow(27, 28, 26, 3);
  for (let row = 0; row < 4; row++)
    for (let k = 0; k < 8 - row; k++) {
      g.beginPath();
      g.arc(7 + row * 3 + k * 6, 25 - row * 5.4, 3, 0, 7);
      ink(jit(MN.billetEnd, 0.06), 0.45);
    }
  return K.c;
}
// The charcoal shed (kolhus) by the furnace: a long log shed with its gable open, the black charcoal inside under a turf roof.
function kolhusCanvas() {
  const K = artKit(92, 62, 93),
    { g, ink } = K;
  K.shadow(46, 58, 42, 5);
  footStones(K, 8, 84, 56);
  logWall(K, 8, 84, 32, 3, 7.6, MP.logs[0]);
  g.beginPath();
  g.rect(30, 34, 32, 22);
  ink(MN.soot, 0.8);
  g.beginPath();
  g.ellipse(46, 56, 15, 5, 0, Math.PI, 0);
  ink([30, 28, 28], 0);
  turfRoof(K, 2, 90, 76, 16, 32, 12, 0);
  return K.c;
}
// A sledge with its load (v 0 ore, v 1 charcoal in a basket box, v 2 osmund barrels), facing right.
function sledgeCanvas(v) {
  const K = artKit(44, 24, 97 + v),
    { g, ink, pole, jit, r } = K;
  K.shadow(22, 22, 20, 2.5);
  pole(2, 21, 40, 21, MP.board, 1.6);
  pole(40, 21, 43, 17, MP.board, 1.4);
  pole(36, 17, 44, 13, MP.post, 1.1);
  g.beginPath();
  g.rect(6, 12, 30, 7);
  ink(MP.barn, 0.7);
  if (v === 2) {
    for (const x of [12, 22, 32]) {
      g.beginPath();
      g.ellipse(x, 8, 5, 6, 0, 0, 7);
      ink(MP.board, 0.6);
    }
  } else {
    if (v === 1) {
      g.beginPath();
      g.rect(7, 3, 28, 10);
      ink([170, 140, 90], 0.6);
    }
    for (let k = 0; k < 16; k++) {
      g.beginPath();
      g.ellipse(9 + r() * 24, (v === 1 ? 3 : 7) + r() * 5, 2.4, 1.6, 0, 0, 7);
      ink(jit(v === 1 ? MN.soot : MN.ore, 0.12), 0.3);
    }
  }
  return K.c;
}
// A tree stump, for the clear-felled charcoal woods.
function stumpCanvas(v) {
  const K = artKit(16, 12, 110 + v),
    { g, ink } = K;
  K.shadow(8, 10, 6, 1.6);
  g.beginPath();
  g.rect(4, 4, 8, 6);
  ink(MP.logs[1], 0.5);
  g.beginPath();
  g.ellipse(8, 4, 4, 1.6, 0, 0, 7);
  ink(MN.billetEnd, 0.5);
  return K.c;
}
Object.assign(TM_MAKE, {
  hytta: () => hyttaCanvas(),
  kolmila: (v) => kolmilaCanvas(v),
  pit: () => pitCanvas(),
  heap: (v) => heapCanvas(v),
  rost: () => rostCanvas(),
  woodpile: () => woodpileCanvas(),
  kolhus: () => kolhusCanvas(),
  sledge: (v) => sledgeCanvas(v),
  stump: (v) => stumpCanvas(v),
});
// Text tags on the map (only in the annotated shot), for the reader: what each thing is.
function mnTag(x, y, text) {
  const t = new PIXI.Text({ text, style: { fontFamily: 'sans-serif', fontSize: 7, fontWeight: 'bold', fill: 0xfdf6e3, stroke: { color: 0x2c201c, width: 2.2 } } });
  t.anchor.set(0.5, 1);
  t.position.set(x, y);
  t.zIndex = 1e7;
  L.labels.addChild(t);
}
function mineDraw(P) {
  const info = townDraw(P),
    at = window.__town.at;
  for (const s of P.stumps || []) {
    const rr = Noise.mulberry32(s.seed || 7);
    for (let k = 0; k < (s.n || 10); k++)
      tmThing(st.w, { k: 'stump', v: k % 2, at: [s.at[0], s.at[1], (rr() - 0.5) * 38, (rr() - 0.5) * 30], sc: 1.8 });
  }
  if (P.tags) for (const tg of P.tagList || []) mnTag(...at(...tg.at), tg.text);
  return info;
}
