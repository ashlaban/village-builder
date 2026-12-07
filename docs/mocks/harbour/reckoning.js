// Renders reckoning.html over the harbour's phone shot: node docs/mocks/harbour/reckoning.js OUT.png
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
(async () => {
  const bg = path.join(__dirname, '..', '..', 'future', 'natural-harbour', 'phone-harbour.jpg');
  const html = fs.readFileSync(path.join(__dirname, process.argv[3] || 'reckoning.html'), 'utf8').replace('BG', 'file://' + bg);
  const tmp = path.join(require('os').tmpdir(), 'reckoning.html'); fs.writeFileSync(tmp, html);
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await p.goto('file://' + tmp); await p.waitForTimeout(500); await p.screenshot({ path: process.argv[2] || 'reckoning.png' }); await b.close();
})();
