// usage: node docs/mocks/church/shots.js   (after town.js has drawn img/phone-church.jpg; see plan.js)
// Draws event.html's three frames at phone size into img/event-<frame>.jpg. Throwaway, as the rest of this folder.
const path = require('path'),
  root = path.join(__dirname, '..', '..', '..');
const { chromium } = require(root + '/node_modules/playwright');
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  for (const f of ['before', 'after', 'tap']) {
    await p.goto('file://' + path.join(__dirname, 'event.html') + '?f=' + f);
    await p.waitForTimeout(300);
    const out = path.join(__dirname, 'img', `event-${f}.jpg`);
    await p.screenshot({ path: out, type: 'jpeg', quality: 85 });
    console.log(out);
  }
  await b.close();
})();
