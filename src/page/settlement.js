// @sys page/settlement: building the settlement layer: farms, pawns, labels, booths, fences and herd sprites
// World units per art unit, and where a thing stands in farm f's yard, its foot from the middle of the house tile (world/yards).
const ART_S = 0.17;
const yardAt = (f, place) => VB['world/yards'].placeIn(st.w, f.house, place);
const inYard = (f, place) => {
  const [dx, dy] = yardAt(f, place);
  return [st.w.hx[f.house] + dx, st.w.hy[f.house] + dy];
};
// Where farm f's great house stands and how large it is drawn: in the farm's court, or in its yard where it has none (sim/court).
const hallAt = (f) => {
  if (f.court === undefined) return { x: inYard(f, 'house')[0], y: inYard(f, 'house')[1], s: HALL.s };
  const [dx, dy] = VB['world/yards'].HALL_FOOT;
  return { x: st.w.hx[f.court] + dx, y: st.w.hy[f.court] + dy, s: HALL.court };
};
const INK = 0x2c201c; // the contour of what is drawn straight onto the map, as MP.line of the farm art
const place = (tex, x, y, ax, ay, layer = L.objects, sc = ART_S) => {
  const s = new PIXI.Sprite(tex);
  s.anchor.set(ax, ay);
  s.scale.set(sc);
  s.position.set(x, y);
  s.zIndex = y;
  layer.addChild(s);
  return s;
};

function clearSettlement() {
  labelsReady = false;
  // the selection ring is shared across settlements and re-added later, so it must survive the clean-up
  for (const s of [
    ...putAway(), // first: it is known by being in no layer
    ...L.fields.removeChildren(),
    ...L.fences.removeChildren(),
    ...L.objects.removeChildren(),
    ...L.labels.removeChildren(),
  ])
    // the green's loads (page/gathering) too: kept, and re-added (buildFarms)
    if (s !== ring && s !== greenG) s.destroy({ children: true, context: true });
  selPawn = -1;
  selVillage = -1;
  selFarm = -1;
  clearPortraits();
  fieldSprites = [];
  rigs = [];
  houseInfo = [];
  fireInfo = [];
  fences = [];
  labels = [];
  herdSprites = new Map();
  deerSprites = [];
  meadowSprites = [];
  roofSprites = [];
  teamDraw = new Map();
  cartDraw = [];
  ledDraw = new Map();
}
async function buildSettlement(wd, s) {
  clearSettlement();
  st = s;
  if (!st) return;
  if (!art) makeArt(wd.R);
  buildFarms(wd);
  try {
    await Promise.race([document.fonts.load('italic 700 30px Alegreya'), new Promise((r) => setTimeout(r, 1500))]);
  } catch (e) {
    /* the fallback font is fine */
  }
  if (st !== s) return; // another settlement was built while the font loaded
  labelsReady = true;
  buildLabels(wd);
}
// Map labels: a village of two or more farms (or with a green) by its name, at its centre; a lone farm by its farm's name, at the house
// (a one-farm village bears its farm's name, unique on the island; VB-026). Rebuilt when villages or farm names change (settlers found
// villages and join them in play; VB-148), or a village lays out its green (its label moves there, larger; VB-058), once the label font
// has loaded.
let labelsReady = false,
  labelSig = '';
const byName = (v) => v.green || v.farmsteads.length >= 2;
const labelSigOf = () =>
  st.villages
    .map((v) =>
      byName(v)
        ? `${v.name}@${v.center}${v.green ? 'g' : ''}:${v.farmsteads.length}`
        : v.farmsteads.map((id) => st.farmsteads[id].name).join('|'),
    )
    .join('/') +
  '#' +
  VB['world/landmarks'].landmarks(w).join(','); // the landmarks (the editor's brush changes them)
function buildLabels(wd) {
  for (const t of L.labels.removeChildren()) t.destroy();
  labels = [];
  labelSig = labelSigOf();
  const mkLabel = (text, x, y, size, of) => {
    // `of` names what the label stands for, for a click on it
    const t = new PIXI.Text({
      text,
      style: {
        fontFamily: 'Alegreya, Georgia, serif',
        fontStyle: 'italic',
        fontWeight: '700',
        fontSize: size,
        fill: 0xfff4e2,
        stroke: {
          color: 0x1a2e2a,
          width: size / 6,
          join: 'round',
        },
      },
      resolution: 2,
    });
    t.anchor.set(0.5, of.below ? 0 : 1);
    L.labels.addChild(t);
    labels.push({ t, x, y, ...of });
  };
  // Is a house of village v on the row of tiles `row` rows from its centre (-1 above, 1 below, -2 two above), within `wide` tile
  // radii to either side: where its name would lie over the house?
  const houseOn = (v, row, wide) =>
    v.farmsteads.some((id) => {
      const h = st.farmsteads[id].house;
      return (
        Math.abs(wd.hx[h] - wd.hx[v.center]) < wd.R * wide &&
        Math.abs(wd.hy[h] - wd.hy[v.center] - row * 1.5 * wd.R) < wd.R * 0.5
      );
    });
  for (const v of st.villages) {
    if (byName(v)) {
      // the name over the centre; where a house stands on the row above, under the centre, or with a house there too, raised over
      // that row: so that the name and a farm (and its mark, when it is chosen: page/choose) do not hide each other (VB-1027)
      const up = houseOn(v, -1, 1.5),
        below = up && !houseOn(v, 1, 1.5),
        raised = up && !below && !houseOn(v, -2, 1);
      mkLabel(
        v.name,
        wd.hx[v.center],
        wd.hy[v.center] + wd.R * (below ? 1.2 : raised ? -2.6 : -1.7),
        v.green ? 30 : 26,
        {
          village: v.id,
          below,
        },
      );
    } else
      for (const id of v.farmsteads) {
        const f = st.farmsteads[id];
        mkLabel(f.name, wd.hx[f.house], wd.hy[f.house] - wd.R * 1.5, 24, { farm: f.id });
      }
  }
  // each natural landmark's name over its figure (world/landmarks), smaller than a farm's
  const Marks = VB['world/landmarks'];
  for (const t of Marks.landmarks(wd)) mkLabel(Marks.nameOf(wd, t), wd.hx[t], wd.hy[t] - wd.R * 1.35, 22, { mark: t });
}
// ---- which names show (Kim, 1 Jan 2027: far out they lay over each other) ----
// A name shows where it lies over none that matters more: the played pawn's village first, then the villages and lone farms by their
// farms, the most first, then the landmarks. Chosen anew as the zoom's step turns, for its far end, where the names lie closest.
const NAME_SCALE = 0.55, // a name's size on the screen, of its text's own
  NAME_TRIM = 0.2; // the share of a text's height above and below its letters
let namesFor = { labels: null, key: '' };
// Name l's box [x0, y0, x1, y1] at zoom z, in map units
function nameBox({ t, x, y }, z) {
  const k = NAME_SCALE / z,
    wide = (t.width / t.scale.x) * k,
    high = (t.height / t.scale.y) * k,
    top = y - t.anchor.y * high;
  return [x - wide / 2, top, x + wide / 2, top + high];
}
// The names that show at the zoom now
function namesShown() {
  const step = Math.round(6 * Math.log2(cam.z)),
    home = isleHome(),
    key = `${step}|${home}`;
  if (namesFor.labels !== labels || namesFor.key !== key) {
    namesFor = { labels, key };
    const z = 2 ** ((step - 0.5) / 6),
      villageOf = (l) => l.village ?? (l.farm === undefined ? -1 : st.farmsteads[l.farm].village),
      weight = (l) => {
        const v = villageOf(l);
        return v < 0 ? 0 : v === home ? Infinity : l.farm === undefined ? st.villages[v].farmsteads.length : 1;
      },
      taken = [];
    for (const [l] of labels.map((l) => [l, weight(l)]).sort(([, a], [, b]) => (a === b ? 0 : b - a))) {
      const [x0, y0, x1, y1] = nameBox(l, z),
        trim = (y1 - y0) * NAME_TRIM,
        box = [x0, y0 + trim, x1, y1 - trim];
      l.hidden = taken.some((o) => box[0] < o[2] && o[0] < box[2] && box[1] < o[3] && o[1] < box[3]);
      if (!l.hidden) taken.push(box);
    }
  }
  return labels.filter((l) => !l.hidden);
}
// A cottage in building, by stage: foundation stones, the log walls rising, then the turf roof.
function cottageStage(g, x, y, n) {
  if (n >= 1)
    for (const [dx, dy] of [
      [-8, 3],
      [-3, 5],
      [3, 5],
      [8, 3],
      [-8, -2],
      [8, -2],
    ])
      g.ellipse(x + dx, y + dy, 2.6, 1.7)
        .fill(0xdad2c2)
        .stroke({
          width: 0.6,
          color: INK,
        });
  if (n >= 2)
    for (let k = 0; k < 3; k++)
      g.roundRect(x - 8.5, y - 5.4 + k * 2.8, 17, 2.8, 1.1)
        .fill(0xdeac58)
        .stroke({ width: 0.6, color: INK });
  if (n >= 3)
    g.poly([x - 10.5, y - 5, x - 7, y - 12.5, x + 7, y - 12.5, x + 10.5, y - 5])
      .fill(0x7aa258)
      .stroke({ width: 0.9, color: INK, join: 'round' });
}
// The booth's tent itself, of leaning poles and bark: one presentation for the settlers' booth by their house tile and a booth that stands
// by itself on a tile (VB-784).
function tent(g, bx, by) {
  for (const dx of [-2.4, 0, 2.4])
    g.moveTo(bx + dx, by - 11)
      .lineTo(bx + dx * 2.6, by - 15)
      .stroke({ width: 1.5, color: INK })
      .moveTo(bx + dx, by - 11)
      .lineTo(bx + dx * 2.6, by - 15)
      .stroke({ width: 0.7, color: 0x96462f });
  g.poly([bx - 7.5, by, bx, by - 12, bx + 7.5, by])
    .fill(0xcc9a58)
    .stroke({ width: 0.9, color: INK, join: 'round' });
  for (const dx of [-3.6, 3.6])
    g.moveTo(bx + dx, by - 0.6)
      .lineTo(bx + dx * 0.25, by - 9.5)
      .stroke({ width: 0.5, color: INK, alpha: 0.5 });
  g.poly([bx - 1.9, by, bx - 1.2, by - 5.4, bx + 1.2, by - 5.4, bx + 1.9, by]).fill(0x30241f); // the opening
}
// A settlers' booth (bod) of leaning poles and bark by the house tile, and beside it the cottage by stage, as on a plot: foundation stones,
// rising log walls, the turf roof; a ring while the work goes on (VB-148).
// The stages done of farm f's own cottage under way (its site, sim/sites farmSite, VB-1937), 0 with none.
function boothCottage(f) {
  const s = VB['sim/sites'].ofFarm(st, f.id);
  return s ? VB['sim/sites'].plotOf(st, s).open : 0;
}
// A camp (farmstead.camp, VB-1655: the settler who plans by hand lands with nothing built): the goods landed on the house tile, a
// covered pile of sacks and a chest beside a ring of hearth stones, and nothing standing; the shelter's poles come when it is staked
// on the tile (VB-1666), the pile then moved aside for them.
const CAMP_AT = [3, 6]; // the pile, from the tile's middle; the hearth to its left
const campAt = (f) => (f.shelter ? [CAMP_AT[0] - 5, CAMP_AT[1] + 4] : CAMP_AT);
function drawCamp(wd, f) {
  const x = wd.hx[f.house] + campAt(f)[0],
    y = wd.hy[f.house] + campAt(f)[1],
    g = new PIXI.Graphics(),
    line = { width: 0.8, color: INK, join: 'round' };
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    g.ellipse(x - 13 + Math.cos(a) * 3.4, y - 1 + Math.sin(a) * 2, 1.3, 0.9)
      .fill(0xb9b2a4)
      .stroke({ width: 0.4, color: INK });
  }
  g.roundRect(x + 1.5, y - 5.5, 8, 5.5, 0.8)
    .fill(0x8a5a36)
    .stroke(line); // the chest
  g.moveTo(x + 1.5, y - 3.6)
    .lineTo(x + 9.5, y - 3.6)
    .stroke({ width: 0.5, color: INK });
  for (const [dx, dy, s] of [
    [-6, 0, 1],
    [-1.5, 0.6, 0.9],
    [-3.8, -4, 0.85],
  ])
    g.ellipse(x + dx, y + dy - 2.6 * s, 3 * s, 3.2 * s)
      .fill(0xd9c79c)
      .stroke(line); // the sacks
  g.poly([x - 9.5, y + 0.5, x - 7.5, y - 6, x - 2, y - 8.5, x + 0.5, y - 4.5, x + 0.5, y + 0.8])
    .fill({ color: 0x6f7c55, alpha: 0.9 })
    .stroke(line); // the cover
  g.zIndex = y + 1;
  L.objects.addChild(g);
}
// A shelter (or a booth) staked and not yet raised: its poles stand, leaning together, with no cover on them.
function stakedPoles(g, bx, by) {
  for (const [a, b] of [
    [-7, 3],
    [7, -3],
    [-2.5, 1.5],
    [2.5, -1.5],
  ])
    g.moveTo(bx + a, by)
      .lineTo(bx + b * 0.4, by - 13.5)
      .stroke({ width: 1.6, color: INK })
      .moveTo(bx + a, by)
      .lineTo(bx + b * 0.4, by - 13.5)
      .stroke({ width: 0.8, color: 0x96462f });
  g.ellipse(bx, by, 8.5, 2.4).stroke({ width: 0.7, color: INK, alpha: 0.45 });
}
// Ground cleared for building (a booth, a farm's first shelter), from the first work there until it stands: a patch of bare earth, the
// sods and brush raked to its rim, so that a site being built reads as such (Kim, 15 Dec).
function clearedGround(g, bx, by) {
  g.ellipse(bx, by, 15, 6.5).fill({ color: 0x8a6a45, alpha: 0.95 }).stroke({ width: 0.8, color: INK, alpha: 0.35 });
  g.ellipse(bx - 2, by - 1, 10, 3.6).fill({ color: 0xa5845a, alpha: 0.8 });
  for (const [dx, dy, r] of [
    [-14, 1, 2.2],
    [13, -1.5, 1.8],
    [-6, 5.5, 1.6],
    [8, 5, 2],
    [2, -6, 1.5],
  ])
    g.circle(bx + dx, by + dy, r).fill({ color: 0x5d6b33, alpha: 0.9 });
}
// The look of farm f's outbuilding `kind`, by its walls (sim/facilityrecords, facility.walls)
const OUT_ART = { barn: 'lada', storehouse: 'harbre', byre: 'byre' };
const outArt = (f, kind) =>
  Sim.standing(st, f, kind)?.walls === 'stone' ? stoneArt(OUT_ART[kind]) : art[OUT_ART[kind]];
// Farm f's barn and storehouse drawn only where the sim has them standing (VB-1898; VB-1911: facilities of the farm).
const yardOut = (f) => ['barn', 'storehouse'].filter((k) => Sim.standing(st, f, k));
function drawBooth(wd, f, empty) {
  const x = wd.hx[f.house],
    y = wd.hy[f.house],
    g = new PIXI.Graphics(),
    n = boothCottage(f), // the stages done
    [bx, by] = inYard(f, 'booth'),
    [sx, sy] = inYard(f, 'house');
  // the shelter on the house tile (VB-1666): poles while it is raised, the tent once it stands, worn as a booth wears; an older save's
  // farm booth: the tent here as before, or (a farm landed by hand) on its own tile beside the house (drawBooths)
  const sh = f.shelter;
  if (sh && sh.built === null) stakedPoles(g, bx, by);
  else if (sh || f.camp === undefined) {
    const t = new PIXI.Graphics();
    tent(t, bx, by);
    if (sh) t.alpha = 0.55 + 0.45 * Sim.boothCondition(st, sh);
    g.addChild(t);
  }
  cottageStage(g, sx, sy - 5, n);
  if (!empty && f.camp === undefined) g.ellipse(x, y + 4, 17, 11).stroke({ width: 1.2, color: 0xf6eed8, alpha: 0.7 });
  if (empty) g.alpha = 0.55;
  g.zIndex = y + 8;
  L.objects.addChild(g);
}
// A field's sprite and its stooks, its rows at angle th: of `holder`, a farm, or a village its common field (VB-100).
function addField(wd, holder, fd, th) {
  const sp = new PIXI.Sprite(fieldTex[fieldLook(fd)] || fieldTex.stubble);
  sp.anchor.set(0.5);
  sp.scale.set(0.5);
  sp.rotation = th;
  sp.position.set(wd.hx[fd.tile], wd.hy[fd.tile]);
  L.fields.addChild(sp);
  const ditch = addDitch(wd, fd);
  const stooks = [];
  for (let k = 0; k < 9; k++) {
    const u = ((k % 3) - 1) * 12,
      v = (Math.floor(k / 3) - 1) * 12,
      jx = Math.sin(k * 7.1) * 2,
      jy = Math.cos(k * 3.3) * 2;
    const x = wd.hx[fd.tile] + Math.cos(th) * u - Math.sin(th) * v + jx,
      y = wd.hy[fd.tile] + Math.sin(th) * u + Math.cos(th) * v + jy;
    const sk = place(art.stook[k % 2], x, y + 2, 0.5, 0.9);
    sk.visible = false;
    stooks.push(sk);
  }
  // what is sown or reaped of it in part is laid over it by the frame (page/fieldpart showField)
  fieldSprites.push({ sp, holder, fd, stage: fieldLook(fd), stooks, ditch, part: null, partKey: '', partAt: null });
}
// Farms and pawns. A load or a new game draws the whole settlement layer (buildFarms); st.visualDirty draws it again part by part over
// frames (rebuildRound); a change to one farm or village (st.farmDirty, st.villageDirty) redraws that one alone, and a birth, a death or a
// wedding remakes the rigs it names (st.rigDirty; VB-442). What is taken down is destroyed with its context (VB-441): PixiJS frees a
// Graphics' own geometry only when asked to, and the renderer otherwise keeps every fence ever drawn.
let farmDrawn = [], // by farm id: the display objects its drawing added to the layers, taken down when it alone is redrawn
  villageDrawn = [], // by village id, the same
  pitsDrawn = new Map(), // by household id: its tar pit, and the display objects that draw it
  looseDrawn = []; // what stands by itself, of no farm or village: under one key, the same
const settlementLayers = () => [L.fields, L.fences, L.objects];
// The display objects draw() adds to the three layers: each is appended, and no frame sorts a layer while draw() runs.
function drawnBy(draw) {
  const at = settlementLayers().map((l) => l.children.length);
  draw();
  return settlementLayers().flatMap((l, k) => l.children.slice(at[k]));
}
// Of what the farms and villages have drawn, only what lies near the view is given to PixiJS (its `renderable`; `visible` says whether a
// thing shows at all, and stays the frame's): with every field and fence of the map in hand it gathered them all again each time a pawn
// stepped. Those of the objects layer are taken out of it altogether: it is put in order from back to front each time anybody moves, and
// of its 9,000 things in a populous game few lie near the view. Looked over anew when the view leaves the ground last looked over, or is
// far smaller than it; what is redrawn, by itself.
const NEAR = { past: 0.35, room: 60 }; // how far past the view, of its size; how far past a thing's drawing its smoke and its next look may reach
const boxes = new WeakMap(); // a display object -> [x0, y0, x1, y1] on the map, or null for one with nothing drawn yet, always given
let nearFor = null; // the ground last looked over
function boxOf(o) {
  let b = boxes.get(o);
  if (b === undefined) {
    const q = o.getLocalBounds(),
      r = NEAR.room + Math.max(-q.minX, q.maxX, -q.minY, q.maxY) * Math.max(Math.abs(o.scale.x), Math.abs(o.scale.y));
    // a thing placed at a point may turn about it; one drawn in the map's own places stands where its drawing is
    b =
      !(q.maxX > q.minX) || !(q.maxY > q.minY)
        ? null
        : o.x || o.y
          ? [o.x - r, o.y - r, o.x + r, o.y + r]
          : [q.minX - NEAR.room, q.minY - NEAR.room, q.maxX + NEAR.room, q.maxY + NEAR.room];
    boxes.set(o, b);
  }
  return b;
}
function cullFarms() {
  const v = viewRect(0),
    n = nearFor,
    wide = v[2] - v[0],
    high = v[3] - v[1];
  if (n && v[0] >= n[0] && v[1] >= n[1] && v[2] <= n[2] && v[3] <= n[3] && n[2] - n[0] < 3 * wide) return;
  nearFor = [v[0] - NEAR.past * wide, v[1] - NEAR.past * high, v[2] + NEAR.past * wide, v[3] + NEAR.past * high];
  const all = [farmDrawn, villageDrawn].flatMap((drawn) => drawn.flatMap((list) => list || []));
  // all but a few to be taken out, as when the map opens: the layer is emptied and filled again, for each taken out by itself is looked
  // for in the whole layer
  if (all.filter((o) => o.parent === L.objects).length > 2000) {
    const had = L.objects.removeChildren(),
      ours = new Set(all);
    for (const o of all) cullOne(o);
    for (const o of had) if (!ours.has(o)) L.objects.addChild(o); // the people, their carts and loads
  } else for (const o of all) cullOne(o);
}
function cullOne(o) {
  if (o.destroyed) return;
  const b = boxOf(o);
  o.renderable = !b || (b[2] > nearFor[0] && b[0] < nearFor[2] && b[3] > nearFor[1] && b[1] < nearFor[3]);
  if (!o.renderable && o.parent === L.objects) L.objects.removeChild(o);
  else if (o.renderable && !o.parent) L.objects.addChild(o);
}
// What the farms and villages have drawn that lies far from the view, in no layer now.
const putAway = () => [farmDrawn, villageDrawn].flat(2).filter((o) => o && !o.destroyed && !o.parent);
// The objects layer from back to front; things at one depth in the order they were made, wherever they have been put away since.
const byDepth = (a, b) => a._zIndex - b._zIndex || a.uid - b.uid;
function sortByDepth() {
  if (!this.sortDirty) return;
  this.sortDirty = false;
  this.children.sort(byDepth);
}
function buildFarms(wd) {
  nearFor = null;
  for (const s2 of [
    ...putAway(),
    ...L.fields.removeChildren(),
    ...L.fences.removeChildren(),
    ...L.objects.removeChildren(),
  ])
    if (s2 !== ring && s2 !== greenG) s2.destroy({ children: true, context: true });
  fieldSprites = [];
  rigs = [];
  houseInfo = [];
  fireInfo = [];
  fences = [];
  herdSprites = new Map();
  deerSprites = [];
  meadowSprites = [];
  roofSprites = [];
  teamDraw = new Map();
  cartDraw = [];
  ledDraw = new Map();
  farmDrawn = [];
  villageDrawn = [];
  pitsDrawn = new Map();
  L.objects.sortableChildren = true;
  L.objects.sortChildren = sortByDepth;
  rebuild.clear();
  looseDrawn = [drawnBy(() => drawLoose(wd))];
  for (const f of st.farmsteads) farmDrawn[f.id] = drawnBy(() => drawFarm(wd, f));
  drawTarPits(wd);
  for (const v of st.villages) villageDrawn[v.id] = drawnBy(() => drawVillage(wd, v));
  if (labelsReady && labelSigOf() !== labelSig) buildLabels(wd);
  L.objects.addChild(ring, greenG);
  clearStill(); // the boats and the loads on the ground (page/stillart)
  greenKey = ''; // the loads on a gathering's green (page/gathering), drawn anew on this world
  st.visualDirty = false;
  st.rigDirty.clear();
  st.farmDirty.clear();
  st.villageDirty.clear();
}
function drawLoose(wd) {
  drawBooths(wd);
  drawSaltPans(wd);
  drawFacilities(wd);
}
// Part `id` of `drawn` (farmDrawn, villageDrawn, looseDrawn) drawn anew by draw(), what it drew before destroyed.
function redrawPart(drawn, id, draw) {
  for (const o of drawn[id] || []) o.destroy({ children: true, context: true }); // and so out of its layer
  drawn[id] = drawnBy(draw);
  if (nearFor) for (const o of drawn[id]) cullOne(o); // the rest is as it was looked over
}
// The frame's lists keep only what still stands.
function keepStanding() {
  fieldSprites = fieldSprites.filter((o) => !o.sp.destroyed);
  meadowSprites = meadowSprites.filter((o) => !o.sp.destroyed);
  roofSprites = roofSprites.filter((o) => !o.sp.destroyed);
  fences = fences.filter((o) => !o.g.destroyed);
  houseInfo = houseInfo.filter((o) => !o.wood.destroyed);
  fireInfo = fireInfo.filter((o) => !o.puffs[0].destroyed);
}
// The whole layer asked for while the game is shown (st.visualDirty: a death, a village founded, a booth raised): every part drawn anew
// where it stands, REBUILD_SLICE ms a frame, the farms and villages nearest the middle of the view first. All in one frame it held a
// phone for 284 ms. A part asked for again before its turn is drawn once; one already drawn waits at the end, so every part has its turn.
// The people's rigs are not among them: what changes one names it (st.rigDirty).
const REBUILD_SLICE = 4;
const rebuild = new Map(); // what is still to be drawn: its key -> how
function askRebuild(wd) {
  const far = (tile) => (wd.hx[tile] - cam.x) ** 2 + (wd.hy[tile] - cam.y) ** 2,
    ask = (key, draw) => rebuild.has(key) || rebuild.set(key, draw);
  ask('loose', () => redrawPart(looseDrawn, 0, () => drawLoose(wd)));
  const parts = [
    ...st.farmsteads.map((f) => [far(f.house), `f${f.id}`, () => redrawFarm(wd, f.id)]),
    ...st.villages.map((v) => [far(v.center), `v${v.id}`, () => redrawVillage(wd, v.id)]),
  ].sort((a, b) => a[0] - b[0]);
  for (const [, key, draw] of parts) ask(key, draw);
}
const redrawFarm = (wd, id) => redrawPart(farmDrawn, id, () => drawFarm(wd, st.farmsteads[id]));
const redrawVillage = (wd, id) => redrawPart(villageDrawn, id, () => drawVillage(wd, st.villages[id]));
function rebuildRound() {
  const until = performance.now() + REBUILD_SLICE;
  for (const [key, draw] of rebuild) {
    rebuild.delete(key);
    draw();
    if (performance.now() >= until) return;
  }
}
// What the simulation asked to be redrawn since the last frame: the whole layer, or the farms, villages and rigs it names.
function redrawSettlement(wd) {
  if (st.visualDirty) askRebuild(wd);
  st.visualDirty = false;
  if (st.farmDirty.size || st.villageDirty.size || rebuild.size) {
    for (const id of st.farmDirty) (rebuild.delete(`f${id}`), redrawFarm(wd, id));
    for (const id of st.villageDirty) (rebuild.delete(`v${id}`), redrawVillage(wd, id));
    rebuildRound();
    drawTarPits(wd);
    keepStanding();
    if (labelsReady && labelSigOf() !== labelSig) buildLabels(wd);
    st.farmDirty.clear();
    st.villageDirty.clear();
  }
  for (const id of st.rigDirty) dropRig(id);
  st.rigDirty.clear();
}
// The people's rigs are some 40 display objects each, 28 MB for 800 people: a rig is made when its pawn first comes into view
// (page/animate), and let go when the pawn is out of view and more than RIGS_KEPT are held. Of many come into view at once, as on zooming
// in, those that RIG_SLICE ms do not reach are made in the frames after.
const RIGS_KEPT = 120,
  RIG_SLICE = 4;
function pawnRig(p) {
  const R = (rigs[p.id] = makeRig(p, wedded(p)));
  L.objects.addChild(R.root);
  return R;
}
function dropRig(id) {
  if (rigs[id]) rigs[id].root.destroy({ children: true });
  rigs[id] = null;
}
const rigSeen = (id) => !!rigs[id] && rigs[id].root.visible; // its pawn is drawn in this frame
// booths on their own tile (VB-784): a raised one stands, a worn one fades; one staked and being raised (its maker's plan, VB-1172) is a
// ring of stakes
function drawBooths(wd) {
  const add = (g, by) => {
    g.zIndex = by + 8;
    L.objects.addChild(g);
  };
  for (const b of st.booths) {
    const g = new PIXI.Graphics();
    tent(g, wd.hx[b.tile], wd.hy[b.tile]);
    g.alpha = 0.55 + 0.45 * Sim.boothCondition(st, b);
    add(g, wd.hy[b.tile]);
  }
  const camps = st.farmsteads.filter((f) => f.camp === true).map((f) => f.house),
    sheltered = new Set(st.farmsteads.filter((f) => f.shelter).map((f) => f.house)), // drawn with their farm (drawBooth)
    { hexSteps } = VB['sim/hex'];
  // a staked site shows nothing of its own until work begins there (its tile is claimed: the place panel says by whom); then its
  // ground is cleared (Kim, 15 Dec), under the poles where a camp stands beside it
  const begun = new Set(Sim.stakedBegun(st));
  for (const t of Sim.stakedBooths(st)) {
    if (!begun.has(t)) continue;
    const g = new PIXI.Graphics();
    clearedGround(g, wd.hx[t], wd.hy[t]);
    if (!sheltered.has(t) && camps.some((h) => hexSteps(wd, h, t) <= 1)) stakedPoles(g, wd.hx[t], wd.hy[t]);
    add(g, wd.hy[t] - 1);
  }
}
// The yard's fence and its gate (VB-1951; Kim, 28 Nov: fences round the farmstead too): a roundpole fence on each side of the house's
// hex but the gate's, where no village or farm fence runs already and no water lies; open on every side, a house has none. Drawn only:
// the hard rule of the gate (sim/walking gateMiss) is what keeps walks to it.
function drawYard(wd, f, empty) {
  const v = st.villages[f.village];
  if (!st.w.gate || st.w.gate[f.house] < 0) return;
  const there = [...((v && v.fence) || []), ...(f.fence || [])];
  fenceHex(wd, f.house, there, 7000 + f.id, empty);
  if (f.court !== undefined) fenceHex(wd, f.court, there, 9500 + f.id, empty);
  drawGate(wd, f.house, empty);
}
// A roundpole fence on each side of tile `tile` but its gate's, water's, and those the fences `there` run along; `id` seeds its
// poles; with a `gap`, it runs along the gate's side too, but for that width in its middle
function fenceHex(wd, tile, there, id, faded, gap = 0) {
  const NA = [0, -60, -120, 180, 120, 60],
    R = st.w.R,
    near = (a, b) => Math.abs(a - b) < 0.5,
    taken = [];
  for (const s of there) for (const e of s.edges) taken.push([(e.x1 + e.x2) / 2, (e.y1 + e.y2) / 2]);
  const edges = [];
  for (let d = 0; d < 6; d++) {
    const j = st.w.nb[tile * 6 + d];
    if ((d === st.w.gate[tile] && !gap) || j < 0 || st.w.water[j]) continue;
    if (VB['world/yards'].otherHalf(st.w, tile) === j) continue; // the open side between a yard and its court
    const a0 = ((NA[d] - 30) * Math.PI) / 180,
      a1 = ((NA[d] + 30) * Math.PI) / 180,
      e = {
        x1: wd.hx[tile] + Math.cos(a0) * R,
        y1: wd.hy[tile] + Math.sin(a0) * R,
        x2: wd.hx[tile] + Math.cos(a1) * R,
        y2: wd.hy[tile] + Math.sin(a1) * R,
        tile,
      };
    if (d === st.w.gate[tile]) {
      const k = (1 - gap / R) / 2, // the share of the side on either hand of the gate
        [ux, uy] = [(e.x2 - e.x1) * k, (e.y2 - e.y1) * k];
      edges.push({ ...e, x2: e.x1 + ux, y2: e.y1 + uy }, { ...e, x1: e.x2 - ux, y1: e.y2 - uy });
    } else if (!taken.some(([x, y]) => near(x, (e.x1 + e.x2) / 2) && near(y, (e.y1 + e.y2) / 2))) edges.push(e);
  }
  if (!edges.length) return;
  L.fences.addChild(fenceMesh({ id, edges }, faded));
}
// The gate of the house on tile `house` (VB-1951; sim/entrances): two posts and a rail on the edge its walks cross, along that edge, the
// gate swung half open; none where the house has no gate (open on every side).
function drawGate(wd, house, faded) {
  const p = VB['sim/entrances'].gatePoint(st.w, house);
  if (!p) return;
  const n = st.w.nb[house * 6 + st.w.gate[house]],
    dx = wd.hx[n] - wd.hx[house],
    dy = wd.hy[n] - wd.hy[house],
    len = Math.hypot(dx, dy) || 1,
    ex = -dy / len, // along the edge
    ey = dx / len,
    half = 0.16 * len,
    [x, y] = p,
    g = new PIXI.Graphics();
  const post = (px, py) =>
    g
      .rect(px - 1, py - 5, 2, 6)
      .fill({ color: 0x6b4a2e })
      .stroke({ width: 0.4, color: INK, alpha: 0.7 });
  // the gate leaf hangs on the first post, swung toward the house
  g.moveTo(x - ex * half, y - ey * half - 2.5)
    .lineTo(x - ex * half * 0.1 - (dx / len) * half * 0.6, y - ey * half * 0.1 - (dy / len) * half * 0.6 - 2.5)
    .stroke({ width: 1.4, color: 0x8a6440 });
  g.moveTo(x - ex * half, y - ey * half - 0.5)
    .lineTo(x - ex * half * 0.1 - (dx / len) * half * 0.6, y - ey * half * 0.1 - (dy / len) * half * 0.6 - 0.5)
    .stroke({ width: 1.1, color: 0x8a6440 });
  post(x - ex * half, y - ey * half);
  post(x + ex * half, y + ey * half);
  g.alpha = faded ? 0.45 : 1;
  g.zIndex = y + 0.02;
  L.objects.addChild(g);
}
// One farm: its fields, meadows, yard and buildings, its woodpile, byre and stacks, its smoke and firelight, and its fence.
// The rune band on the erratic boulder at tile t (a memorial carved there, sim/memorial): a red serpent curving over its lit face, pale
// strokes for its runes, drawn over the baked boulder (draw/marks boulder: anchored a third of a hex below the tile's centre, R/28 a unit).
function runeBand(wd, t) {
  const q = wd.R / 28,
    x = wd.hx[t],
    y = wd.hy[t] + wd.R * 0.3,
    P = (dx, dy) => [x + dx * q, y + dy * q],
    pts = [P(-15, -1.5), P(-17.5, -8), P(-13, -13.5), P(-5, -14.5), P(1, -11), P(-2, -5.5)],
    band = new PIXI.Graphics();
  band.moveTo(pts[0][0], pts[0][1]);
  for (let k = 1; k < pts.length; k++) band.lineTo(pts[k][0], pts[k][1]);
  band.stroke({ width: 2.2 * q, color: 0xa8402c, cap: 'round', join: 'round' });
  for (let k = 0; k + 1 < pts.length; k++)
    for (const u of [0.3, 0.7]) {
      const cx = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * u,
        cy = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * u;
      band.moveTo(cx - 0.4 * q, cy - 0.7 * q).lineTo(cx + 0.4 * q, cy + 0.7 * q);
    }
  band.stroke({ width: 0.5 * q, color: 0xf2e6c8 });
  band.zIndex = y + 0.007;
  L.objects.addChild(band);
}
// The stones a house is founded on, `n` of them `apart` along its foot at (x, y).
function drawSill({ x, y }, n, apart, faded = false) {
  const sill = new PIXI.Graphics();
  for (let k = 0; k < n; k++) sill.ellipse(x + (k - (n - 1) / 2) * apart, y + 0.6 + (k % 2) * 0.3, 2, 1.25);
  sill.fill({ color: faded ? 0x77736e : 0x9a958c }).stroke({ width: 0.35, color: 0x4a463f });
  sill.zIndex = y + 0.005;
  L.objects.addChild(sill);
}
function drawFarm(wd, f) {
  const hx = wd.hx[f.house],
    hy = wd.hy[f.house],
    empty = f.household === null,
    ruin = !!f.ruin;
  for (const fd of f.fields) addField(wd, f, fd, f.rowAngle);
  for (const m of f.meadows) {
    const sp = new PIXI.Sprite(fieldTex[meadowLook(m)]);
    sp.anchor.set(0.5);
    sp.scale.set(0.5);
    sp.position.set(wd.hx[m.tile], wd.hy[m.tile]);
    L.fields.addChild(sp);
    // a flower meadow's flowers lie under roads and fences; its ash stands among the houses, trees and people, by its foot
    const blooms = !bloomTex(m, 'ash')
      ? []
      : ['flowers', 'ash'].map((part) => ({
          part,
          sp: place(
            bloomTex(m, part),
            wd.hx[m.tile],
            wd.hy[m.tile] + wd.R * 0.3, // as draw/bake sets the figure
            0.5,
            0.5,
            part === 'ash' ? L.objects : L.fields,
            1,
          ),
        }));
    meadowSprites.push({ sp, m, stage: meadowLook(m), blooms });
  }
  const yard = place(art.yard, hx, hy + 1, 0.5, 0.5, L.fields, 0.27);
  if (empty) yard.alpha = ruin ? 0.2 : 0.35;
  if (f.court !== undefined) {
    // the yard goes on over the open side: the ground of the court, and of the way between the two
    const [cx, cy] = [wd.hx[f.court], wd.hy[f.court]];
    for (const k of [1, 0.5])
      place(art.yard, hx + (cx - hx) * k, hy + (cy - hy) * k + 1, 0.5, 0.5, L.fields, 0.27).alpha = yard.alpha;
  }
  const v = f.id % 3;
  // an empty farm greys; a ruin keeps only the cottage's lower walls (proper decay art comes with claims); a tarred house's logs
  // are darker (VB-301)
  const tint = empty ? (ruin ? 0x6e6a66 : 0x8e8a86) : Sim.houseTarred(st, f) ? 0x9a8a7c : 0xffffff;
  const camp = f.camp === true,
    landed = f.camp !== undefined; // landed by hand: only what it built stands, no byre, heap, storehouse or loft (VB-1655, VB-1660)
  if (camp) {
    yard.alpha = 0.3; // trodden ground only
    drawCamp(wd, f);
    if (f.shelter) drawBooth(wd, f, empty);
  } else if (f.rung === 'shelter') drawBooth(wd, f, empty);
  else {
    // the barn and the storehouse only where the farm has them (VB-1898; farmstead.barn, farmstead.storehouse), the cottage always
    const inWalls = (walls) => (walls === 'stone' ? stoneArt : (k, i) => art[k][i]),
      house = inWalls(f.walls),
      looks = f.roof === 'tile' ? 'stugaTiled' : 'stuga',
      stuga = place(house(looks, v), ...inYard(f, 'house'), 0.5, 0.92),
      out = yardOut(f).map((k) => place(outArt(f, k), ...inYard(f, k), 0.5, k === 'barn' ? 0.93 : 0.95)),
      all = [...out, stuga];
    for (const b of all) {
      b.tint = tint;
      if (empty && !ruin) b.alpha = 0.9;
    }
    const courted = f.rung === 'hall' && f.court !== undefined;
    if (f.rung === 'hall') {
      const h = hallAt(f),
        hall = courted ? place(art.hall[0], h.x, h.y, 0.5, HALL.foot) : stuga;
      hall.texture = house(f.roof === 'tile' ? 'hallTiled' : 'hall', f.decor || 0); // the great house as decorated (page/hallart)
      hall.anchor.set(0.5, HALL.foot);
      hall.scale.set(h.s * (ruin ? 0.9 : 1));
      if (courted) all.push(hall);
      if (courted) hall.tint = tint;
    } else if (f.court !== undefined && !empty) drawSill(hallAt(f), 9, 3.6); // its cellar's stones, laid out while it is raised
    if (f.rung === 'timber' || courted) {
      // the timber house (VB-1664): a larger house of another of the three cottages' looks, standing where the cottage stood
      stuga.texture = inWalls(courted ? f.oldWalls : f.walls)(looks, (v + 1) % 3); // beside a great house, its own walls
      stuga.scale.set(ART_S * 1.32);
    }
    for (const b of all) roofSprite(b, f.house);
    if (ruin) {
      for (const b of out) b.visible = false;
      stuga.scale.y *= 0.55;
      stuga.alpha = 0.85;
    }
    if (f.grade === 'stone' && f.rung !== 'hall' && !ruin) {
      // the stone sill a house raised onto a foundation stands on (VB-332)
      const [x, y] = inYard(f, 'house');
      drawSill({ x, y }, 7, 3.5, empty);
    }
  }
  if (!ruin) drawYard(wd, f, empty);
  drawYardFacilities(wd, f);
  // the memorial stones set by the house (VB-745), a small upright slab each, tinted as its rock (page/ground), at most three; one carved
  // on an erratic boulder stands there, not here (sim/memorial)
  Sim.memorialsOf(f)
    .filter((m) => m.boulder === undefined)
    .forEach((m, k) => {
      const [ox, oy] = inYard(f, 'stones'),
        mx = ox + k * 3.2,
        my = oy + (k % 2) * 0.6,
        slab = new PIXI.Graphics();
      slab
        .roundRect(mx - 1.1, my - 3, 2.2, 3, 0.8)
        .fill({ color: ROCK_COLOUR[VB['world/geology'].ROCK[m.kind.toUpperCase()]] || 0x888888 });
      slab.stroke({ width: 0.3, color: 0x4a463f });
      slab.zIndex = my + 0.006;
      L.objects.addChild(slab);
    });
  // a rune stone carved on an erratic boulder (sim/memorial, world/landmarks BONUS)
  Sim.memorialsOf(f).forEach((m) => {
    if (m.boulder !== undefined) runeBand(wd, m.boulder);
  });
  const wood = place(art.wood[0], ...inYard(f, 'wood'), 0.5, 0.9);
  wood.visible = !empty;
  const herds = !empty && st.households[f.household].herds.length > 0;
  // the byre (VB-1665) where one stands (VB-1911: a facility of the farm; an older save's farm reads as it loads, sim/saves)
  const byre = !!Sim.standing(st, f, 'byre');
  if (byre) roofSprite(place(outArt(f, 'byre'), ...inYard(f, 'byre'), 0.5, 0.92), f.house);
  const stack =
    herds || (!empty && VB['sim/stores'].heldOf(st.households[f.household], 'hay') > 0)
      ? place(art.haystack[0], ...inYard(f, 'stack'), 0.5, 0.93)
      : null;
  const heap = herds && byre ? place(art.manure[0], ...inYard(f, 'heap'), 0.5, 0.88) : null; // the dung heap by the byre (VB-137)
  if (st.w.fresh && st.w.fresh[f.house] === Water.FRESH.WELL) place(art.curb, ...inYard(f, 'curb'), 0.5, 0.85);
  if (!empty) {
    const puffs = [];
    for (let k = 0; k < 6; k++) {
      const p = new PIXI.Sprite(art.puff);
      p.anchor.set(0.5);
      p.zIndex = 1e6;
      L.objects.addChild(p);
      puffs.push(p);
    }
    // Smoke from the cottage's smoke hole, or from the booth's fire while the cottage is built; and the firelight after dark: the
    // cottage's openings lit over it, and a warm glow on the ground before the door (before the booth, the glow alone).
    const hall = f.rung === 'hall',
      H = hallAt(f),
      [sx, sy] = hall ? [H.x, H.y] : inYard(f, 'house'),
      [bx, by] = inYard(f, 'booth'),
      at = (q) =>
        hall
          ? [sx + (q[0] - HALL.w / 2) * H.s, sy + (q[1] - HALL.h * HALL.foot) * H.s]
          : [sx + (q[0] - STUGA.w / 2) * ART_S, sy + (q[1] - STUGA.h * 0.92) * ART_S];
    // a camp's hearth ring; the booth beside the house of a farm landed by hand
    const near = (b) => b.by === f.household && VB['sim/hex'].hexSteps(wd, b.tile, f.house) <= 1,
      booth = f.camp === false ? st.booths.find(near) : null,
      fire = camp
        ? [hx + campAt(f)[0] - 13, hy + campAt(f)[1] - 1]
        : booth
          ? [wd.hx[booth.tile], wd.hy[booth.tile] + 1]
          : null;
    const shelter = inYard(f, 'booth'); // the settlers' own booth in the yard
    const [cx, cy] = fire
      ? [fire[0], fire[1] - (booth ? 14 : 3)]
      : f.rung === 'shelter'
        ? [shelter[0], shelter[1] - 13]
        : at(hall ? HALL.hole : STUGA.hole);
    const [gx, gy] = fire || (f.rung === 'shelter' ? [shelter[0], shelter[1] + 1] : at(hall ? HALL.door : [48, 62]));
    const lit =
      f.rung === 'shelter'
        ? null
        : hall
          ? place(art.hallLit[0], sx, sy, 0.5, HALL.foot, L.objects, H.s)
          : place(art.lit, sx, sy, 0.5, 0.92);
    if (lit) {
      lit.zIndex = sy + 0.01;
      lit.visible = false;
    }
    const glow = new PIXI.Sprite(art.glow);
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.position.set(gx, gy);
    glow.scale.set(f.rung === 'shelter' ? 0.2 : 0.36, f.rung === 'shelter' ? 0.13 : 0.23);
    glow.zIndex = sy + 0.02;
    glow.visible = false;
    L.objects.addChild(glow);
    for (const p of puffs) p.position.set(cx, cy); // where it rises from, for cullFarms
    houseInfo.push({ f, puffs, wood, stack, heap, cx, cy, lit, glow, smoke: 0, fire: 0 });
  }
  if (f.fence) for (const s2 of f.fence) addFence(s2);
}
// A fire of the job kinds `jobs` worked at `tile`, its smoke rising from (x, y); show(on), if given, draws it burning or out (page/animate).
function addFire({ tile, jobs, x, y, tint, show = null }) {
  const puffs = [];
  for (let k = 0; k < 5; k++) {
    const p = new PIXI.Sprite(art.puff);
    p.anchor.set(0.5);
    p.zIndex = 1e6;
    p.tint = tint;
    p.position.set(x, y); // where it rises from, for cullFarms
    p.visible = false;
    L.objects.addChild(p);
    puffs.push(p);
  }
  fireInfo.push({ tile, jobs, x, y, puffs, smoke: 0, show, lit: false, burns: false });
}
// the tar pits (VB-301): a funnel of dark earth on the pine slope, a barrel by its run-off, and smoke while tar is burnt (page/animate).
// Of every household that has one; those drawn already are left as they stand, so that a pit just dug costs its own drawing alone
function drawTarPits(wd) {
  for (const hh of st.households) {
    const pit = hh.dissolved ? null : hh.tarPit,
      was = pitsDrawn.get(hh.id);
    if (was ? was.pit === pit : !pit) continue;
    for (const o of was ? was.drawn : []) o.destroy({ children: true, context: true }); // its old pit, by the farm it left
    if (!pit) pitsDrawn.delete(hh.id);
    else pitsDrawn.set(hh.id, { pit, drawn: drawnBy(() => drawTarPit(wd, pit)) });
  }
}
function drawTarPit(wd, pit) {
  const x = wd.hx[pit.tile] + PIT_AT[0],
    y = wd.hy[pit.tile] + PIT_AT[1],
    g = new PIXI.Graphics();
  g.ellipse(x, y, 7.5, 4.2).fill({ color: 0x5a4a3a }).stroke({ width: 0.7, color: INK });
  g.ellipse(x, y - 0.6, 4.6, 2.4).fill({ color: 0x2a211b });
  g.ellipse(x + 0.4, y + 0.2, 1.6, 0.8).fill({ color: 0x120d0a });
  g.rect(x + 5.2, y + 1.2, 4, 2.6)
    .fill({ color: 0x7a5636 })
    .stroke({ width: 0.4, color: INK });
  g.zIndex = y - 4; // flat on the ground: those at work by it, and their tools, are over it
  L.objects.addChild(g);
  addFire({ tile: pit.tile, jobs: ['burntar'], x, y: y - 2, tint: 0x6a625c }); // tar smoke is dark
}
// A stack of wood under turf, there while charcoal is burnt on tile `t` (sim/charcoal: made anew each time, no pit is kept), its smoke
// white; laid as the work there is first seen (page/animate) and gone with it.
function drawStack(wd, t) {
  const x = wd.hx[t] + PIT_AT[0],
    y = wd.hy[t] + PIT_AT[1],
    g = new PIXI.Graphics();
  g.moveTo(x - 9, y + 2)
    .quadraticCurveTo(x - 7, y - 9, x, y - 9.5)
    .quadraticCurveTo(x + 7, y - 9, x + 9, y + 2)
    .quadraticCurveTo(x, y + 5.5, x - 9, y + 2);
  g.fill({ color: 0x5d5a34 }).stroke({ width: 0.7, color: INK });
  for (const [dx, dy] of [
    [-4.5, -3],
    [1, -5.5],
    [4.5, -1.5],
    [-1, 0.5],
  ])
    g.ellipse(x + dx, y + dy, 2.2, 1.1).fill({ color: 0x43402a });
  g.ellipse(x, y - 9, 1.8, 0.9).fill({ color: 0x1b1613 });
  g.visible = false;
  g.zIndex = y;
  L.objects.addChild(g);
  addFire({ tile: t, jobs: ['burncharcoal'], x, y: y - 9, tint: 0xe4e0d8, show: (on) => (g.visible = on) });
}
// One village: its common fields, its well sweep, its fence and the plots under way.
function drawVillage(wd, v) {
  for (const fd of v.commonFields || []) addField(wd, v, fd, 0); // the village's common fields (VB-100)
  if (v.well !== null) place(art.sweep, wd.hx[v.well] + 1, wd.hy[v.well] + 10, 0.44, 0.95);
  for (const s2 of v.fence) addFence(s2);
  const X = VB['sim/expansion'];
  for (const plot of X.livePlots(st, v))
    for (const tr of X.tilesOf(plot)) {
      // the plots under way: their village's project plans (VB-123)
      // stumps while the wood is felled but not grubbed out, turned soil once the ground is broken, a ring while the work goes on
      const g = new PIXI.Graphics(),
        x = wd.hx[tr.tile],
        y = wd.hy[tr.tile],
        step = tr.steps[tr.i];
      if (step === 'grub')
        for (const [dx, dy] of [
          [-7, 2],
          [0, -5],
          [6, 4],
          [-2, 8],
        ]) {
          g.ellipse(x + dx, y + dy, 2.2, 1.7)
            .fill(0xf2deac)
            .stroke({ width: 0.7, color: INK });
          g.ellipse(x + dx, y + dy, 0.9, 0.7).stroke({ width: 0.4, color: 0x96462f });
        }
      if (tr.kind === 'field' && tr.i >= tr.steps.length)
        g.ellipse(x, y + 2, 14, 8)
          .fill({ color: 0x986846, alpha: 0.9 })
          .stroke({
            width: 0.8,
            color: INK,
            alpha: 0.6,
          });
      if (tr.kind === 'house' && plot.open >= 1) {
        const [cx, cy] = inYard({ house: tr.tile }, 'house');
        cottageStage(g, cx, cy - 5, X.cottageAt(plot));
      }
      g.ellipse(x, y + 4, 17, 11).stroke({ width: 1.2, color: 0xf6eed8, alpha: 0.7 });
      L.fences.addChild(g);
    }
}
// Fence s without the edges that lie on the open side between a yard and its court (sim/court)
function sansOpen(s) {
  const { hx, hy } = st.w,
    at = st.farmsteads
      .filter((f) => f.court !== undefined)
      .map((f) => [(hx[f.house] + hx[f.court]) / 2, (hy[f.house] + hy[f.court]) / 2]),
    open = (e) => at.some(([x, y]) => Math.hypot((e.x1 + e.x2) / 2 - x, (e.y1 + e.y2) / 2 - y) < 1);
  return s.edges.some(open) ? { ...s, edges: s.edges.filter((e) => !open(e)) } : s;
}
function addFence(s) {
  const broken = VB['sim/belongings'].fenceCondition(st, s) < 0.45,
    g = fenceMesh(sansOpen(s), broken);
  L.fences.addChild(g);
  fences.push({ g, s, broken });
}

function cropStage(fd, stage) {
  if (stage === 'stooks') return 'stubble';
  if (stage !== 'growing') return stage;
  return Math.floor(st.t / Sim.DAY) - fd.sown < 12 ? 'young' : 'growing';
}
// A field's picture (VB-355; a key of page/fieldart's FIELD_P): its crop at its stage, read from the field alone. Barley's are the
// stages; rye, sown in autumn, stands green and lies under snow all winter; a fallow course lies in weedy stubble, then tilled.
// A meadow's look: its stage, or snow where snow lies on its tile (page/chunks snowShown).
const meadowLook = (m) => 'meadow-' + (snowShown(m.tile) ? 'snow' : m.stage);
// `stage`: as it would look at that stage instead of its own (a part of it worked, page/fieldpart).
function fieldLook(fd, stage = fd.stage) {
  const s = cropStage(fd, stage);
  // under snow where snow lies on its tile (page/chunks snowShown, VB-083): rye green through it where it is sown, any other field white
  if (snowShown(fd.tile))
    return fd.crop === 'rye' && (s === 'sown' || s === 'young' || s === 'growing') ? 'rye-snow' : 'snow';
  if (stage === 'stubble' && VB['sim/crops'].CROPS[fd.crop].fallow) return fd.rest === 1 ? 'tilled' : 'lea';
  if (fd.crop === 'rye' && (s === 'sown' || s === 'young' || s === 'growing')) {
    if (s === 'growing' && Sim.cal(fd.sown * Sim.DAY).season === 2 && Sim.cal(st.t).season === 2) return 'rye-young';
  }
  const k = `${fd.crop}-${s}`;
  return fieldTex[k] ? k : s;
}
// Herds by the farm (VB-131): in the grazing season, from 6:00 to 20:00, each herd's animals graze around its home tile, or its pasture when
// out with a herder (VB-136, page/animate), wandering slowly and now and then looking up; inside the byre otherwise. Sprites are made per
// herd and remade only when its animals change.
const hash = (n) => {
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
};
const SHEEP_TINT = [0xffffff, 0xece6da, 0xbab2a6, 0x8c7c6a, 0x5c5248];
const COW_SCALE = { cow: 0.21, bull: 0.245, ox: 0.245, heifer: 0.19, steer: 0.195, calf: 0.135 };
function herdAnimals(hd) {
  const out = [];
  if (hd.head)
    for (const h of hd.head)
      out.push({ id: h.id, key: h.id * 2 + 1, cow: (hash(h.id * 7 + 3) * COATS.length) | 0, sc: COW_SCALE[h.kind] });
  else {
    const all = hd.ewes + hd.rams + hd.lambs,
      n = Math.min(10, all),
      lambs = all ? Math.round((n * hd.lambs) / all) : 0;
    for (let k = 0; k < n; k++)
      out.push({
        id: `${hd.id}:${k}`, // a sheep has no record of its own: its place in the flock
        key: hd.id * 1000 + k * 2,
        tint: SHEEP_TINT[(hash(hd.id * 31 + k) * SHEEP_TINT.length) | 0],
        sc: k < n - lambs ? 0.21 : 0.145,
      });
  }
  return out;
}
