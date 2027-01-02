// @sys page/loader: the main menu, the generation screen and the loader: building a world and a scenario, and the menu's showcase island
// ---- loader ----
const loader = $('loader');
// How long the game open took to open, for the report (page/perf): each line of the loader, when it came, ms of performance.now(), and how
// long the page had been hidden by then. A phone stands still behind another app while its clock goes on: an opening of 3 s that the
// player left told as 174 (Kim's report of 2 Jan 2027).
const opened = { steps: [], kept: false };
let hiddenAt = document.visibilityState === 'hidden' ? performance.now() : -1, // since when the page is hidden; -1: it is seen
  hiddenMs = 0; // before that
document.addEventListener('visibilitychange', () => {
  const now = performance.now();
  if (document.visibilityState === 'hidden') {
    if (hiddenAt < 0) hiddenAt = now;
  } else if (hiddenAt >= 0) ((hiddenMs += now - hiddenAt), (hiddenAt = -1));
});
function openedStep(text) {
  const now = performance.now();
  opened.steps.push([text, now, hiddenMs + (hiddenAt < 0 ? 0 : now - hiddenAt)]);
}
const setLoad = (text, p) => {
  if (text) {
    $('loadText').textContent = text;
    openedStep(text);
  }
  if (p != null) {
    $('loadBar').style.width = (p * 100).toFixed(1) + '%';
    $('loadShare').textContent = Math.round(p * 100) + '%';
    chartSail(p);
  }
};
// The archipelago's name, told by the generator as its work begins; its line keeps its height until then.
const loaderNames = (name) => ($('loadName').textContent = name || '\u00a0');
// What the loader says is under way (Kim, 1 Jan 2027: clearly whether it loads or generates, and which archipelago): `mode` 'generate', a new
// one, or 'load', a saved game; its facts, in the start's words and icons, once they are known.
function loaderShows(mode, facts = []) {
  const load = mode === 'load';
  loader.dataset.mode = mode;
  $('loadMode').hidden = false;
  $('loadMode').innerHTML = load
    ? `${actIcon('barn')}Loading a saved game`
    : `${ICON.dice}Generating a new archipelago`;
  loaderNames('');
  $('loadFacts').innerHTML = facts
    .map(([icon, what, val]) => `<li>${icon}<small>${what}</small><span>${esc(val)}</span></li>`)
    .join('');
  $('loadFacts').hidden = !facts.length;
}
// The facts of the archipelago `opt` (the generator's options) makes of a seed. `size`: one of SIZES, or none for an editor's own land.
// The coast and the goods are told only where they are not the usual ones. label: a save's (page/saves saveLabel), for when it stands and
// who is played.
function loadFacts(seed, scenario, size, opt, lat, label = '') {
  const named = (sel, v) => {
      const o = [.../** @type {HTMLSelectElement} */ ($(sel)).options].find((x) => x.value === v);
      return o && o.textContent;
    },
    [when, who] = (label.split('): ')[1] || '').split(', playing '),
    { isles, coast, goods, landFrac } = opt;
  return [
    when && [ICON.calendar, 'Saved in', when[0].toUpperCase() + when.slice(1)],
    who && [sign('people'), 'Playing', who],
    [
      actIcon('village'),
      'Scenario',
      scenario === 'manual' ? 'Placed by hand' : (START_WORDS[scenario] || { name: scenario }).name,
    ],
    [ICON.dice, 'Seed', String(seed)],
    [ICON.mapsize, 'Land', named('genSize', size) || `${opt.cols} by ${opt.rows} tiles`],
    size
      ? [goodIcon('rowboat'), 'Open sea', named('genIsles', seaChoice({ isles, gap: (isles && isles.gap) || 0 }))]
      : landFrac && [actIcon('village'), 'Land share', `${Math.round(landFrac * 100)}%`],
    [ICON.temp, 'Winter', named('genClimate', String(lat)) || `${lat}° N`],
    coast && [ICON.shore, 'Coast', named('genCoast', coast)],
    goods && [goodIcon('ore'), 'Ore, clay', named('genGoods', goods)],
  ].filter(Boolean);
}
async function drive(gen, onP) {
  let r,
    last = performance.now();
  while (!(r = gen.next()).done) {
    onP(r.value);
    if (performance.now() - last > 30) {
      await frame();
      last = performance.now();
    }
  }
  return r.value;
}

let building = false;
const SIZES = { t: [120, 85], s: [180, 130], m: [280, 200], l: [380, 270] };
// what the generation screen shows (lat: VB-807's climate; isles: the islands planned, gap: the sea between them, coast: '' or the
// finer one's trial, src/coast;
// goods: '' or 'own', gen/geology RICH; Kim, 25 Dec 2026)
let choice = {
  seed: (Math.random() * 1e6) | 0,
  scenario: 'founders',
  size: 'm',
  lat: 59,
  isles: true,
  gap: 0,
  coast: '',
  goods: '',
};
// The landing page: Play a Scenario (the start; page/start), Archipelago editor (page/editor) and Load archipelago
// (the Saves overlay; page/saves). A game that is open
// stays as it is, paused, until another is generated or loaded: Resume (Back to game until 22 Dec 2026) returns to it (Kim, 10 Nov).
// With no game open, a tiny island of its own plays behind the menu screens (VB-307): `demo` says the world and the run on the stage are
// that showcase, not a game. It is page state: never saved, never offered to go back to, and dropped when a game is generated or loaded.
// `unsaved`: the game open was started from the editor, and cannot be saved yet (page/saves).
let unsaved = false;
// `still`: the run on the stage is the editor's picture of what is placed there, which never advances (page/editor, page/speed).
let still = false;
let demo = false,
  demoJob = null,
  demoAt = null,
  demoRun = null,
  stagePainted = null;
// seeds whose island of this size holds standing villages (populous asks for more people than most hold) and looks well from its largest;
// `start`, those where every scenario fits, for the start's picture (page/start; tests/start.js): all of them, since the weather
// began to place the biomes and the list was chosen again by that fit (VB-342), and again when the villages were laid out anew (VB-402);
// on the forested island (VB-780) the heirs' two villages fit at four of them, and at all again once houses and fields clear woods
// (Kim, 16 Dec); all again once lakes stood at their own level, and once rivers laid silt and clay filled the low lakes (20 Dec 2026);
// chosen again on the islands the page itself makes (25 Dec 2026): 19 holds no village there, and 45 and 114 no heirs
const DEMO = {
  seeds: [18, 29, 32, 33, 45, 93, 114, 128],
  start: [18, 29, 32, 33, 93, 128],
  cols: 56,
  rows: 40,
  wide: { hamlets: { cols: 96, rows: 68 } }, // a scenario that needs more land than the showcase has, for its start's picture
  speed: 3,
};
// The main menu, one card before a game and over an open one: a game open adds Resume, its name and saving to Saves, nothing else (Kim, 25 Dec 2026)
function showLanding() {
  $('landBack').hidden = $('gameInfo').hidden = !w || demo; // the open game: its name, its map and settings, at the menu's top left (VB-338)
  $('landEdBack').hidden = !edLeft; // opened from the archipelago editor (page/editor), which a game raised or loaded drops
  const playing = !$('landBack').hidden;
  $('landLoadName').textContent = playing ? 'Saves' : 'Load archipelago'; // with a game open, it can be saved there too
  $('genScreen').hidden = true;
  $('landing').hidden = false;
  loader.classList.add('done');
  $(playing ? 'landBack' : 'landNew').focus();
}
// The sea and the overview level of a world, painted before it is swapped in; onP hears the share done.
async function paintOverview(wd, onP) {
  const wc = makeCanvas(wd.CW * Bake.SEA_FINE, wd.CH * Bake.SEA_FINE);
  Bake.bakeWater(wd, paintOf(wd), wc.getContext('2d'), Bake.SEA_FINE);
  const nx2 = Math.ceil(wd.W / LV[2].size),
    ny2 = Math.ceil(wd.H / LV[2].size),
    over = [];
  for (let cy = 0; cy < ny2; cy++)
    for (let cx = 0; cx < nx2; cx++) {
      const canvas = makeCanvas(TEX, TEX);
      await drive(chunkJob(wd, 2, cx, cy, canvas), (p) => onP((over.length + p) / (nx2 * ny2)));
      over.push({ cx, cy, canvas });
    }
  return { wc, over };
}
// Swaps a painted world and its run onto the stage, in place of the one there.
async function swapWorld(wd, sim, { wc, over }) {
  dropJob();
  still = false;
  for (const k of [...chunks.keys()]) dropChunk(k);
  for (const ch of L.water.removeChildren()) ch.destroy({ texture: true, textureSource: true });
  if (regionG) {
    regionG.destroy();
    regionG = null;
  }
  w = wd;
  stagePainted = { wc, over };
  loc = Grid.hexLocator(wd);
  sel = -1;
  hoverDirty = true;
  const water = new PIXI.Sprite(texFrom(wc));
  water.scale.set(wd.STEP / Bake.SEA_FINE);
  water.position.set(-wd.STEP / 2, -wd.STEP / 2);
  L.water.addChild(water);
  for (const o of over) {
    addChunk(2, o.cx, o.cy, o.canvas);
    if (o.stale) chunks.get(ckey(2, o.cx, o.cy)).stale = true; // left stale when this world was swapped out: painted again here
  }
  regionG = buildRegions(wd);
  L.regions.addChild(regionG);
  if (!waves.length) {
    waves = [new PIXI.TilingSprite({ texture: waveTex, width: 1, height: 1 })];
    for (const s of waves) L.waves.addChild(s);
  }
  const past = seaPast(wd); // the waves go on past the map's edge, as the sea does
  for (const s of waves) {
    s.position.set(-past, -past);
    s.width = wd.W + 2 * past;
    s.height = wd.H + 2 * past;
  }
  makeClouds(wd);
  await buildSettlement(wd, sim);
  resetOverlays();
}
// What a game's first frame has to work out, done in steps while the loader still covers the map, and then that frame itself: in one go
// it held Kim's phone for 343 to 997 ms just as the game came into sight (1 Jan 2027). What fails here is met, and told, by the frame.
let warming = false; // no frame is drawn of the new game yet (page/frame)
async function warmUp() {
  warming = true;
  try {
    for (const first of [seasonFirst, alertsFirst]) {
      let last = performance.now();
      for (const _ of first()) {
        if (performance.now() - last < 12) continue;
        await frame();
        last = performance.now();
      }
    }
  } catch (e) {
    console.error(e);
  }
  warming = false;
  await frame();
  await frame();
}
// The title line's words for a world's climate: a listed one by its name, another latitude (the editor's slider) in degrees.
const climateWords = (label, lat) =>
  label === String(lat) ? `, ${lat}° N` : `, ${label.split(' (')[0].toLowerCase()} climate`;
// The generator's options for a map of one of SIZES, its islands planned or as they fall, its coast along the tiles or finer,
// the goods in its ground alike on all islands or each island's own.
const sizeOpt = (size, { isles = false, gap = 0, coast = '', goods = '' }) => ({
  cols: SIZES[size][0],
  rows: SIZES[size][1],
  ...(isles ? { isles: gap ? { gap } : {} } : {}),
  ...(coast ? { coast } : {}),
  ...(goods ? { goods } : {}),
});
// save: a save to go on from (Sim.save's data; page/saves), on the world regenerated from its seed and size; sum: the sum of the land it
// was made on (page/saves landSum), where it says: a build that raises another land from the seed refuses it; label: its own, for the loader.
// size: one of SIZES, or the editor's generation options {cols, rows, landFrac, regionRadius, ..., apply, byHand, places} (page/editor),
// `apply(wd)` laying what was changed by hand on the land raised and `places` what was placed, for the manual scenario. A game on land
// changed by hand (byHand) is `unsaved`.
// land: for one of SIZES, {isles: the map's islands planned (gen/isles; Kim, 25 Dec 2026: the quick start and the scenarios), gap: the sea between them
// (IslesShape), coast: 'fine' for the finer coast (src/coast), goods: 'own' for islands rich in a good each (gen/geology RICH;
// Kim, 25 Dec 2026: a setting for now)}. A save
// of an editor's world, or of one with any of them, has its land's options in it (`made`).
async function build(
  seed,
  scenario,
  size,
  save = null,
  quick = false,
  land = {},
  sum = undefined,
  label = '',
  watched = false,
) {
  const custom = typeof size === 'object' ? size : null,
    // a new world in the climate chosen (the editor's world in its own centre latitude); a loaded one takes its own from the save (sim/saves)
    lat = save ? undefined : custom && typeof custom.lat === 'number' ? custom.lat : choice.lat,
    opt = save && save.made ? { ...save.made, lat } : custom ? { ...custom, lat } : { ...sizeOpt(size, land), lat };
  // natural landmarks: as the Options say in a new world, as it was made in a loaded or an edited one
  opt.landmarks = save ? save.landmarks !== false : custom ? custom.landmarks : landmarksOn();
  if (!custom && size) {
    const { isles, gap, coast, goods } = quick || save ? choice : land;
    choice = {
      seed,
      scenario,
      size,
      lat: choice.lat,
      isles: !!isles,
      gap: gap || 0,
      coast: coast || '',
      goods: goods || '',
    };
  }
  $('genScreen').hidden = true;
  $('landing').hidden = true;
  $('editor').hidden = true;
  building = true;
  if (!reopening) opened.steps = []; // else it began with the save read (page/saves reopen)
  loader.classList.remove('done');
  loaderShows(
    save ? 'load' : 'generate',
    loadFacts(seed, scenario, custom ? null : size, opt, save ? save.lat : opt.lat, label),
  );
  setLoad(save ? 'Raising its land again' : 'Raising the land', 0);
  chartOpen(); // the sea chart behind the words, each island inked in as it is made
  while (demoJob) await demoJob; // a showcase island is still being raised: it is swapped in first, and out again below
  await frame();
  await frame();
  const byHand = custom && custom.apply; // land changed by hand is inked in whole, once the changes are laid on it
  const key = byHand ? '' : landKey(seed, opt), // the land as it was last raised, if it is the same (page/landstore)
    kept = key ? await keptLand(key) : null;
  const wd =
    kept ||
    (await drive(G.generate(seed, byHand ? opt : { ...opt, raised: chartLand }, loaderNames), (p) =>
      setLoad(null, p * 0.5),
    ));
  if (kept) {
    loaderNames(wd.name);
    chartLand(wd);
  } else if (key) keepLand(key, wd);
  opened.kept = !!kept;
  VB['coast/shape'].begin(wd, opt); // the finer coast's trial (src/coast)
  if (byHand) {
    custom.apply(wd);
    chartLand(wd);
  }
  // the land's options, kept with the world for its saves
  if (save) wd.made = save.made;
  else if (custom) {
    const { apply, places, week, byHand, ...made } = custom;
    wd.made = made;
  } else if (land.isles || land.coast || land.goods) wd.made = sizeOpt(size, land);
  setLoad(
    save ? 'Returning to the villages' : scenario === 'solo' ? 'Landing the lone settler' : 'Settling the villages',
    0.52,
  );
  await frame();
  // The new interface's solo start (page/ui2site): the land is shown with nobody on it, and seeded when the player has chosen a site
  const landFirst = scenario === 'solo' && !save && !custom && !quick;
  let sim = null;
  try {
    if (save && sum !== undefined && landSum(wd) !== sum) throw new Error('the save lies on another land');
    if (!landFirst)
      sim = save
        ? Sim.load(wd, save)
        : Sim.seed(
            wd,
            seed,
            scenario,
            custom ? custom.places : null,
            custom && custom.week !== undefined ? { week: custom.week } : null, // the editor's Start date
          );
    if (sim && !wd.ground) VB['sim/climate'].layGround(sim); // as its first step would: until then each search of the ways compiled the ground for itself
    if (sim) VB['sim/climate'].normalGround(wd); // the normal winter's dates, asked for in the first spring: half a tenth of a second at once
    if (save) dropPaint(wd); // the save's biomes are laid on the world whole: a paint it had is built anew
  } catch (e) {
    console.warn(save ? 'The save could not be loaded' : 'No settlement on this map for this scenario', e);
  }
  if (!sim && !landFirst) {
    building = false;
    const msg = save
      ? 'That save could not be loaded: it was made by another version of the game.'
      : 'This map has no room for that scenario. Pick another seed, size or scenario.';
    if (custom) openEditor('This land has no room for those settlers. Change the land, or who settles it.');
    else openStart(msg); // the game kept aside, and the start's island, are as they were
    return;
  }
  closeChoose();
  bareMap(false); // a game opens with its interface
  followPlayed = false;
  dropStart(); // the start's islands and a game kept aside are dropped, as the game that was open is
  dropEditor(); // and the editor's world
  treeSel = -1;
  selPawn = -1;
  selVillage = -1;
  selFarm = -1;
  selectionPinned = false;
  openPanel(null);
  setLoad('Painting the overview', 0.55);
  await frame();
  const painted = await paintOverview(wd, (p) => setLoad(null, 0.55 + p * 0.4));
  setLoad('Drawing the regions', 0.96);
  await frame();
  demo = false;
  demoAt = null;
  demoRun = null;
  document.body.classList.remove('demo');
  unsaved = !!custom && custom.byHand;
  setSpeed(0); // every game opens paused, a loaded one (VB-1027) and a new one (Kim, 28 Dec 2026): the speed the page had was another game's
  await swapWorld(wd, sim, painted);
  const landRegions = wd.regions.filter((r) => r.land > 0).length;
  $('name').textContent = wd.name;
  const named = (sel, v) => {
    const o = [...$(sel).options].find((x) => x.value === v);
    return o ? o.textContent : v;
  };
  const scName = (START_WORDS[scenario] || { name: scenario }).name;
  $('meta').textContent =
    `${scName}, ${sizeOf(wd) ? named('genSize', sizeOf(wd)).split(' (')[0].toLowerCase() : 'custom'} map, seed ${wd.seed}: ` +
    `${wd.COLS} by ${wd.ROWS} tiles, ${landRegions} regions` +
    (wd.lat === 59 ? '' : climateWords(named('genClimate', String(wd.lat)), wd.lat));
  document.title = `${wd.name}, a hex archipelago`;

  // Opening move: start on the whole chart, then glide down through the clouds to the village; for a new game, to the farm of the
  // scenario's suggestion, where whom to play opens (page/choose); for a loaded one with a pawn played, to its farm (VB-1027).
  watching = watched;
  // whom to play: in every game with nobody played, but one the player chose only to watch (page/choose; a saved one tells, page/saves)
  const asks = !watched,
    sug = sim && asks && !sim.player ? suggestedPawn() : -1,
    scouted = landFirst ? Sim.landing.best(wd, 1) : [],
    mine = sim && save && sim.player && sim.pawns[sim.player.pawn].died === null ? sim.player.pawn : -1, // a loaded game opens on the played pawn's farm
    sugFarm = sug >= 0 ? farmOf(sim.pawns[sug]) : mine >= 0 ? farmOf(sim.pawns[mine]) : null;
  let best = sugFarm ? sugFarm.house : sim ? sim.villages[0].center : scouted.length ? scouted[0].tile : -1,
    bd = best >= 0 ? -1 : Infinity;
  for (let i = 0; i < wd.N && bd >= 0; i++) {
    if (wd.water[i]) continue;
    const d = Math.hypot(wd.hx[i] - wd.W / 2, wd.hy[i] - wd.H / 2);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  const z0 = zMin(),
    z1 = clamp(34 / wd.HW, z0, zMax);
  const tx = best >= 0 ? wd.hx[best] : wd.W / 2,
    ty = best >= 0 ? wd.hy[best] : wd.H / 2;
  const end = { x: tx, y: ty, z: z1 };
  T = 2;
  if (reduceMotion) {
    cam.x = tx;
    cam.y = ty;
    cam.z = z1;
  } else {
    cam.x = wd.W / 2;
    cam.y = wd.H / 2;
    cam.z = z0;
    intro = {
      t: -0.6,
      d: 3.8,
      x0: cam.x,
      y0: cam.y,
      z0,
      x1: tx,
      y1: ty,
      z1,
      T: levelFor(z1, 1),
      rect: viewRect(LV[levelFor(z1, 1)].size * 0.25, end),
    };
  }
  zt = cam.z;
  vel.x = vel.y = 0;
  // a game starts with the projects and the plan put away (Kim, 28 Dec 2026), and nothing of the last game's in the planning modes
  projOpen(false);
  for (const mode of [whoMode, cropsMode, herdMode]) mode(false);
  // a quick start asks nothing: the scenario's suggested pawn is played at once
  if (site && !landFirst) closeSite(); // a solo landing left for another game: its choice of a site ends with it (page/ui2site)
  if (landFirst) openSite(seed);
  else if (quick && !sim.player && suggestedPawn() >= 0) playAs(suggestedPawn());
  else if (asks && !sim.player) openChoose();
  const glide = intro;
  await warmUp();
  if (glide) glide.t = -0.6; // the glide begins when the map is seen
  loader.classList.add('done');
  openedStep('');
  building = false;
}

// The showcase island: a very small generated one with its villages standing (populous; founders where that finds no room), raised
// behind the main menu without the loader. The camera rests on its largest village and drifts (page/frame); the run goes on at 3x.
async function buildDemo() {
  const seed = DEMO.seeds[(Math.random() * DEMO.seeds.length) | 0]; // a visit's island: the page's choice, as the offered seed is
  const wd = await drive(G.generate(seed, { cols: DEMO.cols, rows: DEMO.rows }), () => {});
  let sim = null,
    sc = null;
  for (const k of ['populous', 'founders']) {
    try {
      if (!sim) {
        sim = Sim.seed(wd, seed, k);
        sc = k;
      }
    } catch (e) {
      /* no room: the next */
    }
  }
  if (!sim || w || start) return; // the menu stays on the plain sea; or a game, or the start's island, came first
  const painted = await paintOverview(wd, () => {});
  if (w || start || building) return;
  demo = true;
  demoRun = { seed, sc };
  document.body.classList.add('demo');
  await swapWorld(wd, sim, painted);
  const v = sim.villages.reduce((a, b) => (b.farmsteads.length > a.farmsteads.length ? b : a));
  demoAt = { x: wd.hx[v.center], y: wd.hy[v.center], r: wd.HW * 5 };
  intro = null;
  T = 2;
  cam.x = demoAt.x;
  cam.y = demoAt.y;
  cam.z = zt = clamp(52 / wd.HW, zMin(), zMax);
  vel.x = vel.y = 0;
}
function startDemo() {
  onStage(buildDemo);
}

function makeClouds(wd) {
  for (const c of clouds) {
    c.spr.destroy();
    c.sh.destroy();
  }
  clouds = [];
  // As many clouds to the area as over the map of old (13), over the map and the sea past it that the view can reach
  const r = Noise.mulberry32(wd.seed * 7 + 3),
    K = wd.KS,
    past = seaPast(wd) / 2,
    n = Math.round((13 * (wd.W + 2 * past) * (wd.H + 2 * past)) / (wd.W * wd.H));
  for (let k = 0; k < n; k++) {
    const tex = cloudTex[k % cloudTex.length],
      s = (1.8 + r() * 1.8) * K;
    const spr = new PIXI.Sprite(tex),
      sh = new PIXI.Sprite(tex);
    spr.anchor.set(0.5);
    sh.anchor.set(0.5);
    spr.scale.set(s, s * (0.8 + r() * 0.4));
    sh.scale.copyFrom(spr.scale);
    sh.tint = 0x06202c;
    spr.x = r() * (wd.W + 2 * past + 800 * K) - past - 400 * K;
    spr.y = r() * (wd.H + 2 * past) - past;
    L.shadows.addChild(sh);
    L.clouds.addChild(spr);
    clouds.push({ spr, sh, vx: (9 + r() * 9) * K, vy: (r() - 0.5) * 3 * K });
  }
}
