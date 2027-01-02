// @sys page/setup: start-up of the page script: the PixiJS app, daylight wash, layers, static textures (waves, clouds), and the camera state
const G = ArchGen,
  Noise = VB['gen/noise'],
  Bake = VB['draw/bake'],
  Pigments = VB['draw/pigments'],
  LV = Bake.LV,
  TEX = Bake.TEX,
  Rivers = VB['draw/rivers'],
  MarkArt = VB['draw/marks'],
  Paths = VB['draw/paths'],
  Roads = VB['draw/roads'],
  Cliffs = VB['draw/cliffs'],
  Season = VB['draw/season'],
  Geo = VB['gen/geology'],
  Strata = VB['world/geology'],
  Biomes = VB['world/biomes'],
  Grid = VB['world/grid'],
  Flow = VB['world/rivers'],
  Water = VB['world/water'],
  Customs = VB['sim/customs'];
const $ = (id) => document.getElementById(id);
const stage = $('stage');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
// Every canvas the page draws on is made here, and known while it lives (page/memory counts them).
let canvases = [],
  canvasSweep = 500;
const makeCanvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  canvases.push(new WeakRef(c));
  if (canvases.length > canvasSweep) {
    canvases = canvases.filter((r) => r.deref());
    canvasSweep = 2 * canvases.length + 500;
  }
  return c;
};

function failed(msg) {
  const p = $('loadText');
  p.textContent = msg;
  p.classList.add('err');
  document.querySelector('.loader .bar').style.display = 'none';
  $('loadShare').textContent = '';
}
// As a home screen app the page is left uncut until it has grown to the whole screen (styles/panels), or for 3 s where it does not; the
// loading screen's chart and the words at its foot, which move as it grows, come into sight then. iOS tells the screen's size as held upright.
if (document.documentElement.classList.contains('app')) {
  const grown = () => {
      if (document.documentElement.classList.contains('grown')) return;
      document.documentElement.classList.add('grown');
      window.scrollTo(0, 0);
    },
    look = () => {
      const { clientWidth: w, clientHeight: h } = stage,
        far = w > h ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
      if (h >= far - 1) grown();
    };
  window.addEventListener('resize', look);
  if (typeof ResizeObserver === 'function') new ResizeObserver(look).observe(stage); // iOS may grow it without a resize
  look();
  setTimeout(grown, 3000);
}
if (!window.PIXI) {
  failed('The rendering library didn’t load. Check your connection and reload the page.');
  return;
}
const app = new PIXI.Application();
try {
  await app.init({
    resizeTo: stage,
    background: '#446c82', // the open sea past the map's edge: SEA[3], the band the map's edge sea settles into (draw/bake bakeWater)
    // smoothed edges take four samples a point, some 35 MB on a phone, whose points are too small to show the difference: nearly all that is
    // drawn is pictures, smooth in themselves (Kim, 2 Jan 2027: less memory)
    antialias: !(coarse && window.devicePixelRatio >= 2),
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    preference: 'webgl',
  });
} catch (e) {
  failed(
    'This browser couldn’t start WebGL, which the map needs. Try another browser or enable hardware acceleration.',
  );
  return;
}
stage.appendChild(app.canvas);
// Daylight: a dark wash over the map that follows Sim.dark: full day, 2 hours of dusk before the dark, night, 2 hours of dawn after it.
const dayLight = document.createElement('div');
dayLight.id = 'dayLight';
dayLight.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:#0a1830;opacity:0';
stage.appendChild(dayLight);
function lightAt(hour, c) {
  const [a, b] = Sim.dark(c),
    len = (b - a + 24) % 24,
    since = (hour - a + 24) % 24; // hours since the dark began
  if (since < len) return 1;
  const dawn = since - len;
  if (dawn < 2) return 1 - dawn / 2;
  const dusk = 24 - since;
  return dusk <= 2 ? 1 - dusk / 2 : 0;
}
const texFrom = (canvas, opts = {}) =>
  new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: canvas, ...opts }) });
// A picture that never changes, held on the graphics card alone (Kim, 2 Jan 2027: phones are short of memory): the page's own canvas is
// emptied as the card has it, and drawn again by `draw`, which must draw the same each time, should the browser take the card away. Pixi
// would let go of one not shown for a minute, and showing it then would wait for the drawing: it does not.
const drawnAgain = new WeakMap(); // the picture's source -> draw
function texKept(draw, opts = {}) {
  const canvas = draw(),
    texture = texFrom(canvas, { resolution: canvas.artK || 1, autoGarbageCollect: false, ...opts });
  drawnAgain.set(texture.source, draw);
  return texture;
}
const cardTextures = /** @type {any} */ (app.renderer).texture,
  sendToCard = cardTextures?.onSourceUpdate;
if (sendToCard)
  cardTextures.onSourceUpdate = function (source) {
    const draw = drawnAgain.get(source);
    if (draw && !source.resource.width) source.resource = draw();
    sendToCard.call(this, source);
    if (draw) source.resource.width = 0;
  };

// ---- layers, bottom to top ----
const world = new PIXI.Container();
app.stage.addChild(world);
const L = {};
for (const k of [
  'water',
  'waves',
  'lod2',
  'lod1',
  'lod0',
  'fields',
  'ways',
  'trees', // page/treesheet
  'fences',
  'ground',
  'reach',
  'nearest',
  'fertility',
  'freshwater',
  'edheight',
  'edtemp',
  'edwarmth',
  'edsoil',
  'edwinter',
  'edwind',
  'edpress',
  'edcurrent',
  'edrain',
  'edmoist',
  'edbasins',
  'biomemap',
  'woodland',
  'wildfood',
  'grazing',
  'yields',
  'sitescore',
  'wear',
  'walks',
  'wanted',
  'land',
  'grid',
  'regions',
  'objects',
  'overtext', // the overlays' numbers and names, over the houses (page/overlays overText)
  'labels',
  'hover',
  'shadows',
  'clouds',
  'isles', // over the clouds: a map of its own (page/ui2isles)
]) {
  L[k] = new PIXI.Container();
  world.addChild(L[k]);
}
const lodLayer = [L.lod0, L.lod1, L.lod2];
L.regions.visible = false;
L.land.visible = false;
L.ground.visible = false;
L.reach.visible = L.nearest.visible = false;
L.fertility.visible = L.freshwater.visible = false;
L.woodland.visible =
  L.wildfood.visible =
  L.biomemap.visible =
  L.edheight.visible =
  L.edbasins.visible =
  L.edwind.visible =
  L.edpress.visible =
  L.edcurrent.visible =
  L.edrain.visible =
  L.edmoist.visible =
  L.edtemp.visible =
  L.edwarmth.visible =
  L.edsoil.visible =
  L.edwinter.visible =
    false;
L.grazing.visible = L.yields.visible = L.sitescore.visible = false;
L.wear.visible = false;
L.walks.visible = false;
L.wanted.visible = false;
L.isles.visible = false;

// ---- static textures ----
let SPR = null; // the trees and shrubs the chunks are decorated with: landSprites (page/farmart), made at the first chunk
// the sea's waves: pale scrolls of one to three curls, strewn over a tile of texture large enough that it is not seen to repeat
function waveCanvas() {
  const S = 1024,
    N = 10, // one scroll at most in each of N by N cells, off its middle
    c = makeCanvas(S, S),
    g = c.getContext('2d'),
    r = Noise.mulberry32(5);
  g.lineCap = 'round';
  g.strokeStyle = 'rgb(236,240,226)';
  g.lineWidth = 1.8;
  for (let k = 0; k < N * N; k++) {
    const x = (((k % N) + r() * 0.8) * S) / N,
      y = ((((k / N) | 0) + 0.1 + r() * 0.8) * S) / N,
      curl = 15 + r() * 7,
      curls = 1 + ((r() * 3) | 0);
    if (r() < 0.12) continue;
    for (const ox of [-S, 0])
      for (const oy of [0, S]) {
        // drawn past the texture's edges too, so that it joins on itself
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        for (let q = 0; q < curls; q++)
          g.quadraticCurveTo(x + ox + (q + 0.5) * curl, y + oy - curl / 2, x + ox + (q + 1) * curl, y + oy);
        g.stroke();
      }
  }
  return c;
}
// A cloud, 400 by 240, painted at CLOUD_K texels a unit: it is all soft edges, so fewer texels look the same.
const CLOUD_K = 0.5;
function cloudCanvas(seed) {
  const c = makeCanvas(400 * CLOUD_K, 240 * CLOUD_K),
    g = c.getContext('2d'),
    r = Noise.mulberry32(seed);
  g.scale(CLOUD_K, CLOUD_K);
  for (let k = 0; k < 28; k++) {
    const a = r() * Math.PI * 2,
      d = Math.sqrt(r());
    const x = 200 + Math.cos(a) * d * 115,
      y = 122 + Math.sin(a) * d * 48,
      rad = 26 + r() * 42 * (1 - d * 0.45);
    const gr = g.createRadialGradient(x, y - rad * 0.25, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(255,255,255,0.6)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.28)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, rad, 0, 7);
    g.fill();
  }
  return c;
}
const waveTex = texKept(waveCanvas, { addressMode: 'repeat' });
const cloudTex = [1, 2, 3, 4].map((s) => texKept(() => cloudCanvas(s * 97), { resolution: CLOUD_K }));

// ---- state ----
let w = null,
  loc = null;
const cam = { x: 0, y: 0, z: 0.2 };
let zt = 0.2,
  anchor = { x: 0, y: 0 };
const vel = { x: 0, y: 0 };
let intro = null,
  sel = -1,
  hoverDirty = true,
  waves = [],
  clouds = [],
  regionG = null;
const hoverG = new PIXI.Graphics();
L.hover.addChild(hoverG);

const zMin = () => (w ? Math.min(app.screen.width / w.W, app.screen.height / w.H) : 0.1);
const zMax = 2.6;
// How far past the map's edge the sea goes on, waves and clouds included: as far as the widest view reaches with the camera at the edge.
const seaPast = (wd) => Math.max(wd.W, wd.H);
// The middle of the screen may go as far as the map's edge at every zoom, so a corner of the map can be brought to the middle; past the
// edge the open sea goes on (the stage's background, the map's edge sea fading into it: draw/bake bakeWater).
function clampCam() {
  if (!w) return;
  cam.z = clamp(cam.z, zMin(), zMax);
  [cam.x, cam.y] = Grid.within(w, cam.x, cam.y); // the map's outline, a rectangle or a hexagon (world/grid)
}
function zoomAt(sx, sy, f) {
  const r = stage.getBoundingClientRect();
  const ox = sx - r.left - r.width / 2,
    oy = sy - r.top - r.height / 2;
  const wx = cam.x + ox / cam.z,
    wy = cam.y + oy / cam.z;
  cam.z = clamp(cam.z * f, zMin(), zMax);
  cam.x = wx - ox / cam.z;
  cam.y = wy - oy / cam.z;
}
// The stage's place on the screen, kept until its size or the window's changes: read each frame (page/ui2 u2Place), where asking the
// browser has it lay the page out again.
/** @type {DOMRect | null} */
let stageAt = null;
const stageBox = () => stageAt || (stageAt = stage.getBoundingClientRect());
// An iPhone's home screen app grows to the whole screen with no word to the page, its innerHeight left at the old one (Kim's iPhone, 1 Jan
// 2027: the chart's frame kept its first height). So the stage is what tells the screen's size, and where it changes without the browser
// saying so the page says it to itself, for the map (PixiJS), the panels and the chart.
let stageSaid = ''; // the stage's size at the last resize told
const stageSize = () => `${stage.clientWidth}x${stage.clientHeight}`;
window.addEventListener('resize', () => {
  stageAt = null;
  stageSaid = stageSize();
});
if (typeof ResizeObserver === 'function')
  new ResizeObserver(() => {
    stageAt = null;
    if (stageSaid !== stageSize()) window.dispatchEvent(new Event('resize'));
  }).observe(stage);
const toWorld = (sx, sy) => {
  const r = stage.getBoundingClientRect();
  return [cam.x + (sx - r.left - r.width / 2) / cam.z, cam.y + (sy - r.top - r.height / 2) / cam.z];
};
const viewRect = (m = 0, c = cam) => {
  const vw = app.screen.width / c.z,
    vh = app.screen.height / c.z;
  return [c.x - vw / 2 - m, c.y - vh / 2 - m, c.x + vw / 2 + m, c.y + vh / 2 + m];
};
const stopIntro = () => {
  intro = null;
};
