// @sys page/tileinfo: what the pointer is over on the map (the old interface's tile card went, Kim 10 Dec 2026)
let tileWhere = ''; // the selected tile's column, row and region, for Debug (page/drawer)
function whereOf(i) {
  const col = Grid.colOf(w, i),
    row = Grid.rowOf(w, i),
    rg = w.regions[w.region[i]];
  return rg.label ? `Tile ${col}, ${row} in region ${rg.label}` : `Tile ${col}, ${row}, open water`;
}
// A small swatch of a colour, for the editor's brushes (page/editor).
const swatch = (colour, mark = 'rock') =>
  `<i class="swatch ${mark}" style="background:${hex6(colour)}" aria-hidden="true"></i>`;
function pick(sx, sy, inspect = true) {
  if (!w || startOpen() || u2Bare) return; // the start's picture, and the map alone (page/ui2), are only dragged and zoomed
  if (site) {
    if (inspect) siteAt(sx, sy);
    else {
      const t = loc(...toWorld(sx, sy), [0, 0]); // a pointer over the land marks the tile it would read
      if (t !== sel) {
        sel = t;
        hoverDirty = true;
      }
    }
    return;
  } // where to settle takes the map's clicks (page/ui2site)
  if (u2Live() && st && !choose && played() >= 0) {
    if (inspect) mapTap(sx, sy);
    return;
  }

  if (choose) {
    if (inspect) chooseAt(sx, sy);
    return;
  } // whom to play takes the map's clicks (page/choose)
  if (!$('editor').hidden) {
    // the editor: the tile under the pointer is marked; a tap opens what the tile is above it, as a tile's panel in play (page/editor
    // edInfoMarks), and while one is open a tap only closes it (Kim, 15 Dec: another tile first deselects the current one). The open
    // tile holds the mark against the pointer, and the Reach overlay measures from it, as in the game
    const t = loc(...toWorld(sx, sy), [0, 0]);
    if (inspect) {
      edInfo = edInfo >= 0 || t < 0 ? -1 : t;
      selectionPinned = edInfo >= 0;
    } else if (selectionPinned) return;
    if (t !== sel) {
      sel = t;
      selPawn = -1;
      hoverDirty = true;
    }
    return;
  }
  if (!inspect && selectionPinned) return; // a pinned selection holds against the pointer
  if (inspect) selectionPinned = true;
  const [x, y] = toWorld(sx, sy),
    pw = pawnAt(x, y);
  if (pw >= 0) {
    if (inspect || pw !== selPawn) selectPawn(pw, inspect);
    return;
  }
  const i = VB['world/yards'].homeTile(w, loc(x, y, [0, 0])); // a farm's court is its yard (sim/court)
  if (i !== sel || selPawn >= 0) {
    selPawn = -1;
    sel = i;
    tileWhere = i >= 0 ? whereOf(i) : '';
    hoverDirty = true;
  }
}
function drawHover() {
  hoverG.clear();
  if (u2Bare) return;
  // in play the played pawn stays selected (selPawn), and the tile tapped is still marked (Kim, 15 Dec)
  const playing = u2Live() && !!st && !choose && played() >= 0;
  if (sel < 0 || !w || (selPawn >= 0 && !playing)) return;
  const pts = [];
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 180) * (30 + 60 * k);
    pts.push(w.hx[sel] + Math.cos(a) * w.R, w.hy[sel] + Math.sin(a) * w.R);
  }
  // the selected tile's border, bold enough to find at a glance (Kim, 15 Dec): a dark edge under a bright one, a set width on the screen
  hoverG
    .poly(pts)
    .fill({ color: 0xffffff, alpha: 0.16 })
    .stroke({ width: 6 / cam.z, color: 0x1a0c2a, alpha: 0.55, join: 'round' })
    .poly(pts)
    .stroke({ width: 3 / cam.z, color: 0xfff4cc, alpha: 1, join: 'round' });
}
