// Fair merchant mock (thread "Investigate the travelling fair merchant", 7 Dec 2026; after the peddler's mock.js): throwaway, not game code.
// node mock.js info OUT.json          -> villages, their greens, walking hours (land, winter) from the real generated island
// node mock.js shots SPEC.json OUTDIR -> screenshots of the island with a merchant's circuits drawn over the game's own map; a shot's
//   `paths` ([{from, to, reach, color, width, dash}], water tiles) are drawn as boat routes found on the page (water within `reach` tiles of land)
// Driven as tools/shot.js drives the page (Playwright, scratch copy of the built page); the overlay is DOM laid over the canvas.
const root = require('path').resolve(__dirname, '../../..');
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require(root + '/node_modules/playwright');
const [mode, a1, a2] = process.argv.slice(2);
const SEED = process.env.SEED || '7', SIZE = 's';
const pixi = fs.readFileSync(root + '/node_modules/pixi.js/dist/pixi.min.js');
const hook = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
const html = require(root + '/tests/lib/page').builtPage().replace(hook, hook +
  ' window.__vb = { get st() { return st; }, cam: () => cam, Sim: () => Sim, ' +
  'view(x, y, z) { stopIntro(); cam.x = x; cam.y = y; cam.z = z; zt = z; vel.x = vel.y = 0; }, ' +
  'clearSky() { for (const c of clouds) { c.spr.destroy(); c.sh.destroy(); } clouds = []; } };');
if (!html.includes('window.__vb')) throw new Error('hook not found');
const page_ = path.join(os.tmpdir(), `merchant-${process.pid}.html`);
fs.writeFileSync(page_, html);

async function open(vp) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: vp || { width: 1440, height: 900 }, deviceScaleFactor: vp && vp.dsf || 2 });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.route(/^https?:\/\//, (r) => /pixi(\.min)?\.js/.test(r.request().url())
    ? r.fulfill({ contentType: 'application/javascript', body: pixi }) : r.fulfill({ contentType: 'text/css', body: '' }));
  await page.goto('file://' + page_);
  await page.waitForFunction(() => !document.getElementById('landing').hidden, null, { timeout: 60000 });
  await page.evaluate(([sz, sd]) => {
    document.getElementById('genScenario').value = 'populous';
    document.getElementById('genSize').value = sz;
    document.getElementById('genSeed').value = sd;
    document.getElementById('genForm').dispatchEvent(new Event('submit', { cancelable: true }));
  }, [SIZE, SEED]);
  await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, { timeout: 180000 });
  await page.evaluate(() => { for (const q of ['#chooseWatch', '[data-speed="0"]']) { const b = document.querySelector(q); if (b) b.click(); } });
  return { browser, page };
}

async function info(out) {
  const { browser, page } = await open({ width: 1440, height: 900, dsf: 1 });
  // a few game days on so that the winter table of walking hours is built (it is built the day lake ice first bears)
  const d = await page.evaluate(async () => {
    const st = window.__vb.st, Sim = window.__vb.Sim(), VH = VB['sim/villagehours'];
    let days = 0;
    while (!st.winterHours || st.winterHours.some((r) => !r)) { Sim.advance(st, Sim.DAY); days++; await new Promise((r) => setTimeout(r, 0)); if (days > 40) break; }
    const n = st.villages.length, land = [], winter = [];
    for (let i = 0; i < n; i++) { land.push([]); winter.push([]);
      for (let j = 0; j < n; j++) { const l = VH.hoursBetween(st, i, j, 'land'), w = VH.hoursBetween(st, i, j, 'winter');
        land[i].push(Number.isFinite(l) ? +l.toFixed(1) : null); winter[i].push(Number.isFinite(w) ? +w.toFixed(1) : null); } }
    return { days, W: st.w.W, H: st.w.H,
      villages: st.villages.map((v) => ({ id: v.id, name: v.name, x: st.w.hx[v.center], y: st.w.hy[v.center], farms: v.farmsteads.length,
        people: st.pawns.filter((p) => p.alive && st.households[p.household] && st.households[p.household].village === v.id).length })),
      land, winter };
  });
  fs.writeFileSync(out, JSON.stringify(d, null, 1));
  console.error('advanced', d.days, 'days; wrote', out);
  await browser.close();
}

async function shots(specFile, outDir) {
  const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
  fs.mkdirSync(outDir, { recursive: true });
  for (const shot of spec.shots) {
    const { browser, page } = await open(shot.viewport);
    await page.evaluate(() => { window.__vb.clearSky(); document.body.classList.add('merchant-mock'); });
    await page.addStyleTag({ content: spec.css });
    await page.evaluate(([x, y, z]) => window.__vb.view(x, y, z), shot.view);
    await page.waitForTimeout(2500);
    await page.waitForFunction(() => document.getElementById('lod').hidden, null, { timeout: 90000 }).catch(() => console.error('painting not finished'));
    await page.waitForTimeout(800);
    // world to screen: read the camera as the page leaves it
    await page.evaluate(([svg, html, hideUi, paths]) => {
      const cam = window.__vb.cam(), W = innerWidth, H = innerHeight;
      // boat routes: breadth-first over water tiles within `reach` tiles of land, drawn as polylines in world coordinates
      const w = window.__vb.st.w, nb = w.nb, N = w.N;
      const fromLand = new Int32Array(N).fill(-1), q0 = [];
      for (let i = 0; i < N; i++) if (!w.water[i]) { fromLand[i] = 0; q0.push(i); }
      for (let h = 0; h < q0.length; h++) for (let k = 0; k < 6; k++) { const j = nb[q0[h] * 6 + k]; if (j >= 0 && fromLand[j] < 0) { fromLand[j] = fromLand[q0[h]] + 1; q0.push(j); } }
      let routes = '';
      for (const p of paths || []) {
        const prev = new Int32Array(N).fill(-2), q = [p.from];
        prev[p.from] = -1;
        for (let h = 0; h < q.length && prev[p.to] === -2; h++) for (let k = 0; k < 6; k++) {
          const j = nb[q[h] * 6 + k];
          if (j >= 0 && w.water[j] && fromLand[j] <= p.reach && prev[j] === -2) { prev[j] = q[h]; q.push(j); } }
        if (prev[p.to] === -2) { console.error('no route', p.from, p.to); continue; }
        const pts = [];
        for (let i = p.to; i >= 0; i = prev[i]) pts.push(`{{${w.hx[i].toFixed(0)},${w.hy[i].toFixed(0)}}}`);
        const d = pts.reverse().join(' ');
        routes += `<polyline points="${d}" fill="none" stroke="#1f2a26" stroke-width="${(p.width || 4) + 3}" stroke-linejoin="round" stroke-linecap="round" ${p.dash || ''}/>`;
        routes += `<polyline points="${d}" fill="none" stroke="${p.color}" stroke-width="${p.width || 4}" stroke-linejoin="round" stroke-linecap="round" ${p.dash || ''}/>`;
      }
      svg = svg.replace('<!--routes-->', routes);
      const sx = (x) => (x - cam.x) * cam.z + W / 2, sy = (y) => (y - cam.y) * cam.z + H / 2;
      const fill = (s) => s.replace(/\{\{([-\d.]+),([-\d.]+)\}\}/g, (_, x, y) => `${sx(+x).toFixed(1)},${sy(+y).toFixed(1)}`)
        .replace(/\[\[x:([-\d.]+)\]\]/g, (_, x) => sx(+x).toFixed(1)).replace(/\[\[y:([-\d.]+)\]\]/g, (_, y) => sy(+y).toFixed(1));
      if (hideUi) for (const el of document.body.children) if (el.tagName !== 'CANVAS' && !el.contains(document.querySelector('canvas'))) el.style.visibility = 'hidden';
      const box = document.createElement('div'); box.id = 'pm';
      box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${fill(svg)}</svg>${fill(html)}`;
      document.body.appendChild(box);
    }, [shot.svg || '', shot.html || '', shot.hideUi !== false, shot.paths || []]);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(outDir, shot.name), type: 'png' });
    console.error('shot', shot.name);
    await browser.close();
  }
}

(mode === 'info' ? info(a1) : shots(a1, a2)).then(() => fs.unlinkSync(page_)).catch((e) => { console.error(e); process.exit(1); });
