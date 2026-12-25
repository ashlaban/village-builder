// @sys page/editor: the archipelago editor: a world alone on the stage, with no run; its tools' panels, Regenerate, and Play on that world
// ---- archipelago editor ----
// The parameters are the options of G.generate: the seed, the grid's columns and rows, the share of land, the regions' radius and the
// depth of the air layer the wind crosses the land in (gen/climate airflow). A
// world is raised from the form on Regenerate, never while a control moves. `edit.p` holds the parameters of the world raised, so
// the panel can say when the form has moved on from it. It is page state, as the showcase island is: never saved, and no game.
const ED = {
  size: 's',
  land: 36,
  region: 7,
  air: VB['gen/climate'].CLIMATE.layer,
  stab: VB['gen/climate'].CLIMATE.stability,
  height: 'provinces',
  // the provinces' shares in percent (gen/relief RELIEF.share) and where the mountains form (gen/relief LAYOUT)
  mount: Math.round(100 * VB['gen/relief'].RELIEF.share[2]),
  up: Math.round(100 * VB['gen/relief'].RELIEF.share[1]),
  layout: 'normal',
  layDir: '',
  steep: 1,
  // the Cliffs choice: an index into gen/cliffs CLIFFS.levels (none, few, some, many)
  cliffs: 2,
  downs: '', // the White cliffs choice: '' the seed's own word, 'yes' or 'no' (gen/downs)
  shape: 'rect',
  isles: '', // the Islands choice: '' as one relief leaves them, 'planned' made one at a time (gen/isles), with ISLES' own numbers of them
  large: VB['gen/isles'].ISLES.large,
  medium: VB['gen/isles'].ISLES.medium,
  small: VB['gen/isles'].ISLES.small,
  main: Math.round(100 * VB['gen/isles'].ISLES.main),
  gap: VB['gen/isles'].ISLES.gap,
  goods: '', // the Goods choice: '' alike on all islands, 'own' each island rich in a good of its own (gen/geology RICH)
  coast: '', // the Coast choice: '' along the tiles' sides, 'fine' the trial of src/coast
  windFrom: '',
  lat: VB['sim/climate'].CLIMATE.worlds.middle,
  start: Sim.SHOWN_DOY / 4,
  cols: [40, 400],
  rows: [30, 300],
};
// The start date: a game week of the year, 0 spring I to 11 winter III (4 game days a week; winter II by default, the game's start,
// sim/scenarios START). It is not a parameter of the land: a change shows at once, with nothing raised again, so it is under the Start
// tool, not Generation, whose Defaults leave it as it is (Kim, 19 Dec 2026). Play starts the game in
// that week, its households given stores to last to the spring (sim/scenarios startStores).
const ED_SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
$('edStart').innerHTML = ED_SEASONS.flatMap((n, s) =>
  ['I', 'II', 'III'].map((r, k) => `<option value="${3 * s + k}">${n} ${r}</option>`),
).join('');
// The week chosen, and setting it.
const edStartSel = () => {
  const s = $('edStart');
  return s instanceof HTMLSelectElement ? s : null;
};
const edWeek = () => Number((edStartSel() || { value: ED.start }).value);
const edSetWeek = (k) => {
  const s = edStartSel();
  if (s) s.value = String(k);
};
edSetWeek(ED.start);
// The hour the editor's world is shown at (6:00 on the chosen week's first day), or null where the stage is not the editor's world.
const edStartT = () => (editorOpen() && !!edit && !!edit.wd && w === edit.wd ? edWeek() * 4 * Sim.DAY + 6 : null);
// edit: { p: {seed, cols, rows, land, region, air, stab, height, mount, up, layout, windFrom, lat} of the world raised, wd, painted, busy,
// cover, deposit, cliff, landmark, armed, places, base, kept, sim }; cover, deposit, cliff and landmark: what the terrain brush painted, Maps
// of tile to biome, to deposit code, of side to cliff (page/edcliff) and of tile to landmark code (world/landmarks), laid again on that land
// whenever it is raised anew (edApply). places: what the Settlement tool placed, in order, each {village: tile, farms} or {farm: tile}
// (Sim.seed's manual scenario). base: the world's arrays as raised, before anything is painted (Undo paints again from it); kept: the
// world's arrays as raised and painted, with no run (gen/cover, keep); sim: the run seeded on it from the places, the picture of what is
// placed, which never advances (`still`). The world is put back to `kept` before it is painted or seeded again.
let edit = null;
// the Air layer slider (gen/climate airflow)
const edAir = () => /** @type {HTMLInputElement} */ ($('edAir'));
// the Stability slider (gen/climate airflow): 1 neutral air, more the wind goes round land rather than over it
const edStab = () => /** @type {HTMLInputElement} */ ($('edStab'));
// the Height model choice (gen/relief)
const edHeight = () => /** @type {HTMLSelectElement} */ ($('edHeight'));
// the provinces' Mountains and Uplands sliders (percent of the land) and the Mountains form choice (gen/relief LAYOUT)
const edMount = () => /** @type {HTMLInputElement} */ ($('edMount'));
const edUp = () => /** @type {HTMLInputElement} */ ($('edUp'));
const edLayout = () => /** @type {HTMLSelectElement} */ ($('edLayout'));
// the direction of a directed layout (gen/relief DIRECTED): '' for the seed's own, else a compass bearing
const edLayDir = () => /** @type {HTMLSelectElement} */ ($('edLayDir'));
// the Shore steepness slider: how many times RELIEF.slope uplands and mountains may rise from the sea (gen/relief ReliefShape steep)
const edSteep = () => /** @type {HTMLInputElement} */ ($('edSteep'));
// the Cliffs choice: how small a drop between two tiles makes a cliff (gen/cliffs CLIFFS.levels; 0 none)
const edDowns = () => /** @type {HTMLSelectElement} */ ($('edDowns'));
const edCliffs = () => /** @type {HTMLSelectElement} */ ($('edCliffs'));
// The relief options of G.generate for parameters p (gen.ts GenOptions heightModel, relief).
const edReliefOpt = (p) => ({
  heightModel: p.height,
  relief: {
    share: [0, (p.up ?? ED.up) / 100, (p.mount ?? ED.mount) / 100],
    layout: p.layout || ED.layout,
    dir: p.layDir ? Number(p.layDir) : undefined,
    steep: p.steep ?? ED.steep,
    downs: p.downs ? p.downs === 'yes' : undefined,
  },
  cliffs: VB['gen/cliffs'].CLIFFS.levels[p.cliffs ?? ED.cliffs] || 0,
});
// The Islands controls: the choice, how many large, medium and small ones, the large ones' share of the land and the large hexes of sea
// between them (gen/isles IslesShape).
const ED_ISLES = { large: 'edLarge', medium: 'edMedium', small: 'edSmall', main: 'edMain', gap: 'edIsleGap' };
const edField = (id) => /** @type {HTMLInputElement} */ ($(id));
const edIsles = () => /** @type {HTMLSelectElement} */ ($('edIsles'));
const edIslesOpt = (p) =>
  p.isles === 'planned'
    ? {
        large: p.large ?? ED.large,
        medium: p.medium ?? ED.medium,
        small: p.small ?? ED.small,
        main: (p.main ?? ED.main) / 100,
        gap: p.gap ?? ED.gap,
      }
    : undefined;
// The options of G.generate for parameters p.
const edOptions = (p) => ({
  cols: p.cols,
  rows: p.rows,
  landmarks: p.landmarks,
  landFrac: p.land / 100,
  regionRadius: p.region,
  airLayer: p.air,
  stability: p.stab,
  ...edReliefOpt(p),
  shape: p.shape || ED.shape,
  isles: edIslesOpt(p),
  coast: p.coast || undefined,
  goods: p.goods || undefined,
  windFrom: p.windFrom === '' ? undefined : Number(p.windFrom),
  lat: typeof p.lat === 'number' ? p.lat : ED.lat,
  erosion: { water: p.water || 0, wind: p.wind || 0, river: p.river || 0 },
});
// The parameters the form opens with, and Defaults puts back, for a seed.
const edDefaults = (seed) => ({
  seed,
  cols: SIZES[ED.size][0],
  rows: SIZES[ED.size][1],
  land: ED.land,
  region: ED.region,
  air: ED.air,
  stab: ED.stab,
  height: ED.height,
  mount: ED.mount,
  up: ED.up,
  layout: ED.layout,
  layDir: ED.layDir,
  steep: ED.steep,
  cliffs: ED.cliffs,
  downs: ED.downs,
  shape: ED.shape,
  isles: ED.isles,
  large: ED.large,
  medium: ED.medium,
  small: ED.small,
  main: ED.main,
  gap: ED.gap,
  coast: ED.coast,
  goods: ED.goods,
  windFrom: ED.windFrom,
  lat: ED.lat,
});
// the map's outline: 'rect' or 'hex', a hexagon holding the same land (world/grid hexGrid)
const edShape = () => /** @type {HTMLSelectElement} */ ($('edShape'));
// the wind's direction: '' for the seed's own, else the compass bearing it blows from (gen/climate wind)
const edWindFrom = () => /** @type {HTMLSelectElement} */ ($('edWindFrom'));
// the Centre latitude slider: degrees north at the map's middle row (gen.ts w.lat; world/climate rowLat lays the rows north and south of it)
const edLat = () => /** @type {HTMLInputElement} */ ($('edLat'));
const editorOpen = () => !$('editor').hidden;
// The editor's world is what the stage shows, with no menu screen over it: the game's lens corner then shows, for the editor's overlays
// (page/ui2 u2Frame, page/ui2modes u2LensList).
const edLensOn = () =>
  editorOpen() && $('landing').hidden && $('genScreen').hidden && !!edit && !!edit.wd && !edit.busy && w === edit.wd;
const edSizeOf = (cols, rows) => Object.keys(SIZES).find((k) => SIZES[k][0] === cols && SIZES[k][1] === rows) || 'c';
function edFill(p) {
  $('edSeed').value = String(p.seed);
  $('edCols').value = p.cols;
  $('edRows').value = p.rows;
  $('edSize').value = edSizeOf(p.cols, p.rows);
  $('edLand').value = p.land;
  $('edRegion').value = p.region;
  edAir().value = String(p.air);
  edStab().value = String(p.stab || ED.stab);
  edHeight().value = p.height || ED.height;
  edMount().value = String(p.mount ?? ED.mount);
  edUp().value = String(p.up ?? ED.up);
  edLayout().value = p.layout || ED.layout;
  edLayDir().value = p.layDir || ED.layDir;
  edSteep().value = String(p.steep ?? ED.steep);
  edCliffs().value = String(p.cliffs ?? ED.cliffs);
  edDowns().value = p.downs || ED.downs;
  edShape().value = p.shape || ED.shape;
  edIsles().value = p.isles || ED.isles;
  edField('edCoast').value = p.coast || ED.coast;
  edField('edGoods').value = p.goods || ED.goods;
  for (const [k, id] of Object.entries(ED_ISLES)) edField(id).value = String(p[k] ?? ED[k]);
  edWindFrom().value = p.windFrom || '';
  edLat().value = String(typeof p.lat === 'number' ? p.lat : ED.lat);
  edEcho();
}
// What the form asks for, or null where a field does not hold a number in its range (the form's own validity says which).
function edRead() {
  if (!$('edGen').checkValidity()) return null;
  return {
    seed: Number($('edSeed').value.trim()),
    cols: Number($('edCols').value),
    rows: Number($('edRows').value),
    land: Number($('edLand').value),
    region: Number($('edRegion').value),
    air: Number(edAir().value),
    stab: Number(edStab().value),
    height: edHeight().value,
    mount: Number(edMount().value),
    up: Number(edUp().value),
    layout: edLayout().value,
    layDir: edLayDir().value,
    steep: Number(edSteep().value),
    cliffs: Number(edCliffs().value),
    downs: edDowns().value,
    shape: edShape().value,
    isles: edIsles().value,
    coast: edField('edCoast').value,
    goods: edField('edGoods').value,
    ...Object.fromEntries(Object.entries(ED_ISLES).map(([k, id]) => [k, Number(edField(id).value)])),
    windFrom: edWindFrom().value,
    lat: Number(edLat().value),
    water: 0,
    wind: 0,
    river: 0,
    landmarks: landmarksOn(), // as the Options say when the land is raised (page/options)
  };
}
const edSame = (a, b) =>
  !!a &&
  !!b &&
  [
    'seed',
    'cols',
    'rows',
    'shape',
    'isles',
    'coast',
    'goods',
    ...Object.keys(ED_ISLES),
    'land',
    'region',
    'air',
    'stab',
    'height',
    'mount',
    'up',
    'layout',
    'layDir',
    'steep',
    'cliffs',
    'downs',
    'windFrom',
    'lat',
  ].every((k) => a[k] === b[k]);
// the same land: the same parameters, and the same passes of erosion laid on it (the Terrain tool's Erosion)
const edSameLand = (a, b) => edSame(a, b) && ['water', 'wind', 'river'].every((k) => (a[k] || 0) === (b[k] || 0));
// The latitudes a map of `rows` rows centred on `lat` runs between, north edge to south (world/climate degPerRow).
function edLatSpan(lat, rows) {
  const half = (rows / 2) * VB['sim/climate'].CLIMATE.degPerRow;
  return `the map runs from ${(lat + half).toFixed(1)}° N in the north to ${(lat - half).toFixed(1)}° N in the south`;
}
// The provinces' read-outs: Uplands at most what Mountains leave, plains the rest; the controls shown only in the provinces model.
function edProvEcho() {
  const m = Number(edMount().value),
    u = Math.min(Number(edUp().value), 100 - m);
  if (Number(edUp().value) !== u) edUp().value = String(u);
  $('edMountOut').textContent = `${m}%`;
  $('edUpOut').textContent = `${u}%`;
  $('edSteepOut').textContent = `×${edSteep().value}`;
  $('edProvNote').textContent = `plains ${100 - m - u}%, uplands ${u}%, mountains ${m}% of the land`;
  $('edProv').hidden = edHeight().value !== 'provinces';
  $('edLayDirRow').hidden = !VB['gen/relief'].DIRECTED.includes(edLayout().value);
}
// The read-outs beside the controls, and whether the form still shows the world on the stage.
function edEcho() {
  const rr = Number($('edRegion').value),
    cols = Number($('edCols').value),
    rows = Number($('edRows').value);
  $('edLandOut').textContent = `${$('edLand').value}%`;
  $('edAirOut').textContent = `${edAir().value} m`;
  $('edStabOut').textContent = edStab().value;
  $('edLatOut').textContent = `${Number(edLat().value).toFixed(1)}° N`;
  edProvEcho();
  $('edRegionOut').textContent = `${rr} tiles, ${3 * rr * (rr + 1) + 1} a region`;
  const planned = edIsles().value === 'planned';
  $('edPlan').hidden = !planned;
  $('edShapeRow').hidden = planned; // a planned map is a rectangle as large as its islands need
  for (const id of ['edLarge', 'edMedium', 'edSmall']) $(`${id}Out`).textContent = edField(id).value;
  $('edMainOut').textContent = `${edField('edMain').value}%`;
  const hex =
    !planned && edShape().value === 'hex' && cols > 0 && rows > 0 ? VB['world/grid'].hexGrid(cols, rows) : null;
  $('edSizeNote').textContent = !(cols > 0 && rows > 0)
    ? ''
    : planned
      ? `about ${Math.round((cols * rows * Number(edField('edLand').value)) / 100).toLocaleString('en')} tiles of land; the sea as wide as the islands need`
      : hex
        ? `a hexagon of ${(cols * rows).toLocaleString('en')} tiles, on a ${hex.cols} × ${hex.rows} grid`
        : `${(cols * rows).toLocaleString('en')} tiles`;
  // a planned map's rows are known once it is raised
  $('edLatNote').textContent =
    !planned && cols > 0 && rows > 0 ? edLatSpan(Number(edLat().value), hex ? hex.rows : rows) : '';
  if (!edit || edit.busy) return;
  const p = edRead(),
    changed = edit.p && !edSame(p, edit.p);
  $('edState').textContent = !edit.p
    ? ''
    : changed
      ? 'Changed since this archipelago was generated.'
      : 'The archipelago shown is generated from these settings.';
  $('edState').classList.toggle('changed', !!changed);
}
// What the raised world holds: the land's biomes as one bar, and counts.
function edFacts() {
  const wd = edit.wd,
    n = new Array(Biomes.BIOMES.length).fill(0);
  let land = 0,
    river = 0,
    lake = 0,
    deposit = 0,
    marks = 0;
  for (let i = 0; i < wd.N; i++) {
    n[wd.biome[i]]++;
    if (!wd.water[i]) {
      land++;
      if (wd.river[i]) river++;
      if (wd.deposit[i]) deposit++;
      if (VB['world/landmarks'].kindAt(wd, i)) marks++;
    } else if (!wd.ocean[i]) lake++;
  }
  const pct = (k, of) => (of ? `${((100 * k) / of).toFixed(k / of < 0.1 ? 1 : 0)}%` : '0%'),
    num = (k) => k.toLocaleString('en');
  const kinds = Biomes.BIOMES.map((b, k) => ({ b, code: k, k: n[k] }))
    .filter((x) => !x.b.water && x.k > 0)
    .sort((a, b) => b.k - a.k);
  const col = (x) => `rgb(${Pigments.PIGMENTS[x.code].c.join(',')})`;
  $('edBiomes').innerHTML = kinds.map((x) => `<i style="flex:${x.k} 0 0;background:${col(x)}"></i>`).join('');
  $('edBiomes').setAttribute(
    'aria-label',
    `The land by kind: ${kinds.map((x) => `${x.b.name} ${pct(x.k, land)}`).join(', ')}`,
  );
  const rows = [
    ['Tiles', num(wd.N)],
    ['Land', `${num(land)} (${pct(land, wd.N)})`],
    ...kinds.map((x) => [`<i style="background:${col(x)}"></i>${x.b.name}`, pct(x.k, land), 'sub']),
    ['Regions with land', num(wd.regions.filter((r) => r.land > 0).length)],
    ['Lake tiles', num(lake)],
    ['River tiles', num(river)],
    ['Tiles with a deposit', num(deposit)],
    ['Landmarks', num(marks)],
  ];
  $('edFactList').innerHTML = rows.map(([k, v, c]) => `<dt${c ? ` class="${c}"` : ''}>${k}</dt><dd>${v}</dd>`).join('');
  $('edFacts').hidden = false;
  $('edName').textContent = wd.name;
  $('edMeta').textContent = `Seed ${wd.seed}, ${wd.COLS} by ${wd.ROWS} tiles`;
}
function edBusy(on, p) {
  edit.busy = on;
  $('edGo').disabled = $('edMenu').disabled = $('edReset').disabled = on;
  edSettleEcho();
  edUndoEcho();
  edErosionEcho();
  $('edBar').hidden = !on;
  $('edBarFill').style.width = `${((p || 0) * 100).toFixed(1)}%`;
  if (on) {
    $('edState').textContent = 'Generating the archipelago';
    $('edState').classList.remove('changed');
  } else {
    edit.armed = false;
    $('edGo').textContent = 'Regenerate';
    edEcho();
    edPaintedEcho();
    edSettleEcho();
  }
}
// The editor's world on the stage, alone, with the picture of what is placed on it, which stands still: nothing of the game is advanced.
// `whole`: seen from above, all of it.
async function edShow(whole) {
  demo = true;
  demoAt = null;
  demoRun = null;
  document.body.classList.add('demo');
  await swapWorld(edit.wd, edit.sim, edit.painted);
  still = true;
  intro = null;
  edWays();
  if (whole) {
    T = 2;
    cam.x = edit.wd.W / 2;
    cam.y = edit.wd.H / 2;
    cam.z = zt = zMin();
    vel.x = vel.y = 0;
  }
  edFacts();
  await frame(); // the sea lifts once the stage has been drawn from the new camera, not on the last picture of the world before
  await frame();
  edSeaEcho();
}
// Until the editor's own world is on the stage, the stage is covered by the plain sea (Kim, 19 Dec 2026): what is behind (the main
// menu's island, or a game kept aside) is not the editor's land, and showed while the first archipelago was generated.
const edSeaEcho = () => {
  $('edSea').hidden = !!edit && !!edit.wd && w === edit.wd;
};
// `again`: the parameters of the world a game dropped, raised as it was, whatever the form says now.
// true when the raise has begun (not refused, nor asked again)
function edRaise(again) {
  const p = again || edRead();
  if (!p || !edit || edit.busy) {
    $('edGen').reportValidity();
    return false;
  }
  const handLaid = edit.cover.size + edit.deposit.size + edit.cliff.size + edit.landmark.size + edit.places.length;
  if (!again && handLaid && !edit.armed) {
    // what was made by hand would be lost: asked once more
    edit.armed = true;
    $('edGo').textContent = 'Regenerate, and clear what is painted and placed';
    $('edState').textContent = 'Regenerating clears what you painted and placed on this land.';
    $('edState').classList.add('changed');
    return false;
  }
  $('edMsg').hidden = true;
  if (!again) edBegin(); // Regenerate is one step to undo; raised again (Undo, Clear painted, after a game) the step is its caller's
  edBusy(true, 0);
  onStage(async () => {
    try {
      await frame();
      await frame();
      const wd = await drive(G.generate(p.seed, edOptions(p)), (x) => {
        $('edBarFill').style.width = `${(x * 60).toFixed(1)}%`;
      });
      VB['coast/shape'].begin(wd, edOptions(p));
      if (!edit) return;
      const base = VB['gen/cover'].keep(wd);
      if (again) edApply(wd);
      else {
        edit.cover.clear();
        edit.deposit.clear();
        edit.landmark.clear();
        edit.cliff.clear();
        edit.places = [];
      }
      const kept = VB['gen/cover'].keep(wd);
      const sim = edLay(wd, kept, p.seed);
      if (!sim) edWalk(wd);
      seasonBefore(wd, Season.normalLooks(wd, edWeek() * 4 * Sim.DAY + 6)); // painted in the start date's look (edStartT)
      const painted = await paintOverview(wd, (x) => {
        $('edBarFill').style.width = `${(60 + x * 40).toFixed(1)}%`;
      });
      const first = !edit.wd || edit.wd.COLS !== wd.COLS || edit.wd.ROWS !== wd.ROWS;
      edit.p = p;
      edit.wd = wd;
      edit.painted = painted;
      edit.base = base;
      edit.kept = kept;
      edit.sim = sim;
      edStale.clear();
      if (editorOpen()) await edShow(first);
      edCommit();
    } catch (e) {
      edBefore = null;
      console.warn('The archipelago could not be generated', e);
      $('edMsg').hidden = false;
      $('edMsg').textContent = 'This archipelago could not be generated. Try another seed or other settings.';
      if (edit && !edit.wd) edit.p = null;
    }
    if (edit) edBusy(false);
  });
  return true;
}
// The tools: one panel open at a time, under the tools; the open tool's button pressed again puts its panel away.
const ED_TOOLS = { gen: 'edGen', terrain: 'edTerrain', settle: 'edSettle', start: 'edStartP' };
let edTool = 'gen';
function edOpenTool(k) {
  edTool = k;
  for (const b of $('edTools').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.tool === k));
  for (const t of Object.keys(ED_TOOLS)) $(ED_TOOLS[t]).hidden = t !== k;
  edHoldBrush();
  edWays(); // Settlement's farm tints show with its panel (page/editplace)
}
// From the main menu, or from a Play that found no room (msg). A game that is open is kept aside, as at the start (page/start), and
// comes back when the editor is left.
function openEditor(msg) {
  if (building || skipping) return;
  if (w && !demo && !aside) aside = { wd: w, sim: st, painted: stagePainted, cam: { x: cam.x, y: cam.y, z: cam.z } };
  openPanel(null);
  $('landing').hidden = true;
  $('genScreen').hidden = true;
  $('editor').hidden = false;
  document.body.classList.add('editing');
  loader.classList.add('done');
  $('edMsg').hidden = !msg;
  $('edMsg').textContent = msg || '';
  edLeft = false;
  $('landEdBack').hidden = true;
  if (!edit) {
    edit = {
      p: null,
      wd: null,
      painted: null,
      busy: false,
      cover: new Map(),
      deposit: new Map(),
      landmark: new Map(),
      cliff: new Map(),
      armed: false,
      places: [],
      scenario: 'founders', // the land settled as Founders until placed by hand (page/editplace), as Play settled it before
      base: null,
      kept: null,
      sim: null,
    };
    if ($('edSeed').value)
      edEcho(); // the settings of an earlier visit
    else edFill(edDefaults(choice.seed));
  }
  edHoldBrush();
  edPaintedEcho();
  edSettleEcho();
  edSeaEcho();
  if (!edit.wd) edRaise(edit.p);
  else if (w !== edit.wd) onStage(() => (editorOpen() && edit && edit.wd ? edShow(true) : null));
  $('edPlay').focus({ preventScroll: true });
}
// Play: a game on the world shown, settled as the Settlement tool says. The land is raised again from the parameters of the world
// shown (not from a form changed since), so the editor keeps its own world, to come back to from the main menu. A save makes its land
// again from the options, so a game on land painted by hand cannot be saved yet (page/loader, `unsaved`).
function edPlay() {
  if (!edit || !edit.wd || edit.busy || building || $('edPlay').disabled) return;
  const p = edit.p;
  build(p.seed, edit.scenario || 'manual', {
    ...edOptions(p),
    apply: edApply,
    byHand: edit.cover.size + edit.deposit.size + edit.cliff.size + edit.landmark.size > 0,
    places: edManual() ? edit.places.map((x) => ({ ...x })) : null,
    week: edWeek(),
  });
}
// Main menu: the game kept aside comes back behind it; with none, the editor's world stays there.
function closeEditor() {
  if (!editorOpen() || (edit && edit.busy)) return;
  $('editor').hidden = true;
  document.body.classList.remove('editing');
  edLeft = true; // the main menu's Back to editor, and its Esc, come back here
  sel = -1;
  edInfo = -1;
  selectionPinned = false;
  hoverDirty = true;
  edHoldBrush();
  edWays();
  onStage(async () => {
    if (aside && !editorOpen()) await restoreAside();
    if (!editorOpen() && $('genScreen').hidden && !building) showLanding();
  });
}
// ---- Esc ----
// One rule for every tool of the editor (Kim, 16 Dec 2026): Esc puts down the tool that holds the map's presses (page/input's
// mapBrush: a terrain brush, or a Settlement tool), a stroke or a road under way ending with it; with none held, Esc is the Main
// menu, and on that menu Esc comes back here (page/input). True if a tool was put down.
let edLeft = false; // the main menu was opened from the editor, which Back to editor and Esc on that menu reopen
function edDropTool() {
  if (edGhostDrop()) return true; // a ghost goes first, then its tool (Kim, 16 Dec)
  if (!editorOpen() || !mapBrush) return false;
  if (edAt) edStroke(0, 0, null); // a stroke under way ends as if the pointer were lifted
  edBrush = null;
  edPlace = null;
  edPaintOf = -1;
  edMoveFrom = -1;
  edMoveDraw(-1);
  edWay = null;
  edRow = null;
  edFrom = -1;
  $('edPlaceMsg').hidden = true;
  edHoldBrush();
  edWays();
  edSettleEcho();
  return true;
}
// ---- Undo and Redo ----
// A step is all that one press did: a stroke of the brush, a place laid (with whatever its laying took away or cleared), Clear
// painted, Clear placed, Regenerate, a pass of erosion. What the editor holds is its parameters, what is painted and what is placed (the world is
// raised and painted from them), so a step is kept as that state before it; Undo puts the state back, and Redo the one undone.
const ED_STEPS = 200; // steps kept to undo
const edUndos = [],
  edRedos = [];
let edBefore = null; // the state before the step under way
const edState = () => ({
  p: edit.p ? { ...edit.p } : null,
  cover: new Map(edit.cover),
  deposit: new Map(edit.deposit),
  landmark: new Map(edit.landmark),
  cliff: new Map(edit.cliff),
  places: structuredClone(edit.places),
  scenario: edit.scenario,
});
const edSameMap = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
const edSameState = (a, b) =>
  (a.p === b.p || edSameLand(a.p, b.p)) &&
  edSameMap(a.cover, b.cover) &&
  edSameMap(a.deposit, b.deposit) &&
  edSameMap(a.cliff, b.cliff) &&
  edSameMap(a.landmark, b.landmark) &&
  JSON.stringify(a.places) === JSON.stringify(b.places) &&
  a.scenario === b.scenario;
function edBegin() {
  if (edit) edBefore = edState();
}
// The step under way is done: kept to undo if it changed anything, and what was undone can no longer be redone.
function edCommit() {
  const was = edBefore;
  edBefore = null;
  if (!was || !edit || edSameState(was, edState())) return;
  edUndos.push(was);
  if (edUndos.length > ED_STEPS) edUndos.shift();
  edRedos.length = 0;
  edUndoEcho();
}
function edUndoEcho() {
  const busy = !edit || edit.busy || !edit.wd;
  $('edUndo').toggleAttribute('disabled', busy || !edUndos.length);
  $('edRedo').toggleAttribute('disabled', busy || !edRedos.length);
}
// Undo (back) or Redo: the state put back. Another land is raised again, with what was painted and placed on it; on the same land,
// it is painted again from the land as raised, and what is placed laid again.
function edStep(back) {
  if (!edit || !edit.wd || edit.busy || w !== edit.wd) return;
  const from = back ? edUndos : edRedos,
    to = back ? edRedos : edUndos;
  if (!from.length) return;
  if (edAt) edStroke(0, 0, null);
  edGhostDrop(); // a ghost shown on the state undone is none of the state put back
  const s = from.pop(),
    wd = edit.wd;
  to.push(edState());
  edBefore = null;
  edit.armed = false;
  $('edGo').textContent = 'Regenerate';
  const sides = [...edit.cliff.keys(), ...s.cliff.keys()].flatMap((k) => [(k / 6) | 0, wd.nb[k]]),
    marks = [...edit.landmark.keys(), ...s.landmark.keys()],
    tiles = new Set([...edit.cover.keys(), ...s.cover.keys(), ...sides, ...marks]),
    deposits = edit.deposit.size + s.deposit.size > 0;
  edit.cover = new Map(s.cover);
  edit.deposit = new Map(s.deposit);
  edit.cliff = new Map(s.cliff);
  edit.landmark = new Map(s.landmark);
  edit.places = structuredClone(s.places);
  edit.scenario = s.scenario;
  if (!edSameLand(s.p, edit.p)) {
    edFill(s.p);
    edRaise(s.p);
    return;
  }
  if (edit.sim) edUnseat();
  VB['gen/cover'].restore(wd, edit.base);
  dropPaint(wd);
  edApply(wd);
  edit.kept = VB['gen/cover'].keep(wd);
  for (const t of tiles) edStale.add(t);
  if (deposits) {
    groundFor = null;
    drawGround();
  }
  edRelay().then(() => {
    edFacts();
    edPaintedEcho();
    edEcho();
    edUndoEcho();
  });
}
// ---- erosion ----
// The Terrain tool's Erosion: a press lays one more pass of running water (gen/climate erode), of the seed's wind (windErode) or of
// the rivers carrying ground down and laying it in lakes and at their mouths (riverErode) on the relief, and the land is raised again
// from it, with what is painted and placed laid on it as it is after a game. The passes are of the land's parameters (edit.p water,
// wind, river): Play raises the same, and Regenerate begins again with none.
function edErode(kind) {
  if (!edit || !edit.wd || edit.busy || !edit.p) return;
  if (edAt) edStroke(0, 0, null);
  edBegin();
  edRaise({ ...edit.p, [kind]: (edit.p[kind] || 0) + 1 });
}
function edErosionEcho() {
  const p = edit && edit.p,
    n = (k) => `${k} ${k === 1 ? 'pass' : 'passes'}`,
    done = [
      ['Water', (p && p.water) || 0],
      ['Wind', (p && p.wind) || 0],
      ['River', (p && p.river) || 0],
    ].filter(([, k]) => k);
  $('edErosion').textContent = done.length
    ? done.map(([name, k]) => `${name}: ${n(k)}`).join(', ') + '.'
    : 'Each press wears the land once more, and raises it again with what you painted and placed.';
  for (const id of ['edWater', 'edWind', 'edRiver']) $(id).toggleAttribute('disabled', !edit || edit.busy || !edit.wd);
}
// ---- the terrain brush ----
// A brush lays a ground cover or a deposit on the land tiles under it, as the pointer is dragged over the map (page/input, mapBrush);
// with no brush the map is dragged as ever. The sea, lakes and rivers are not painted: the relief stays as it was raised.
const ED_COVERS = Biomes.BIOMES.map((b, k) => k).filter((k) => !Biomes.BIOMES[k].water);
const Marks = VB['world/landmarks'],
  ED_MARK_ICON = { oak: 'tree', boulder: 'granite', seal: 'seal', spring: 'water', rapids: 'rapids', meadow: 'hay' }; // as page/ui2place
let edBrush = null,
  edAt = null,
  edStruck = 0; // the brush held ({cover}, {deposit}, {cliff} or {landmark}); a stroke's last point on the map; tiles it changed
const edFar = new Set(); // tiles a stroke recoloured while the overview was out of sight: its chunks are painted when the stroke ends
function edBrushList() {
  const on = (b) =>
    String(!!edBrush && !!b && ['cover', 'deposit', 'cliff', 'landmark'].every((k) => edBrush[k] === b[k]));
  // the grid shows icons and swatches; a brush's name is its label and tooltip, and the chosen one's name stands in the head
  let chosen = 'Look around';
  const btn = (attr, swatch, name, b, cls = '') => {
    if (on(b) === 'true') chosen = name;
    const c = cls ? ` class="${cls}"` : '';
    return (
      `<button type="button" ${attr} aria-pressed="${on(b)}" aria-label="${name}" title="${name}"${c}>` +
      `${swatch}<span>${name}</span></button>`
    );
  };
  $('edBrushes').innerHTML =
    `<h4>${ICON.edterrain}Ground cover</h4>` +
    `<button type="button" data-brush="none" aria-pressed="${!edBrush}" aria-label="Look around" title="Look around">` +
    `${ICON.eye}<span>Look around</span></button>` +
    ED_COVERS.map((k) =>
      btn(
        `data-cover="${k}"`,
        `<i style="background:rgb(${Pigments.PIGMENTS[k].c.join(',')})"></i>`,
        Biomes.BIOMES[k].name,
        {
          cover: k,
        },
      ),
    ).join('') +
    `<h4>${ICON.ground}Deposits</h4>` +
    btn('data-deposit="0"', ICON.trash, 'No deposit', { deposit: 0 }) +
    Strata.DEPOSITS.map((d, k) =>
      k
        ? btn(
            `data-deposit="${k}"`,
            `<i class="${DEPOSIT_MARK[k]}" style="background:${hex6(DEPOSIT_COLOUR[k])}"></i>`,
            d.name,
            { deposit: k },
          )
        : '',
    ).join('') +
    `<h4>${ICON.cliff}Cliffs</h4>` +
    btn('data-cliff="1"', ICON.cliff, 'Cliff', { cliff: 1 }) +
    btn('data-cliff="0"', ICON.trash, 'No cliff', { cliff: 0 }) +
    `<h4>${goodIcon('tree')}Landmarks</h4>` +
    btn('data-landmark="0"', ICON.trash, 'No landmark', { landmark: 0 }) +
    Marks.LANDMARKS.map((m, k) =>
      k ? btn(`data-landmark="${k}"`, goodIcon(ED_MARK_ICON[m.key] || 'stone'), m.name, { landmark: k }) : '',
    ).join('');
  $('edBrushNote').textContent = !edBrush
    ? 'Drag the map to move it. Choose a brush to paint.'
    : edBrush.landmark !== undefined
      ? edBrush.landmark
        ? edBrush.landmark === VB['world/landmarks'].LANDMARK.RAPIDS
          ? 'Tap a river, not a brook, to put salmon rapids there.'
          : 'Tap a land tile to raise this landmark there, one tile at a time.'
        : 'Tap a landmark to take it away.'
      : edBrush.cliff !== undefined
        ? edBrush.cliff
          ? 'Drag along the edges of the tiles. Tap a cliff to swap its high and low side.'
          : 'Drag over cliffs to take them away.'
        : edBrush.cover !== undefined
          ? 'Drag over the land to lay this cover. Two fingers, the wheel and the arrow keys still move the map.'
          : edBrush.deposit
            ? 'Drag over the land to lay this deposit.'
            : 'Drag over the land to take its deposits away.';
  $('edBrushName').textContent = chosen;
  const r = Number($('edBrushSize').value);
  $('edBrushOut').textContent = r ? `${2 * r + 1} tiles` : '1 tile';
}
// Placing folds the panel (Kim, 19 Dec 2026): a brush or a place chosen folds the open panel to its head (the tool's name, and Place and
// Cancel when a ghost stands), so the land is seen while laying; the head, the fold button or the tool's square unfolds it, and putting the
// tool down (Look around, Esc) opens it again to choose.
let edFold = false;
const edFolded = () => $('editor').classList.contains('folded');
function edFoldEcho() {
  const on = edFold && !!mapBrush;
  $('editor').classList.toggle('folded', on);
  for (const b of document.querySelectorAll('#editor .ed-fold')) {
    b.setAttribute('aria-expanded', String(!on));
    b.setAttribute('aria-label', on ? 'Unfold the panel' : 'Fold the panel away');
    b.setAttribute('title', on ? 'Unfold' : 'Fold away');
  }
}
for (const h of document.querySelectorAll('#editor .ed-head'))
  h.addEventListener('click', (e) => {
    if (!mapBrush || (!edFolded() && !(e.target instanceof Element && e.target.closest('.ed-fold')))) return;
    edFold = !edFolded();
    edFoldEcho();
  });
// The brush takes the map's drags only while the Terrain tool is open in the editor; a deposit brush shows the ground as the Ground
// overlay does (page/ground), where no run means every deposit is seen.
function edHoldBrush() {
  const held = editorOpen() && edTool === 'terrain' && edBrush ? edBrush : null,
    ground = !!held && held.deposit !== undefined;
  const placing = editorOpen() && edTool === 'settle' && edPlace && edPlace !== 'scenario';
  mapBrush = held ? edStroke : placing ? edPlaceAt : null;
  if (!placing) edGhostDrop(); // a ghost stands only while its place tool is held
  document.body.classList.toggle('brushing', !!held || !!placing);
  if (!held && !placing) edFold = false; // with nothing held there is nothing to place: the panel stands open to choose
  edFoldEcho();
  L.ground.visible = ground || groundOn;
  if (ground) {
    groundFor = null;
    drawGround();
  }
  edBrushList();
}
// ---- what a tile is, unfolded above it (Kim, 20 Dec 2026: "make selected tiles in the editor show a tile info unfold") ----
// A tap on the map with no tool held opens the tile's panel above its hex, in the look of a tile's panel in play (page/ui2place
// placeMarks): the kind of land for its title, and the land, climate, stone, wood and wild food sections (placeList), with no acts.
// It is put away by the next tap, by a tool taken up, and when the world on the stage changes.
let edInfo = -1, // the tile whose panel is open, or -1
  edInfoMemo = { key: '', w: null, html: '' };
function edInfoMarks() {
  if (edInfo >= 0 && (!edLensOn() || mapBrush || edInfo >= w.N)) {
    edInfo = -1;
    selectionPinned = false;
  }
  const pins = edWarnPins(); // the rules a placement bent, marked on their tiles (page/editplace)
  if (edInfo < 0) return pins;
  const i = edInfo,
    key = `${i},${edUndos.length},${edRedos.length},${edit.p ? edit.p.seed : ''}`;
  if (edInfoMemo.key !== key || edInfoMemo.w !== w) {
    const title = VB['world/biomes'].BIOMES[w.biome[i]].name + (w.river && w.river[i] > 0 ? ' (river)' : '');
    const f = edFarmOn(i); // a house: its name and its household (page/editplace edHouseBody), as the household's panel in play
    edInfoMemo = {
      key,
      w,
      html: panelHTML({
        title: f ? f.name : title,
        body: edWarnBody(i) + (f ? edHouseBody(i) : placeList(i)),
        words: '',
      }),
    };
  }
  const ring = edActRing(i); // what is placed there, and what can be done with it (page/editplace)
  return [
    ...pins.filter((p) => p.tile !== i),
    {
      id: `edinfo-${i}`,
      tile: i,
      cls: 'u2-anch place edinfo',
      anchor: { over: null, down: false },
      html: edInfoMemo.html,
    },
    ...(ring ? [{ id: `edring-${i}`, tile: i, cls: 'u2-ring', html: ring }] : []),
  ];
}
function edPaintedEcho() {
  const c = edit ? edit.cover.size : 0,
    d = edit ? edit.deposit.size : 0,
    m = edit ? edit.landmark.size : 0,
    f = edit ? edit.cliff.size : 0,
    n = (k) => `${k.toLocaleString('en')} ${k === 1 ? 'tile' : 'tiles'}`;
  $('edPainted').textContent =
    [
      c ? `ground cover on ${n(c)}` : '',
      d ? `deposits on ${n(d)}` : '',
      m ? `landmarks on ${n(m)}` : '',
      f ? `cliffs changed on ${f.toLocaleString('en')} ${f === 1 ? 'side' : 'sides'}` : '',
    ]
      .filter(Boolean)
      .join(', ')
      .replace(/^./, (a) => a.toUpperCase())
      .replace(/$/, c + d + m + f ? '.' : '') || 'Nothing yet.';
  $('edUnpaint').disabled = !(c + d + m + f) || !edit || edit.busy;
}
// One tile under the brush: true if it changed. What is painted is kept in the order painted, the last word on a tile last.
function edPaint(t) {
  const wd = edit.wd,
    b = edBrush;
  if (b.cover !== undefined) {
    if (wd.biome[t] === b.cover || !VB['gen/cover'].set(wd, t, b.cover)) return false;
    recolour(wd, [t]);
    edit.cover.delete(t);
    edit.cover.set(t, b.cover);
  } else if (b.landmark !== undefined) {
    if (!Marks.setLandmark(wd, t, b.landmark)) return false;
    edit.landmark.delete(t);
    edit.landmark.set(t, b.landmark);
    edWarmth(wd, [t]);
  } else {
    if (wd.deposit[t] === b.deposit || !Geo.setDeposit(wd, t, b.deposit)) return false;
    edit.deposit.delete(t);
    edit.deposit.set(t, b.deposit);
  }
  return true;
}
// page/input's mapBrush: a stroke's first point (first true), a later one (false), or its end (null). Between two points the brush is
// laid every tile's width, so a quick drag leaves no gaps.
function edStroke(sx, sy, first) {
  if (!edit || !edit.wd || edit.busy || w !== edit.wd || !edBrush) return;
  const wd = edit.wd;
  if (first === null) {
    if (edBrush.cliff !== undefined) edStrokeDone(edCliffEnd());
    const had = edit.places.length; // what is placed stands again, on the land as it is now; a place left with no room is gone
    if (edStruck) {
      if (edBrush.deposit !== undefined) Geo.reveins(wd);
      edit.kept = VB['gen/cover'].keep(wd); // the land as painted, still with no run on it
      edWalk(wd);
      repaintTiles([], edFar);
      edFacts();
      edPaintedEcho();
      edEcho();
    }
    const struck = edStruck;
    edAt = null;
    edStruck = 0;
    edFar.clear();
    if (struck && (had || edit.scenario)) {
      edRelay().then(() => {
        if (edit && edit.places.length < had)
          $('edBrushNote').textContent = 'What was placed there no longer had room, and was taken away.';
        edCommit(); // the stroke, and the places it left with no room, are one step
      });
    } else edCommit();
    return;
  }
  if (first) edBegin();
  if (first && edit.sim) edUnseat(); // the land is painted with no run on it
  const [x, y] = toWorld(sx, sy),
    from = first || !edAt ? [x, y] : edAt,
    steps = Math.max(1, Math.ceil(Math.hypot(x - from[0], y - from[1]) / wd.HW));
  if (edBrush.cliff !== undefined) {
    edAt = [x, y];
    edStrokeDone(edCliffStroke(x, y, first, from));
    return;
  }
  const r = edBrush.landmark !== undefined ? 0 : Number($('edBrushSize').value), // a landmark stands on one tile
    seen = new Set(),
    done = [];
  for (let s = first || !edAt ? steps : 1; s <= steps; s++) {
    const c = loc(from[0] + ((x - from[0]) * s) / steps, from[1] + ((y - from[1]) * s) / steps, [0, 0]);
    if (c < 0 || seen.has(c)) continue;
    let ring = [c];
    seen.add(c);
    for (let k = 0; k < r; k++) {
      const next = [];
      for (const i of ring)
        for (let d = 0; d < 6; d++) {
          const j = wd.nb[i * 6 + d];
          if (j >= 0 && !seen.has(j)) {
            seen.add(j);
            next.push(j);
          }
        }
      ring = next;
    }
  }
  for (const t of seen) if (edPaint(t)) done.push(t);
  edAt = [x, y];
  edStrokeDone(done);
}
// The tiles a point of the stroke changed: counted, and painted again.
function edStrokeDone(done) {
  if (!done.length) return;
  edStruck += done.length;
  edit.armed = false;
  $('edGo').textContent = 'Regenerate';
  if (edBrush.deposit !== undefined) {
    groundFor = null;
    drawGround();
  } else if (T === 2)
    repaintTiles(done, done); // the overview is what is seen: recoloured as the brush goes
  else {
    repaintTiles(done, []);
    for (const t of done) edFar.add(t);
  }
}
// The walk to fresh water (sim/water layWalk), laid anew on the editor's world wd: the Water overlay and the tile card read it. A run
// lays its own as it begins, so what is placed has one; where nothing is, it is laid here each time the land has changed (raised, painted,
// or a step undone), and the overlay drawn again.
function edWalk(wd) {
  wd.freshWalk = null;
  Sim.landing.lay(wd);
  if (w === wd) resetWater();
}
// What was painted, laid on that land raised anew: in the editor after a game dropped its world, and under a game begun with Play.
function edApply(wd) {
  for (const [t, b] of edit.cover) VB['gen/cover'].set(wd, t, b);
  for (const [t, d] of edit.deposit) Geo.setDeposit(wd, t, d);
  if (edit.deposit.size) Geo.reveins(wd);
  for (const [k, v] of edit.cliff) HandCliffs.set(wd, k, v);
  for (const [t, k] of edit.landmark) Marks.setLandmark(wd, t, k);
  edWarmth(wd, [...edit.landmark.keys()]);
}
// The normal of the world being edited laid afresh round the tiles whose landmark changed (world/landmarks layNormal): a never-freezing
// spring painted or taken away warms or cools the tiles round it.
function edWarmth(wd, spots) {
  if (spots.length) {
    const woods = VB['gen/cover'].rewood(wd, Marks.layNormal(wd, spots));
    if (woods.length) {
      recolour(wd, woods);
      for (const t of woods) edStale.add(t);
    }
  }
  resetWarmth(); // the Warmth overlay (page/terrainmaps)
}
// A game raised or loaded drops the editor's world, which is heavy, and keeps what it was raised from: the next visit raises it again.
function dropEditor() {
  $('editor').hidden = true;
  document.body.classList.remove('editing');
  edLeft = false;
  $('landEdBack').hidden = true;
  edHoldBrush();
  edWayG.clear();
  if (edit) {
    edit.wd = null;
    edit.painted = null;
    edit.base = null;
    edit.kept = null;
    edit.sim = null;
  }
}

$('landEdit').addEventListener('click', () => openEditor());
$('edMenu').addEventListener('click', () => closeEditor());
$('edGen').addEventListener('submit', (e) => {
  e.preventDefault();
  if (edRaise() && edTool === 'gen') edOpenTool(null); // Regenerate closes its panel, so the new land shows (Kim, 19 Dec 2026)
});
$('edGen').addEventListener('input', (e) => {
  if (e.target.id === 'edSize' && SIZES[e.target.value]) [$('edCols').value, $('edRows').value] = SIZES[e.target.value];
  if (e.target.id === 'edCols' || e.target.id === 'edRows')
    $('edSize').value = edSizeOf(Number($('edCols').value), Number($('edRows').value));
  edEcho();
});
$('edReroll').addEventListener('click', () => {
  $('edSeed').value = String((Math.random() * 1e6) | 0);
  edEcho();
});
$('edReset').addEventListener('click', () => {
  edFill(edDefaults(Number($('edSeed').value) || 0));
});
$('edPlay').addEventListener('click', () => edPlay());
$('edUndo').addEventListener('click', () => edStep(true));
$('edWater').addEventListener('click', () => edErode('water'));
$('edWind').addEventListener('click', () => edErode('wind'));
$('edRiver').addEventListener('click', () => edErode('river'));
$('edRedo').addEventListener('click', () => edStep(false));
$('landEdBack').addEventListener('click', () => openEditor());
$('edTools').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tool]');
  if (!b) return;
  // the open tool's square unfolds its folded panel first; pressed on an unfolded panel it puts the tool away
  if (b.dataset.tool === edTool && edFolded()) ((edFold = false), edHoldBrush());
  else edOpenTool(b.dataset.tool === edTool ? null : b.dataset.tool);
});
$('edBrushes').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  edBrush =
    b.dataset.cover !== undefined
      ? { cover: Number(b.dataset.cover) }
      : b.dataset.deposit !== undefined
        ? {
            deposit: Number(b.dataset.deposit),
          }
        : b.dataset.landmark !== undefined
          ? { landmark: Number(b.dataset.landmark) }
          : b.dataset.cliff !== undefined
            ? { cliff: Number(b.dataset.cliff) }
            : null;
  edFold = !!edBrush;
  edHoldBrush();
});
$('edBrushSize').addEventListener('input', edBrushList);
// (i) at a panel's foot: the hints under the rows show only after this tap (Kim's rule: words a tap away), in every panel at once
for (const b of document.querySelectorAll('#editor .ed-info'))
  b.addEventListener('click', () => {
    const on = $('editor').classList.toggle('hints');
    for (const x of document.querySelectorAll('#editor .ed-info')) x.setAttribute('aria-pressed', String(on));
  });
// the land as it was raised: the same parameters once more, with nothing laid on it
$('edUnpaint').addEventListener('click', () => {
  if (edit && !edit.busy && edit.p) {
    edBegin();
    edit.cover.clear();
    edit.deposit.clear();
    edit.landmark.clear();
    edit.cliff.clear();
    edRaise(edit.p);
  }
});
edBrushList();
