// Mocks of the fair's panel (Dec 2026): the game runs on to the first fair of #pt7 (about 44 days in), then a panel opened from the fair's
// mark over the green is drawn over the real ui2 page at phone size, with the fair's real dealers and goods. Not game code.
// Run: node docs/mocks/ports/mock-fair.js OUTDIR. Dashed outline = a mocked part.
const root = require('path').join(__dirname, '../../..');
const { builtPage } = require(root + '/tests/lib/page');
const { browserHTML } = require(root + '/tests/lib/browser');
const fs = require('fs');
const { chromium } = require(root + '/node_modules/playwright');
const pixi = fs.readFileSync(root + '/node_modules/pixi.js/dist/pixi.min.js');
const out = process.argv[2];
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage({ ui2: true }).replace(HOOK, 'window.__e=(s)=>eval(s);\n' + HOOK));
const CSS = fs.readFileSync(__dirname + '/mock.css', 'utf8');
const DRAW = fs.readFileSync(__dirname + '/draw-fair.js', 'utf8');
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: +(process.env.DSF || 2), isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(600000);
  page.on('pageerror', (e) => console.error('pageerror', e.message));
  page.on('console', (m) => console.log('console', m.text()));
  await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
    /pixi(\.min)?\.js/.test(r.request().url()) ? r.fulfill({ contentType: 'application/javascript', body: pixi }) : r.fulfill({ contentType: 'text/css', body: '' }),
  );
  await page.goto('https://village.test/#pt7');
  await page.waitForSelector('#choose:not([hidden])');
  await page.locator('button', { hasText: 'Play as' }).first().click();
  await page.waitForFunction(() => !document.getElementById('u2').hidden);
  await page.evaluate(() =>
    __e(`(async()=>{setSpeed(0); const me=played();
      for(let k=0;k<10*24*120;k++){ Sim.advance(st,0.1); if(k%240===0) await new Promise(r=>setTimeout(r,0));
        const s=Sim.fairSides(st,me); if(s&&s.dealers.length) break; }
      for(let n=0;n<40;n++){ const d=document.querySelector('[data-life-dismiss]'); if(!d) break; d.click(); await new Promise(r=>setTimeout(r,50)); }
      const g=st.occasions.find(o=>o.id===st.agents[me].occasion); window.__g=g; console.log('fair',!!g,(st.t/Sim.DAY).toFixed(1));
      stopIntro(); cam.x=g.x; cam.y=g.y-150/2.2; cam.z=zt=2.2; redraw('all'); })()`),
  );
  await page.waitForTimeout(1500);
  for (const id of ['f1-fair', 'f2-deal', 'f3-uneven', 'f4-onlooker']) {
    await page.evaluate(([css, draw, id]) => {
      document.querySelectorAll('.pm-mock,.pm-cap,.pm-style').forEach((e) => e.remove());
      const s = document.createElement('style');
      s.className = 'pm-style';
      s.textContent = css;
      document.head.appendChild(s);
      __e(`var id=${JSON.stringify(id)};` + draw);
    }, [CSS, DRAW, id]);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${id}.png` });
    console.log('ok', id);
  }
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
