// @sys page/overlays: the map's overlays (VB-1496): their registry and the one shown at a time, chosen by key or by the new interface's
//   lens corner (page/ui2modes)
// ---- the overlays' registry ----
// An overlay is drawn over the map and has a key panel. Each registers here, from its own file before page/input:
// registerOverlay({id, name, key, icon, group, set(on), refresh(), reset(), layer, keyEl}). `set` shows or hides its layer and draws it;
// `refresh` is called every frame, on or off (off, it only drops its dirty marks); `reset` is called for a new world; `keyEl` is its key
// panel, shown only while it is on; `layer` its drawing's container (the browser check holds that one alone is seen); `key` is its
// letter, or none for the next free digit.
// `keeps`: never let go of (chooseOverlay); `release`: what is let go of then, where not all that `reset` drops.
// The old map bar's list of them went with the old interface (Kim, 7 Dec 2026). The hex grid and the regions are not overlays: they are
// keys of their own (G, R; page/input). The digits 1 to 5 choose a speed and 0 shows none, so an overlay's digit is 6 to 9; past
// those, the free letters under them, Y, U and I, are handed out in turn (VB-1499).
const OVERLAYS = [],
  OVERLAY_DIGITS = '6789yui';
const OVERLAY_KEPT = 20e3; // ms
let overlayOn = null,
  overlayTimer = 0,
  overlayPast = null; // the one put away last, kept as drawn
function registerOverlay(o) {
  if (OVERLAYS.some((p) => p.id === o.id || (o.key && p.key === o.key)))
    throw new Error(`overlay ${o.id}: its id or key is taken`);
  if (!o.key) o.key = [...OVERLAY_DIGITS].find((k) => !OVERLAYS.some((p) => p.key === k)) || '';
  OVERLAYS.push(o);
}
const letGo = (o) => {
  if (!o.keeps) (o.release || o.reset)();
};
// Show the overlay `id`, the one shown before put away; the one shown again, or null, puts it away and shows none.
// The one put away last is kept as drawn for OVERLAY_KEPT, as it is often shown again at once. The one before it is let go of, and drawn
// anew when it is next shown: kept, each took 5 to 30 MB, and a look through all of them 180 MB (1 Jan 2027). One that `keeps` holds
// little, and would be slow to draw anew or lose a choice of the player's.
function chooseOverlay(id) {
  const o = OVERLAYS.find((p) => p.id === id) || null,
    was = overlayOn;
  if (was) {
    overlayOn = null;
    was.set(false);
    was.keyEl.hidden = true;
    const past = overlayPast;
    overlayPast = was;
    if (past && past !== was && past !== o) letGo(past);
    clearTimeout(overlayTimer);
    overlayTimer = setTimeout(() => {
      perfOutside('an overlay let go of');
      if (overlayPast && overlayPast !== overlayOn) letGo(overlayPast);
      overlayPast = null;
    }, OVERLAY_KEPT);
  }
  if (o && o !== was) {
    overlayOn = o;
    o.keyEl.hidden = false;
    o.set(true);
  }
}
// [ and ]: the overlay before or after the one on; with none on, the last or the first.
function stepOverlay(by) {
  const n = OVERLAYS.length,
    i = overlayOn ? OVERLAYS.indexOf(overlayOn) : by > 0 ? -1 : n;
  if (n) chooseOverlay(OVERLAYS[(i + by + n) % n].id);
}
// The overlays' keys, for page/input: an overlay's letter or digit, 0 for none, [ and ] for the one before and after.
function overlayShortcut(k) {
  if (k === '0') return () => chooseOverlay(null);
  if (k === '[' || k === ']') return () => stepOverlay(k === '[' ? -1 : 1);
  const o = OVERLAYS.find((p) => p.key === k);
  return o ? () => chooseOverlay(o.id) : null;
}
// A long drawing of an overlay's, done in steps (a generator's) of SLOW_MS a frame while it is shown: start(steps), run() from its refresh,
// stop() when the world goes. What is painted shows at once, the rest as it comes. At the first tap the whole of it held a phone for up to
// 1.6 s (Kim's report, 1 Jan 2027).
const SLOW_MS = 10;
function slowly() {
  let steps = null;
  return {
    start: (/** @type {Generator} */ g) => void (steps = g),
    stop: () => void (steps = null),
    run() {
      const t0 = performance.now();
      while (steps && performance.now() - t0 < SLOW_MS) if (steps.next().done) steps = null;
    },
  };
}
// Where an overlay writes: a container over the houses and the trees, under the places' names, seen while the overlay's own `layer` is. Its
// tints stay in `layer`, under them (Kim, 23 Dec 2026: numbers were hidden behind the houses).
const overTexts = new Map();
function overText(layer) {
  let c = overTexts.get(layer);
  if (!c) {
    overTexts.set(layer, (c = new PIXI.Container()));
    c.visible = layer.visible;
    L.overtext.addChild(c);
  }
  return c;
}
// Whole tiles shaded over the map, each in one of `colours`, as one mesh: a corner is 16 bytes. The same tiles as a PIXI.Graphics took
// about 7 KB each, 100 MB for a medium map's land (House sites, 31 Dec 2026), and 30 to 60 ms in the frame that first drew them.
// paint(colours, alpha): at most SHADE_COLOURS colours, `alpha` one for them all or one each; lay(band): band[i] is tile i's colour by its
// place in `colours`, any other number (255, -1) for none; it returns how many tiles have each colour.
const SHADE_COLOURS = 1024;
/** @param {number[]} colours @param {number | number[]} alpha */
function hexShade(colours, alpha) {
  const c = makeCanvas(SHADE_COLOURS, 1),
    g = c.getContext('2d'),
    empty = () =>
      new PIXI.MeshGeometry({
        positions: new Float32Array(6),
        uvs: new Float32Array(6),
        indices: new Uint32Array([0, 1, 2]),
      });
  let n = 0;
  /** @param {number[]} colours @param {number | number[]} alpha */
  const fill = (colours, alpha) => {
    n = colours.length;
    g.clearRect(0, 0, SHADE_COLOURS, 1);
    colours.forEach((x, k) => {
      g.globalAlpha = typeof alpha === 'number' ? alpha : alpha[k];
      g.fillStyle = hex6(x);
      g.fillRect(k, 0, 1, 1);
    });
  };
  fill(colours, alpha);
  const texture = texFrom(c, { scaleMode: 'nearest' }),
    mesh = new PIXI.Mesh({ geometry: empty(), texture });
  const put = (geometry) => {
    const was = mesh.geometry;
    mesh.geometry = geometry;
    was.destroy(true);
  };
  return {
    mesh,
    clear: () => put(empty()),
    /** @param {number[]} colours @param {number | number[]} alpha */
    paint(colours, alpha) {
      fill(colours, alpha);
      texture.source.update();
    },
    /** @param {ArrayLike<number>} band */
    lay(band) {
      const seen = new Array(n).fill(0);
      let m = 0;
      for (let i = 0; i < w.N; i++) if (band[i] >= 0 && band[i] < n) (m++, seen[band[i]]++);
      if (!m) {
        put(empty());
        return seen;
      }
      const at = new Float32Array(12 * m),
        uv = new Float32Array(12 * m),
        tri = new Uint32Array(12 * m),
        hex = hexPoly(0).map((x, k) => x - (k % 2 ? w.hy[0] : w.hx[0])); // a tile's corners about its middle
      let v = 0,
        t = 0;
      for (let i = 0; i < w.N; i++) {
        if (!(band[i] >= 0 && band[i] < n)) continue;
        const u = (band[i] + 0.5) / SHADE_COLOURS;
        for (let k = 0; k < 12; k += 2) {
          at[2 * v + k] = w.hx[i] + hex[k];
          at[2 * v + k + 1] = w.hy[i] + hex[k + 1];
          uv[2 * v + k] = u;
          uv[2 * v + k + 1] = 0.5;
        }
        for (let k = 1; k < 5; k++) ((tri[t++] = v), (tri[t++] = v + k), (tri[t++] = v + k + 1));
        v += 6;
      }
      put(new PIXI.MeshGeometry({ positions: at, uvs: uv, indices: tri }));
      return seen;
    },
  };
}
// Round marks over the whole map, dots and round-ended lines in one colour, as one mesh: quads of a picture of a disc, two to three a mark.
// A thousand arrows as a PIXI.Graphics took 80 to 140 ms in the frame that first drew them (1 Jan 2027).
// clear(), then dot(x, y, radius) and line(x0, y0, x1, y1, width) for each, then lay().
const MARK_PX = 64; // the disc's picture, across
/** @param {number} colour @param {number} alpha */
function markMesh(colour, alpha) {
  const c = makeCanvas(MARK_PX, MARK_PX),
    g = c.getContext('2d'),
    R = MARK_PX / 2;
  g.fillStyle = hex6(colour);
  g.arc(R, R, R - 1, 0, 2 * Math.PI);
  g.fill();
  const at = [],
    uv = [],
    mesh = new PIXI.Mesh({
      geometry: new PIXI.MeshGeometry({
        positions: new Float32Array(8),
        uvs: new Float32Array(8),
        indices: new Uint32Array([0, 1, 2]),
      }),
      texture: texFrom(c, { autoGenerateMipmaps: true }),
    });
  mesh.alpha = alpha;
  const lay = () => {
    const n = at.length / 8,
      tri = new Uint32Array(Math.max(3, 6 * n));
    for (let q = 0; q < n; q++) tri.set([4 * q, 4 * q + 1, 4 * q + 2, 4 * q, 4 * q + 2, 4 * q + 3], 6 * q);
    const was = mesh.geometry;
    mesh.geometry = new PIXI.MeshGeometry({
      positions: n ? new Float32Array(at) : new Float32Array(8),
      uvs: n ? new Float32Array(uv) : new Float32Array(8),
      indices: tri,
    });
    was.destroy(true);
    at.length = uv.length = 0;
  };
  return {
    mesh,
    lay,
    clear() {
      at.length = uv.length = 0;
      lay();
    },
    dot(x, y, r) {
      r *= R / (R - 1); // the picture's clear rim
      at.push(x - r, y - r, x + r, y - r, x + r, y + r, x - r, y + r);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    },
    line(x0, y0, x1, y1, width) {
      const r = ((width / 2) * R) / (R - 1),
        long = Math.hypot(x1 - x0, y1 - y0) || 1,
        ax = ((x1 - x0) / long) * r,
        ay = ((y1 - y0) / long) * r;
      // half a disc, its middle drawn out along the line, and its other half
      for (const [xa, ya, ua, xb, yb, ub] of [
        [x0 - ax, y0 - ay, 0, x0, y0, 0.5],
        [x0, y0, 0.5, x1, y1, 0.5],
        [x1, y1, 0.5, x1 + ax, y1 + ay, 1],
      ]) {
        at.push(xa + ay, ya - ax, xb + ay, yb - ax, xb - ay, yb + ax, xa - ay, ya + ax);
        uv.push(ua, 0, ub, 0, ub, 1, ua, 1);
      }
    },
  };
}
// An overlay's own picture let go of, its canvas emptied at once: a phone keeps a dropped canvas's memory until it collects it (page/memory).
function dropPicture(sprite) {
  const c = sprite.texture.source.resource;
  sprite.destroy({ texture: true, textureSource: true });
  c.width = c.height = 0;
}
const refreshOverlays = () => {
  for (const o of OVERLAYS) o.refresh();
  for (const [layer, c] of overTexts) c.visible = layer.visible;
};
const resetOverlays = () => {
  for (const o of OVERLAYS) o.reset();
};
