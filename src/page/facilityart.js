// @sys page/facilityart: the facilities drawn on the map (VB-361): one being built, one standing, by its kind until each has its art
// the facilities (VB-361; sim/facilities): one being built is a plot of stakes, a stake a stage (the raised ones filled); one built a
// marker by its kind, until each has its art: a gabled block tinted by the kind's name, faded as it wears. A farm's outbuildings have
// their own art and their own places in the yard (page/settlement drawFarm), so they are not drawn here.
const YARD_ART = { barn: 'barn', byre: 'byre', storehouse: 'harbre' }; // an outbuilding's kind to its key in YARD
function stakes(g, x, y, fac, K) {
  const n = Math.max(4, K.stages.length);
  g.poly([x - 9, y - 2, x + 9, y - 2, x + 9, y + 7, x - 9, y + 7]).stroke({ width: 0.5, color: INK, alpha: 0.5 });
  for (let k = 0; k < n; k++) {
    const sx = x - 9 + (18 * k) / (n - 1),
      raised = k < fac.stage;
    g.rect(sx - 0.6, y - 5, 1.2, 6).fill({ color: raised ? 0x7a5636 : 0xb89a72 });
    g.rect(sx - 0.6, y + 4, 1.2, 6).fill({ color: raised ? 0x7a5636 : 0xb89a72 });
  }
}
// The outbuildings farm f has half built, each a plot of stakes where it will stand: drawn with the farm, so gone when it stands.
function drawYardStakes(wd, f) {
  const R = VB['sim/facilityrecords'];
  for (const kind in YARD_ART) {
    const fac = R.ofFarm(st, f, kind);
    if (!fac || fac.built !== null) continue;
    const [dx, dy] = YARD[YARD_ART[kind]],
      x = wd.hx[f.house] + dx,
      y = wd.hy[f.house] + dy,
      g = new PIXI.Graphics();
    stakes(g, x, y - 7, fac, R.FACILITY[kind]); // the plot's front on the foot of the building to come
    g.zIndex = y;
    L.objects.addChild(g);
  }
}
function drawFacilities(wd) {
  const Fac = VB['sim/facilities'];
  for (const fac of st.facilities || []) {
    const K = VB['sim/facilityrecords'].FACILITY[fac.kind];
    if (!K || K.unseen || YARD_ART[fac.kind]) continue; // a kind drawn by its own art (a farm's well: the map's source)
    const x = wd.hx[fac.tile],
      y = wd.hy[fac.tile],
      g = new PIXI.Graphics();
    if (fac.built === null) {
      stakes(g, x, y, fac, K);
    } else {
      let h = 0;
      for (const ch of fac.kind) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      const tint = [0x8a6a4a, 0x6a7a5a, 0x7a6a8a, 0x8a5a4a, 0x5a6a7a][h % 5];
      g.poly([x - 7, y + 6, x - 7, y - 1, x, y - 7, x + 7, y - 1, x + 7, y + 6])
        .fill({ color: tint })
        .stroke({ width: 0.7, color: INK });
      g.alpha = 0.55 + 0.45 * Fac.conditionOf(st, fac);
    }
    g.zIndex = y + 6;
    L.objects.addChild(g);
  }
}
