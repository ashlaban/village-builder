// Screens of the mobile layout mock (docs/mocks/mobile-layout/mock.html), one a state, at phone size: node docs/mocks/mobile-layout/render.js OUTDIR [state,...]
const fs = require('fs'), path = require('path');
const { chromium } = require(path.join(__dirname, '../../../node_modules/playwright'));
const out = path.resolve(process.argv[2] || '.');
const states = (process.argv[3] || 'base,calendar,calendar-tap,calendar-info,plan-crops,plan-animals,plan-tile,plan-need,speed,menu,mode,presentation').split(',');
(async () => {
  const b = await chromium.launch(); fs.mkdirSync(out, { recursive: true });
  for (const [i, s] of states.entries()) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    p.on('pageerror', (e) => console.error(s, e.message));
    await p.goto('file://' + path.join(__dirname, 'mock.html') + '#' + s); await p.waitForTimeout(400);
    await p.screenshot({ path: path.join(out, `${String(i + 1).padStart(2, '0')}-${s}.png`) }); await p.close();
  }
  await b.close();
})();
