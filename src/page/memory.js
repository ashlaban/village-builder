// @sys page/memory: what the page holds in memory, counted by itself: a line in the debug drawer, a table in the performance report, and memoryNow()
// ======== memory (Kim, 31 Dec 2026) ========
// Safari tells a page nothing of its memory, so the page adds up what it knows it holds: exact for the pictures and the land, reckoned
// for the screen, the figures on the map and the game's records. The program, the browser's own share and the game's caches outside `st`
// are not in it, so the whole is a floor. It reads the game and writes nothing to it.
const MEM_MB = 1048576,
  MEM_SLOW_MS = 120e3, // the records are counted again this often: they are many, and grow slowly
  MEM_STEP = 500, // records counted between two looks at the clock
  MEM_SLICE = 2; // ms of a frame spent on counting them
const memTexels = (s) => s.pixelWidth * s.pixelHeight * 4 * (s.autoGenerateMipmaps || s.mipLevelCount > 1 ? 4 / 3 : 1);
// The bytes of the arrays of numbers directly on a record.
const memArrays = (o) => total(Object.values(o || {}).map((v) => (ArrayBuffer.isView(v) ? v.byteLength : 0)));
// The pictures: those the page drew, the same on the graphics card, and each area's land kept to paint on from (page/chunks).
function memPictures() {
  const held = /** @type {any} */ (app.renderer).texture?.managedTextures || []; // Pixi's own list of what it put on the card
  let drawn = 0,
    areas = 0, // of them, the areas' that are in use
    land = 0;
  for (const r of canvases) {
    const c = r.deref();
    if (c) drawn += c.width * c.height * 4;
  }
  for (const ch of chunks.values()) {
    if (ch.land) land += ch.land.img.data.length;
    for (const sp of [ch.spr, ch.way]) {
      const c = sp && sp.texture.source.resource;
      if (c) areas += c.width * c.height * 4;
    }
  }
  return { drawn, areas, land, card: total(held.map(memTexels)) };
}
// The records of a game: 16 bytes an object and 8 a field, 32 a pair of a Map or a Set, which is near what browsers take. In steps: a
// grown game has 200,000 and more, which counted at once stopped the game for a moment every two minutes (Kim's report of 2 Jan 2027). The
// game plays on meanwhile, so what is added or dropped as it counts may be in or out.
function* memRecords(root) {
  const seen = new Set([root.w]),
    todo = [root];
  let n = 0,
    bytes = 0;
  const see = (v) => {
    if (v !== null && typeof v === 'object' && !seen.has(v)) {
      seen.add(v);
      todo.push(v);
    }
  };
  while (todo.length) {
    const o = todo.pop();
    if (++n % MEM_STEP === 0) yield;
    if (ArrayBuffer.isView(o)) bytes += o.byteLength;
    else if (o instanceof Map) {
      bytes += 32 + 32 * o.size;
      for (const [k, v] of o) (see(k), see(v));
    } else if (o instanceof Set) {
      bytes += 32 + 32 * o.size;
      for (const v of o) see(v);
    } else {
      const vs = Array.isArray(o) ? o : Object.values(o);
      bytes += 16 + 8 * vs.length;
      for (const v of vs) see(v);
    }
  }
  return { n, bytes };
}
// The figures on the map, each a record of Pixi's with its place and bounds: about 1.3 KB one, and 100 bytes a stroke of a drawn shape (a
// gate, an overlay's lines), measured on a Populous map in Chromium (31 Dec 2026); a mesh (a fence) also its corners, here and on the card.
function memFigures() {
  const seen = new Set(),
    todo = Object.values(L);
  let n = 0,
    strokes = 0,
    corners = 0;
  while (todo.length) {
    const o = todo.pop();
    n++;
    for (const c of o.children) todo.push(c);
    if (o.geometry && o.geometry.buffers) for (const b of o.geometry.buffers) corners += 2 * b.data.byteLength;
    if (!o.context || seen.has(o.context)) continue;
    seen.add(o.context);
    for (const x of o.context.instructions) if (x.data.path) strokes += x.data.path.instructions.length;
  }
  return { figures: n, figureBytes: 1300 * n + 100 * strokes + corners };
}
// The last whole count of the records and the figures, and the one under way.
let memKept = null,
  memUnder = null; // {st, steps}
const memReady = () => !!memKept && memKept.st.deref() === st;
function* memCount() {
  const of = new WeakRef(st),
    records = yield* memRecords(st);
  memKept = { st: of, at: performance.now(), ...records, ...memFigures() };
}
// Each frame (page/frame): a little of the count, begun anew once the last is old or of another game.
function memRound() {
  if (!st || demo || building) return void (memUnder = null);
  const t0 = performance.now();
  if (!memUnder || memUnder.st !== st) {
    if (memReady() && t0 - memKept.at < MEM_SLOW_MS) return;
    memUnder = { st, steps: memCount() };
  }
  while (performance.now() - t0 < MEM_SLICE) if (memUnder.steps.next().done) return void (memUnder = null);
}
// What was counted last; at once only where this game has not been counted yet.
function memCounted() {
  if (!memReady()) for (const _ of memCount());
  return memKept;
}
// The screen: the picture drawn and the one shown, and the depth; where the edges are smoothed (page/setup antialias) four samples a point of
// colour and of depth.
// None while a phone's page is left: its canvas is then one pixel (page/chunks screenRest).
const memSmooth = () => !!(/** @type {any} */ (app.renderer).gl?.getContextAttributes?.()?.antialias);
const memScreen = () =>
  screenKept
    ? 0
    : app.screen.width *
      app.screen.height *
      (app.renderer.resolution || 1) ** 2 *
      4 *
      (memSmooth() ? 2 + 4 + 4 : 2 + 1);
// What is held: {name: [bytes, what, how it is known]}, in the order told.
function memParts() {
  const p = memPictures(),
    g = memCounted();
  return {
    pictures: [
      p.drawn,
      `pictures of the map, buildings and icons, ${memMB(p.areas)} of them the areas painted`,
      'counted',
    ],
    card: [p.card, 'the same pictures on the graphics card', 'counted'],
    repaint: [p.land, 'land kept to repaint areas from', 'counted'],
    screen: [memScreen(), 'the screen', 'reckoned'],
    figures: [g.figureBytes, `houses, people, fences and signs on the map, ${g.figures} figures`, 'reckoned'],
    land: [memArrays(st.w) + memArrays(paintOf(st.w)), 'the land and its colours', 'counted'],
    game: [g.bytes, `the game: people, farms and plans, ${g.n} records`, 'reckoned'],
  };
}
const memMB = (bytes) => Math.round(bytes / MEM_MB);
const memAll = (parts) => total(Object.values(parts).map((x) => x[0]));
// The same in whole MB, {total, parts: {name: MB}}, or null with no game open: cheap enough for every few seconds of play once
// the records are counted, memReady() (the crash report asks for it).
function memoryNow() {
  if (!st) return null;
  const parts = memParts();
  return {
    total: memMB(memAll(parts)),
    parts: Object.fromEntries(Object.entries(parts).map(([k, x]) => [k, memMB(x[0])])),
  };
}
// The debug drawer's line.
function memLine() {
  const parts = memParts(),
    { pictures, card, repaint, screen, figures, land, game } = parts,
    drawn = pictures[0] + card[0] + repaint[0] + screen[0];
  return (
    `At least ${memMB(memAll(parts))} MB of memory: pictures ${memMB(drawn)}, figures on the map ${memMB(figures[0])}, ` +
    `land ${memMB(land[0])}, the game ${memMB(game[0])}.`
  );
}
// The report's part (page/perf).
function memReport() {
  const parts = memParts();
  return (
    'What the page knows it holds. The program, the browser and the caches of the simulation come on top. "Reckoned" is a rule of thumb.\n\n' +
    table(
      ['what', 'MB', 'known by'],
      [...Object.values(parts).map(([b, what, how]) => row(what, memMB(b), how)), row('all', memMB(memAll(parts)), '')],
    )
  );
}
