// @sys page/treesheet: the trees drawn above the ground: every sprite of a tree painted once on one sheet, an area's trees one mesh of it
// Painted into the ground, a tree had one texel a map unit, a third of that on the middle level: blurred close up, a speck from afar. From
// the sheet it is as sharp as its sprite at any zoom, and an area painted again need not paint its trees (Kim, 2 Jan 2027).
const TREES = Object.freeze({
  wide: 1024,
  gap: 8, // texels clear between two sprites, so that none shows in another's smaller copies
  k: 4, // the shadow's texels a map unit
});
let treeSheet = null; // {texture, wide, high, spots: sprite's key and number -> [u, v, wide, high] in texels}
// The sprites of S (page/stookart landSprites) and the shadow in rows on one canvas.
function paintTreeSheet(S) {
  const { dx, dy, rx, ry, turn, colour } = MarkArt.SHADOW,
    side = rx + 1, // the shadow's picture is a square about its middle
    shadow = makeCanvas(2 * side * TREES.k, 2 * side * TREES.k),
    g = shadow.getContext('2d');
  g.scale(TREES.k, TREES.k);
  g.fillStyle = colour;
  g.beginPath();
  g.ellipse(side, side, rx, ry, turn, 0, 7);
  g.fill();
  /** @type {[string, HTMLCanvasElement][]} */
  const all = [['shadow', shadow]];
  const spots = new Map(),
    { wide, gap } = TREES;
  for (const [key, set] of Object.entries(S)) for (const [v, c] of set.entries()) all.push([key + v, c]);
  let x = gap,
    y = gap,
    row = 0;
  for (const [key, c] of all) {
    if (x + c.width + gap > wide) ((x = gap), (y += row + gap), (row = 0));
    spots.set(key, [x, y, c.width, c.height]);
    x += c.width + gap;
    row = Math.max(row, c.height);
  }
  const high = y + row + gap,
    canvas = makeCanvas(wide, high),
    on = canvas.getContext('2d');
  for (const [key, c] of all) on.drawImage(c, spots.get(key)[0], spots.get(key)[1]);
  shadow.width = 0;
  return { canvas, wide, high, spots, shadow: { dx, dy, side } };
}
// The corners of an area's trees (draw/bake's, sorted by y): all their shadows, then the trees, four corners each.
function treeGeometry(trees, S, sheet) {
  const cast = trees.filter((o) => o.t !== 'shrub'),
    n = cast.length + trees.length,
    positions = new Float32Array(8 * n),
    uvs = new Float32Array(8 * n),
    indices = new Uint32Array(6 * n);
  let i = 0;
  const quad = (key, x, y, wide, high) => {
    const [u, v, a, b] = sheet.spots.get(key),
      [u0, v0, u1, v1] = [u / sheet.wide, v / sheet.high, (u + a) / sheet.wide, (v + b) / sheet.high];
    positions.set([x, y, x + wide, y, x + wide, y + high, x, y + high], 8 * i);
    uvs.set([u0, v0, u1, v0, u1, v1, u0, v1], 8 * i);
    indices.set([4 * i, 4 * i + 1, 4 * i + 2, 4 * i, 4 * i + 2, 4 * i + 3], 6 * i);
    i++;
  };
  const { dx, dy, side } = sheet.shadow;
  for (const o of cast)
    quad('shadow', o.x + dx - side * o.sc, o.y + dy - side * o.sc, 2 * side * o.sc, 2 * side * o.sc);
  for (const o of trees) {
    const at = MarkArt.treeArt(o, S);
    quad(at.key + at.v, at.x, at.y, at.wide, at.high);
  }
  return new PIXI.MeshGeometry({ positions, uvs, indices });
}
// The mesh of an area's trees, hidden until the area is shown. order: its place among the areas', the farther up the map the sooner drawn, so
// that a crown reaching over the area above stands before the trees there.
function treeMesh(trees, order) {
  const S = SPR || (SPR = landSprites());
  if (!treeSheet) {
    treeSheet = paintTreeSheet(S);
    let canvas = treeSheet.canvas;
    const draw = () => {
      const c = canvas || paintTreeSheet(S).canvas;
      canvas = null;
      return c;
    };
    treeSheet.texture = texKept(draw, { autoGenerateMipmaps: true, mipmapFilter: 'linear' });
    L.trees.sortableChildren = true;
  }
  const m = new PIXI.Mesh({ geometry: treeGeometry(trees, S, treeSheet), texture: treeSheet.texture });
  m.zIndex = order;
  m.visible = false;
  m.once('destroyed', () => m.geometry.destroy(true));
  L.trees.addChild(m);
  return m;
}
