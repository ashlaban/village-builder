// usage: node docs/mocks/manor/manor.js [--look A|B|C|none] [--seed 18] [--at 19,7] [--village 24,9] [--only near|far] [--phone] [--winter] [--out DIR]
//   A mock of an estate's manor as the map would show it (thread "Prototype the look of the manor", 23 December 2026): throwaway, not game
//   code. A real generated island painted by the game, a village seeded as tools/village-shot.js seeds one, the cliffs laid by the game's
//   own rule (gen/cliffs set, the editor's Cliff brush), and the manor of plan.js drawn on it by art.js.
//   --winter: at the game's own start, winter II, with snow on the roofs (else high summer)
//   --look: the great house: A timber hall on a stone cellar, B limewashed stone house, C brick hall; none: the land alone
//   Writes <look>-<shot>.png (1440 by 900, or a phone's 390 by 844 with --phone, at 2 device pixels) into DIR (default: ./img)
const root = require('path').join(__dirname, '..', '..', '..'),
  fs = require('fs'),
  path = require('path'),
  os = require('os');
const { chromium } = require(root + '/node_modules/playwright');
const args = process.argv.slice(2),
  opt = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d),
  pair = (s) => s.split(',').map(Number);
const looks = opt('look', 'A').split(','),
  seed = +opt('seed', 18),
  at = pair(opt('at', '19,7')),
  village = pair(opt('village', '24,9')),
  phone = args.includes('--phone'),
  winter = args.includes('--winter'),
  outDir = path.resolve(opt('out', path.join(__dirname, 'img')));
const pixi = fs.readFileSync(root + '/node_modules/pixi.js/dist/pixi.min.js');
const art = ['../town/art.js', './art.js'].map((f) => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('\n');
const HOOKS = [
  [
    'let st = null,\n  speed = 1,\n  selPawn = -1;',
    'let st = null,\n  speed = 1,\n  selPawn = -1; window.__vb = { get st() { return st; }, get speed() { return speed; }, ' +
      'view(x, y, z) { stopIntro(); cam.x = x; cam.y = y; cam.z = z; zt = z; vel.x = vel.y = 0; }, ' +
      'clearSky() { for (const c of clouds) { c.spr.destroy(); c.sh.destroy(); } clouds = []; } }; ' +
      'window.__town = { draw: (P) => manorDraw(P), clear: () => { st.visualDirty = true; } };',
  ],
  ['const SIZES = { t: [120, 85],', 'const SIZES = { x: [48, 34], t: [120, 85],'],
  [': Sim.seed(\n            wd,', ': window.__seedManor(\n            wd,'],
  ['})();\n</script>\n</body>', art + '\n})();\n</script>\n</body>'],
];
let html = require(root + '/tests/lib/page').builtPage();
for (const [from, to] of HOOKS) {
  if (!html.includes(from)) throw new Error(`hook not found: the page script changed (${from.slice(0, 60)})`);
  html = html.replace(from, () => to);
}
fs.mkdirSync(outDir, { recursive: true });
const file = path.join(os.tmpdir(), `vb-manor-${process.pid}.html`);
fs.writeFileSync(file, html);

// In the page, before the land is painted: the village, the manor's tiles as a yard (nothing grows there) and its cliffs.
function seedManor(w, seed, P) {
  const VB = window.VB,
    { settlementGenerator } = VB['sim/layout'],
    { populousHouseholds, drawSize } = VB['sim/people'],
    { fromState, drawer } = VB['sim/rng'],
    S = fromState((seed * 2654435761) ^ 0x7177),
    rand = drawer(S),
    T = ([c, r]) => r * w.COLS + c,
    gen = settlementGenerator(w, rand),
    sizes = [];
  for (const fid of gen.addVillage(T(P.village), 5).farmsteads) {
    sizes[fid] = drawSize(rand);
    if (sizes[fid] >= 7) gen.addField(fid);
  }
  const { used, farmsteads, villages } = gen.finish();
  const R = { rand, pawns: [], unions: [], ...VB['sim/records'].nameKit(rand) };
  const st = VB['sim/scenarios'].makeState(w, S, R, populousHouseholds(R, farmsteads, sizes), farmsteads, villages, used, 'populous');
  if (!P.winter) {
    st.t = 1548; // year 2, the fifth day of summer, noon: before the climate's streams start, which lay each tile's season by it
    st.tick = st.t * 10;
  }
  VB['sim/society'].initCulture(st, null);
  VB['sim/heirs'].countDemand(st);
  for (const hh of st.households) hh.grain = { barley: 400 };
  VB['sim/herds'].populousHerds(st);
  VB['sim/meadows'].placeMeadows(st);
  VB['sim/territory'].seedOutland(st, true);
  VB['sim/scenarios'].startStreams(st, seed);
  VB['sim/carts'].seedCarts(st, true);
  if (P.look !== 'none') {
    const seat = P.seat.map(T);
    for (const t of seat) w.dev[t] = 3; // as a house's tile: no tree, stone or flower is painted there
    for (const k of [1, 2]) w.trees[seat[2] + k] = 0; // the way in runs through a clearing
    // cliffs on every side but the east, where the land goes on
    seat.forEach((t, k) => {
      for (let d = 0; d < 6; d++) {
        const j = w.nb[t * 6 + d];
        if (j < 0 || seat.includes(j) || (k === 2 && (d === 0 || d === 1 || d === 5))) continue;
        const C = VB['gen/cliffs'],
          key = C.keyOf(w, t, d);
        C.set(w, key, t < j ? 1 : 2);
      }
    });
  }
  return st;
}

(async () => {
  const browser = await chromium.launch(),
    vp = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  try {
    for (const look of looks) {
      const P = { ...require('./plan.js')({ seed, at, look: look === 'none' ? 'A' : look }), look, village, winter };
      const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 2 });
      page.on('pageerror', (e) => console.error('page error:', e.message));
      await page.route(/^https?:\/\//, (r) =>
        /pixi(\.min)?\.js/.test(r.request().url())
          ? r.fulfill({ contentType: 'application/javascript', body: pixi })
          : r.fulfill({ contentType: 'text/css', body: '' }),
      );
      await page.addInitScript(`window.__seedManor = (w, seed) => (${seedManor.toString()})(w, seed, ${JSON.stringify(P)});`);
      await page.goto('file://' + file);
      await page.waitForFunction(() => !document.getElementById('landing').hidden, null, { timeout: 60000 });
      await page.evaluate((sd) => {
        const size = document.getElementById('genSize');
        size.add(new Option('Shot', 'x'));
        size.value = 'x';
        document.getElementById('genSeed').value = sd;
        document.getElementById('genForm').dispatchEvent(new Event('submit', { cancelable: true }));
      }, String(seed));
      await page.waitForFunction(() => document.getElementById('loader').classList.contains('done') && window.__vb.st, null, { timeout: 180000 });
      await page.evaluate(() => {
        const b = document.getElementById('chooseWatch');
        if (b) b.click();
        const p = document.querySelector('#u2Paces [data-u2speed="0"]');
        if (p && window.__vb.speed) p.click();
        window.__vb.clearSky();
      });
      await page.waitForTimeout(1500);
      await page.addStyleTag({ content: '#lod, #u2Dbg, #u2Top, #u2Bottom, #u2Dock, #u2Pins, #u2Life { visibility: hidden !important; }' });
      if (look !== 'none') await page.evaluate((P) => window.__town.draw(P), P);
      for (const s of P.shots.filter((s) => !opt('only') || s.name === opt('only'))) {
        await page.evaluate(
          ([c, r, dx, dy, z]) => {
            const w = window.__vb.st.w,
              i = r * w.COLS + c;
            window.__vb.view(w.hx[i] + dx, w.hy[i] + dy, z);
          },
          [...s.at, s.dx, s.dy, phone ? s.zoom * 0.62 : s.zoom],
        );
        await page.waitForTimeout(2500);
        await page.waitForFunction(() => document.getElementById('lod').hidden, null, { timeout: 90000 }).catch(() => console.error('painting not finished'));
        await page.waitForTimeout(800);
        const out = path.join(outDir, `${phone ? 'phone-' : ''}${winter ? 'winter-' : ''}${look}-${s.name}.png`);
        await page.screenshot({ path: out });
        console.log(out);
      }
      await page.close();
    }
  } finally {
    await browser.close();
    fs.unlinkSync(file);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
