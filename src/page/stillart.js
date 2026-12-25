// @sys page/stillart: what stands or lies out on the land: the fishing boats, the loads left on the ground, the ditches of the fields
// Kim's picks, 24 Dec 2026. Drawn with the brushes of page/farmart. The boats and the loads are kept to the state each frame (drawStill);
// a field's ditches are drawn with it (page/settlement addField).
const SP2 = {
  tarred: [92, 66, 50],
  seam: [150, 116, 90],
  sack: [222, 200, 154],
  weave: [206, 150, 84],
  weaveDk: [150, 100, 56],
  lump: [176, 112, 76],
  fish: [168, 186, 194],
  fishHi: [222, 230, 232],
  earth: [84, 62, 44], // a ditch's cut side, its bank and its water
  bank: [176, 140, 96],
  ditch: [58, 88, 112],
  glint: [132, 176, 196],
};
const oval = ({ g, ink }, x, y, rx, ry, c3, lw = 0.6) => {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, 7);
  ink(c3, lw);
};
// A line from the first point through the others; a point of four numbers is a curve's control point and its end.
const trace = ({ g, line }, pts, c3, wd, alpha = 1) => {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts.slice(1)) p.length === 4 ? g.quadraticCurveTo(...p) : g.lineTo(...p);
  line(c3, wd, alpha);
};
// The boat turned over on two trestles, its tarred bottom up; under roofSnow it lies under snow.
function boatCanvas() {
  const K = artKit(140, 62, 3),
    { g, ink, pole } = K;
  K.shadow(70, 55, 54, 5);
  for (const x of [40, 98]) for (const dx of [-5, 7]) pole(x + dx, 55, x + 1, 36, MP.post, 2.6);
  pole(36, 50, 106, 50, MP.board, 2.2);
  g.beginPath();
  g.moveTo(6, 42);
  g.quadraticCurveTo(18, 12, 44, 10);
  g.lineTo(96, 10);
  g.quadraticCurveTo(122, 12, 134, 42);
  g.quadraticCurveTo(118, 37, 98, 37);
  g.lineTo(42, 37);
  g.quadraticCurveTo(22, 37, 6, 42);
  g.closePath();
  ink(roofSnow ? [226, 232, 238] : SP2.tarred, 1);
  const seams = [
    [
      [13, 31],
      [26, 19, 46, 18.5],
      [94, 18.5],
      [114, 19, 127, 31],
    ],
    [
      [9, 37.5],
      [24, 28.5, 44, 28],
      [96, 28],
      [116, 28.5, 131, 37.5],
    ],
  ];
  for (const s of seams) trace(K, s, SP2.seam, 1.2, roofSnow ? 0.35 : 0.9);
  pole(40, 9, 100, 9, MP.dark, 1.6);
  return K.c;
}
// The boat afloat, seen from its side: bow and stern raised, the tarred strakes, and an oar out over the side.
function rowedCanvas() {
  const K = artKit(140, 50, 3),
    { g, ink, pole } = K;
  g.beginPath();
  g.moveTo(8, 10);
  g.quadraticCurveTo(30, 22, 70, 22);
  g.quadraticCurveTo(110, 22, 132, 10);
  g.quadraticCurveTo(122, 36, 98, 39);
  g.lineTo(42, 39);
  g.quadraticCurveTo(18, 36, 8, 10);
  g.closePath();
  ink(SP2.tarred, 1);
  trace(
    K,
    [
      [13, 18],
      [34, 30, 70, 30],
      [106, 30, 127, 18],
    ],
    SP2.seam,
    1.2,
    0.9,
  );
  pole(62, 16, 40, 46, MP.board, 2.4);
  pole(40, 46, 36, 49, MP.board, 5);
  return K.c;
}
function timberPile(K) {
  for (const [x, y, k] of [
    [12, 40, 2],
    [14, 33, 0],
    [17, 27, 1],
  ]) {
    K.pole(x, y, x + 34, y, MP.logs[k], 5);
    oval(K, x + 35, y, 3, 3.2, MP.logEnd);
  }
}
function hayPile(K) {
  const { g } = K;
  g.beginPath();
  g.moveTo(8, 42);
  g.quadraticCurveTo(12, 18, 30, 15);
  g.quadraticCurveTo(48, 18, 52, 42);
  g.quadraticCurveTo(30, 47, 8, 42);
  g.closePath();
  K.ink(MP.hay, 0.9);
  for (const [x, y] of [
    [18, 28],
    [28, 22],
    [38, 28],
    [24, 36],
    [36, 37],
    [45, 37],
    [15, 38],
  ])
    trace(
      K,
      [
        [x, y],
        [x + 3, y - 3, x + 6, y + 1],
      ],
      MP.hayDk,
      1.1,
    );
}
function sheafPile(K) {
  const { g } = K;
  for (const [x, y, turn] of [
    [20, 38, -0.12],
    [40, 39, 0.12],
    [30, 29, 0.05],
  ]) {
    g.save();
    g.translate(x, y);
    g.rotate(turn + Math.PI / 2);
    g.beginPath();
    g.moveTo(-5, 12);
    g.quadraticCurveTo(-1.6, 0, -6, -13);
    g.lineTo(6, -13);
    g.quadraticCurveTo(1.6, 0, 5, 12);
    g.closePath();
    K.ink(MP.straw, 0.8);
    for (const s of [-3, 3])
      trace(
        K,
        [
          [s, 9],
          [0, 0, s, -10],
        ],
        MP.thatchDk,
        0.8,
      );
    trace(
      K,
      [
        [-3, 0],
        [3, 0],
      ],
      MP.post,
      2.2,
    );
    g.restore();
  }
}
function sackPile(K) {
  const { g, poly, ink } = K;
  for (const [x, y] of [
    [19, 41],
    [41, 42],
    [30, 32],
  ]) {
    g.beginPath();
    g.moveTo(x - 3, y - 15);
    g.quadraticCurveTo(x - 11, y - 8, x - 9, y);
    g.quadraticCurveTo(x, y + 3, x + 9, y);
    g.quadraticCurveTo(x + 11, y - 8, x + 3, y - 15);
    g.closePath();
    ink(SP2.sack, 0.8);
    poly([
      [x - 3, y - 15],
      [x - 5, y - 20],
      [x, y - 18],
      [x + 5, y - 20],
      [x + 3, y - 15],
    ]);
    ink(SP2.sack, 0.8);
    trace(
      K,
      [
        [x - 3.4, y - 15],
        [x + 3.4, y - 15],
      ],
      SP2.weaveDk,
      1.8,
    );
  }
}
function basketPile(K) {
  for (const [x, y] of [
    [21, 23],
    [30, 20],
    [39, 23],
    [26, 26],
    [35, 26],
  ])
    oval(K, x, y, 6, 4.6, SP2.lump, 0.7);
  K.poly([
    [13, 26],
    [47, 26],
    [42, 44],
    [18, 44],
  ]);
  K.ink(SP2.weave, 0.9);
  const strand = (x0, y0, x1, y1) =>
    trace(
      K,
      [
        [x0, y0],
        [x1, y1],
      ],
      SP2.weaveDk,
      0.95,
    );
  for (const y of [31, 36, 40.5]) strand(15, y, 45, y);
  for (const x of [21, 27, 33, 39]) strand(x, 27, x, 43.5);
}
function fishPile(K) {
  const { g } = K;
  for (const [x, y, turn] of [
    [20, 40, 0.1],
    [36, 41, -0.08],
    [28, 33, 0.02],
  ]) {
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    K.poly([
      [-9, 0],
      [-15, -4],
      [-15, 4],
    ]);
    K.ink(SP2.fish, 0.7);
    oval(K, 0, 0, 11, 4.2, SP2.fish, 0.8);
    oval(K, 1, 1.6, 7, 1.3, SP2.fishHi, 0);
    oval(K, 7.4, -0.8, 0.9, 0.9, MP.iron, 0);
    g.restore();
  }
}
// The roe deer of page/loadart, laid on its side: its legs folded along the ground, its head stretched forward.
function gamePile(K) {
  const { g } = K,
    [coat, pale] = [
      [196, 122, 66],
      [240, 218, 180],
    ];
  for (const [x, dx] of [
    [15, -9],
    [18, -7],
    [38, 9],
    [35, 7],
  ])
    K.pole(x, 41, x + dx, 44, coat, 2);
  oval(K, 27, 36, 15, 7.5, coat, 0.9);
  oval(K, 27, 40.5, 10, 2.4, pale, 0);
  oval(K, 12.6, 35, 2.4, 3.4, pale, 0.5);
  K.pole(39, 35, 46, 37, coat, 4.6);
  g.save();
  g.translate(50, 39);
  g.rotate(0.25);
  oval(K, 0, 0, 5.4, 3, coat, 0.8);
  g.restore();
  oval(K, 54.6, 40.4, 1.2, 1.1, MP.iron, 0);
  K.pole(48, 36, 50, 29, pale, 1.2);
  K.pole(49.2, 32, 52, 30, pale, 1);
}
const PILES = {
  timber: timberPile,
  hay: hayPile,
  sheaf: sheafPile,
  sack: sackPile,
  basket: basketPile,
  fish: fishPile,
  game: gamePile,
};
function pileCanvas(look) {
  const K = artKit(64, 50, 4);
  K.shadow(30, 44, 24, 4);
  PILES[look](K);
  return K.c;
}
// The ditches of a drained field: three across it, running to one along its lower sides. Laid over the field, four art units to the map's.
const DITCH_ART = 230;
function ditchCanvas() {
  const K = artKit(DITCH_ART, DITCH_ART, 6),
    c = DITCH_ART / 2;
  const cut = (pts, k) => {
    trace(K, pts, SP2.earth, 9.5 * k);
    trace(K, pts, SP2.bank, 7.4 * k);
    trace(K, pts, SP2.ditch, 4.6 * k);
    trace(K, pts, SP2.glint, 1.5 * k, 0.9);
  };
  for (const x of [-44, 0, 44]) {
    const h = 88 - Math.abs(x) * 0.56;
    cut(
      [
        [c + x, c - h],
        [c + x + 3, c, c + x, c + h],
      ],
      0.85,
    );
  }
  const side = 94 * Math.cos(Math.PI / 6);
  cut(
    [
      [c + side, c + 47],
      [c, c + 94],
      [c - side, c + 47],
    ],
    1.1,
  );
  return K.c;
}
// Field fd's ditches, over the field: none if it has none, fainter as they silt (page/animate reads them each hour: ditchFade).
function addDitch(wd, fd) {
  if (!fd.ditch) return null;
  const sp = place(art.ditch, wd.hx[fd.tile], wd.hy[fd.tile], 0.5, 0.5, L.fields, 0.25);
  ditchFade(sp, fd);
  return sp;
}
const ditchFade = (sp, fd) => (sp.alpha = Math.min(1, 1.25 * Sim.ditchOf(st, fd)));

// ---- the boats and the loads on the ground ----
// The look of a load by the kind it lies as (sim/lying): a pile of PILES, or none for a cart, which is drawn
// where it stands (page/animate). Any other (what is dug or gathered, salt, stone, a dead house's goods) lies as a basket.
const PILE_LOOK = {
  wood: 'timber',
  timber: 'timber',
  leftTimber: 'timber',
  poles: 'timber',
  hay: 'hay',
  haul: 'sheaf',
  leftGrain: 'sack',
  flour: 'sack',
  fish: 'fish',
  game: 'game',
  leftCart: null,
};
const pileLook = (kind) => (kind in PILE_LOOK ? PILE_LOOK[kind] : 'basket');
const PILE_FULL = 90; // the weight (sim/rules TRAVEL) a pile is drawn at its plain size for
let stillDrawn = { boats: [], loads: [], rowed: [] }, // the sprites drawn of each, and what they were drawn from
  stillKey = { boats: '', loads: '', rowed: '' };
// After the settlement's layers are taken down (page/settlement buildFarms), with the sprites in them: all drawn anew.
function clearStill() {
  stillDrawn = { boats: [], loads: [], rowed: [] };
  stillKey = { boats: '', loads: '', rowed: '' };
}
function redrawStill(what, key, draw) {
  if (key === stillKey[what]) return;
  stillKey[what] = key;
  for (const sp of stillDrawn[what]) sp.destroy();
  roofSprites = roofSprites.filter((o) => !o.sp.destroyed);
  stillDrawn[what] = draw();
}
// Each frame: drawn again only when what lies out has changed.
function drawStill() {
  const loads = (st.lying || []).filter((x) => pileLook(x.kind));
  redrawStill('loads', loads.map((x) => `${x.id}:${Math.ceil(x.n / 10)}@${x.x},${x.y}`).join(), () =>
    loads.map(drawPile),
  );
  const boats = [],
    rowed = [];
  for (const hh of st.households) {
    if (!hh.boat || hh.dissolved) continue;
    const { tile, rower } = Boating.boatSeen(st, hh);
    if (rower !== null) rowed.push(rower);
    else boats.push({ ...hh.boat, tile, water: tile === hh.boat.tile ? hh.boat.water : seaBy(tile) });
  }
  redrawStill('boats', boats.map((b) => `${b.tile}:${dryBoat(b)}`).join(), () =>
    boats.map((b, k) => drawBoat(b, boats.slice(0, k))),
  );
  redrawStill('rowed', rowed.join(), () => rowed.map((id) => ({ ...drawRowed(), id })));
  for (const o of stillDrawn.rowed) rowOn(o);
}
const Boating = VB['sim/boating'];
// The sea tile next to shore tile `i` (a landing, sim/sea).
const seaBy = (i) => [0, 1, 2, 3, 4, 5].map((k) => w.nb[i * 6 + k]).find((j) => j >= 0 && w.ocean[j]) ?? i;
// A boat at sea: its hull before its rower, whom it hides to the waist, and an oar on either side.
function drawRowed() {
  const sp = place(art.rowed, 0, 0, 0.5, 0.5, L.objects, 0.21);
  return { sp, destroy: () => sp.destroy() };
}
// It goes where its rower is drawn, turned his way, and rises and falls a little on the sea.
function rowOn(o) {
  const x = drawX[o.id],
    y = drawY[o.id];
  o.sp.position.set(x, y - 1 + Math.sin(st.t * 40) * 0.3);
  o.sp.scale.x = Math.abs(o.sp.scale.x) * (drawFacing[o.id] < 0 ? -1 : 1);
  o.sp.zIndex = y + 1;
}
function drawPile(x) {
  const look = pileLook(x.kind),
    size = Math.max(0.75, Math.min(1.3, Math.sqrt(x.n / PILE_FULL)));
  return place(art.pile[look], x.x, x.y, 0.47, 0.88, L.objects, 0.2 * size);
}
// The boat has gone untarred until it leaks: drawn pale, its tar worn off.
const dryBoat = (b) => Sim.boatUntarred(st, b) >= VB['sim/drying'].BOAT.tarYears;
// A household's boat drawn up on its shore tile, its side at the water's edge (Kim, 25 Dec 2026: close to the water); `before`: the boats
// drawn, those on the same shore beside it along the edge.
function drawBoat(b, before) {
  const k = before.filter((o) => o.tile === b.tile).length,
    dx = w.hx[b.water] - w.hx[b.tile],
    dy = w.hy[b.water] - w.hy[b.tile],
    d = Math.hypot(dx, dy) || 1,
    along = Math.ceil(k / 2) * (k % 2 ? 11 : -11),
    x = w.hx[b.tile] + (dx * 9 - dy * along) / d,
    y = w.hy[b.tile] + 6 + (dy * 15 + dx * along) / d,
    sp = place(art.boat, x, y, 0.49, 0.9, L.objects, 0.21);
  if (dryBoat(b)) sp.tint = 0xd8d0c8;
  roofSprite(sp, b.tile);
  return sp;
}
