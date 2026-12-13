// GUI playtest part 2: the fair as a would-be merchant sees it (12 Dec 2026). Throwaway.
const root = process.env.VBROOT || process.cwd();
const { builtPage, dismissLife } = require(root + '/tests/lib/page');
const { browserHTML } = require(root + '/tests/lib/browser');
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__e = (s) => eval(s);\n' + HOOK));
const OUT = '/home/user/pt/shots/';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(180000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) => /pixi(\.min)?\.js/.test(r.request().url()) ? r.fulfill({ contentType: 'application/javascript', body: pixi }) : r.fulfill({ contentType: 'text/css', body: '' }));
  await page.goto('https://village.test/#pt7');
  await page.waitForSelector('#choose:not([hidden])');
  await page.locator('button', { hasText: 'Play as' }).first().click();
  await page.waitForFunction(() => !document.getElementById('u2').hidden);
  const E = (s) => page.evaluate((s) => window.__e(s), s);
  const shot = async (name) => { await dismissLife(page); await page.waitForTimeout(800); await page.screenshot({ path: OUT + name + '.png' }); console.log('shot', name); };
  const fair = await E(`(async () => {
    setSpeed(0);
    const me = played();
    for (let k = 0; k < 10 * 24 * 120; k++) {
      Sim.advance(st, 0.1);
      if (k % 240 === 0) await new Promise((r) => setTimeout(r, 0));
      const s = Sim.fairSides(st, me);
      if (s && s.dealers.length) break;
    }
    const g = st.occasions.find((o) => o.id === st.agents[me].occasion);
    if (!g) return null;
    while (st.t < g.start + 3) Sim.advance(st, 0.1);
    for (let n = 0; n < 40; n++) { const d = document.querySelector('[data-life-dismiss]'); if (!d) break; d.click(); await new Promise((r) => setTimeout(r, 50)); }
    stopIntro();
    cam.x = g.x; cam.y = g.y; cam.z = zt = 1; redraw('all');
    const all = st.occasions.filter((o) => o.kind === 'gathering').map((o) => ({ id: o.id, host: o.village ?? o.host, start: +(o.start / 24).toFixed(2), end: +(o.end / 24).toFixed(2) }));
    const s = Sim.fairSides(st, me);
    return JSON.stringify({ id: g.id, cal: Sim.cal(st.t), gatherings: all, dealers: s.dealers.map((d) => ({ n: d.name || d.id, goods: d.goods })), mine: s.mine || s.own || null });
  })()`);
  console.log('fair', fair);
  const F = JSON.parse(fair);
  await page.waitForFunction((id) => window.__e(`u2Anchor.has('occ${id}')`), F.id);
  for (let tries = 0; tries < 3; tries++) {
    await dismissLife(page);
    const at = await page.evaluate((id) => window.__e(`{ const q = u2Anchor.get('occ${id}').el.getBoundingClientRect(); [q.left + q.width / 2, q.top + q.height / 2] }`), F.id);
    await page.mouse.click(at[0], at[1]);
    if (await page.waitForSelector('.u2-anch.occ', { timeout: 20000 }).then(() => true).catch(() => false)) break;
  }
  await shot('3-fair-panel');
  await page.waitForTimeout(500);
  await page.locator('.u2-anch.occ [data-k="deal"]').click();
  await shot('4-fair-dealers');
  const rows = page.locator('.u2-anch.occ [data-hud="swapwith"]');
  if (await rows.count()) { await rows.first().dispatchEvent('click'); await page.waitForTimeout(800); await shot('5-fair-swap-ring'); }
  console.log('errors', errors.slice(0, 5));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
