// @sys page/fieldpart: a field worked in part, drawn over its 49 small hexes (world/nested)
// A field worked in part shows two pictures at once (Kim, 27 Dec 2026): the bare ground, whole, and over it what is sown, on some of its
// small hexes. Which ones they are the game does not say, only how many are sown and how many of those reaped again (sim/fieldwork): they
// are filled, and cut, along the rows, one row after the other. Both pictures are ones every field already has (page/fieldart), so all
// that is made for this is a shape for each stretch of small hexes, shared by the whole map, when first wanted.
let workedShapes = {}; // by its first small hex and the one after its last: the geometry, on a tile of this world's size
// The small hexes of a tile in the order they are worked: [x, y] in tile widths, in the field's own frame (its rows lie along x). A field's
// rows turn by sixths of a circle, and so the small hexes turned with them still lie on the tile's own. Those of the tiles round it which
// reach in under the field's rim are done with the one of its own beside them.
let workedOrder = null;
function orderOfWork() {
  const { FINE } = VB['world/nested'],
    row = FINE.step * 0.9, // a row is about as wide as a small hex
    own = Array.from(FINE.x, (x, s) => ({ s, x, y: FINE.y[s], r: Math.round(FINE.y[s] / row), cells: [] }));
  own.sort((a, b) => a.r - b.r || (a.r % 2 ? b.x - a.x : a.x - b.x));
  const rim = new Map();
  own.forEach((o, k) => {
    o.cells.push([o.x, o.y]);
    for (const p of own) {
      // straight across from a neighbour of the tile's own lies the one on the other side, which may be another tile's
      const dx = o.x - p.x,
        dy = o.y - p.y;
      if (p === o || Math.hypot(dx, dy) > FINE.step * 1.1) continue;
      const x = o.x + dx,
        y = o.y + dy;
      if (!own.some((q) => Math.hypot(q.x - x, q.y - y) < FINE.step * 0.1))
        rim.set(`${Math.round(x * 1000)},${Math.round(y * 1000)}`, [k, x, y]);
    }
  });
  for (const [k, x, y] of rim.values()) own[k].cells.push([x, y]);
  return own.map((o) => o.cells);
}
function workedShape(from, to) {
  const key = from * 50 + to;
  if (workedShapes[key]) return workedShapes[key];
  workedOrder ??= orderOfWork();
  const { FINE } = VB['world/nested'],
    r = (FINE.step * w.HW) / Math.sqrt(3),
    // toward a corner: a twelfth of a turn from the way to a neighbour
    a0 = Math.atan2(FINE.y[1] - FINE.y[0], FINE.x[1] - FINE.x[0]) + Math.PI / 6,
    wide = fieldTex.stubble.width / 2, // the picture's size on the map (page/settlement addField draws it at half)
    high = fieldTex.stubble.height / 2,
    at = [],
    uv = [],
    tri = [],
    corners = new Map(); // one a place: those that touch share it, so no seam shows and there is less to draw
  for (const [cx, cy] of workedOrder.slice(from, to).flat()) {
    const v = [0, 1, 2, 3, 4, 5].map((k) => {
      const x = cx * w.HW + Math.cos(a0 + (k * Math.PI) / 3) * r,
        y = cy * w.HW + Math.sin(a0 + (k * Math.PI) / 3) * r,
        place = `${Math.round(x * 10)},${Math.round(y * 10)}`;
      if (!corners.has(place)) {
        corners.set(place, at.length / 2);
        at.push(x, y);
        uv.push(x / wide + 0.5, y / high + 0.5);
      }
      return corners.get(place);
    });
    for (let k = 1; k < 5; k++) tri.push(v[0], v[k], v[k + 1]);
  }
  const g = new PIXI.MeshGeometry({
    positions: new Float32Array(at),
    uvs: new Float32Array(uv),
    indices: new Uint32Array(tri),
  });
  g.batchMode = 'batch'; // drawn in the same call as the fields round it
  return (workedShapes[key] = g);
}
const PART_Z = 0.5; // zoomed out past this a small hex is under 4 pixels wide: a field shows whole what most of it is
// What a field of holder f (a farm, or a village) shows: [its ground's picture, null] when it is all one thing, else [the ground's, the
// sown part's, the first small hex of that part, the one after its last]. `far`: zoomed out past PART_Z.
function fieldParts(f, fd, far) {
  const F = VB['sim/fieldwork'],
    all = VB['world/nested'].FINE.n,
    look = fieldLook(fd),
    to = F.workedPatches(st, f, fd),
    from = F.reapedPatches(st, f, fd);
  if (!to || (to === all && !from)) return [look, null];
  const open = fd.stage === 'stubble',
    bare = open ? look : fieldLook(fd, 'stooks'),
    sown = open ? fieldLook(fd, 'sown') : look;
  if (far) return [(to - from) * 2 > all ? sown : bare, null];
  return bare === sown || from >= to ? [bare, null] : [bare, sown, from, to];
}
// Field sprite o (page/settlement addField) as its field is now. Asked every frame, and looked into four times a game hour, or when its
// stage, the snow or the zoom gives it another picture; one out of view waits until it comes in. The part is a mesh over the sprite, made
// when there is one, and taken down with it.
function showField(o) {
  if (!o.sp.renderable) {
    if (o.part) o.part.renderable = false;
    return;
  }
  const far = cam.z < PART_Z,
    quarter = Math.floor(st.t * 4),
    stage = o.fd.stage,
    snow = snowShown(o.fd.tile),
    had = o.partAt; // compared one by one: a key written out each frame for every field was memory thrown away
  if (o.part) o.part.renderable = true;
  if (had && had.quarter === quarter && had.far === far && had.stage === stage && had.snow === snow) return;
  o.partAt = { quarter, far, stage, snow };
  const [ground, sown, from, to] = fieldParts(o.holder, o.fd, far),
    key = sown ? `${sown} ${from} ${to}` : '';
  if (ground !== o.stage) {
    o.stage = ground;
    o.sp.texture = fieldTex[ground];
  }
  if (key === o.partKey) return;
  o.partKey = key;
  if (!sown) {
    o.part.destroy();
    o.part = null;
  } else if (o.part) {
    o.part.geometry = workedShape(from, to);
    o.part.texture = fieldTex[sown];
  } else {
    o.part = new PIXI.Mesh({ geometry: workedShape(from, to), texture: fieldTex[sown] });
    o.part.rotation = o.sp.rotation;
    o.part.position.copyFrom(o.sp.position);
    L.fields.addChildAt(o.part, L.fields.getChildIndex(o.sp) + 1);
    o.sp.once('destroyed', () => o.part && !o.part.destroyed && o.part.destroy());
  }
}
// How far across its tile, from the middle and in the field's own frame, the edge of the part done lies on the field of job j, a sowing or
// a reaping: the mean of the small hexes on either side of it. null for other work, a fallow's tilling and a common field. Asked each
// frame for every hand at work, and reckoned as often as the field's picture is.
const edges = new WeakMap(); // a job -> [the quarter hour it was reckoned at, the edge]
function edgeRow(j) {
  if ((j.kind !== 'plow' && j.kind !== 'reap') || !j.farm || j.common || VB['sim/crops'].CROPS[j.field.crop].fallow)
    return null;
  const now = Math.floor(st.t * 4),
    kept = edges.get(j);
  if (kept && kept[0] === now) return kept[1];
  workedOrder ??= orderOfWork();
  const F = VB['sim/fieldwork'],
    n = (j.kind === 'reap' ? F.reapedPatches : F.workedPatches)(st, j.farm, j.field),
    by = workedOrder.slice(Math.max(0, n - 4), n + 4),
    edge = (by.reduce((sum, cells) => sum + cells[0][1], 0) / by.length) * w.HW;
  edges.set(j, [now, edge]);
  return edge;
}
