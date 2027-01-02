// @sys page/talk: the settlement layer's state, talk bubbles on the map (VB-061) and the selected pawn's lens
// ======== settlement layer ========
let st = null,
  speed = 1,
  selPawn = -1;
const HOUR_SECONDS = 2; // one game day lasts 48 seconds at 1x
let fieldTex = null,
  art = null;
let fieldSprites = [],
  rigs = [], // pawn id -> its rig, or none while it is not needed (page/settlement pawnRig)
  houseInfo = [],
  fireInfo = [], // the fires of work out of the house, tar pits and craft buildings, and their smoke (addFire; page/animate)
  fences = [],
  labels = [],
  meadowSprites = [],
  roofSprites = []; // the roofs that take snow (VB-083): {sp, base: its texture without snow, tile}
let herdSprites = new Map(); // herd id -> {what it was made for (sameHerd), list of {s, ox, oy, ph, k}}; rebuilt only when the herd changes (see drawHerds)
let teamDraw = new Map();
let cartDraw = []; // the sprites of the carts drawn (page/animate, drawCarts), a pool refilled each frame
const ledOut = new Set(); // the giver's animals being led home (animal ids), not drawn in its herd (page/animate, drawLed)
let ledDraw = new Map(); // the led animals drawn, by leader (page/animate, drawLed)
const teamOut = new Set(); // oxen at the plough (drawTeams): driver's pawn id -> {oxen: [sprites], g}; oxen out
const ring = new PIXI.Graphics();
const PAWN_Z = 0.7; // zoomed out past this a pawn, by then about 9 pixels tall, is not drawn (Kim, 22 Dec 2026)
const PAWN_S = 0.68; // a grown pawn's size on the map, against the rig's own
const sizeAt = (age) => (age < 6 ? 0.55 : age < 10 ? 0.66 : age < 14 ? 0.8 : age < 17 ? 0.93 : 1); // children are smaller
const headAt = (age) => (age < 6 ? 1.38 : age < 10 ? 1.27 : age < 14 ? 1.14 : age < 17 ? 1.05 : 1); // and their heads larger for their size

// ---- talk on the map (VB-061): a bubble over each pawn talking on screen, a chat faint; the lens of the selected pawn ----
const lens = new PIXI.Graphics(),
  bubbles = new PIXI.Container(),
  bubblePool = [];
L.hover.addChild(lens);
L.hover.addChild(bubbles);
let bubbleTex = null;
function bubbleCanvas(kind) {
  const c = makeCanvas(40, 34),
    g = c.getContext('2d'),
    cross = kind === 'crossWords';
  g.beginPath();
  g.moveTo(12, 3);
  g.arcTo(37, 3, 37, 25, 9);
  g.arcTo(37, 25, 3, 25, 9);
  g.lineTo(19, 25);
  g.lineTo(9, 32);
  g.lineTo(11, 25);
  g.arcTo(3, 25, 3, 3, 9);
  g.arcTo(3, 3, 37, 3, 9);
  g.closePath();
  g.fillStyle = cross ? '#f2d6c0' : '#f6eed8';
  g.fill();
  g.lineWidth = 2.6;
  g.lineJoin = 'round';
  g.strokeStyle = '#2c201c';
  g.stroke();
  g.fillStyle = kind === 'chat' ? '#2c201c' : cross ? '#a03c28' : '#4c7a44';
  if (kind === 'chat')
    for (const x of [12, 20, 28]) {
      g.beginPath();
      g.arc(x, 14, 2.4, 0, Math.PI * 2);
      g.fill();
    }
  else {
    g.font = 'bold 19px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(cross ? '!' : '♪', 20, 15);
  }
  return c;
}
// a talk shows from `at` to `until`, fading in and out over its first and last sixth
function drawTalk(show) {
  if (!bubbleTex)
    bubbleTex = Object.fromEntries(
      ['chat', 'goodTalk', 'crossWords'].map((k) => [k, texKept(() => bubbleCanvas(k), { autoGenerateMipmaps: true })]),
    );
  const [x0, y0, x1, y1] = viewRect(20);
  let n = 0;
  if (show)
    for (const a of st.agents) {
      const tk = a.talk;
      if (!tk || st.t < tk.at || st.t >= tk.until || !rigSeen(a.id)) continue;
      const ax = drawX[a.id],
        ay = drawY[a.id]; // where the pawn is drawn (page/animate, VB-244)
      if (ax < x0 || ax > x1 || ay < y0 || ay > y1) continue;
      let b = bubblePool[n];
      if (!b) {
        b = new PIXI.Sprite(bubbleTex.chat);
        b.anchor.set(0.25, 1);
        bubbles.addChild(b);
        bubblePool.push(b);
      }
      const f = clamp(Math.min(st.t - tk.at, tk.until - st.t) / ((tk.until - tk.at) / 6), 0, 1);
      b.texture = bubbleTex[tk.kind];
      b.alpha = (tk.kind === 'chat' ? 0.5 : 0.95) * f;
      b.visible = true;
      b.position.set(ax + 1.5, ay - 22 * PAWN_S * sizeAt(st.pawns[a.id].age));
      b.scale.set(0.25);
      n++;
    }
  for (let i = n; i < bubblePool.length; i++) bubblePool[i].visible = false;
}
// A pawn's lens (the pawn's whose panel is open, else the selected or the played one's): a line to each of the 20 people it knows best,
// where they are (at home: their house); green for liked, red for disliked, stronger for a closer tie. Only while the player looks at
// people (Kim, 22 Dec 2026: a quiet map): the panel of the played pawn's village (Social, Village), or the pawn's panel open on its
// relations.
const lensOn = () =>
  (!!ui.panel && ui.panel.kind === 'green' && ui.panel.id === playedHouse().f?.village) ||
  (!u2.facep.hidden && ui.ftab === 'rel');
function drawLens() {
  lens.clear();
  if (!lensOn()) return;
  const who = !u2.facep.hidden ? (ui.face ?? played()) : selPawn >= 0 ? selPawn : played(),
    from = who >= 0 && lensAt(who);
  if (!from) return;
  const z = Math.max(cam.z, 0.6);
  for (const x of Sim.relationsOf(st, who).slice(0, 20)) {
    const to = lensAt(x.id);
    if (!to) continue;
    const s = Math.min(1, x.tie / 10),
      col = x.opinion >= 0.25 ? 0x3f9a5c : x.opinion <= -0.2 ? 0xc8553d : 0xf2ead8;
    lens
      .moveTo(...from)
      .lineTo(...to)
      .stroke({ width: (1 + 1.5 * s) / z, color: col, alpha: 0.35 + 0.5 * s });
    lens.ellipse(...to, 2.4 / z, 2.4 / z).fill({ color: col, alpha: 0.8 });
  }
}
// Where pawn id's end of a line stands: the pawn itself, or its house while it is indoors; null: indoors with no house of its own.
/** @returns {[number, number] | null} */
function lensAt(id) {
  if (!st.agents[id].inside) return [drawX[id], drawY[id] - 6];
  const f = farmOf(st.pawns[id]);
  return f ? [w.hx[f.house], w.hy[f.house]] : null;
}
