// @sys page/cards: what is selected and flying the camera to it (the old interface's selection cards went, Kim 10 Dec 2026)
// ======== the selection ========
// What is selected is the page's own state: a pawn (selPawn), a tile (sel), and with a tile, the farm whose house stands on it (selFarm);
// or a village (selVillage), whose green, where it has one, is the tile shown.
let selVillage = -1,
  selFarm = -1;
function flyTo(x, y, z1 = Math.max(cam.z, 1.5)) {
  intro = {
    t: 0,
    d: 1.1,
    x0: cam.x,
    y0: cam.y,
    z0: cam.z,
    x1: x,
    y1: y,
    z1,
    T: levelFor(z1, 1),
    rect: viewRect(LV[levelFor(z1, 1)].size * 0.25, { x, y, z: z1 }),
  };
}
const villageSpot = (v) => (v.center >= 0 ? v.center : st.farmsteads[v.farmsteads[0]].house);
// The key F: bring what is selected to the middle of the view.
function centreSelection() {
  if (!st) return;
  if (selPawn >= 0) {
    const a = st.agents[selPawn],
      f = farmOf(st.pawns[selPawn]);
    if (a && (!a.inside || f)) {
      const [x, y] = Sim.placeOf(st, a); // a walker's place from its leg (VB-473)
      flyTo(a.inside ? w.hx[f.house] : x, a.inside ? w.hy[f.house] : y);
    }
  } else if (selVillage >= 0) {
    const at = villageSpot(st.villages[selVillage]);
    flyTo(w.hx[at], w.hy[at], Math.max(cam.z, 0.9));
  } else if (sel >= 0) flyTo(w.hx[sel], w.hy[sel], Math.max(cam.z, 1.2));
}
// A name on the map under a point of the world, while it shows.
function labelAt(x, y) {
  for (const l of labels)
    if (
      l.t.visible &&
      l.t.alpha > 0.3 &&
      Math.abs(x - l.x) < l.t.width / 2 &&
      (l.below ? y > l.y && y < l.y + l.t.height : y < l.y && y > l.y - l.t.height) // a village's name may lie under its centre
    )
      return l;
  return null;
}

const CHIP_AS = { holder: 'Holds the farm', heir: 'Heir, in the order shown', courting: 'Courting' }; // whom to play's marks (page/choose)
