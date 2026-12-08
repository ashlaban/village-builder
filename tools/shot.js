// Screenshots of the built page (VB-004): any scenario, seed and map, advanced some years, with the Land overlay or other toggles on; the whole
// island and close-ups of the largest villages, or of a given point. Playwright on a scratch copy of index.html that exposes the state and the
// camera, as docs/stability/shots.js; PixiJS from node_modules.
//   node tools/shot.js --scenario populous --seed 7 --size t --years 10 --land --out /tmp/shots [--tag x] [--close 2] [--at X,Y,Z] [--html file]
// Sizes: t(iny), s(mall), m(edium), l(arge). Writes <tag>-island.jpg, <tag>-close<k>.jpg and <tag>-info.json (villages, their land).
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`usage: node tools/shot.js [--scenario populous] [--seed 7] [--size t|s|m|l] [--years 0] [--out DIR]
  screenshots of the page, built from src/, in Chromium: the whole island and close-ups of the largest villages
  writes <tag>-island.jpg, <tag>-close<k>.jpg and <tag>-info.json (villages, their land) into DIR (default: the current directory)
  --land        with the Land overlay on
  --reach       with the Reach overlay on, measured from the largest village's green
  --overlay ID  with that overlay on (an id of page/overlays: fertility, woodland, wildfood, grazing, wear, ground...)
  --close N     close-ups of the N largest villages (default 1)
  --at X,Y,Z    one close-up at a point and zoom instead
  --tag NAME    the files' prefix (default <scenario>-<seed>-<size>-y<years>)
  --html FILE   another build of the page (default: built from src/ for the run)
  --follow KIND the first pawn at work on a job of this kind (gather, fish...) is where --at looks (--at X,Y,Z then gives Z only)
  --climate C   the world's climate: southern, middle (default), northern or farNorth (sim/climate CLIMATE.worlds; VB-083)
  --hours H     then H more game hours (whole 6-minute steps), to catch a time of day: a meeting, a wedding`);
  process.exit(0);
}
const root = require('path').join(__dirname, '..'),
  fs = require('fs'),
  path = require('path'),
  os = require('os');
const { chromium } = require(root + '/node_modules/playwright');
const args = process.argv.slice(2),
  opt = (k, d) => {
    const i = args.indexOf('--' + k);
    return i >= 0 ? args[i + 1] : d;
  };
const scenario = opt('scenario', 'populous'),
  seed = opt('seed', '7'),
  size = opt('size', 't'),
  years = +opt('years', 0),
  tag = opt('tag', `${scenario}-${seed}-${size}-y${years}`);
const hours = +opt('hours', 0),
  follow = opt('follow', null),
  climate = opt('climate', 'middle');
const outDir = path.resolve(opt('out', '.')),
  closeN = +opt('close', 1),
  at = opt('at', null),
  land = args.includes('--land'),
  reach = args.includes('--reach'),
  overlay = opt('overlay', null),
  htmlPath = opt('html', null);
const pixi = fs.readFileSync(root + '/node_modules/pixi.js/dist/pixi.min.js');
const html = (htmlPath ? fs.readFileSync(htmlPath, 'utf8') : require('../tests/lib/page').builtPage()).replace(
  'let st = null,\n  speed = 1,\n  selPawn = -1;',
  'let st = null,\n  speed = 1,\n  selPawn = -1; window.__vb = { get st() { return st; }, get speed() { return speed; }, cam: () => cam, Sim: () => Sim, ' +
    'reachFrom(v) { selectVillage(v, false); if (!overlayOn || overlayOn.id !== "reach") chooseOverlay("reach"); }, view(x, y, z) { stopIntro(); cam.x = x; cam.y = y; cam.z = z; zt = z; vel.x = vel.y = 0; } };',
);
if (!html.includes('window.__vb')) throw new Error('hook not found: the page script changed');
fs.mkdirSync(outDir, { recursive: true });
const page_ = path.join(os.tmpdir(), `vb-shot-${process.pid}.html`);
fs.writeFileSync(page_, html);
(async () => {
  const browser = await chromium.launch(),
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.route(/^https?:\/\//, (r) =>
    /pixi(\.min)?\.js/.test(r.request().url())
      ? r.fulfill({ contentType: 'application/javascript', body: pixi })
      : r.fulfill({ contentType: 'text/css', body: '' }),
  );
  await page.goto('file://' + page_);
  await page.waitForFunction(() => !document.getElementById('landing').hidden, null, { timeout: 60000 });
  await page.evaluate(
    ([sz, sd, sc, cl]) => {
      const lat = VB['sim/climate'].CLIMATE.worlds[cl];
      if (!lat) throw new Error('no such climate: ' + cl);
      document.getElementById('genClimate').value = String(lat);
      document.getElementById('genScenario').value = sc;
      document.getElementById('genSize').value = sz;
      document.getElementById('genSeed').value = sd;
      document.getElementById('genForm').dispatchEvent(new Event('submit', { cancelable: true }));
    },
    [size, seed, scenario, climate],
  );
  await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, {
    timeout: 180000,
  });
  // A new game opens on the choice of whom to play, which holds the game paused and gives the game its speed back when it closes: leave it
  // as Watch only does, then pause (the new interface's pace corner: page/ui2), so that the shots show the run they were asked for. The
  // corners are hidden, so the shots show the map alone.
  await page.evaluate(() => {
    const w = document.getElementById('chooseWatch');
    if (w) w.click();
    if (window.__vb.speed) document.querySelector('#u2Paces [data-u2speed="0"]').click();
  });
  await page.addStyleTag({ content: '#u2Top, #u2Bottom, #u2Dock, #u2Pins { visibility: hidden !important; }' });
  if (!(await page.evaluate(() => window.__vb.speed === 0 && document.getElementById('choose').hidden)))
    throw new Error('the page is not paused on the map: the choice of whom to play, or the speed buttons, changed');
  const t0 = Date.now();
  await page.evaluate(
    async ([n, h]) => {
      const st = window.__vb.st,
        Sim = window.__vb.Sim();
      for (let d = 0; d < n * Sim.YEAR_DAYS; d++) {
        Sim.advance(st, Sim.DAY);
        if (d % 12 === 11) await new Promise((r) => setTimeout(r, 0));
      }
      for (let left = h; left > 0; left -= Sim.DAY) {
        Sim.advance(st, Math.min(Sim.DAY, left));
        await new Promise((r) => setTimeout(r, 0));
      }
      st.visualDirty = true;
    },
    [years, hours],
  );
  console.error(`${tag}: advanced ${years} years in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  if (land) await page.evaluate(() => document.getElementById('landBtn').click()); // the button may sit in a closed menu
  if (reach)
    await page.evaluate(() => {
      const vs = window.__vb.st.villages;
      window.__vb.reachFrom(vs.reduce((a, v) => (v.farmsteads.length > vs[a].farmsteads.length ? v.id : a), 0));
      document.body.classList.add('minimap-open');
    });
  if (overlay)
    await page.evaluate((id) => {
      document.getElementById(id + 'Btn').click();
      document.body.classList.add('minimap-open');
    }, overlay);
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => {
    const st = window.__vb.st,
      Sim = window.__vb.Sim(),
      held = Sim.holdings(st);
    return {
      W: st.w.W,
      H: st.w.H,
      t: st.t,
      pop: st.pawns.filter((p) => p.alive).length,
      claims: st.claims.size,
      villages: st.villages.map((v) => ({
        id: v.id,
        name: v.name,
        x: st.w.hx[v.center],
        y: st.w.hy[v.center],
        farms: v.farmsteads.length,
        land: held.villages.get(v.id) || null,
      })),
    };
  });
  fs.writeFileSync(path.join(outDir, `${tag}-info.json`), JSON.stringify(info, null, 1));
  const shoot = async (name, x, y, z) => {
    await page.evaluate(([x, y, z]) => window.__vb.view(x, y, z), [x, y, z]);
    await page.waitForTimeout(2500);
    await page
      .waitForFunction(() => document.getElementById('lod').hidden, null, { timeout: 90000 })
      .catch(() => console.error('painting not finished for', name));
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(outDir, name), type: 'jpeg', quality: 82 });
    console.error('shot', path.join(outDir, name));
  };
  await shoot(`${tag}-island.jpg`, info.W / 2, info.H / 2, Math.min(1440 / info.W, 900 / info.H));
  if (follow) {
    const p = await page.evaluate((k) => {
      const a = window.__vb.st.agents.find(
        (q) => q.job && q.job.kind === k && q.leg && q.leg.kind === 'work' && !q.path,
      );
      return a ? [a.x, a.y] : null;
    }, follow);
    if (p) await shoot(`${tag}-follow.jpg`, p[0], p[1], +(at || '0,0,3').split(',').pop() || 3);
    else console.error('no pawn at work on', follow);
  } else if (at) {
    const [x, y, z] = at.split(',').map(Number);
    await shoot(`${tag}-at.jpg`, x, y, z || 0.6);
  }
  const big = [...info.villages].sort((a, b) => b.farms - a.farms || a.id - b.id);
  for (let k = 0; k < Math.min(closeN, big.length); k++)
    await shoot(`${tag}-close${k + 1}.jpg`, big[k].x, big[k].y, 0.6);
  await browser.close();
  fs.unlinkSync(page_);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
