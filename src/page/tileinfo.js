// @sys page/tileinfo: what the pointer is over on the map (the old interface's tile card went, Kim 10 Dec 2026)
let tileWhere = ''; // the selected tile's column, row and region, for Debug (page/drawer)
function whereOf(i) {
  const col = i % w.COLS,
    row = (i / w.COLS) | 0,
    rg = w.regions[w.region[i]];
  return rg.label ? `Tile ${col}, ${row} in region ${rg.label}` : `Tile ${col}, ${row}, open water`;
}
// A small swatch of a colour, for the editor's brushes (page/editor).
const swatch = (colour, mark = 'rock') =>
  `<i class="swatch ${mark}" style="background:${hex6(colour)}" aria-hidden="true"></i>`;
function pick(sx, sy, inspect = true) {
  if (!w || document.body.classList.contains('ui-hidden') || startOpen()) return; // the start's picture is only dragged and zoomed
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
    // the editor: no cards; the tile under the pointer is only marked
    const [ex, ey] = toWorld(sx, sy),
      t = loc(ex, ey, [0, 0]);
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
  const i = loc(x, y, [0, 0]);
  if (i !== sel || selPawn >= 0) {
    selPawn = -1;
    sel = i;
    tileWhere = i >= 0 ? whereOf(i) : '';
    hoverDirty = true;
  }
}
function drawHover() {
  hoverG.clear();
  if (sel < 0 || !w || selPawn >= 0) return;
  const pts = [];
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 180) * (30 + 60 * k);
    pts.push(w.hx[sel] + Math.cos(a) * w.R, w.hy[sel] + Math.sin(a) * w.R);
  }
  hoverG
    .poly(pts)
    .fill({ color: 0xffffff, alpha: 0.14 })
    .stroke({ width: 2.4 / cam.z, color: 0xffffff, alpha: 0.95 });
}
