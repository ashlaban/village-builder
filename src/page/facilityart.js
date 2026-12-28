// @sys page/facilityart: the facilities drawn on the map (VB-361): one being built, one standing, by its kind's art (page/craftart)
// The facilities (VB-361; sim/facilities): one being built is a plot of stakes, a stake a stage (the raised ones filled); one built is
// drawn by its kind (page/craftart CRAFT), greyed as it falls out of repair. A village's stands on a tile of its own (drawFacilities); a
// farm's stands in the yard, drawn with its farm (drawYardFacilities). The barn, the byre and the storehouse are page/settlement's, the
// wells the map's own (`unseen`).
const OUTBUILDING = new Set(['barn', 'byre', 'storehouse']); // the kinds with a place of their own in the yard (world/yards)
const HALF_ROOFED = { barn: 'lada', byre: 'byre', storehouse: 'harbre' }; // the art of each when it stands, for its width
const WORN_TINT = 0xb8aca0; // a building due for mending
// `half`: half its front, and `deep` its depth: a church's plot is as large as the church (page/churchart)
function stakes(x, y, fac, K, half = 9, deep = 9) {
  const g = new PIXI.Graphics(),
    n = Math.max(4, K.stages.length);
  g.poly([x - half, y + 7 - deep, x + half, y + 7 - deep, x + half, y + 7, x - half, y + 7]).stroke({
    width: 0.5,
    color: INK,
    alpha: 0.5,
  });
  for (let k = 0; k < n; k++) {
    const sx = x - half + (2 * half * k) / (n - 1),
      raised = k < fac.stage;
    g.rect(sx - 0.6, y + 4 - deep, 1.2, 6).fill({ color: raised ? 0x7a5636 : 0xb89a72 });
    g.rect(sx - 0.6, y + 4, 1.2, 6).fill({ color: raised ? 0x7a5636 : 0xb89a72 });
  }
  return g;
}
// The art `name` of CRAFT, its fire out and its fire lit, by facility fac's walls
const craftLook = (name, fac) => (fac.walls === 'stone' ? [stoneArt(name, 0), stoneArt(name, 1)] : art.craft[name]);
// The art `name` of CRAFT for facility fac with its foot at (x, y), greyed as fac is worn, its roof under the snow of its tile
function drawPart(name, fac, x, y) {
  const C = CRAFT[name],
    sp = place(craftLook(name, fac)[0], x, y, 0.5, C.foot, L.objects, C.sc);
  if (VB['sim/facilities'].conditionOf(st, fac) < 0.5) sp.tint = WORN_TINT;
  return roofSprite(sp, fac.tile);
}
// A craft building with its foot at (x, y); one with a fire smokes and shows it while someone works there (page/animate).
function drawCraft(fac, x, y) {
  const C = CRAFT[fac.kind],
    [dark, lit] = craftLook(fac.kind, fac),
    roof = drawPart(fac.kind, fac, x, y);
  if (!C.jobs) return;
  const px = x + (C.hole[0] - dark.width / 2) * C.sc,
    py = y + (C.hole[1] - dark.height * C.foot) * C.sc;
  addFire({
    tile: fac.tile,
    jobs: C.jobs,
    x: px,
    y: py,
    tint: 0x9a928c,
    show: (on) => roofBase(roof, on ? lit : dark),
  });
}
// The foot of farm f's craft building of `kind`, from its tile's middle: the first the farm began at the forge's place, the next at the
// kiln's (world/yards), any more a step before those; null for a kind with a tile of its own.
function craftAt(f, kind) {
  if (!CRAFT[kind].yard) return null;
  const R = VB['sim/facilityrecords'],
    had = Object.keys(CRAFT)
      .map((k) => CRAFT[k].yard && R.ofFarm(st, f, k))
      .filter(Boolean)
      .sort((a, b) => a.id - b.id),
    n = had.findIndex((fac) => fac.kind === kind),
    k = n < 0 ? had.length : n,
    [dx, dy] = yardAt(f, k % 2 ? 'kiln' : 'forge');
  return [dx + 4 * (k >> 1), dy - 5 * (k >> 1)];
}
// Farm f's facilities in its yard: the craft buildings standing, and the plot of one half built where it will stand, so gone when it stands.
function drawYardFacilities(wd, f) {
  const R = VB['sim/facilityrecords'],
    at = (dx, dy) => [wd.hx[f.house] + dx, wd.hy[f.house] + dy];
  for (const kind of [...OUTBUILDING, ...Object.keys(CRAFT)]) {
    const fac = R.ofFarm(st, f, kind),
      foot = OUTBUILDING.has(kind) ? yardAt(f, kind) : craftAt(f, kind);
    if (!fac || !foot) continue;
    const [x, y] = at(...foot);
    if (fac.built === null && /roof$/.test(R.FACILITY[kind].stages[fac.stage].job || ''))
      place(art.halfRoof, x, y, 0.5, 0.92, L.objects, art[HALF_ROOFED[kind]].width * ART_S * 0.01); // its walls stand
    else if (fac.built === null) {
      const g = stakes(x, y - 7, fac, R.FACILITY[kind]); // the plot's front on the foot of the building to come
      g.zIndex = y;
      L.objects.addChild(g);
    } else if (CRAFT[kind]) drawCraft(fac, x, y);
  }
}
// Where on its tile a village's building stands: a water mill over the water, where the river runs nearest the tile's middle, and a bridge as it.
function standsAt(wd, fac) {
  const mid = [wd.hx[fac.tile], wd.hy[fac.tile]];
  if (!fac.kind.startsWith('mill') && !fac.kind.startsWith('bridge')) return mid;
  const from = (p) => Math.hypot(p[0] - mid[0], p[1] - mid[1]),
    course = Rivers.lines(wd, fac.tile).find((l) => !l.trib);
  return course ? course.reduce((a, p) => (from(p) < from(a) ? p : a)) : mid;
}
function drawFacilities(wd) {
  for (const fac of st.facilities || []) {
    const K = VB['sim/facilityrecords'].FACILITY[fac.kind];
    if (!K || K.unseen || fac.farm !== undefined) continue;
    const [x, y] = standsAt(wd, fac);
    if (fac.replaced !== undefined) continue; // a larger church stands in its place
    const church = VB['sim/works'].isChurch(fac.kind);
    if (church && fac.built !== null) drawChurchyard(wd, fac);
    else if (fac.built !== null) drawCraft(fac, x, fac.kind.startsWith('bridge') ? y + 5 : y + 13);
    else {
      const g = church ? churchStakes(x, y, fac, K) : stakes(x, y, fac, K);
      g.zIndex = church ? y + CHURCH.line : y + 6;
      L.objects.addChild(g);
    }
  }
}
