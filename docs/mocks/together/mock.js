// usage: node docs/mocks/together/mock.js --save SAVE.json.gz [--scale 2] [--out DIR] [--only NAME] [--labels --at c,r,zoom]
//   The future ideas together, drawn on a real island (thread "Investigate how future ideas work together", 12 December 2026):
//   throwaway, not game code. The page loads a real run's save (populous, medium map, seed 1, year 20, from the Together run on
//   GitHub) in place of seeding a scenario, so the land, villages, fields, houses and paths are the game's own; plan.js then lays
//   on by hand what the abstract model (model.py) puts there: the mine, furnace and charcoal woods at Hallinge, the parish church,
//   and the harbour at Signeböle with the skipper's skuta, booths and fishers, joined by the iron's way by boat.
//   Art: the town mock's art (docs/mocks/town/art.js) with the mining, church and harbour mocks' kinds spliced after it.
//   --winter  the save's own day (year 20 opens in winter) in place of plan.summer's spring day
//   Writes <desk|phone>-<name>.jpg for each of plan.js's shots, desk 1440 by 900 and phone 390 by 844.
const path = require('path'), fs = require('fs'), os = require('os'), zlib = require('zlib');
const root = path.join(__dirname, '..', '..', '..'), M = path.join(__dirname, '..');
const { chromium } = require(root + '/node_modules/playwright');
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; }, has = (k) => args.includes('--' + k);
const plan = require(path.resolve(opt('plan', path.join(__dirname, 'plan.js'))));
const scale = +opt('scale', 2), outDir = path.resolve(opt('out', path.join(__dirname, 'img'))), only = opt('only', null);
const savePath = opt('save', null);
if (!savePath) throw new Error('--save SAVE.json.gz is needed (a run save; never committed)');
let saveText = (savePath.endsWith('.gz') ? zlib.gunzipSync(fs.readFileSync(savePath)) : fs.readFileSync(savePath)).toString('utf8');
{ const d = JSON.parse(saveText); if (d && d.build && d.save) saveText = JSON.stringify(d.save); }
const save = JSON.parse(saveText), size = { 280: 'm', 180: 's', 120: 't', 380: 'l' }[save.cols];
const pixi = fs.readFileSync(root + '/node_modules/pixi.js/dist/pixi.min.js');
const artSrc = ['town', 'mining', 'church', 'harbour'].map((d) => fs.readFileSync(path.join(M, d, 'art.js'), 'utf8')).join('\n') + fs.readFileSync(path.join(__dirname, 'extra.js'), 'utf8');
const HOOKS = [
  ['let st = null,\n  speed = 1,\n  selPawn = -1;', 'let st = null,\n  speed = 1,\n  selPawn = -1; window.__vb = { get st() { return st; }, Sim: () => Sim, '
    + 'view(x, y, z) { stopIntro(); cam.x = x; cam.y = y; cam.z = z; zt = z; vel.x = vel.y = 0; }, '
    + 'clearSky() { for (const c of clouds) { c.spr.destroy(); c.sh.destroy(); } clouds = []; } }; '
    + 'window.__town = { draw: (P) => { const r = mineDraw(P); townExtra(P); togetherExtra(P); return r; }, labels: () => townLabels() };'],
  ['Sim.seed(wd, seed, scenario, custom ? custom.places : null)', 'window.__loadTown(wd, Sim)'],
  ['if (save) dropPaint(wd);', 'dropPaint(wd);'],
  ['})();\n</script>\n</body>', artSrc + '\n})();\n</script>\n</body>'],
];
let html = require(path.join(M, 'roads', 'hook.js')).patch(require(root + '/tests/lib/page').builtPage(), null);
for (const [from, to] of HOOKS) {
  if (!html.includes(from)) throw new Error(`hook not found: the page script changed (${from.slice(0, 60)})`);
  html = html.replace(from, () => to);
}
fs.mkdirSync(outDir, { recursive: true });
const page_ = path.join(os.tmpdir(), `vb-together-${process.pid}.html`);
fs.writeFileSync(page_, html);

// In the page: the save loaded on the world the page raised from its seed and size, then the plan's ground marked as built on
// (w.dev: no trees painted there) and its ways worn to lanes (w.worn 3), before the land is painted.
function loadTown(w, Sim, P) {
  const st = Sim.load(w, window.__save), T = ([c, r]) => r * w.COLS + c;
  for (const k of Object.keys(P.tiles || {})) for (const cr of P.tiles[k]) if (!w.water[T(cr)]) w.dev[T(cr)] = Math.max(w.dev[T(cr)], 1);
  for (const road of P.roads || []) for (const cr of road) { const t = T(cr); if (!w.water[t]) { w.worn[t] = 3; if (w.wear) w.wear[t] = Math.max(w.wear[t], 20); } }
  for (const cr of P.houses || []) w.dev[T(cr)] = 3;
  for (const cr of P.cleared || []) { const t = T(cr); if (w.trees) w.trees[t] = Math.min(w.trees[t], 2); }
  return st;
}

async function main() {
  const browser = await chromium.launch();
  try {
    const shots = has('labels') ? [{ name: 'labels', at: opt('at').split(',').slice(0, 2).map(Number), zoom: +opt('at').split(',')[2] }]
      : plan.shots.filter((s) => !only || s.name === only);
    for (const dev of has('labels') ? ['desk'] : ['desk', 'phone']) {
      const vp = dev === 'desk' ? { width: 1440, height: 900 } : { width: 390, height: 844 };
      const page = await browser.newPage({ viewport: vp, deviceScaleFactor: scale });
      page.on('pageerror', (e) => console.error('page error:', e.message));
      page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') console.error('page:', m.text().slice(0, 300)); });
      await page.route('**/__save.json', (r) => r.fulfill({ contentType: 'application/json', body: saveText }));
      await page.route(/^https?:\/\/(?!vb\.local)/, (r) => (/pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi }) : r.fulfill({ contentType: 'text/css', body: '' })));
      const P = { ...plan, labels: has('labels'), tags: has('tags') };
      await page.addInitScript(`window.__loadTown = (w, Sim) => (${loadTown.toString()})(w, Sim, ${JSON.stringify(P)});`);
      await page.goto('file://' + page_);
      await page.waitForFunction(() => !document.getElementById('landing').hidden, null, { timeout: 60000 });
      await page.evaluate(async () => { window.__save = await (await fetch('https://vb.local/__save.json')).json(); }).catch(async () => {
        await page.evaluate((t) => { window.__save = JSON.parse(t); }, saveText);
      });
      await page.evaluate(([sd, sz]) => {
        document.getElementById('genSize').value = sz;
        document.getElementById('genSeed').value = sd;
        document.getElementById('genForm').dispatchEvent(new Event('submit', { cancelable: true }));
      }, [String(save.seed), size]);
      await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, { timeout: 300000 });
      await page.waitForTimeout(1500);
      await page.evaluate(() => { const b = document.getElementById('chooseWatch'); if (b) b.click(); });
      await page.evaluate(() => { const b = document.querySelector('[data-speed="0"]'); if (b) b.click(); });
      await page.evaluate(() => window.__vb.clearSky && window.__vb.clearSky());
      await page.evaluate(() => document.getElementById('uiToggle') && document.getElementById('uiToggle').click());
      await page.addStyleTag({ content: 'body > *:not(#stage), #uiToggle, #lod { visibility: hidden !important; } #dayLight { opacity: 0 !important; }' });
      if (plan.summer !== undefined && !has('winter')) await page.evaluate((d) => { const st = window.__vb.st; st.t = Math.floor(st.t / (24 * 48)) * 24 * 48 + 24 * 48 + d * 24 + 12;
        if (st.climate) for (const b of st.climate.bands) b.state = 'open'; }, plan.summer);
      await page.evaluate((P) => window.__town.draw(P), P);
      for (const s of shots) {
        const z = dev === 'desk' ? s.zoom : s.zoomPhone || s.zoom;
        const [cx, cy] = await page.evaluate(([c, r, dx, dy]) => window.__town.at(c, r, dx, dy), [...(dev === 'phone' && s.atPhone ? s.atPhone : s.at), s.dx || 0, s.dy || 0]);
        await page.evaluate((b) => { if (window.__big) window.__big.visible = b; }, !!s.big);
        await page.evaluate(([x, y, z]) => window.__vb.view(x, y, z), [cx, cy, z]);
        await page.waitForTimeout(2500);
        await page.waitForFunction(() => document.getElementById('lod').hidden, null, { timeout: 120000 }).catch(() => console.error('painting not finished for', s.name));
        await page.waitForTimeout(800);
        const file = path.join(outDir, has('labels') ? 'labels.jpg' : `${dev}-${s.name}${has('winter') ? '-winter' : ''}${has('tags') ? '-tags' : ''}.jpg`);
        await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
        console.log(file);
      }
      await page.close();
    }
  } finally { await browser.close(); fs.unlinkSync(page_); }
}
main().catch((e) => { console.error(e); process.exit(1); });
