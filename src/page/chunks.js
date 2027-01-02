// @sys page/chunks: level-of-detail map chunks painted on demand and repainted in place when stale, the hex grid built lazily, and region borders
// ---- level-of-detail chunks ----
// Level 2 covers the map in 6 chunks and is always resident; levels 1 and 0 are painted on demand.
// A chunk whose ground changed is marked stale (VB-1492): it stays on screen, is wanted as if missing, and is swapped for its replacement
// in the frame that finishes it. Dropped at once, it showed the blurry overview through its hole until then. The overview is repainted
// the same way, within the frame budget (VB-1491); painted whole in the frame of the change, one frame could pay for all its chunks.
const chunks = new Map();
let job = null,
  frameNo = 0,
  T = 2,
  pending = 0;
const ckey = (l, cx, cy) => l * 1e6 + cy * 1000 + cx;
const nCols = (l) => Math.ceil(w.W / LV[l].size),
  nRows = (l) => Math.ceil(w.H / LV[l].size);
function rangeIn(l, r) {
  const s = LV[l].size;
  return [
    Math.max(0, Math.floor(r[0] / s)),
    Math.max(0, Math.floor(r[1] / s)),
    Math.min(nCols(l) - 1, Math.floor(r[2] / s)),
    Math.min(nRows(l) - 1, Math.floor(r[3] / s)),
  ];
}
const TH0 = 0.63,
  TH1 = 0.22,
  HY = 1.06;
function levelFor(z, cur) {
  let l = z >= TH0 ? 0 : z >= TH1 ? 1 : 2;
  if (cur === 0 && l !== 0 && z >= TH0 / HY) l = 0;
  if (cur === 1 && l === 0 && z < TH0 * HY) l = 1;
  if (cur === 1 && l === 2 && z >= TH1 / HY) l = 1;
  if (cur === 2 && l === 1 && z < TH1 * HY) l = 2;
  return l;
}
// ---- the paint: each world's colours, light, coast distance and brush texture (draw/paint), one per world (the start screen holds several
// islands, the editor its own), built when first baked. Recolouring is explicit: a tile whose biome changed is recoloured where the page
// learns of it (refreshTrees, the editor's brush), and a world put back whole (the editor's restore, a load) drops its paint. ----
const paints = new WeakMap();
function paintOf(wd) {
  let P = paints.get(wd);
  if (!P) paints.set(wd, (P = VB['draw/paint'].paint(wd)));
  return P;
}
function recolour(wd, tiles) {
  const P = paints.get(wd);
  if (P) for (const t of tiles) VB['draw/paint'].colour(P, wd, t);
}
const dropPaint = (wd) => paints.delete(wd);
// out, if given, gets out.way: the chunk's ways over its fields and meadows, a canvas of their own (draw/paths drawOver), cut to what is
// on it (cutWay), or null; out.trees, its trees, which are then not painted but drawn above the ground (page/treesheet); and
// out.land, the chunk's land with nothing on it and what it was painted by, which it may bring from the last time: then only the tiles
// changed since are painted. It is taken out while the job works on it, so a job dropped half way leaves none.
// A chunk is painted in the season's look its tiles show (seasonLookOf): read when the job starts, the job painted again if a tile turns
// meanwhile (staleChunk).
function* chunkJob(wd, l, cx, cy, canvas, out) {
  const ctx = canvas.getContext('2d'),
    land = (out && out.land) || { img: ctx.createImageData(TEX, TEX), signs: null },
    look = seasonLookOf(wd);
  if (out) out.land = null;
  land.signs = yield* Bake.bakeChunk(wd, paintOf(wd), l, cx, cy, land.img, look, land.signs);
  ctx.putImageData(land.img, 0, 0);
  if (out) out.land = land;
  yield 1;
  Rivers.drawChunk(wd, ctx, LV[l], cx, cy, l === 0, look);
  const roads = l < 2 ? yield* roadsSteps(wd) : undefined; // asked once: where it is not held each asking reads the wear of the whole map
  Paths.drawChunk(wd, ctx, LV[l], cx, cy, l, look, roads); // over the rivers: a road crosses at a ford, on top of the water
  Cliffs.drawChunk(wd, ctx, LV[l], cx, cy, l, decorShare());
  yield 1;
  const box = [...Paths.NO_BOX],
    make = () => (out.whole = makeCanvas(TEX, TEX)); // known to dropJob until it is cut
  const way = out && l < 2 ? Paths.drawOver(wd, LV[l], cx, cy, l, make, look, roads, box) : null;
  yield 1;
  const sprites = SPR || (SPR = landSprites()),
    trees = out ? (out.trees = []) : undefined;
  for (const _ of Bake.decorateSteps(wd, ctx, l, cx, cy, sprites, look, decorShare(), roads, trees)) yield 1;
  if (way) out.way = cutWay(way, LV[l], cx, cy, box);
}
// The ways' canvas of a chunk cut to `box` (draw/paths Box), {canvas, x, y} with its corner's place on the whole in texels, or null where
// nothing was painted: about half of each lay empty (1 Jan 2027). Cut on every WAY_GRID-th texel, so that its smaller copies for a view
// from afar are blended as the whole's were.
const WAY_GRID = 16;
function cutWay(whole, lv, cx, cy, box) {
  const at = (v, c, round) => clamp(WAY_GRID * round(((v - c * lv.size) * lv.scale) / WAY_GRID), 0, TEX),
    x = at(box[0], cx, Math.floor),
    y = at(box[1], cy, Math.floor),
    wide = at(box[2], cx, Math.ceil) - x,
    high = at(box[3], cy, Math.ceil) - y;
  let canvas = null;
  if (wide > 0 && high > 0) {
    canvas = makeCanvas(wide, high);
    canvas.getContext('2d').drawImage(whole, -x, -y);
  }
  whole.width = 0; // let go of at once
  return canvas && { canvas, x, y };
}
// ---- the season on the map (VB-083; draw/season): the land's tint, snow and ice, a tile at a time ----
// The page shows each tile in a look (seasonShown, draw/season's codes) and paints its chunks in it. The looks are worked out again when
// the day or the winter's day changes (seasonKey); the chunks over the tiles whose look changed are marked stale and painted again within
// the frame budget, shown until then, as the tree stages' are (refreshTrees); fields, meadows and roofs take their snow at once. It reads
// st.climate and st.t and writes nothing to the run (Rules for cost 7). A world swapped in starts from summer's look, the look its
// overview was painted in (page/loader paintOverview paints before the swap), unless a look was set for it before its overview was
// painted (seasonBefore): the archipelago editor's start date, so its land does not show green and turn white.
let seasonShown = null,
  seasonFor = null,
  seasonKey = null;
const seasonPre = new WeakMap(); // world -> its tiles' looks (draw/season normalLooks): the look it is painted in before it is on the stage
function seasonBefore(wd, looks) {
  seasonPre.set(wd, looks);
}
const seasonLookOf = (wd) => (wd === w && seasonFor === w ? seasonShown : seasonPre.has(wd) ? seasonPre.get(wd) : null);
// Whether snow lies, as shown, on tile i (fields, meadows and roofs: page/settlement).
const tintShown = (i) => (seasonFor === w && seasonShown ? Season.tintOf(seasonShown[i]) : 0); // summer's before any is shown
const snowShown = (i) => tintShown(i) === Season.TINT.snow;
// What the looks are worked out for: the day, and the last day of the winter whose dates have fallen (or the editor's start date).
function seasonOf(at) {
  const t = at === null ? (st ? st.t : 0) : at,
    cl = at === null && st ? st.climate : null; // drawn-allow: the day fallen keys the redraw only
  return `${Math.floor(t / VB['sim/rules'].DAY)}:${cl ? `${cl.year}.${cl.day}` : at}`;
}
// The world on the stage takes the looks it was painted in; what the day makes of them is still to be worked out.
function seasonOn() {
  seasonFor = w;
  seasonKey = null;
  seasonShown = seasonPre.get(w) || null;
  if (seasonShown) for (const o of roofSprites) roofLook(o);
}
function refreshSeason() {
  if (!w) return;
  // the archipelago editor's world: each tile as a normal winter has it at the start date chosen (page/editor edStartT), placed or not
  const at = edStartT(),
    key = seasonOf(at);
  if (seasonFor === w && seasonKey === key) return;
  if (seasonFor !== w) seasonOn();
  seasonKey = key;
  seasonJob = null;
  const now = at !== null ? Season.normalLooks(w, at) : st && st.w === w ? Season.tileLooks(st) : null;
  if (now) for (const _ of showSeason(now));
}
// The same while the game runs, SEASON_SLICE ms a frame: over the whole map at once it held a phone for up to 211 ms, at midnight and at
// the hour a winter's dates fall. The last looks are shown until the new are whole; a day turned meanwhile begins them again. A world
// just swapped in, and the editor's, are worked out at once.
const SEASON_SLICE = 3;
let seasonJob = null; // {key, steps}
function* seasonSteps() {
  yield* showSeason(yield* Season.looksSteps(st));
}
function seasonRound() {
  if (seasonFor !== w || edStartT() !== null || st.w !== w) return refreshSeason();
  const key = seasonOf(null);
  if (seasonKey === key) return void (seasonJob = null);
  if (!seasonJob || seasonJob.key !== key) seasonJob = { key, steps: seasonSteps() };
  const until = performance.now() + SEASON_SLICE;
  do {
    if (seasonJob.steps.next().done) return void ((seasonKey = key), (seasonJob = null));
  } while (performance.now() < until);
}
// A game's first season, in steps, before its first frame (page/loader warmUp)
function* seasonFirst() {
  if (!st || st.w !== w || edStartT() !== null) return;
  if (seasonFor !== w) seasonOn();
  while (seasonKey !== seasonOf(null)) yield seasonRound();
}
// The looks `now` shown: in steps up to the last, which changes what is shown.
function* showSeason(now) {
  const was = seasonShown,
    stale = new Set(),
    reach = 36 + 2 * w.R;
  let changed = 0;
  for (let i = 0; i < w.N; i++) {
    if (i % 8192 === 8191) yield;
    if ((was ? was[i] : 0) === now[i]) continue;
    if (++changed % 512 === 0) yield;
    for (const l of [0, 1, 2]) {
      const [x0, y0, x1, y1] = rangeIn(l, [w.hx[i] - reach, w.hy[i] - reach, w.hx[i] + reach, w.hy[i] + reach]);
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) stale.add(ckey(l, cx, cy));
    }
  }
  if (!changed) return;
  seasonShown = now;
  for (const k of stale) {
    staleChunk(k);
    const o = Math.floor(k / 1e6) === 2 && overOf(k % 1000, Math.floor((k % 1e6) / 1000));
    if (o) o.stale = true;
  }
  for (const o of roofSprites) roofLook(o);
}
// A building whose roof takes snow (page/settlement drawFarm): kept, and shown in the snow of its band now.
function roofSprite(sp, tile) {
  const o = { sp, base: sp.texture, tile };
  roofSprites.push(o);
  roofLook(o);
  return o;
}
// The roof's building changed to texture `base`, in the snow of its band as before.
function roofBase(o, base) {
  o.base = base;
  roofLook(o);
}
function roofLook(o) {
  const t = (snowShown(o.tile) && snowLook(o.base)) || o.base;
  if (o.sp.texture !== t) o.sp.texture = t;
}
function addChunk(l, cx, cy, canvas, way, land = null, trees = []) {
  const s = LV[l].size,
    mk = (c, layer, x = 0, y = 0) => {
      const sp = new PIXI.Sprite(texFrom(c, { autoGenerateMipmaps: true, mipmapFilter: 'linear' }));
      sp.position.set(cx * s + (x * s) / TEX, cy * s + (y * s) / TEX);
      sp.scale.set(s / TEX);
      sp.visible = false;
      layer.addChild(sp);
      return sp;
    };
  // way: the chunk's ways over fields and meadows, drawn above them (L.ways), shown and hidden with the chunk
  chunks.set(ckey(l, cx, cy), {
    l,
    cx,
    cy,
    spr: mk(canvas, lodLayer[l]),
    way: way ? mk(way.canvas, L.ways, way.x, way.y) : null,
    trees: trees.length ? treeMesh(trees, cy * 1000 + cx) : null, // above the fields and the ways (L.trees)
    canvas,
    land, // its land alone, to be painted on from (chunkJob)
    seen: frameNo,
    gone: false, // the graphics card let go of a picture emptied here (emptyShown)
  });
}
// An area's picture that the graphics card has is not read again: its canvas, 1 MB, is emptied, so that it is held once (on a phone the card
// shares the page's memory). The overview's stay, as a world set aside comes back with them. Where the card's copy goes too, as Pixi lets
// go of one not shown for a minute or the browser takes the card away, the area is dropped, and painted again when it is wanted.
let cardFrom = -1; // the last frame whose pictures may not be on the card: none is emptied up to it
function emptyShown() {
  if (frameNo <= cardFrom || /** @type {any} */ (app.renderer).gl?.isContextLost()) return;
  const held = /** @type {any} */ (app.renderer).texture?.managedTextures || [];
  for (const ch of chunks.values()) {
    if (ch.l === 2 || !ch.spr.visible) continue;
    for (const sp of [ch.spr, ch.way]) {
      const source = sp && sp.texture.source;
      if (!source?.resource?.width || !held.includes(source)) continue;
      source.resource.width = 0;
      source.once('unload', () => (ch.gone = true));
    }
  }
}
app.canvas.addEventListener('webglcontextlost', () => {
  cardFrom = Infinity;
  for (const [k, ch] of chunks) if (ch.l < 2) dropChunk(k);
});
// the next frame draws with the card again, and puts on it what was painted meanwhile
app.canvas.addEventListener('webglcontextrestored', () => (cardFrom = frameNo + 1));
const fresh = (k) => {
  const ch = chunks.get(k);
  return !!ch && !ch.stale;
};
// a job already painting the chunk read the ground before this change: its result is shown, and painted once more (job.again)
function staleChunk(k) {
  const ch = chunks.get(k);
  if (ch) ch.stale = true;
  if (job && job.k === k) job.again = true;
}
// The close levels painted again, as the player chose more or fewer decorations (page/options); the overview shows none.
function redecorate() {
  for (const k of chunks.keys()) if (k < 2e6) staleChunk(k);
  if (job && job.l < 2) job.again = true;
}
function dropChunk(k) {
  const ch = chunks.get(k);
  if (!ch) return;
  for (const sp of [ch.spr, ch.way]) {
    if (!sp) continue;
    const canvas = sp.texture.source.resource;
    sp.destroy({ texture: true, textureSource: true });
    if (canvas && ch.l < 2) canvas.width = 0; // the overview's is kept with its world (overOf)
  }
  if (ch.trees) ch.trees.destroy();
  chunks.delete(k);
}
// The job under way given up, or none. A canvas is emptied by hand wherever one is let go: each is 1 MB, areas are painted again all the
// time, and Safari may not collect them for long (101 MB of pictures on Kim's iPhone, 1 Jan 2027, where some 40 were in use).
function dropJob() {
  if (job) for (const c of [job.canvas, job.out.whole, job.out.way && job.out.way.canvas]) if (c) c.width = 0;
  job = null;
}
// A phone's page left for another app: every chunk's land kept to paint on from, and the chunks out of sight, are let go, so that the
// phone is less likely to throw the page away and load it anew on return (Kim, 30 Dec 2026). What is in sight stays, so nothing is
// seen to change on return; the rest is painted again when it is looked at.
function restPictures() {
  dropJob();
  for (const [k, ch] of chunks) {
    ch.land = null;
    if (ch.l === 2 || ch.spr.visible) continue;
    dropChunk(k);
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && coarse && !building) restPictures();
});
// The picture of the screen with its samples, some 42 MB on Kim's iPhone, is let go too while the page is left: the canvas is made one
// pixel, which Pixi is not told, as it draws nothing meanwhile. It is made whole and drawn before the return is shown, at the screen's
// size of then, as the phone may have been turned.
let screenKept = null; // the canvas' size when the page was left, [width, height]
function screenRest() {
  const c = app.canvas,
    hidden = document.visibilityState === 'hidden';
  if (hidden && coarse && !screenKept) {
    screenKept = [c.width, c.height];
    c.width = c.height = 1;
  } else if (!hidden && screenKept) {
    if (c.width === 1) [c.width, c.height] = screenKept; // else Pixi has given it the turned phone's size
    screenKept = null;
    app.resize();
  }
}
document.addEventListener('visibilitychange', screenRest);
window.addEventListener('pageshow', screenRest); // a page kept whole and come back to
// Repaint what the simulation changed on the map: tiles whose tree density stage changed or whose biome changed, recoloured first.
// The chunks over them are marked stale and painted again within the frame budget, shown until then: levels 0 and 1 where they are
// wanted, the always-resident overview (level 2) wherever the view is.
function refreshTrees() {
  recolour(w, st.biomeDirty);
  repaintTiles([...st.treeDirty, ...st.biomeDirty], st.biomeDirty); // a new field's too: a tree beside it now reaches over it
  st.treeDirty.clear();
  st.biomeDirty.clear();
}
// near: tiles whose close levels are painted again; far: tiles whose colour on the overview changed (the editor repaints its own).
function repaintTiles(near, far) {
  const reach = 36 + 2 * w.R;
  const overChunks = (tile, l) => {
    const [x0, y0, x1, y1] = rangeIn(l, [
      w.hx[tile] - reach,
      w.hy[tile] - reach,
      w.hx[tile] + reach,
      w.hy[tile] + reach,
    ]);
    const out = [];
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) out.push([cx, cy]);
    return out;
  };
  for (const tile of near)
    for (const l of [0, 1]) for (const [cx, cy] of overChunks(tile, l)) staleChunk(ckey(l, cx, cy));
  for (const tile of far)
    for (const [cx, cy] of overChunks(tile, 2)) {
      staleChunk(ckey(2, cx, cy));
      const o = overOf(cx, cy);
      if (o) o.stale = true;
    }
}
// The world's painted overview (stagePainted.over, page/loader): the picture a world set aside comes back with.
// A repaint puts its canvas there when done; one left stale when the world is swapped out is marked stale again when it comes back.
const overOf = (cx, cy) => stagePainted && stagePainted.over.find((o) => o.cx === cx && o.cy === cy);
// Repaint the roads that changed since they were last painted (draw/roads network: the wear, a house, a gate): the close levels over
// them are marked stale and painted again on demand, within the frame budget, and shown until then; the overview shows no roads. Asked
// when a tile's stage changed (sim/paths) and once a game hour.
// While the game plays, at most every ROADS_MS of the player's time: at 10x a game hour passes 5 times a second. The network is held
// meanwhile (draw/roads hold), and worked out anew ROADS_SLICE ms a frame: whole, it stops a phone for a quarter of a second.
const ROADS_MS = 1000,
  ROADS_SLICE = 4;
let roadsShown = null,
  roadsFor = null,
  roadsAt = 0,
  roadsDue = false,
  roadsJob = null; // the network being worked out, {wd, steps}, or none
// A world's network for a chunk being painted, a step of the paint's budget at a time.
function* roadsSteps(wd) {
  for (const steps = Roads.networkSteps(wd); ;) {
    const r = steps.next();
    if (r.done) return r.value;
    yield 1;
  }
}
function roadsRound(asked) {
  Roads.hold(w, !edLensOn());
  roadsDue = roadsDue || asked;
  if (roadsJob && roadsJob.wd !== w) roadsJob = null;
  if (!roadsJob && roadsDue && (speed === 0 || roadsFor !== w || performance.now() - roadsAt >= ROADS_MS)) {
    roadsDue = false;
    roadsAt = performance.now();
    st.pathDirty.clear();
    roadsJob = { wd: w, steps: Roads.networkSteps(w, true) };
  }
  if (!roadsJob) return;
  const until = performance.now() + ROADS_SLICE;
  do {
    const r = roadsJob.steps.next();
    if (r.done) return void ((roadsJob = null), showRoads(r.value));
  } while (performance.now() < until);
}
function showRoads(now) {
  const was = roadsShown;
  roadsShown = now;
  if (roadsFor === w) repaintTiles(Roads.changed(was, now), []);
  roadsFor = w;
}
function wantedList() {
  const out = [],
    seen = new Set();
  const add = (l, rect, bias) => {
    if (l > 1) return;
    const [a, b, c, d] = rangeIn(l, rect),
      mx = (rect[0] + rect[2]) / 2,
      my = (rect[1] + rect[3]) / 2,
      s = LV[l].size;
    for (let cy = b; cy <= d; cy++)
      for (let cx = a; cx <= c; cx++) {
        const k = ckey(l, cx, cy);
        if (fresh(k) || seen.has(k)) continue;
        seen.add(k);
        out.push({ l, cx, cy, k, d: Math.hypot((cx + 0.5) * s - mx, (cy + 0.5) * s - my) + bias });
      }
  };
  // a stale overview chunk, wherever it lies: it is under every hole of the close levels, and the picture a world set aside keeps. First
  // when the overview is what is seen; after the close levels when it lies hidden under them.
  const top = !intro && T === 2,
    v = viewRect(0),
    s2 = LV[2].size;
  for (let cy = 0; cy < nRows(2); cy++)
    for (let cx = 0; cx < nCols(2); cx++) {
      const k = ckey(2, cx, cy);
      if (fresh(k) || !chunks.has(k)) continue;
      const d = Math.hypot((cx + 0.5) * s2 - (v[0] + v[2]) / 2, (cy + 0.5) * s2 - (v[1] + v[3]) / 2);
      out.push({ l: 2, cx, cy, k, d: d + (top ? 0 : 2e7) });
    }
  if (intro) {
    // during the opening glide, paint the destination: a few mid-level chunks first as a fallback, then full detail
    if (intro.T === 0) add(1, intro.rect, 0);
    add(intro.T, intro.rect, 1e7);
  } else {
    add(T, viewRect(LV[T].size * 0.25), 0);
    // once the close view is done, paint the mid level under it too, so zooming out is instant
    if (T === 0) add(1, viewRect(0), 1e7);
  }
  out.sort((p, q) => p.d - q.d);
  return out;
}
// `smooth`: the picture moves, so a frame gives the paint little; what is painted again is shown as it was meanwhile
function schedule(budget, smooth = false) {
  const want = wantedList();
  // the areas left that show no detail yet: a stale chunk is repainted, but shown meanwhile
  pending = want.filter((q) => !chunks.has(q.k)).length + (job && !chunks.has(job.k) ? 1 : 0);
  if (job && !want.some((q) => q.k === job.k) && job.rows < 0.5) dropJob(); // panned away: drop half-done work
  const t0 = performance.now();
  while (performance.now() - t0 < budget) {
    if (!job) {
      while (want.length && fresh(want[0].k)) want.shift();
      const nx = want.shift();
      if (!nx) break;
      const canvas = makeCanvas(TEX, TEX);
      const old = chunks.get(nx.k),
        out = { way: null, whole: null, trees: [], land: old ? old.land : null }; // the overview has no ways over its fields, as page/loader paints it
      if (old) old.land = null;
      job = { ...nx, canvas, out, wd: w, rows: 0, gen: chunkJob(w, nx.l, nx.cx, nx.cy, canvas, out) };
    }
    const r = job.gen.next();
    if (r.done) {
      if (job.wd === w) {
        dropChunk(job.k); // the stale chunk it replaces, gone in the frame the new one is shown
        addChunk(job.l, job.cx, job.cy, job.canvas, job.out.way, job.out.land, job.out.trees);
        if (job.again) chunks.get(job.k).stale = true;
        const o = job.l === 2 && overOf(job.cx, job.cy);
        if (o) {
          o.canvas.width = 0;
          o.canvas = job.canvas;
          o.stale = !!job.again;
        }
        job = null;
      } else dropJob();
      if (smooth) break; // the picture goes to the graphics card in this frame: one a frame
    } else job.rows = r.value;
  }
}
function visit(l, cx, cy, view) {
  const ch = chunks.get(ckey(l, cx, cy));
  if (ch) ch.seen = frameNo;
  if (l === T) {
    if (ch) {
      ch.spr.visible = true;
      return true;
    }
    return false;
  }
  const s = LV[l].size;
  const r = [
    Math.max(view[0], cx * s),
    Math.max(view[1], cy * s),
    Math.min(view[2], (cx + 1) * s - 0.01),
    Math.min(view[3], (cy + 1) * s - 0.01),
  ];
  const [a, b, c, d] = rangeIn(l - 1, r);
  let all = true;
  for (let y = b; y <= d; y++) for (let x = a; x <= c; x++) if (!visit(l - 1, x, y, view)) all = false;
  if (!all && ch) ch.spr.visible = true;
  return all || !!ch;
}
// Whether the middle area round a close one is shown too, as it is until all its close ones are painted: its trees then stand for theirs, as
// the same trees drawn twice would have shadows twice as dark.
function underShown(ch) {
  const of = LV[1].size / LV[0].size,
    up = ch.l === 0 && chunks.get(ckey(1, Math.floor(ch.cx / of), Math.floor(ch.cy / of)));
  return !!up && up.spr.visible;
}
const LAND_KEPT = coarse ? 120 : 600; // frames an area's land is kept to paint on from after it was last in view
function display() {
  emptyShown(); // what the last frame drew
  for (const [k, ch] of chunks) {
    if (ch.gone) dropChunk(k);
    ch.spr.visible = false;
    if (frameNo - ch.seen > LAND_KEPT) ch.land = null;
  }
  const view = viewRect(0),
    [a, b, c, d] = rangeIn(2, view);
  for (let cy = b; cy <= d; cy++) for (let cx = a; cx <= c; cx++) visit(2, cx, cy, view);
  for (const ch of chunks.values()) {
    if (ch.way) ch.way.visible = ch.spr.visible;
    if (ch.trees) ch.trees.visible = ch.spr.visible && !underShown(ch);
  }
  // keep memory bounded: evict the least recently seen chunks of levels 0 and 1. A phone keeps few out of view: each is some 2 MB with
  // its ways, and they were 40 MB of the 311 on Kim's iPhone (2 Jan 2027)
  for (const l of [0, 1]) {
    const [a2, b2, c2, d2] = rangeIn(l, viewRect(LV[l].size * 0.25));
    const near = (c2 - a2 + 1) * (d2 - b2 + 1),
      cap = coarse ? Math.ceil(near * 1.25) + 2 : Math.ceil(near * 1.6) + 8;
    const list = [...chunks.values()].filter((ch) => ch.l === l);
    if (list.length <= cap) continue;
    list.sort((p, q) => p.seen - q.seen);
    for (let k = 0; k < list.length - cap; k++) if (list[k].seen < frameNo) dropChunk(ckey(l, list[k].cx, list[k].cy));
  }
}

// ---- grid, built lazily in pieces of one level-1 chunk each ----
const gridPieces = new Map();
function gridPiece(cx, cy) {
  const k = cy * 1000 + cx;
  let g = gridPieces.get(k);
  if (g) return g;
  g = new PIXI.Graphics();
  const s = LV[1].size,
    R = w.R,
    vx = [],
    vy = [];
  for (let j = 0; j < 6; j++) {
    const a = (Math.PI / 180) * (30 + 60 * j);
    vx.push(Math.cos(a) * R);
    vy.push(Math.sin(a) * R);
  }
  const r0 = Math.max(0, Math.floor((cy * s - R) / (1.5 * R))),
    r1 = Math.min(w.ROWS - 1, Math.ceil(((cy + 1) * s - R) / (1.5 * R)));
  // The lines fade out over the last FADE rings of tiles toward the map's edge, as the sea goes on past it (page/setup clampCam).
  const FADE = 5,
    ring = (x, y) => Math.min(FADE, Math.floor(Math.max(0, Grid.inside(w, x, y)) / (1.5 * R)));
  for (let f = 1; f <= FADE; f++) {
    let any = false;
    for (let row = r0; row <= r1; row++)
      for (let col = 0; col < w.COLS; col++) {
        const i = Grid.tileOn(w, col, row),
          x = w.hx[i],
          y = w.hy[i];
        if (x < cx * s || x >= (cx + 1) * s || y < cy * s || y >= (cy + 1) * s || ring(x, y) !== f) continue;
        const fine = VB['coast/paint'].outline(w, i); // the finer coast's trial (src/coast)
        if (fine) for (const [x1, y1, x2, y2] of fine) g.moveTo(x1, y1).lineTo(x2, y2);
        else
          g.moveTo(x + vx[2], y + vy[2])
            .lineTo(x + vx[3], y + vy[3])
            .lineTo(x + vx[4], y + vy[4])
            .lineTo(x + vx[5], y + vy[5]);
        any = true;
      }
    if (any) g.stroke({ width: 1, color: 0x0a2830, alpha: (0.22 * f) / FADE, pixelLine: true });
  }
  L.grid.addChild(g);
  gridPieces.set(k, g);
  return g;
}
let gridOn = true;
function updateGrid() {
  const a = gridOn ? clamp((w.HW * cam.z - 18) / 22, 0, 1) : 0;
  L.grid.visible = a > 0.01;
  if (!L.grid.visible) return;
  L.grid.alpha = a;
  for (const g of gridPieces.values()) g.visible = false;
  const [a1, b1, c1, d1] = rangeIn(1, viewRect(0));
  for (let cy = b1; cy <= d1; cy++) for (let cx = a1; cx <= c1; cx++) gridPiece(cx, cy).visible = true;
}

// ---- region borders: tile edges between different regions, where at least one side is land ----
function buildRegions(wd) {
  const g = new PIXI.Graphics(),
    R = wd.R,
    NA = [0, -60, -120];
  for (let i = 0; i < wd.N; i++)
    for (let d = 0; d < 3; d++) {
      const j = wd.nb[i * 6 + d];
      if (j < 0 || wd.region[i] === wd.region[j] || (wd.water[i] && wd.water[j])) continue;
      const a0 = ((NA[d] - 30) * Math.PI) / 180,
        a1 = ((NA[d] + 30) * Math.PI) / 180;
      g.moveTo(wd.hx[i] + Math.cos(a0) * R, wd.hy[i] + Math.sin(a0) * R).lineTo(
        wd.hx[i] + Math.cos(a1) * R,
        wd.hy[i] + Math.sin(a1) * R,
      );
    }
  g.stroke({ width: 1, color: 0xfff1d0, alpha: 0.75, pixelLine: true });
  return g;
}
